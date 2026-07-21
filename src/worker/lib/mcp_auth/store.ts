import type { Env } from "../../types";
import { randomToken, sha256Hex } from "./crypto";

// D1 persistence for the MCP authorization server: registered clients, single-use
// authorization codes, and rotating refresh tokens. Codes and refresh tokens are stored
// as SHA-256 hashes so the raw secrets never sit at rest; the caller keeps the plaintext.

export interface OAuthClient {
  clientId: string;
  clientName: string;
  redirectUris: string[];
}

// --- Clients (DCR) ---

export async function createClient(
  env: Env,
  clientName: string,
  redirectUris: string[],
): Promise<OAuthClient> {
  const clientId = randomToken("mcpc_");
  await env.DB.prepare(
    "INSERT INTO oauth_clients (client_id, client_name, redirect_uris) VALUES (?, ?, ?)",
  )
    .bind(clientId, clientName, JSON.stringify(redirectUris))
    .run();
  return { clientId, clientName, redirectUris };
}

export async function getClient(env: Env, clientId: string): Promise<OAuthClient | null> {
  const row = await env.DB.prepare(
    "SELECT client_id, client_name, redirect_uris FROM oauth_clients WHERE client_id = ?",
  )
    .bind(clientId)
    .first<{ client_id: string; client_name: string; redirect_uris: string }>();
  if (!row) return null;
  return { clientId: row.client_id, clientName: row.client_name, redirectUris: JSON.parse(row.redirect_uris) };
}

// --- Authorization codes (single use) ---

export interface AuthCode {
  clientId: string;
  userId: number;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  resource: string;
}

export async function saveAuthCode(
  env: Env,
  code: string,
  data: AuthCode & { ttlSeconds: number },
): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + data.ttlSeconds;
  await env.DB.prepare(
    `INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, scope, resource, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      await sha256Hex(code),
      data.clientId,
      data.userId,
      data.redirectUri,
      data.codeChallenge,
      data.scope,
      data.resource,
      expiresAt,
    )
    .run();
}

// Atomically fetch-and-delete a code so it can never be redeemed twice (D1 DELETE ...
// RETURNING gives us the row back in the same statement). Returns null if unknown or
// already spent; the caller separately checks expiry.
export async function takeAuthCode(env: Env, code: string): Promise<(AuthCode & { expiresAt: number }) | null> {
  const row = await env.DB.prepare(
    `DELETE FROM oauth_codes WHERE code_hash = ?
     RETURNING client_id, user_id, redirect_uri, code_challenge, scope, resource, expires_at`,
  )
    .bind(await sha256Hex(code))
    .first<{
      client_id: string;
      user_id: number;
      redirect_uri: string;
      code_challenge: string;
      scope: string;
      resource: string;
      expires_at: number;
    }>();
  if (!row) return null;
  return {
    clientId: row.client_id,
    userId: row.user_id,
    redirectUri: row.redirect_uri,
    codeChallenge: row.code_challenge,
    scope: row.scope,
    resource: row.resource,
    expiresAt: row.expires_at,
  };
}

// --- Refresh tokens (rotated on use) ---

export async function saveRefreshToken(
  env: Env,
  token: string,
  data: { clientId: string; userId: number; scope: string; ttlSeconds: number },
): Promise<void> {
  const expiresAt = Math.floor(Date.now() / 1000) + data.ttlSeconds;
  await env.DB.prepare(
    `INSERT INTO oauth_refresh_tokens (token_hash, client_id, user_id, scope, expires_at)
     VALUES (?, ?, ?, ?, ?)`,
  )
    .bind(await sha256Hex(token), data.clientId, data.userId, data.scope, expiresAt)
    .run();
}

export async function takeRefreshToken(
  env: Env,
  token: string,
): Promise<{ clientId: string; userId: number; scope: string; expiresAt: number } | null> {
  const row = await env.DB.prepare(
    `DELETE FROM oauth_refresh_tokens WHERE token_hash = ?
     RETURNING client_id, user_id, scope, expires_at`,
  )
    .bind(await sha256Hex(token))
    .first<{ client_id: string; user_id: number; scope: string; expires_at: number }>();
  if (!row) return null;
  return { clientId: row.client_id, userId: row.user_id, scope: row.scope, expiresAt: row.expires_at };
}
