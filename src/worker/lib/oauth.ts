import { Google, generateState, generateCodeVerifier, decodeIdToken } from "arctic";
import type { Env } from "../types";
import { createSessionToken, readCookie, sessionCookie } from "./session";

// In-worker Google OAuth (authorization-code + PKCE), mirroring PersonalBlog-CMS. No
// Cloudflare Access / Zero Trust involved: this Worker runs the whole flow and mints its
// own session cookie. The Google client is shared with the blog; only the redirect URI
// (${SITE_URL}/auth/callback) differs.

const STATE_COOKIE = "bt_oauth_state";
const VERIFIER_COOKIE = "bt_oauth_verifier";

interface GoogleIdClaims {
  sub: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

function google(env: Env): Google {
  return new Google(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, `${env.SITE_URL}/auth/callback`);
}

function cookie(name: string, value: string, maxAge: number, secure: boolean): string {
  const f = [`${name}=${value}`, "HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${maxAge}`];
  if (secure) f.push("Secure");
  return f.join("; ");
}

// Kick off login: stash state + PKCE verifier in short-lived cookies, redirect to Google.
export function startGoogleLogin(env: Env): Response {
  const secure = env.SITE_URL.startsWith("https://");
  const state = generateState();
  const verifier = generateCodeVerifier();
  const url = google(env).createAuthorizationURL(state, verifier, ["openid", "profile", "email"]);
  // Force the Google account chooser instead of silent SSO, so signing out actually
  // keeps the user out until they deliberately pick an account again.
  url.searchParams.set("prompt", "select_account");

  const h = new Headers({ location: url.toString() });
  h.append("Set-Cookie", cookie(STATE_COOKIE, state, 600, secure));
  h.append("Set-Cookie", cookie(VERIFIER_COOKIE, verifier, 600, secure));
  return new Response(null, { status: 302, headers: h });
}

// Handle Google's redirect: validate state, exchange the code, trust the email only if
// Google marks it verified, then mint the session cookie and land on the dashboard.
export async function handleGoogleCallback(req: Request, env: Env): Promise<Response> {
  const secure = env.SITE_URL.startsWith("https://");
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = readCookie(req, STATE_COOKIE);
  const verifier = readCookie(req, VERIFIER_COOKIE);

  // Always clear the transient cookies, whatever the outcome.
  const h = new Headers();
  h.append("Set-Cookie", cookie(STATE_COOKIE, "", 0, secure));
  h.append("Set-Cookie", cookie(VERIFIER_COOKIE, "", 0, secure));

  if (!code || !state || !storedState || !verifier || state !== storedState) {
    h.set("content-type", "text/plain; charset=utf-8");
    return new Response("OAuth state error. Try signing in again.", { status: 400, headers: h });
  }

  let claims: GoogleIdClaims;
  try {
    const tokens = await google(env).validateAuthorizationCode(code, verifier);
    claims = decodeIdToken(tokens.idToken()) as GoogleIdClaims;
  } catch {
    h.set("content-type", "text/plain; charset=utf-8");
    return new Response("Failed to validate Google login.", { status: 400, headers: h });
  }

  if (!claims.email || claims.email_verified !== true) {
    h.set("content-type", "text/plain; charset=utf-8");
    return new Response("Google account email is not verified.", { status: 403, headers: h });
  }

  const token = await createSessionToken(
    { email: claims.email, name: claims.name ?? claims.email },
    env.JWT_SECRET,
  );
  h.append("Set-Cookie", sessionCookie(token, secure));
  h.set("location", "/dashboard");
  return new Response(null, { status: 302, headers: h });
}
