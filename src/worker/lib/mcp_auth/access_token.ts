import { SignJWT, jwtVerify } from "jose";
import type { Env } from "../../types";
import { siteOrigin } from "../runtime";

// MCP access token: a short-lived JWT signed HS256 with the same JWT_SECRET as the
// dashboard session. Stateless, so the hot /mcp path validates it with no D1 read.
//
// It is deliberately NOT interchangeable with the dashboard session cookie even though
// both use JWT_SECRET: this token carries `aud` (the MCP resource, RFC 8707) and
// `token_type: "mcp_access"`, and the session verifier requires {email, name} which this
// token lacks. Cross-use fails on both sides.

const ACCESS_TTL_SECONDS = 60 * 60; // 1 hour
export const ACCESS_TTL = ACCESS_TTL_SECONDS;

function key(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

function origin(env: Env): string {
  return siteOrigin(env);
}

// The canonical resource identifier this token is bound to (and the value advertised in
// protected-resource metadata). Trailing slash stripped so it matches exactly.
export function mcpResource(env: Env): string {
  return `${origin(env)}/mcp`;
}

export async function mintAccessToken(
  env: Env,
  userId: number,
  clientId: string,
  scope: string,
): Promise<string> {
  return await new SignJWT({ token_type: "mcp_access", client_id: clientId, scope })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuer(origin(env))
    .setAudience(mcpResource(env))
    .setIssuedAt()
    .setExpirationTime(`${ACCESS_TTL_SECONDS}s`)
    .sign(key(env.JWT_SECRET));
}

// Verify an MCP access token -> user id, or null if it isn't a valid, unexpired,
// correctly-audienced MCP token. jwtVerify enforces signature + exp + aud + iss.
export async function verifyAccessToken(env: Env, token: string): Promise<number | null> {
  try {
    const { payload } = await jwtVerify(token, key(env.JWT_SECRET), {
      issuer: origin(env),
      audience: mcpResource(env),
    });
    if (payload.token_type !== "mcp_access") return null;
    const sub = Number(payload.sub);
    return Number.isInteger(sub) && sub > 0 ? sub : null;
  } catch {
    return null;
  }
}
