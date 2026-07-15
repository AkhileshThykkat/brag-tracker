import type { Env } from "../types";
import { userIdForToken } from "./users";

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

function nowSeconds(): number {
  return Date.now() / 1000;
}

// --- Admin auth (user provisioning) ---
export function hasValidAdminToken(req: Request, env: Env): boolean {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  return token.length > 0 && safeEqual(token, env.ADMIN_TOKEN);
}

// --- Human session cookie: "<userId>.<expiry>.<hmac(userId.expiry)>" ---
// user_id is INSIDE the signed payload, so it can't be swapped for another user's.
export async function createSessionCookie(env: Env, userId: number): Promise<string> {
  const exp = Math.floor(nowSeconds() + SESSION_TTL_SECONDS);
  const payload = `${userId}.${exp}`;
  const sig = await hmac(env.SESSION_SECRET, payload);
  const value = `${payload}.${sig}`;
  return `${SESSION_COOKIE}=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${SESSION_TTL_SECONDS}`;
}

export function clearSessionCookie(): string {
  return `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export async function sessionUserId(req: Request, env: Env): Promise<number | null> {
  const cookie = readCookie(req, SESSION_COOKIE);
  if (!cookie) return null;
  const [userIdStr, expStr, sig] = cookie.split(".");
  if (!userIdStr || !expStr || !sig) return null;
  const expected = await hmac(env.SESSION_SECRET, `${userIdStr}.${expStr}`);
  if (!safeEqual(sig, expected)) return null;
  const exp = Number(expStr);
  const userId = Number(userIdStr);
  if (!Number.isFinite(exp) || exp <= nowSeconds() || !Number.isFinite(userId)) return null;
  return userId;
}

// Resolve the caller to a user id: bearer token (MCP) OR session cookie (dashboard).
export async function resolveUserId(req: Request, env: Env): Promise<number | null> {
  const bearer = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (bearer) {
    const byToken = await userIdForToken(env, bearer);
    if (byToken) return byToken;
  }
  return sessionUserId(req, env);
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
