import type { Env, User } from "../types";
import { signupModeAllowsEmail } from "./runtime";

const PBKDF2_ITERATIONS = 100_000;

// --- crypto helpers (all WebCrypto, available in Workers) ---
function toHex(buf: ArrayBuffer | Uint8Array): string {
  const arr = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  crypto.getRandomValues(arr);
  return toHex(arr);
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return toHex(digest);
}

// API tokens are high-entropy random, so a fast SHA-256 hash is enough at rest.
export function generateApiToken(): string {
  return `bt_${randomHex(24)}`;
}
export const hashApiToken = sha256Hex;

// Passwords are low-entropy -> stretch with PBKDF2.
async function pbkdf2(password: string, saltHex: string): Promise<string> {
  const salt = Uint8Array.from(saltHex.match(/.{2}/g)!.map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: PBKDF2_ITERATIONS, hash: "SHA-256" },
    key,
    256,
  );
  return toHex(bits);
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  password_salt: string;
  blocked: number;
  created_at: string;
}

function toUser(row: UserRow): User {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    blocked: Boolean(row.blocked),
    created_at: row.created_at,
  };
}

// Provision a user (invite-only). Returns the plaintext token + temp password ONCE.
export async function createUser(
  env: Env,
  input: { name: string; email: string },
): Promise<{ user: User; apiToken: string; tempPassword: string }> {
  const apiToken = generateApiToken();
  const tokenHash = await hashApiToken(apiToken);
  const tempPassword = randomHex(9); // 18-char temp password, user can change later
  const salt = randomHex(16);
  const passwordHash = await pbkdf2(tempPassword, salt);

  const row = await env.DB.prepare(
    `INSERT INTO users (name, email, api_token_hash, password_hash, password_salt)
     VALUES (?, ?, ?, ?, ?)
     RETURNING id, name, email, password_hash, password_salt, blocked, created_at`,
  )
    .bind(input.name.trim(), input.email.trim().toLowerCase(), tokenHash, passwordHash, salt)
    .first<UserRow>();

  return { user: toUser(row!), apiToken, tempPassword };
}

// List all users (no secrets). Admin only.
export async function listUsers(env: Env): Promise<User[]> {
  const { results } = await env.DB.prepare(
    "SELECT id, name, email, blocked, created_at FROM users ORDER BY id",
  ).all<UserRow>();
  return (results ?? []).map(toUser);
}

// Admin: block or unblock a user. Returns true if the row existed.
export async function setBlocked(env: Env, userId: number, blocked: boolean): Promise<boolean> {
  const res = await env.DB.prepare("UPDATE users SET blocked = ? WHERE id = ?")
    .bind(blocked ? 1 : 0, userId)
    .run();
  return (res.meta.changes ?? 0) > 0;
}

// Is this user id currently blocked? Missing user counts as blocked (no tenant).
export async function isUserBlocked(env: Env, userId: number): Promise<boolean> {
  const row = await env.DB.prepare("SELECT blocked FROM users WHERE id = ?")
    .bind(userId)
    .first<{ blocked: number }>();
  return row ? Boolean(row.blocked) : true;
}

// Admin: remove a user and all their achievements. Returns true if a row was deleted.
// Batched so the achievements go first and the whole thing runs as one D1 transaction.
export async function deleteUser(env: Env, userId: number): Promise<boolean> {
  const [, userRes] = await env.DB.batch([
    env.DB.prepare("DELETE FROM achievements WHERE user_id = ?").bind(userId),
    env.DB.prepare("DELETE FROM users WHERE id = ?").bind(userId),
  ]);
  return (userRes.meta.changes ?? 0) > 0;
}

// Issue a fresh API token for an existing user, invalidating the old one.
// Returns the new plaintext token ONCE, or null if the user doesn't exist.
export async function rotateApiToken(env: Env, userId: number): Promise<{ apiToken: string } | null> {
  const apiToken = generateApiToken();
  const tokenHash = await hashApiToken(apiToken);
  const res = await env.DB.prepare("UPDATE users SET api_token_hash = ? WHERE id = ?")
    .bind(tokenHash, userId)
    .run();
  if (!res.meta.changes) return null;
  return { apiToken };
}

// Resolve a bearer token -> user id (or null). Used by the MCP/API path.
export async function userIdForToken(env: Env, token: string): Promise<number | null> {
  if (!token) return null;
  const hash = await hashApiToken(token);
  const row = await env.DB.prepare("SELECT id FROM users WHERE api_token_hash = ?")
    .bind(hash)
    .first<{ id: number }>();
  return row?.id ?? null;
}

// Get the tenant for a verified email, creating one on first sight (open signup).
// Returns the id and current blocked status. password_* keep their '' defaults; login
// is Google-only now.
export async function ensureUser(
  env: Env,
  email: string,
  name: string,
): Promise<{ id: number; blocked: boolean } | null> {
  const norm = email.trim().toLowerCase();
  const existing = await env.DB.prepare("SELECT id, blocked FROM users WHERE email = ?")
    .bind(norm)
    .first<{ id: number; blocked: number }>();
  if (existing) return { id: existing.id, blocked: Boolean(existing.blocked) };

  // Signup mode only controls creation. Existing users remain able to sign in so an
  // operator can tighten the policy without locking out already provisioned tenants.
  if (!signupModeAllowsEmail(env, norm)) return null;

  const apiToken = generateApiToken();
  const tokenHash = await hashApiToken(apiToken);
  const row = await env.DB.prepare(
    "INSERT INTO users (name, email, api_token_hash) VALUES (?, ?, ?) RETURNING id",
  )
    .bind(name.trim(), norm, tokenHash)
    .first<{ id: number }>();
  return { id: row!.id, blocked: false };
}

// Google OAuth checks this before minting a session, so rejected first-time signups do
// not receive a valid dashboard cookie. Existing users are always allowed to sign in.
export async function isGoogleSignupAllowed(env: Env, email: string): Promise<boolean> {
  const norm = email.trim().toLowerCase();
  const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ?")
    .bind(norm)
    .first<{ id: number }>();
  return Boolean(existing) || signupModeAllowsEmail(env, norm);
}
