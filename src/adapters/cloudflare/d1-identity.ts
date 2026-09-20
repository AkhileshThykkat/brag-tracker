import type { D1Database } from "@cloudflare/workers-types";
import type { Identity, IdentityPort, PasswordCredentials, Session } from "../../ports/identity";
import type { User, UserId } from "../../core/types";
// @ts-expect-error TS5097: the Worker bundler resolves .ts specifiers at runtime.
import { AdapterContractError, numericId, requiredUserId } from "../shared.ts";

interface UserRow {
  id: number;
  name: string;
  email: string;
  blocked: number;
  created_at: string;
}

export interface CloudflareIdentityHooks {
  /** Resolve the repository's existing signed Google session token. */
  resolveSession?: (sessionId: string) => Promise<{ email: string; name: string } | null>;
  createSession?: (userId: UserId, ttlSeconds: number) => Promise<Session>;
  revokeSession?: (userId: UserId, sessionId: string) => Promise<void>;
}

function toUser(row: UserRow): User {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    blocked: Boolean(row.blocked),
    createdAt: row.created_at,
    updatedAt: row.created_at,
  };
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Hosted identity adapter. Bearer authentication is fully D1-backed; browser
 * sessions stay behind hooks because the current Worker uses signed Google JWTs.
 */
export class D1Identity implements IdentityPort {
  private readonly database: D1Database;
  private readonly hooks: CloudflareIdentityHooks;

  constructor(database: D1Database, hooks: CloudflareIdentityHooks = {}) {
    this.database = database;
    this.hooks = hooks;
  }

  async authenticateBearer(token: string): Promise<Identity | null> {
    if (!token.trim()) return null;
    const row = await this.database
      .prepare("SELECT id, name, email, blocked, created_at FROM users WHERE api_token_hash = ? AND blocked = 0")
      .bind(await sha256Hex(token))
      .first<UserRow>();
    return row ? { userId: String(row.id), user: toUser(row), method: "bearer" } : null;
  }

  async authenticatePassword(_credentials: PasswordCredentials): Promise<Identity | null> {
    // The hosted product intentionally uses Google OAuth for browser identity.
    return null;
  }

  async createSession(userId: UserId, ttlSeconds: number): Promise<Session> {
    if (!this.hooks.createSession) throw new AdapterContractError("unsupported", "hosted sessions require the existing Worker session hook");
    requiredUserId(userId);
    return this.hooks.createSession(userId, ttlSeconds);
  }

  async resolveSession(sessionId: string): Promise<Identity | null> {
    if (!this.hooks.resolveSession || !sessionId.trim()) return null;
    const claims = await this.hooks.resolveSession(sessionId);
    if (!claims) return null;
    const row = await this.database
      .prepare("SELECT id, name, email, blocked, created_at FROM users WHERE email = ?")
      .bind(claims.email.trim().toLowerCase())
      .first<UserRow>();
    if (!row || row.blocked) return null;
    return { userId: String(row.id), user: toUser({ ...row, name: claims.name || row.name }), method: "oauth" };
  }

  async revokeSession(userId: UserId, sessionId: string): Promise<void> {
    requiredUserId(userId);
    if (this.hooks.revokeSession) await this.hooks.revokeSession(userId, sessionId);
    // The current hosted JWT is stateless; absent a hook there is no database
    // row to revoke. Keeping this explicit prevents accidental fake revocation.
  }

  static userId(value: UserId): number {
    return numericId(value, "userId");
  }
}

export function createD1Identity(database: D1Database, hooks?: CloudflareIdentityHooks): D1Identity {
  return new D1Identity(database, hooks);
}
