import type { Env } from "../../types";
import { CORS, json } from "../http";
import { readJsonBody } from "../limits";
import { isUserBlocked } from "../users";
import { ACCESS_TTL, mintAccessToken } from "./access_token";
import { sha256Base64Url, randomToken } from "./crypto";
import { saveRefreshToken, takeAuthCode, takeRefreshToken } from "./store";

// OAuth 2.1 token endpoint. Public clients only (PKCE, no client secret), so there is no
// client authentication here — the code_verifier proves the caller is the same client
// that started the flow. Supports the authorization_code and refresh_token grants.

const REFRESH_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

// No-store per RFC 6749 §5.1 — tokens must never be cached.
const TOKEN_HEADERS = { ...CORS, "cache-control": "no-store" };

function oauthError(error: string, description: string, status = 400): Response {
  return json({ error, error_description: description }, status, TOKEN_HEADERS);
}

function now(): number {
  return Math.floor(Date.now() / 1000);
}

// Accept both form-encoded (the OAuth default) and JSON bodies — clients differ.
async function readParams(req: Request): Promise<URLSearchParams> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const parsed = await readJsonBody<Record<string, unknown>>(req);
    const body = parsed.ok ? parsed.value : {};
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(body)) if (v != null) p.set(k, String(v));
    return p;
  }
  const form = await req.formData().catch(() => new FormData());
  const p = new URLSearchParams();
  for (const [k, v] of form) p.set(k, String(v));
  return p;
}

export async function handleToken(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return oauthError("invalid_request", "POST required", 405);
  const p = await readParams(req);
  const grant = p.get("grant_type");

  if (grant === "authorization_code") return authCodeGrant(env, p);
  if (grant === "refresh_token") return refreshGrant(env, p);
  return oauthError("unsupported_grant_type", `grant_type '${grant}' is not supported`);
}

async function authCodeGrant(env: Env, p: URLSearchParams): Promise<Response> {
  const code = p.get("code") ?? "";
  const redirectUri = p.get("redirect_uri") ?? "";
  const clientId = p.get("client_id") ?? "";
  const verifier = p.get("code_verifier") ?? "";
  if (!code || !verifier) return oauthError("invalid_request", "code and code_verifier are required");

  // Single-use: takeAuthCode deletes as it reads, so a replayed code finds nothing.
  const row = await takeAuthCode(env, code);
  if (!row) return oauthError("invalid_grant", "authorization code is invalid or already used");
  if (row.expiresAt < now()) return oauthError("invalid_grant", "authorization code has expired");
  if (row.clientId !== clientId) return oauthError("invalid_grant", "client_id mismatch");
  if (row.redirectUri !== redirectUri) return oauthError("invalid_grant", "redirect_uri mismatch");

  // PKCE: the verifier must hash (S256) to the challenge captured at /authorize.
  if ((await sha256Base64Url(verifier)) !== row.codeChallenge) {
    return oauthError("invalid_grant", "PKCE verification failed");
  }
  if (await isUserBlocked(env, row.userId)) return oauthError("invalid_grant", "account is blocked");

  return issueTokens(env, row.clientId, row.userId, row.scope);
}

async function refreshGrant(env: Env, p: URLSearchParams): Promise<Response> {
  const token = p.get("refresh_token") ?? "";
  const clientId = p.get("client_id") ?? "";
  if (!token) return oauthError("invalid_request", "refresh_token is required");

  // Rotation: consume the old refresh token, issue a fresh pair.
  const row = await takeRefreshToken(env, token);
  if (!row) return oauthError("invalid_grant", "refresh token is invalid or already used");
  if (row.expiresAt < now()) return oauthError("invalid_grant", "refresh token has expired");
  if (row.clientId !== clientId) return oauthError("invalid_grant", "client_id mismatch");
  if (await isUserBlocked(env, row.userId)) return oauthError("invalid_grant", "account is blocked");

  return issueTokens(env, row.clientId, row.userId, row.scope);
}

async function issueTokens(env: Env, clientId: string, userId: number, scope: string): Promise<Response> {
  const accessToken = await mintAccessToken(env, userId, clientId, scope);
  const refreshToken = randomToken("mcpr_");
  await saveRefreshToken(env, refreshToken, { clientId, userId, scope, ttlSeconds: REFRESH_TTL_SECONDS });
  return json(
    {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: ACCESS_TTL,
      refresh_token: refreshToken,
      scope,
    },
    200,
    TOKEN_HEADERS,
  );
}
