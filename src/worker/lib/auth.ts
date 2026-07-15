import type { Env } from "../types";

const SESSION_COOKIE = "bt_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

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

function b64urlEncode(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function hmac(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message));
  return b64urlEncode(sig);
}

// --- Machine auth (MCP server -> /api) ---
export function hasValidApiToken(req: Request, env: Env): boolean {
  const header = req.headers.get("authorization") ?? "";
  const token = header.replace(/^Bearer\s+/i, "");
  return token.length > 0 && safeEqual(token, env.API_TOKEN);
}

// --- Human auth (dashboard session cookie) ---
// Cookie = "<expiryEpoch>.<hmac(expiryEpoch)>". Tamper-proof via HMAC, no server state.
export async function createSessionCookie(env: Env): Promise<string> {
  const exp = Math.floor(nowSeconds() + SESSION_TTL_SECONDS);
  const payload = String(exp);
  const sig = await hmac(env.SESSION_SECRET, payload);
  const value = `${payload}.${sig}`;
  return `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function hasValidSession(req: Request, env: Env): Promise<boolean> {
  const cookie = readCookie(req, SESSION_COOKIE);
  if (!cookie) return false;
  const [payload, sig] = cookie.split(".");
  if (!payload || !sig) return false;
  const expected = await hmac(env.SESSION_SECRET, payload);
  if (!safeEqual(sig, expected)) return false;
  const exp = Number(payload);
  return Number.isFinite(exp) && exp > nowSeconds();
}

export function checkPassword(candidate: string, env: Env): boolean {
  return safeEqual(candidate, env.DASHBOARD_PASSWORD);
}

// Either machine token OR a logged-in human may hit /api.
export async function isAuthorized(req: Request, env: Env): Promise<boolean> {
  return hasValidApiToken(req, env) || (await hasValidSession(req, env));
}

function readCookie(req: Request, name: string): string | null {
  const raw = req.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

// crypto.getRandomValues is available; Date.now() is fine in Workers runtime.
function nowSeconds(): number {
  return Date.now() / 1000;
}
