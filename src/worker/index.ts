import type { AchievementInput, Env } from "./types";
import { CORS, html, json, preflight, redirect, text } from "./lib/http";
import { INPUT_LIMITS, hasAcceptableLength, readJsonBody } from "./lib/limits";
import { runtimeConfig, runtimeMarkers, siteOrigin } from "./lib/runtime";
import { hasValidAdminToken, identify, resolveUserId } from "./lib/auth";
import { handleGoogleCallback, startGoogleLogin } from "./lib/oauth";
import { authorizationServerMetadata, protectedResourceMetadata } from "./lib/mcp_auth/metadata";
import { handleRegister } from "./lib/mcp_auth/register";
import { handleAuthorize } from "./lib/mcp_auth/authorize";
import { handleToken } from "./lib/mcp_auth/token";
import { clearSessionCookie } from "./lib/session";
import { createUser, deleteUser, listUsers, rotateApiToken, setBlocked } from "./lib/users";
import { handleMcp } from "./lib/mcp";
import {
  deleteAchievement,
  getAchievement,
  getManyAchievements,
  listAchievements,
  rearrangeByProject,
  validateInput,
} from "./lib/achievements";
import { logAchievement, reviseAchievement } from "./lib/achievements_service";
import { exportAs } from "./lib/exporters";
import { handleSyncRequest, handleSyncResolution } from "./lib/sync";
import {
  accountPage,
  adminPage,
  blockedPage,
  connectPage,
  dashboardPage,
  forbiddenPage,
  landingPage,
  loggedOutPage,
  loginPage,
  notFoundPage,
  personalPage,
  serverErrorPage,
  selfHostPage,
} from "./lib/views";

// Authenticated pages must never be cached, otherwise the browser can re-serve them
// after logout (back button / retyped URL).
const NO_STORE = { "cache-control": "no-store" };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;
    let config;
    try {
      config = runtimeConfig(env);
    } catch {
      // Never silently turn a malformed self-host setting into the hosted defaults.
      // Health reports fixed markers only; no raw environment value crosses the boundary.
      if (pathname === "/health") {
        return json(
          { status: "degraded", service: "brag-tracker", database: "unknown", modes: runtimeMarkers(env) },
          503,
          { ...CORS, ...NO_STORE },
        );
      }
      return isMachinePath(pathname)
        ? json({ error: "invalid runtime configuration" }, 503, NO_STORE)
        : html(serverErrorPage(), 503, NO_STORE);
    }

    try {
      // CORS preflight for every machine-facing endpoint (MCP + OAuth + discovery).
      // Browser-origin clients send this before the real request; answer it up front.
      if (
        req.method === "OPTIONS" &&
        (pathname === "/mcp" ||
          (config.mcpOAuth === "on" && (pathname.startsWith("/oauth/") || pathname.startsWith("/.well-known/"))))
      ) {
        return preflight();
      }

      // --- MCP discovery (public, unauthenticated) ---
      // RFC 9728 / RFC 8414 metadata that lets any compliant client bootstrap OAuth.
      if (config.mcpOAuth === "on" && pathname === "/.well-known/oauth-protected-resource") {
        return json(protectedResourceMetadata(env), 200, CORS);
      }
      if (config.mcpOAuth === "on" && pathname === "/.well-known/oauth-authorization-server") {
        return json(authorizationServerMetadata(env), 200, CORS);
      }
      // RFC 7591 dynamic client registration.
      if (config.mcpOAuth === "on" && pathname === "/oauth/register") return handleRegister(req, env);
      // Authorization-code + PKCE flow (authenticates via the same Google login).
      if (config.mcpOAuth === "on" && pathname === "/oauth/authorize") return handleAuthorize(req, env);
      if (config.mcpOAuth === "on" && pathname === "/oauth/token") return handleToken(req, env);

      // Public liveness/readiness probe. Keep the payload small and free of deployment,
      // identity, and secret details so it is safe for uptime checks and local smoke tests.
      if (pathname === "/health") {
        if (req.method !== "GET") return json({ error: "method not allowed" }, 405, NO_STORE);
        try {
          await env.DB.prepare("SELECT 1 AS ok").first();
          return json(
            {
              status: "ok",
              service: "brag-tracker",
              database: "ok",
              modes: {
                signup: config.signupMode,
                mcpOAuth: config.mcpOAuth,
                classifier: config.classifierProvider,
                network: config.networkMode,
              },
            },
            200,
            {
            ...CORS,
            ...NO_STORE,
            },
          );
        } catch {
          return json(
            {
              status: "degraded",
              service: "brag-tracker",
              database: "unavailable",
              modes: {
                signup: config.signupMode,
                mcpOAuth: config.mcpOAuth,
                classifier: config.classifierProvider,
                network: config.networkMode,
              },
            },
            503,
            {
            ...CORS,
            ...NO_STORE,
            },
          );
        }
      }

      // --- Google OAuth (in-worker) ---
      if (pathname === "/auth/google") return startGoogleLogin(env);
      if (pathname === "/auth/callback") return handleGoogleCallback(req, env);
      if (pathname === "/auth/logout") {
        return html(loggedOutPage(), 200, {
          ...NO_STORE,
          "set-cookie": clearSessionCookie(config.siteUrl.startsWith("https://")),
        });
      }

      // --- Root: dashboard is home once signed in; hero landing only for logged-out ---
      if (pathname === "/") {
        const id = await identify(req, env);
        if (id && !id.blocked) return redirect("/dashboard", NO_STORE);
        return html(landingPage(false), 200, NO_STORE);
      }

      // --- Dashboard (Google session) ---
      if (pathname === "/dashboard") {
        const id = await identify(req, env);
        if (!id) return html(loginPage(), 200, NO_STORE);
        if (id.blocked) return html(blockedPage(id.email ?? "your account"), 403, NO_STORE);
        const items = await listAchievements(env, id.userId);
        return html(dashboardPage(items, { email: id.email, isAdmin: id.isAdmin }), 200, NO_STORE);
      }

      // Public self-hosting guide. It is served by the hosted Worker so the
      // private source repository does not have to be public for installation docs.
      if (pathname === "/self-host") {
        const id = await identify(req, env);
        return html(selfHostPage({ email: id?.email ?? null, isAdmin: id?.isAdmin ?? false }), 200, NO_STORE);
      }

      // --- Connect guide (PUBLIC): how to point an MCP agent at this server ---
      // Readable logged-out so someone can see how to connect before signing in; the nav
      // and token section adapt to whether there's a session.
      if (pathname === "/connect") {
        const id = await identify(req, env);
        const mcpUrl = `${siteOrigin(env)}/mcp`;
        return html(connectPage(mcpUrl, { email: id?.email ?? null, isAdmin: id?.isAdmin ?? false }), 200, NO_STORE);
      }

      // --- "Not work" page: classifier-quarantined personal/diary entries ---
      if (pathname === "/personal") {
        const id = await identify(req, env);
        if (!id) return html(loginPage(), 200, NO_STORE);
        if (id.blocked) return html(blockedPage(id.email ?? "your account"), 403, NO_STORE);
        const items = await listAchievements(env, id.userId, { kind: "non-work" });
        return html(personalPage(items, { email: id.email, isAdmin: id.isAdmin }), 200, NO_STORE);
      }

      // --- Account: your email + self-service API token rotation ---
      if (pathname === "/account" || pathname === "/account/rotate-token") {
        const id = await identify(req, env);
        if (!id) return html(loginPage(), 200, NO_STORE);
        if (id.blocked) return html(blockedPage(id.email ?? "your account"), 403, NO_STORE);
        const ctx = { email: id.email, isAdmin: id.isAdmin };
        if (pathname === "/account") return html(accountPage(ctx), 200, NO_STORE);
        // POST /account/rotate-token
        if (req.method !== "POST") return json({ error: "method not allowed" }, 405);
        const rotated = await rotateApiToken(env, id.userId);
        return html(accountPage(ctx, { newToken: rotated?.apiToken }), 200, NO_STORE);
      }

      // --- Admin console (HTML) ---
      if (pathname === "/admin" || pathname === "/admin/") {
        const id = await identify(req, env);
        if (!id) return html(loginPage(), 200, NO_STORE);
        if (!(await isAdmin(req, env))) return html(forbiddenPage(), 403, NO_STORE);
        const users = await listUsers(env);
        return html(adminPage(users, { email: id.email, isAdmin: true }), 200, NO_STORE);
      }

      // --- Admin: manage users/keys (JSON API) ---
      // Admin = the ADMIN_EMAIL Google identity OR the ADMIN_TOKEN bearer.
      if (pathname.startsWith("/admin/")) {
        if (!(await isAdmin(req, env))) return json({ error: "unauthorized" }, 401);

        if (pathname === "/admin/users" && req.method === "GET") {
          return json({ users: await listUsers(env) });
        }
        if (pathname === "/admin/users" && req.method === "POST") {
          const parsed = await readJsonBody(req);
          if (!parsed.ok) {
            return json({ error: parsed.reason === "too_large" ? "request body too large" : "invalid json body" }, parsed.reason === "too_large" ? 413 : 400);
          }
          const body = parsed.value;
          if (
            !body ||
            typeof body !== "object" ||
            !hasAcceptableLength((body as any).name, INPUT_LIMITS.nameChars) ||
            !hasAcceptableLength((body as any).email, INPUT_LIMITS.emailChars) ||
            !(body as any).name.trim() ||
            !(body as any).email.trim()
          ) {
            return json({ error: "name and email are required" }, 400);
          }
          const { name, email } = body as { name: string; email: string };
          const { user, apiToken, tempPassword } = await createUser(env, { name, email });
          // Token + temp password are shown ONCE. Hand them to the user securely.
          return json({ user, apiToken, tempPassword }, 201);
        }
        // POST /admin/users/:id/rotate-token -> issue a fresh API key, revoking the old one
        const rotateMatch = pathname.match(/^\/admin\/users\/(\d+)\/rotate-token$/);
        if (rotateMatch && req.method === "POST") {
          const rotated = await rotateApiToken(env, Number(rotateMatch[1]));
          return rotated ? json(rotated) : json({ error: "user not found" }, 404);
        }
        // POST /admin/users/:id/block | /unblock -> ban keeps them out under open signup
        const blockMatch = pathname.match(/^\/admin\/users\/(\d+)\/(block|unblock)$/);
        if (blockMatch && req.method === "POST") {
          const block = blockMatch[2] === "block";
          const ok = await setBlocked(env, Number(blockMatch[1]), block);
          return ok ? json({ blocked: block }) : json({ error: "user not found" }, 404);
        }
        // DELETE /admin/users/:id -> remove a user and all their achievements
        const delMatch = pathname.match(/^\/admin\/users\/(\d+)$/);
        if (delMatch && req.method === "DELETE") {
          const removed = await deleteUser(env, Number(delMatch[1]));
          return removed ? json({ deleted: true }) : json({ error: "user not found" }, 404);
        }
        return json({ error: "not found" }, 404);
      }

      // --- Remote MCP endpoint (token-authenticated) ---
      if (pathname === "/mcp") {
        const userId = await resolveUserId(req, env);
        if (!userId) {
          // Point compliant clients at our protected-resource metadata (RFC 9728) so they
          // can discover the authorization server and run OAuth. Without this, clients that
          // can’t hand-paste a token (Claude.ai, ChatGPT, VS Code) never start the flow.
          const meta = `${siteOrigin(env)}/.well-known/oauth-protected-resource`;
          return json(
            { error: "unauthorized" },
            401,
            config.mcpOAuth === "on"
              ? { ...CORS, "www-authenticate": `Bearer resource_metadata="${meta}", error="invalid_token"` }
              : CORS,
          );
        }
        return handleMcp(req, env, userId);
      }

      // --- API (per-user: bearer token OR session cookie) ---
      if (pathname.startsWith("/api/")) {
        const userId = await resolveUserId(req, env);
        if (!userId) return json({ error: "unauthorized" }, 401);
        return handleApi(req, env, url, userId);
      }

      // Unmatched: JSON 404 for machine routes, an HTML page for browsers.
      return isMachinePath(pathname)
        ? json({ error: "not found" }, 404)
        : html(notFoundPage(), 404, NO_STORE);
    } catch {
      // Same split for unexpected failures: callers get a stable machine-facing error and
      // humans get a readable page. Internal exception text never crosses the boundary.
      if (isMachinePath(pathname)) return json({ error: "internal error", detail: "request failed" }, 500);
      return html(serverErrorPage(), 500, NO_STORE);
    }
  },
} satisfies ExportedHandler<Env>;

// Routes consumed by machines (JSON errors) vs. browsers (HTML error pages).
function isMachinePath(pathname: string): boolean {
  return (
    pathname === "/mcp" ||
    pathname === "/health" ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/admin/") ||
    pathname.startsWith("/oauth/") ||
    pathname.startsWith("/.well-known/")
  );
}

// Admin = the ADMIN_EMAIL Google identity OR the ADMIN_TOKEN bearer.
async function isAdmin(req: Request, env: Env): Promise<boolean> {
  if (hasValidAdminToken(req, env)) return true;
  const id = await identify(req, env);
  return Boolean(id?.isAdmin);
}

async function handleApi(req: Request, env: Env, url: URL, userId: number): Promise<Response> {
  const { pathname, searchParams } = url;

  // Hosted sync is an additive, opt-in contract. Nothing uploads automatically;
  // clients must explicitly call these authenticated endpoints.
  if (pathname === "/api/sync") return handleSyncRequest(req, env, userId, url);
  if (pathname === "/api/sync/resolve" || /^\/api\/sync\/resolve\/(keep-local|keep-server)$/.test(pathname)) {
    return handleSyncResolution(req, env, userId, url);
  }

  // GET /api/export?format=resume|linkedin&project=&ids=1,2
  if (pathname === "/api/export" && req.method === "GET") {
    const format = searchParams.get("format") ?? "resume";
    const idsParam = searchParams.get("ids");
    let items;
    if (idsParam) {
      const ids = idsParam.split(",").map((s) => Number(s.trim())).filter(Number.isFinite);
      items = await getManyAchievements(env, userId, ids);
    } else {
      items = await listAchievements(env, userId, {
        project: searchParams.get("project") ?? undefined,
        skill: searchParams.get("skill") ?? undefined,
        status: searchParams.get("status") ?? undefined,
      });
    }
    return text(exportAs(format, items));
  }

  // POST /api/rearrange -> cluster achievements by project, persist the order
  if (pathname === "/api/rearrange" && req.method === "POST") {
    const reordered = await rearrangeByProject(env, userId);
    return json({ reordered });
  }

  // /api/achievements/:id
  const idMatch = pathname.match(/^\/api\/achievements\/(\d+)$/);
  if (idMatch) {
    const id = Number(idMatch[1]);
    if (req.method === "GET") {
      const a = await getAchievement(env, userId, id);
      return a ? json(a) : json({ error: "not found" }, 404);
    }
    if (req.method === "PATCH") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        return json({ error: parsed.reason === "too_large" ? "request body too large" : "invalid json body" }, parsed.reason === "too_large" ? 413 : 400);
      }
      const patch = parsed.value;
      if (!patch || typeof patch !== "object") return json({ error: "invalid json body" }, 400);
      const err = validateInput(patch, false);
      if (err) return json({ error: err }, 400);
      const res = await reviseAchievement(env, userId, id, patch);
      if (!res) return json({ error: "not found" }, 404);
      return json({ ...res.achievement, quarantined: res.quarantined, note: res.message || undefined });
    }
    if (req.method === "DELETE") {
      const removed = await deleteAchievement(env, userId, id);
      return removed ? json({ deleted: id }) : json({ error: "not found" }, 404);
    }
    return json({ error: "method not allowed" }, 405);
  }

  // /api/achievements
  if (pathname === "/api/achievements") {
    if (req.method === "GET") {
      const items = await listAchievements(env, userId, {
        project: searchParams.get("project") ?? undefined,
        skill: searchParams.get("skill") ?? undefined,
        status: searchParams.get("status") ?? undefined,
      });
      return json({ achievements: items });
    }
    if (req.method === "POST") {
      const parsed = await readJsonBody(req);
      if (!parsed.ok) {
        return json({ error: parsed.reason === "too_large" ? "request body too large" : "invalid json body" }, parsed.reason === "too_large" ? 413 : 400);
      }
      const body = parsed.value;
      if (!body || typeof body !== "object") return json({ error: "invalid json body" }, 400);
      const err = validateInput(body, true);
      if (err) return json({ error: err }, 400);
      const res = await logAchievement(env, userId, body as AchievementInput);
      return json({ ...res.achievement, quarantined: res.quarantined, note: res.message || undefined }, 201);
    }
    return json({ error: "method not allowed" }, 405);
  }

  return json({ error: "not found" }, 404);
}
