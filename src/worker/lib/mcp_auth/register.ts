import type { Env } from "../../types";
import { CORS, json } from "../http";
import { INPUT_LIMITS, hasAcceptableLength, readJsonBody } from "../limits";
import { createClient } from "./store";

// Dynamic Client Registration (RFC 7591). MCP clients that have never seen this server
// self-register to obtain a client_id before starting the authorization-code flow. We
// run OPEN registration (no initial access token) — standard for MCP — but validate the
// redirect URIs strictly, since those are the only thing standing between a stolen code
// and a malicious client.

// Accept https anywhere, http only on loopback (native clients open a localhost callback),
// and non-http schemes (custom app deep links like vscode:// or cursor://). Reject plain
// http on a real host — that would let a code leak over the wire.
function validRedirectUri(uri: string): boolean {
  let u: URL;
  try {
    u = new URL(uri);
  } catch {
    return false;
  }
  if (u.protocol === "https:") return true;
  if (u.protocol === "http:") return u.hostname === "localhost" || u.hostname === "127.0.0.1" || u.hostname === "[::1]";
  // Custom scheme (native-app deep link). No host to reason about; allow it.
  return u.protocol !== "http:" && u.protocol !== "https:";
}

export async function handleRegister(req: Request, env: Env): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, CORS);

  const parsed = await readJsonBody<{ redirect_uris?: unknown; client_name?: unknown } | null>(req);
  if (!parsed.ok) {
    return json({ error: parsed.reason === "too_large" ? "invalid_client_metadata" : "invalid_client_metadata" }, 400, CORS);
  }
  const body = parsed.value;
  const uris = body?.redirect_uris;
  if (
    !Array.isArray(uris) ||
    uris.length === 0 ||
    uris.length > 10 ||
    !uris.every((u) => hasAcceptableLength(u, INPUT_LIMITS.redirectUriChars) && validRedirectUri(u))
  ) {
    return json(
      { error: "invalid_redirect_uri", error_description: "redirect_uris must be a non-empty array of https, loopback-http, or custom-scheme URIs" },
      400,
      CORS,
    );
  }

  const clientNameValue = body?.client_name;
  if (clientNameValue !== undefined && !hasAcceptableLength(clientNameValue, INPUT_LIMITS.clientNameChars)) {
    return json({ error: "invalid_client_metadata" }, 400, CORS);
  }
  const clientName = clientNameValue ?? "";
  const client = await createClient(env, clientName, uris as string[]);

  // RFC 7591 registration response. token_endpoint_auth_method "none" == public client.
  return json(
    {
      client_id: client.clientId,
      client_name: client.clientName,
      redirect_uris: client.redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
    201,
    CORS,
  );
}
