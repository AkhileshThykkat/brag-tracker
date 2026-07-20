import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Env } from "../types";

// --- Cloudflare Access JWT verification ---
// CF Access sits in front of the dashboard paths and, after Google login, injects a
// signed JWT on every request. We verify it IN the Worker (not just trust the edge):
// jwtVerify checks the RS256 signature against Access's JWKS and enforces iss/aud/exp,
// so a request without a valid Access token can't reach a tenant even if edge ordering
// ever slipped. Docs: header is Cf-Access-Jwt-Assertion; certs live at
// https://<team>.cloudflareaccess.com/cdn-cgi/access/certs; email is in the `email` claim.

const ACCESS_HEADER = "Cf-Access-Jwt-Assertion";
const ACCESS_COOKIE = "CF_Authorization"; // fallback; header is preferred

// jose caches the fetched keys internally; we memoise the remote-set per team domain so
// we don't rebuild it on every request within an isolate.
let jwks: ReturnType<typeof createRemoteJWKSet> | null = null;
let jwksForTeam: string | null = null;

function jwksFor(teamDomain: string): ReturnType<typeof createRemoteJWKSet> {
  if (!jwks || jwksForTeam !== teamDomain) {
    jwks = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
    jwksForTeam = teamDomain;
  }
  return jwks;
}

function readAccessToken(req: Request): string | null {
  const header = req.headers.get(ACCESS_HEADER);
  if (header) return header;
  const cookie = req.headers.get("cookie");
  if (!cookie) return null;
  for (const part of cookie.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === ACCESS_COOKIE) return v.join("=");
  }
  return null;
}

// Verified, lowercased email from the Access JWT, or null if absent/invalid.
export async function accessEmail(req: Request, env: Env): Promise<string | null> {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return null;
  const token = readAccessToken(req);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwksFor(env.ACCESS_TEAM_DOMAIN), {
      issuer: `https://${env.ACCESS_TEAM_DOMAIN}`,
      audience: env.ACCESS_AUD,
    });
    return typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  } catch {
    return null; // bad signature / expired / wrong aud — treat as unauthenticated
  }
}
