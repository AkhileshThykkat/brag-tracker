import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { Identity, IdentityPort, PasswordCredentials, Session } from "../../ports/identity";
import type { User, UserId } from "../../core/types";
import type { LocalDatabase } from "../../local/database.ts";
// @ts-expect-error TS5097: the Node native TypeScript loader resolves .ts specifiers at runtime.
import { AdapterContractError, numericId, requiredUserId } from "../shared.ts";

interface UserRow {
  id: number;
  name: string;
  email: string;
  blocked: number;
  created_at: string;
  password_hash?: string;
}

function hash(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function user(row: UserRow): User {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    blocked: Boolean(row.blocked),
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

function passwordMatches(password: string, encoded: string): boolean {
  const [algorithm, saltValue, digestValue] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltValue || !digestValue) return false;
  try {
    const expected = Buffer.from(digestValue, "base64url");
    const actual = scryptSync(password, Buffer.from(saltValue, "base64url"), expected.length, {
      N: 16_384,
      r: 8,
      p: 1,
      maxmem: 32 * 1024 * 1024,
    });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

/** IdentityPort adapter for the local SQLite runtime. Secrets are only hashed in SQLite. */
export class SqliteIdentity implements IdentityPort {
  private readonly database: LocalDatabase;
  private readonly now: () => number;

  constructor(database: LocalDatabase, now: () => number = () => Math.floor(Date.now() / 1000)) {
    this.database = database;
    this.now = now;
  }

  async authenticateBearer(token: string): Promise<Identity | null> {
    if (!token.trim()) return null;
    const row = this.database.get<UserRow>(
      "SELECT id, name, email, blocked, created_at FROM users WHERE api_token_hash = ? AND blocked = 0",
      hash(token),
    );
    return row ? { userId: String(row.id), user: user(row), method: "bearer" } : null;
  }

  async authenticatePassword(credentials: PasswordCredentials): Promise<Identity | null> {
    const row = this.database.get<UserRow>(
      "SELECT id, name, email, blocked, created_at, password_hash FROM users WHERE email = ?",
      credentials.email.trim().toLowerCase(),
    );
    if (!row || row.blocked || !row.password_hash || !passwordMatches(credentials.password, row.password_hash)) return null;
    return { userId: String(row.id), user: user(row), method: "session" };
  }

  async createSession(userId: UserId, ttlSeconds: number): Promise<Session> {
    const id = this.owner(userId);
    if (!Number.isInteger(ttlSeconds) || ttlSeconds <= 0) throw new AdapterContractError("invalid_ttl", "session TTL must be positive");
    const row = this.database.get<UserRow>("SELECT id, name, email, blocked, created_at FROM users WHERE id = ?", id);
    if (!row || row.blocked) throw new AdapterContractError("unknown_user", "userId does not identify an active local user");
    const sessionId = `ls_${randomBytes(24).toString("hex")}`;
    const expiresAt = this.now() + ttlSeconds;
    this.database.run(
      "INSERT INTO local_sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
      hash(sessionId),
      id,
      expiresAt,
    );
    return { id: sessionId, userId, expiresAt: new Date(expiresAt * 1000).toISOString() };
  }

  async resolveSession(sessionId: string): Promise<Identity | null> {
    if (!sessionId.trim()) return null;
    const row = this.database.get<UserRow>(
      `SELECT users.id, users.name, users.email, users.blocked, users.created_at
       FROM local_sessions JOIN users ON users.id = local_sessions.user_id
       WHERE local_sessions.token_hash = ? AND local_sessions.expires_at > ? AND users.blocked = 0`,
      hash(sessionId),
      this.now(),
    );
    return row ? { userId: String(row.id), user: user(row), method: "session" } : null;
  }

  async revokeSession(userId: UserId, sessionId: string): Promise<void> {
    const id = this.owner(userId);
    this.database.run("DELETE FROM local_sessions WHERE token_hash = ? AND user_id = ?", hash(sessionId), id);
  }

  private owner(userId: UserId): number {
    requiredUserId(userId);
    return numericId(userId, "userId");
  }
}

export function createSqliteIdentity(database: LocalDatabase, now?: () => number): SqliteIdentity {
  return new SqliteIdentity(database, now);
}
