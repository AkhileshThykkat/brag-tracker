import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";
import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { HealthStatus } from "./types";

export interface LocalMigration {
  version: number;
  name: string;
  sql: string;
}

export const LOCAL_MIGRATIONS: readonly LocalMigration[] = [
  {
    version: 1,
    name: "core",
    sql: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        api_token_hash TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        blocked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS achievements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        summary TEXT NOT NULL,
        what_i_did TEXT NOT NULL DEFAULT '',
        impact TEXT NOT NULL DEFAULT '',
        skills TEXT NOT NULL DEFAULT '[]',
        complexity TEXT NOT NULL DEFAULT '',
        project TEXT NOT NULL DEFAULT '',
        links TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'shipped',
        occurred_on TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        sort_order INTEGER NOT NULL DEFAULT 0,
        kind TEXT NOT NULL DEFAULT 'work' CHECK (kind IN ('work', 'personal', 'diary'))
      );

      CREATE TABLE IF NOT EXISTS local_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `,
  },
  {
    version: 2,
    name: "indexes",
    sql: `
      CREATE INDEX IF NOT EXISTS idx_local_users_token ON users(api_token_hash);
      CREATE INDEX IF NOT EXISTS idx_local_achievements_user_order
        ON achievements(user_id, kind, sort_order, occurred_on DESC, id DESC);
      CREATE INDEX IF NOT EXISTS idx_local_achievements_project
        ON achievements(user_id, project);
      CREATE INDEX IF NOT EXISTS idx_local_sessions_expiry
        ON local_sessions(expires_at);
    `,
  },
  {
    version: 3,
    name: "metadata",
    sql: `
      CREATE TABLE IF NOT EXISTS local_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT OR IGNORE INTO local_metadata(key, value) VALUES ('schema_contract', 'local-v1');
    `,
  },
  {
    version: 4,
    name: "classification",
    sql: `
      ALTER TABLE achievements ADD COLUMN classification_source TEXT NOT NULL DEFAULT 'legacy';
      ALTER TABLE achievements ADD COLUMN classification_version TEXT NOT NULL DEFAULT 'legacy';
      ALTER TABLE achievements ADD COLUMN classification_confidence REAL;
      -- Existing records were already accepted by the hosted/local write path.
      -- New records receive an explicit classifier decision in LocalStore.
      ALTER TABLE achievements ADD COLUMN review_state TEXT NOT NULL DEFAULT 'approved'
        CHECK (review_state IN ('approved', 'needs-review'));

      CREATE INDEX IF NOT EXISTS idx_local_achievements_review
        ON achievements(user_id, review_state, kind, occurred_on DESC, id DESC);
    `,
  },
] as const;

export class LocalRuntimeError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "LocalRuntimeError";
  }
}

export interface LocalDatabase {
  db: DatabaseSync;
  migrationVersion: number;
  close(): void;
  get<T extends object>(sql: string, ...params: SQLInputValue[]): T | undefined;
  all<T extends object>(sql: string, ...params: SQLInputValue[]): T[];
  run(sql: string, ...params: SQLInputValue[]): { changes: number; lastInsertRowid: number | bigint };
  transaction<T>(callback: () => T): T;
  health(): Pick<HealthStatus, "database" | "migrations">;
}

class LocalDatabaseImpl implements LocalDatabase {
  public readonly db: DatabaseSync;
  public readonly migrationVersion: number;
  private transactionDepth = 0;

  constructor(db: DatabaseSync, migrationVersion: number) {
    this.db = db;
    this.migrationVersion = migrationVersion;
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  get<T extends object>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.db.prepare(sql).get(...params) as unknown as T | undefined;
  }

  all<T extends object>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.db.prepare(sql).all(...params) as unknown as T[];
  }

  run(sql: string, ...params: SQLInputValue[]): { changes: number; lastInsertRowid: number | bigint } {
    const result = this.db.prepare(sql).run(...params);
    return {
      changes: Number(result.changes),
      lastInsertRowid: result.lastInsertRowid,
    };
  }

  transaction<T>(callback: () => T): T {
    const isOuterTransaction = this.transactionDepth === 0;
    const savepoint = `local_sync_savepoint_${this.transactionDepth + 1}`;
    if (isOuterTransaction) this.db.exec("BEGIN IMMEDIATE");
    else this.db.exec(`SAVEPOINT ${savepoint}`);
    this.transactionDepth += 1;
    try {
      const result = callback();
      this.transactionDepth -= 1;
      if (isOuterTransaction) this.db.exec("COMMIT");
      else this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      return result;
    } catch (error) {
      this.transactionDepth -= 1;
      if (isOuterTransaction) this.db.exec("ROLLBACK");
      else {
        this.db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
        this.db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      }
      throw error;
    }
  }

  health(): Pick<HealthStatus, "database" | "migrations"> {
    this.db.prepare("SELECT 1 AS ok").get();
    return { database: "ok", migrations: this.migrationVersion };
  }
}

function ensureColumn(db: DatabaseSync, table: string, column: string, definition: string): void {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((item) => item.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
}

/**
 * Sync metadata is kept as an additive compatibility layer. It is applied
 * after the original four local migrations so existing callers keep seeing
 * migration version 4 while older databases gain the sync contract safely.
 */
export function ensureLocalSyncSchema(database: LocalDatabase): void {
  ensureColumn(database.db, "users", "sync_revision", "INTEGER NOT NULL DEFAULT 0");
  ensureColumn(database.db, "achievements", "revision", "INTEGER NOT NULL DEFAULT 1");
  ensureColumn(database.db, "achievements", "updated_at", "TEXT");
  ensureColumn(database.db, "achievements", "deleted_at", "TEXT");
  database.db.exec(`
    UPDATE achievements SET updated_at = COALESCE(updated_at, created_at);
    UPDATE users SET sync_revision = MAX(
      sync_revision,
      COALESCE((SELECT MAX(revision) FROM achievements WHERE achievements.user_id = users.id), 0)
    );
    CREATE INDEX IF NOT EXISTS idx_local_achievements_sync
      ON achievements(user_id, revision, id);
    CREATE INDEX IF NOT EXISTS idx_local_achievements_active
      ON achievements(user_id, deleted_at, revision);
    CREATE TABLE IF NOT EXISTS local_sync_receipts (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      client_mutation_id TEXT NOT NULL,
      request_hash TEXT NOT NULL,
      result_json TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, client_mutation_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_sync_receipts_created
      ON local_sync_receipts(user_id, created_at);
  `);
}

export async function openLocalDatabase(databasePath: string): Promise<LocalDatabase> {
  let DatabaseSync: typeof import("node:sqlite").DatabaseSync;
  try {
    ({ DatabaseSync } = await import("node:sqlite"));
  } catch (error) {
    throw new LocalRuntimeError(
      "Local runtime requires Node.js 22.5+ with node:sqlite. Upgrade Node or run the hosted Worker; no SQLite dependency is installed.",
      { cause: error },
    );
  }

  if (databasePath !== ":memory:") await mkdir(dirname(databasePath), { recursive: true });

  const db = new DatabaseSync(databasePath, {
    enableForeignKeyConstraints: true,
    timeout: 5_000,
  });
  try {
    db.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;");
    db.exec(`
      CREATE TABLE IF NOT EXISTS local_schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        applied_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
    `);

    const current = (db.prepare("SELECT COALESCE(MAX(version), 0) AS version FROM local_schema_migrations").get() as { version: number }).version;
    let version = current;
    for (const migration of LOCAL_MIGRATIONS) {
      if (migration.version <= current) continue;
      db.exec("BEGIN IMMEDIATE");
      try {
        db.exec(migration.sql);
        db.prepare("INSERT INTO local_schema_migrations(version, name) VALUES (?, ?)").run(migration.version, migration.name);
        db.exec("COMMIT");
        version = migration.version;
      } catch (error) {
        db.exec("ROLLBACK");
        throw new LocalRuntimeError(`Local migration ${migration.version} (${migration.name}) failed`, { cause: error });
      }
    }
    const database = new LocalDatabaseImpl(db, version);
    ensureLocalSyncSchema(database);
    return database;
  } catch (error) {
    if (db.isOpen) db.close();
    if (error instanceof LocalRuntimeError) throw error;
    throw new LocalRuntimeError(`Unable to open local SQLite database at ${databasePath}`, { cause: error });
  }
}
