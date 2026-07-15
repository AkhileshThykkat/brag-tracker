-- Multi-tenant: each user owns their achievements. Invite-only (no self-signup).
CREATE TABLE IF NOT EXISTS users (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  name           TEXT    NOT NULL,
  email          TEXT    NOT NULL UNIQUE,
  api_token_hash TEXT    NOT NULL UNIQUE,     -- SHA-256 hex of the user's MCP bearer token
  password_hash  TEXT    NOT NULL DEFAULT '', -- PBKDF2 hex (dashboard login)
  password_salt  TEXT    NOT NULL DEFAULT '', -- hex salt for the PBKDF2 above
  created_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_users_token ON users(api_token_hash);

-- Owner column. DEFAULT 0 is a non-existent user id, so any legacy/orphan row
-- (there are none in prod) is invisible to every real user. App always sets it.
-- No inline REFERENCES: SQLite forbids adding a FK column with a non-NULL default,
-- and D1 doesn't enforce FKs anyway. Ownership is enforced in the query layer.
ALTER TABLE achievements ADD COLUMN user_id INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_achievements_user ON achievements(user_id, occurred_on DESC);
