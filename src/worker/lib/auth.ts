import type { Env } from "../types";
import { accessEmail } from "./access";
import { ensureUser, userIdForToken } from "./users";

// Two front doors:
//   - MCP / API clients authenticate with a personal bearer token (per-user).
//   - The dashboard authenticates with Google via Cloudflare Access; the Worker verifies
//     the Access JWT and maps the email to a tenant. See lib/access.ts.
// Admin is the single Google email in env.ADMIN_EMAIL (or the ADMIN_TOKEN bearer, kept
// for scripted provisioning).

export interface Identity {
  userId: number; // 0 = authenticated via Google but NOT provisioned yet
  email: string | null; // present for Access (Google) callers, null for bearer callers
  isAdmin: boolean;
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

// --- Admin token (scripted provisioning path) ---
export function hasValidAdminToken(req: Request, env: Env): boolean {
  const token = bearer(req);
  return token.length > 0 && safeEqual(token, env.ADMIN_TOKEN);
}

// Resolve the caller to an identity, or null if unauthenticated.
export async function identify(req: Request, env: Env): Promise<Identity | null> {
  // 1. Personal bearer token (MCP client / API). Not the admin token.
  const token = bearer(req);
  if (token && !safeEqual(token, env.ADMIN_TOKEN)) {
    const id = await userIdForToken(env, token);
    if (id) return { userId: id, email: null, isAdmin: false };
  }

  // 2. Cloudflare Access (Google) — verified email -> tenant.
  // Open signup: anyone who passes Google login gets a tenant auto-created on first
  // visit. Admin (ADMIN_EMAIL) is the only privileged identity and can delete users.
  const email = await accessEmail(req, env);
  if (email) {
    const isAdmin = email === env.ADMIN_EMAIL.trim().toLowerCase();
    const name = isAdmin ? "Admin" : email.split("@")[0];
    const userId = await ensureUser(env, email, name);
    return { userId, email, isAdmin };
  }

  return null;
}

// For /mcp and /api: resolve to a provisioned user id, or null.
export async function resolveUserId(req: Request, env: Env): Promise<number | null> {
  const id = await identify(req, env);
  return id && id.userId > 0 ? id.userId : null;
}
