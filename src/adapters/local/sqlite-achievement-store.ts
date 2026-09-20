import type { LocalDatabase } from "../../local/database.ts";
import type {
  Achievement,
  AchievementId,
  AchievementInput,
  AchievementListQuery,
  AchievementPage,
  AchievementPatch,
  UserId,
} from "../../core/types";
import type { AchievementStore } from "../../ports/achievements";
// @ts-expect-error TS5097: the Node native TypeScript loader resolves .ts specifiers at runtime.
import { validateAchievementInput } from "../../core/validation.ts";
// @ts-expect-error TS5097: the Node native TypeScript loader resolves .ts specifiers at runtime.
import { AdapterContractError, assertValid, cursorFor, inputToColumns, mapAchievementRow, numericId, pageLimit, readCursor, requiredUserId } from "../shared.ts";

type SqlValue = string | number | null;

/**
 * SQLite implementation of the shared AchievementStore seam.
 *
 * The adapter owns SQL details and exposes only core records. It assumes the
 * local runtime has run ensureLocalSyncSchema, which is true for openLocalDatabase.
 */
export class SqliteAchievementStore implements AchievementStore {
  private readonly database: LocalDatabase;

  constructor(database: LocalDatabase) {
    this.database = database;
  }

  async get(userId: UserId, achievementId: AchievementId): Promise<Achievement | null> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    const row = this.database.get<Record<string, unknown>>(
      "SELECT * FROM achievements WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
      owner,
      id,
    );
    return row ? mapAchievementRow(row, userId) : null;
  }

  async list(userId: UserId, query: AchievementListQuery = {}): Promise<AchievementPage> {
    const owner = this.owner(userId);
    const limit = pageLimit(query.limit);
    const cursor = readCursor(query.cursor);
    const clauses = ["user_id = ?", "deleted_at IS NULL"];
    const params: SqlValue[] = [owner];
    this.addFilters(clauses, params, query);
    if (cursor) {
      clauses.push("(sort_order > ? OR (sort_order = ? AND (occurred_on < ? OR (occurred_on = ? AND id < ?))))");
      params.push(cursor.sortOrder, cursor.sortOrder, cursor.occurredOn, cursor.occurredOn, cursor.id);
    }
    const rows = this.database.all<Record<string, unknown>>(
      `SELECT * FROM achievements WHERE ${clauses.join(" AND ")}
       ORDER BY sort_order ASC, occurred_on DESC, id DESC LIMIT ?`,
      ...params,
      limit + 1,
    );
    const items = rows.slice(0, limit).map((row) => mapAchievementRow(row, userId));
    const hasMore = rows.length > limit;
    return { items, nextCursor: hasMore && items.length ? cursorFor(items[items.length - 1]) : null, hasMore };
  }

  async create(userId: UserId, input: AchievementInput): Promise<Achievement> {
    const owner = this.owner(userId);
    const valid = assertValid(validateAchievementInput(input));
    const columns = inputToColumns(valid);
    const now = new Date().toISOString();
    const occurredOn = String(columns.occurred_on ?? now.slice(0, 10));
    const result = this.database.transaction(() => {
      const revision = this.nextRevision(owner);
      const inserted = this.database.run(
        `INSERT INTO achievements
          (user_id, title, summary, what_i_did, impact, skills, complexity, project, links, status, occurred_on, kind, revision, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'work', ?, ?)`,
        owner,
        columns.title as string,
        columns.summary as string,
        (columns.what_i_did ?? "") as SqlValue,
        (columns.impact ?? "") as SqlValue,
        (columns.skills ?? "[]") as SqlValue,
        (columns.complexity ?? "") as SqlValue,
        (columns.project ?? "") as SqlValue,
        (columns.links ?? "[]") as SqlValue,
        (columns.status ?? "shipped") as SqlValue,
        occurredOn,
        revision,
        now,
      );
      const id = Number(inserted.lastInsertRowid);
      const row = this.database.get<Record<string, unknown>>(
        "SELECT * FROM achievements WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
        owner,
        id,
      );
      if (!row) throw new AdapterContractError("write_failed", "created achievement could not be read back");
      return mapAchievementRow(row, userId);
    });
    return result;
  }

  async update(
    userId: UserId,
    achievementId: AchievementId,
    patch: AchievementPatch,
    options: { expectedVersion?: number } = {},
  ): Promise<Achievement | null> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    const valid = assertValid(validateAchievementInput(patch, { partial: true }));
    const columns = inputToColumns(valid);
    if (Object.keys(columns).length === 0) return this.get(userId, achievementId);
    return this.database.transaction(() => {
      const revision = this.nextRevision(owner);
      const now = new Date().toISOString();
      const sets = Object.keys(columns).map((column) => `${column} = ?`);
      const values: SqlValue[] = Object.values(columns).map((value) => value as SqlValue);
      sets.push("revision = ?", "updated_at = ?");
      values.push(revision, now);
      const predicates = ["id = ?", "user_id = ?", "deleted_at IS NULL"];
      values.push(id, owner);
      if (options.expectedVersion !== undefined) {
        predicates.push("revision = ?");
        values.push(options.expectedVersion);
      }
      const result = this.database.run(`UPDATE achievements SET ${sets.join(", ")} WHERE ${predicates.join(" AND ")}`, ...values);
      if (result.changes === 0) return null;
      const row = this.database.get<Record<string, unknown>>(
        "SELECT * FROM achievements WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
        owner,
        id,
      );
      return row ? mapAchievementRow(row, userId) : null;
    });
  }

  async delete(userId: UserId, achievementId: AchievementId, options: { expectedVersion?: number } = {}): Promise<boolean> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    return this.database.transaction(() => {
      const revision = this.nextRevision(owner);
      const now = new Date().toISOString();
      const params: SqlValue[] = [now, revision, now, id, owner];
      let versionClause = "";
      if (options.expectedVersion !== undefined) {
        versionClause = " AND revision = ?";
        params.push(options.expectedVersion);
      }
      return this.database.run(
        `UPDATE achievements SET deleted_at = ?, revision = ?, updated_at = ?
         WHERE id = ? AND user_id = ? AND deleted_at IS NULL${versionClause}`,
        ...params,
      ).changes > 0;
    });
  }

  async reorder(userId: UserId, orderedAchievementIds: readonly AchievementId[]): Promise<void> {
    const owner = this.owner(userId);
    const ids = orderedAchievementIds.map((id) => numericId(id, "achievementId"));
    if (new Set(ids).size !== ids.length) throw new AdapterContractError("duplicate_id", "orderedAchievementIds must not contain duplicates");
    if (ids.length === 0) return;
    const placeholders = ids.map(() => "?").join(",");
    const rows = this.database.all<{ id: number }>(
      `SELECT id FROM achievements WHERE user_id = ? AND deleted_at IS NULL AND id IN (${placeholders})`,
      owner,
      ...ids,
    );
    if (rows.length !== ids.length) throw new AdapterContractError("ownership_mismatch", "every reordered achievement must belong to userId");
    this.database.transaction(() => {
      ids.forEach((id, index) => {
        const revision = this.nextRevision(owner);
        this.database.run(
          "UPDATE achievements SET sort_order = ?, revision = ?, updated_at = ? WHERE user_id = ? AND id = ? AND deleted_at IS NULL",
          index + 1,
          revision,
          new Date().toISOString(),
          owner,
          id,
        );
      });
    });
  }

  private owner(userId: UserId): number {
    requiredUserId(userId);
    return numericId(userId, "userId");
  }

  private nextRevision(userId: number): number {
    const result = this.database.run("UPDATE users SET sync_revision = sync_revision + 1 WHERE id = ? AND blocked = 0", userId);
    if (result.changes !== 1) throw new AdapterContractError("unknown_user", "userId does not identify an active local user");
    const row = this.database.get<{ sync_revision: number }>("SELECT sync_revision FROM users WHERE id = ?", userId);
    if (!row) throw new AdapterContractError("unknown_user", "userId does not identify a local user");
    return row.sync_revision;
  }

  private addFilters(clauses: string[], params: SqlValue[], query: AchievementListQuery): void {
    if (query.kind === "non-work") clauses.push("kind != 'work'");
    else {
      clauses.push("kind = ?");
      params.push(query.kind ?? "work");
    }
    if (query.project !== undefined) {
      clauses.push("project = ?");
      params.push(query.project);
    }
    if (query.status !== undefined) {
      clauses.push("status = ?");
      params.push(query.status);
    }
    if (query.skill !== undefined) {
      clauses.push("skills LIKE ?");
      params.push(`%"${query.skill}"%`);
    }
  }
}

export function createSqliteAchievementStore(database: LocalDatabase): SqliteAchievementStore {
  return new SqliteAchievementStore(database);
}
