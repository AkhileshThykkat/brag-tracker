import { SignJWT, jwtVerify } from "jose";

// The dashboard session: a signed (HS256) JWT in an HttpOnly cookie, minted after a
// successful Google OAuth round-trip. Same shape as the blog's session so the two apps
// stay consistent. Identity lives inside the signed payload, so it can't be forged.

export interface Session {
  email: string;
  name: string;
}

const COOKIE_NAME = "bt_session";
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

function secretKey(secret: string): Uint8Array {
  return new TextEncoder().encode(secret);
}

export async function createSessionToken(session: Session, secret: string): Promise<string> {
  return await new SignJWT({ email: session.email, name: session.name })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${MAX_AGE}s`)
    .sign(secretKey(secret));
}

async function verifySessionToken(token: string, secret: string): Promise<Session | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(secret));
    if (typeof payload.email === "string" && typeof payload.name === "string") {
      return { email: payload.email, name: payload.name };
    }
    return null;
  } catch {
    return null;
  }
}

export function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("Cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return decodeURIComponent(v.join("="));
  }
  return null;
}

// Read + verify the session cookie. Returns the session or null.
export async function getSession(request: Request, secret: string): Promise<Session | null> {
  const token = readCookie(request, COOKIE_NAME);
  if (!token) return null;
  return await verifySessionToken(token, secret);
}

export function sessionCookie(token: string, secure: boolean): string {
  const flags = [`${COOKIE_NAME}=${token}`, "HttpOnly", "Path=/", "SameSite=Lax", `Max-Age=${MAX_AGE}`];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  const flags = [`${COOKIE_NAME}=`, "HttpOnly", "Path=/", "SameSite=Lax", "Max-Age=0"];
  if (secure) flags.push("Secure");
  return flags.join("; ");
}
