import type { Timestamp, User, UserId } from "../core/types";

export interface Identity {
  userId: UserId;
  user: User;
  method: "session" | "bearer" | "oauth";
}

export interface Session {
  id: string;
  userId: UserId;
  expiresAt: Timestamp;
}

export interface PasswordCredentials {
  email: string;
  password: string;
}

/** Authentication seam. Tokens and passwords never appear in domain records or exports. */
export interface IdentityPort {
  authenticateBearer(token: string): Promise<Identity | null>;
  authenticatePassword(credentials: PasswordCredentials): Promise<Identity | null>;
  createSession(userId: UserId, ttlSeconds: number): Promise<Session>;
  resolveSession(sessionId: string): Promise<Identity | null>;
  revokeSession(userId: UserId, sessionId: string): Promise<void>;
}
