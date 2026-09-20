import type { Env } from "../types";
import { getSession } from "./session";
import { ensureUser, isUserBlocked, userIdForToken } from "./users";
import { verifyAccessToken } from "./mcp_auth/access_token";

// Two front doors:
//   - MCP / API clients authenticate with a personal bearer token (per-user).
//   - The dashboard authenticates with Google via Cloudflare Access; the Worker verifies
//     the Access JWT and maps the email to a tenant. See lib/access.ts.
// Admin is the single Google email in env.ADMIN_EMAIL (or the ADMIN_TOKEN bearer, kept
// for scripted provisioning).

export interface Identity {
  userId: number;
  email: string | null; // present for Access (Google) callers, null for bearer callers
  isAdmin: boolean;
  blocked: boolean; // admin removed/banned this user; deny everything but a notice
}

// Timing-safe string compare. Avoids leaking secret length/prefix via early-exit.
function safeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const ab = enc.encode(a);
  const bb = enc.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) diff |= ab[i] ^ bb[i];
  return diff === 0;
}

function bearer(req: Request): string {
  return (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
}

// Local-dev only stand-in identity. Deliberately ignored the moment real Google OAuth is
// configured (GOOGLE_CLIENT_ID set), so a stray DEV_EMAIL secret can't grant prod access.
function devEmail(env: Env): string | null {
  if (env.GOOGLE_CLIENT_ID || !env.DEV_EMAIL) return null;
  return env.DEV_EMAIL.trim().toLowerCase();
}

// --- Admin token (scripted provisioning path) ---
export function hasValidAdminToken(req: Request, env: Env): boolean {
  const token = bearer(req);
  return token.length > 0 && safeEqual(token, env.ADMIN_TOKEN);
}

// Resolve the caller to an identity, or null if unauthenticated.
export async function identify(req: Request, env: Env): Promise<Identity | null> {
  // 1. Bearer token (MCP client / API). Not the admin token.
  const token = bearer(req);
  if (token && !safeEqual(token, env.ADMIN_TOKEN)) {
    // 1a. MCP OAuth access token (a JWT we minted, aud-bound to /mcp). A JWT has three
    // dot-separated parts, so we only attempt verification for that shape.
    if (token.split(".").length === 3) {
      const mcpUser = await verifyAccessToken(env, token);
      if (mcpUser) return { userId: mcpUser, email: null, isAdmin: false, blocked: await isUserBlocked(env, mcpUser) };
    }
    // 1b. Personal static bearer token (dashboard-issued; Claude Code CLI, curl, stdio).
    const id = await userIdForToken(env, token);
    if (id) return { userId: id, email: null, isAdmin: false, blocked: await isUserBlocked(env, id) };
  }

  // 2. Dashboard session (Google OAuth): verified email -> tenant.
  // Open signup: anyone who passes Google login gets a tenant auto-created on first
  // visit. Admin (ADMIN_EMAIL) is the only privileged identity and can delete users.
  const session = await getSession(req, env.JWT_SECRET);
  const email = (session?.email?.toLowerCase() ?? null) ?? devEmail(env);
  if (email) {
    const isAdmin = email === (env.ADMIN_EMAIL ?? "").trim().toLowerCase();
    const name = isAdmin ? "Admin" : email.split("@")[0];
    const user = await ensureUser(env, email, name);
    if (!user) return null;
    const { id, blocked } = user;
    // The admin can never be blocked out of their own app.
    return { userId: id, email, isAdmin, blocked: isAdmin ? false : blocked };
  }

  return null;
}

// Human (browser) identity only: the Google session, or the local DEV_EMAIL stand-in.
// Deliberately ignores bearer tokens — used by the OAuth consent screen, where the actor
// must be a logged-in person, not a machine token. Returns null if not logged in.
export async function browserIdentity(req: Request, env: Env): Promise<{ email: string; name: string } | null> {
  const session = await getSession(req, env.JWT_SECRET);
  if (session?.email) return { email: session.email.toLowerCase(), name: session.name };
  const dev = devEmail(env);
  return dev ? { email: dev, name: dev.split("@")[0] } : null;
}

// For /mcp and /api: resolve to an active user id, or null (unauthenticated or blocked).
export async function resolveUserId(req: Request, env: Env): Promise<number | null> {
  const id = await identify(req, env);
  return id && id.userId > 0 && !id.blocked ? id.userId : null;
}
