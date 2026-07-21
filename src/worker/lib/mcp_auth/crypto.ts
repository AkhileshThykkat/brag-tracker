// Small WebCrypto helpers scoped to the MCP authorization server. All primitives are
// available in the Workers runtime (crypto.subtle, crypto.getRandomValues).

function toHex(buf: ArrayBuffer): string {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// base64url without padding — the encoding PKCE (RFC 7636) uses for the S256 challenge.
function toBase64Url(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function sha256Hex(input: string): Promise<string> {
  return toHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)));
}

// Used to verify a PKCE code_verifier against the stored code_challenge.
export async function sha256Base64Url(input: string): Promise<string> {
  return toBase64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input)));
}

// High-entropy opaque token/id. 32 bytes -> 64 hex chars.
export function randomToken(prefix: string): string {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);
  const hex = [...arr].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `${prefix}${hex}`;
}
