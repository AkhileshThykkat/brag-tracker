import type { Env } from "../../types";
import { html, redirect } from "../http";
import { readBodyText } from "../limits";
import { browserIdentity } from "../auth";
import { startGoogleLogin } from "../oauth";
import { ensureUser } from "../users";
import { mcpResource } from "./access_token";
import { getClient, saveAuthCode, type OAuthClient } from "./store";
import { randomToken } from "./crypto";

// OAuth 2.1 authorization endpoint. Two entry points share this file:
//   GET  /oauth/authorize  -> authenticate the human (bridge to Google), then show consent
//   POST /oauth/authorize  -> the consent form submit; issue the code and redirect back
//
// The human identity comes from the SAME Google login the dashboard uses: if there is no
// session cookie we hand off to startGoogleLogin with a return-to that lands back here
// once the cookie is set. So the user proves who they are to Google exactly once, and MCP
// clients never see the Google credentials.

const CODE_TTL_SECONDS = 60; // authorization codes are single-use and short-lived

interface AuthzRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  challengeMethod: string;
  responseType: string;
  state: string;
  scope: string;
  resource: string;
}

function readRequest(params: URLSearchParams): AuthzRequest {
  return {
    clientId: params.get("client_id") ?? "",
    redirectUri: params.get("redirect_uri") ?? "",
    codeChallenge: params.get("code_challenge") ?? "",
    challengeMethod: params.get("code_challenge_method") ?? "",
    responseType: params.get("response_type") ?? "",
    state: params.get("state") ?? "",
    scope: params.get("scope") || "mcp",
    resource: params.get("resource") ?? "",
  };
}

function errorPage(message: string): Response {
  return html(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
     <title>Authorization error</title>
     <div style="font:16px/1.5 system-ui;max-width:32rem;margin:15vh auto;padding:0 1.5rem;color:#111">
       <h1 style="font-size:1.25rem">Can't complete this connection</h1>
       <p style="color:#555">${message}</p>
     </div>`,
    400,
  );
}

// Bounce the client's redirect_uri with an OAuth error (only ever called AFTER the
// redirect_uri has been validated against the registered client).
function redirectError(uri: string, state: string, error: string): Response {
  const u = new URL(uri);
  u.searchParams.set("error", error);
  if (state) u.searchParams.set("state", state);
  return redirect(u.toString());
}

// Validate the parts we must trust before redirecting anywhere. Returns the client on
// success, or an HTML error Response (never a redirect — we won't bounce to an unproven
// redirect_uri).
async function validateClient(env: Env, r: AuthzRequest): Promise<OAuthClient | Response> {
  if (!r.clientId) return errorPage("Missing client_id.");
  const client = await getClient(env, r.clientId);
  if (!client) return errorPage("Unknown client_id. Register the client first.");
  if (!r.redirectUri || !client.redirectUris.includes(r.redirectUri)) {
    return errorPage("redirect_uri does not match a registered URI for this client.");
  }
  return client;
}

export async function handleAuthorize(req: Request, env: Env): Promise<Response> {
  if (req.method === "GET") return authorizeGet(req, env);
  if (req.method === "POST") return authorizePost(req, env);
  return html("Method not allowed", 405);
}

async function authorizeGet(req: Request, env: Env): Promise<Response> {
  const url = new URL(req.url);
  const r = readRequest(url.searchParams);

  const client = await validateClient(env, r);
  if (client instanceof Response) return client;

  // client + redirect_uri are trusted from here, so protocol errors can bounce back.
  if (r.responseType !== "code") return redirectError(r.redirectUri, r.state, "unsupported_response_type");
  if (!r.codeChallenge || r.challengeMethod !== "S256") {
    return redirectError(r.redirectUri, r.state, "invalid_request");
  }

  // Authenticate the human. No session -> run Google login, return to this exact URL.
  const who = await browserIdentity(req, env);
  if (!who) return startGoogleLogin(env, url.pathname + url.search);

  const user = await ensureUser(env, who.email, who.name);
  if (!user) return errorPage("This Google account is not allowed to sign up for this Bragger instance.");
  const { blocked } = user;
  if (blocked) return errorPage("This account has been blocked.");

  return html(consentPage(client, r, who.email));
}

async function authorizePost(req: Request, env: Env): Promise<Response> {
  const body = await readBodyText(req);
  if (!body.ok) return errorPage("The authorization request is too large.");
  const params = new URLSearchParams(body.text);
  const r = readRequest(params);

  const client = await validateClient(env, r);
  if (client instanceof Response) return client;

  if (r.responseType !== "code" || !r.codeChallenge || r.challengeMethod !== "S256") {
    return redirectError(r.redirectUri, r.state, "invalid_request");
  }

  // Re-establish identity from the session (the approve button doesn't carry it).
  const who = await browserIdentity(req, env);
  if (!who) return errorPage("Your login expired. Start the connection again.");
  const user = await ensureUser(env, who.email, who.name);
  if (!user) return errorPage("This Google account is not allowed to sign up for this Bragger instance.");
  const { id: userId, blocked } = user;
  if (blocked) return errorPage("This account has been blocked.");

  if (params.get("decision") !== "approve") {
    return redirectError(r.redirectUri, r.state, "access_denied");
  }

  // Mint the single-use code, bound to client + user + redirect_uri + PKCE challenge.
  const code = randomToken("mcpa_");
  await saveAuthCode(env, code, {
    clientId: r.clientId,
    userId,
    redirectUri: r.redirectUri,
    codeChallenge: r.codeChallenge,
    scope: r.scope,
    resource: r.resource || mcpResource(env),
    ttlSeconds: CODE_TTL_SECONDS,
  });

  const back = new URL(r.redirectUri);
  back.searchParams.set("code", code);
  if (r.state) back.searchParams.set("state", r.state);
  return redirect(back.toString());
}

// Explicit consent screen. Even for the user's own data this matters: without it, a client
// the user was tricked into registering could pull a token silently while they're logged
// in. The form re-submits every parameter as hidden fields so POST re-validates them.
function consentPage(client: OAuthClient, r: AuthzRequest, email: string): string {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
  const name = client.clientName ? esc(client.clientName) : "An MCP client";
  const hidden = (["client_id", "redirect_uri", "code_challenge", "code_challenge_method", "response_type", "state", "scope", "resource"] as const)
    .map((k) => `<input type="hidden" name="${k}" value="${esc((r as any)[toParam(k)] ?? "")}">`)
    .join("");
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Connect to brag-tracker</title>
    <div style="font:16px/1.5 system-ui;max-width:26rem;margin:12vh auto;padding:1.5rem;border:1px solid #e5e5e5;border-radius:14px;color:#111">
      <h1 style="font-size:1.2rem;margin:0 0 .25rem">Connect <b>${name}</b></h1>
      <p style="color:#666;margin:0 0 1rem;font-size:.9rem">Signed in as ${esc(email)}</p>
      <p style="color:#333">This will let <b>${name}</b> log, read, and export <b>your work achievements</b> in brag-tracker on your behalf.</p>
      <form method="POST" action="/oauth/authorize" style="display:flex;gap:.75rem;margin-top:1.5rem">
        ${hidden}
        <button name="decision" value="approve" style="flex:1;padding:.7rem;border:0;border-radius:10px;background:#111;color:#fff;font-weight:600;cursor:pointer">Approve</button>
        <button name="decision" value="deny" style="flex:1;padding:.7rem;border:1px solid #ccc;border-radius:10px;background:#fff;color:#111;cursor:pointer">Deny</button>
      </form>
    </div>`;
}

// Map the hidden-field name back to the AuthzRequest key it came from.
function toParam(k: string): keyof AuthzRequest {
  switch (k) {
    case "client_id": return "clientId";
    case "redirect_uri": return "redirectUri";
    case "code_challenge": return "codeChallenge";
    case "code_challenge_method": return "challengeMethod";
    case "response_type": return "responseType";
    default: return k as keyof AuthzRequest;
  }
}
