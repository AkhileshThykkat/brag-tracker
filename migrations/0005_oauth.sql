-- MCP authorization server (OAuth 2.1: RFC 8414 metadata, RFC 7591 dynamic client
-- registration, RFC 9728 protected-resource metadata, PKCE S256 mandatory).
-- Additive only: three NEW tables, no ALTER on users/achievements, so this is safe to
-- apply to the live D1 without touching existing data.

-- Clients registered via DCR. Public clients (PKCE, no secret), so we only keep the
-- allowed redirect URIs to validate against at /authorize and /token.
CREATE TABLE IF NOT EXISTS oauth_clients (
  client_id     TEXT    PRIMARY KEY,             -- issued by us at registration
  client_name   TEXT    NOT NULL DEFAULT '',
  redirect_uris TEXT    NOT NULL,                -- JSON array of exact allowed redirect URIs
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Authorization codes: single-use, short-lived (~60s). Bound to the client, the resolved
-- user, the exact redirect_uri, and the PKCE challenge. Stored hashed so a DB leak can't
-- replay a live code. Deleted on redemption.
CREATE TABLE IF NOT EXISTS oauth_codes (
  code_hash      TEXT    PRIMARY KEY,            -- SHA-256 of the opaque code
  client_id      TEXT    NOT NULL,
  user_id        INTEGER NOT NULL,
  redirect_uri   TEXT    NOT NULL,
  code_challenge TEXT    NOT NULL,               -- PKCE S256 challenge from /authorize
  scope          TEXT    NOT NULL DEFAULT '',
  resource       TEXT    NOT NULL DEFAULT '',    -- RFC 8707: the MCP resource this is for
  expires_at     INTEGER NOT NULL                -- unix seconds
);

-- Refresh tokens: long-lived, opaque, hashed at rest, rotated on use.
CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (
  token_hash TEXT    PRIMARY KEY,                -- SHA-256 of the opaque refresh token
  client_id  TEXT    NOT NULL,
  user_id    INTEGER NOT NULL,
  scope      TEXT    NOT NULL DEFAULT '',
  expires_at INTEGER NOT NULL,                   -- unix seconds
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_oauth_codes_expires   ON oauth_codes(expires_at);
CREATE INDEX IF NOT EXISTS idx_oauth_refresh_user    ON oauth_refresh_tokens(user_id);
