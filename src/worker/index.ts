import type { AchievementInput, Env } from "./types";
import { html, json, text } from "./lib/http";
import { hasValidAdminToken, identify, resolveUserId } from "./lib/auth";
import { handleGoogleCallback, startGoogleLogin } from "./lib/oauth";
import { clearSessionCookie } from "./lib/session";
import { createUser, deleteUser, listUsers, rotateApiToken, setBlocked } from "./lib/users";
import { handleMcp } from "./lib/mcp";
import {
  createAchievement,
  deleteAchievement,
  getAchievement,
  getManyAchievements,
  listAchievements,
  rearrangeByProject,
  updateAchievement,
  validateInput,
} from "./lib/achievements";
import { exportAs } from "./lib/exporters";
import {
  accountPage,
  adminPage,
  blockedPage,
  dashboardPage,
  forbiddenPage,
  landingPage,
  loggedOutPage,
  loginPage,
} from "./lib/views";

// Authenticated pages must never be cached, otherwise the browser can re-serve them
// after logout (back button / retyped URL).
const NO_STORE = { "cache-control": "no-store" };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;

    try {
      // --- Google OAuth (in-worker) ---
      if (pathname === "/auth/google") return startGoogleLogin(env);
      if (pathname === "/auth/callback") return handleGoogleCallback(req, env);
      if (pathname === "/auth/logout") {
        return html(loggedOutPage(), 200, {
          ...NO_STORE,
          "set-cookie": clearSessionCookie(env.SITE_URL.startsWith("https://")),
        });
      }

      // --- Landing / product intro (public, root) ---
      if (pathname === "/") {
        const id = await identify(req, env);
        return html(landingPage(Boolean(id) && !id?.blocked), 200, NO_STORE);
      }

      // --- Dashboard (Google session) ---
      if (pathname === "/dashboard") {
        const id = await identify(req, env);
        if (!id) return html(loginPage(), 200, NO_STORE);
        if (id.blocked) return html(blockedPage(id.email ?? "your account"), 403, NO_STORE);
        const items = await listAchievements(env, id.userId);
        return html(dashboardPage(items, { email: id.email, isAdmin: id.isAdmin }), 200, NO_STORE);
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
          const body = await req.json().catch(() => null);
          if (!body || typeof body !== "object" || !(body as any).name || !(body as any).email) {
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
          return json({ error: "unauthorized" }, 401, {
            "www-authenticate": 'Bearer realm="brag-tracker"',
          });
        }
        return handleMcp(req, env, userId);
      }

      // --- API (per-user: bearer token OR session cookie) ---
      if (pathname.startsWith("/api/")) {
        const userId = await resolveUserId(req, env);
        if (!userId) return json({ error: "unauthorized" }, 401);
        return handleApi(req, env, url, userId);
      }

      return json({ error: "not found" }, 404);
    } catch (err) {
      return json({ error: "internal error", detail: String(err) }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

// Admin = the ADMIN_EMAIL Google identity OR the ADMIN_TOKEN bearer.
async function isAdmin(req: Request, env: Env): Promise<boolean> {
  if (hasValidAdminToken(req, env)) return true;
  const id = await identify(req, env);
  return Boolean(id?.isAdmin);
}

async function handleApi(req: Request, env: Env, url: URL, userId: number): Promise<Response> {
  const { pathname, searchParams } = url;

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
      const patch = await req.json().catch(() => null);
      if (!patch || typeof patch !== "object") return json({ error: "invalid json body" }, 400);
      const err = validateInput(patch, false);
      if (err) return json({ error: err }, 400);
      const updated = await updateAchievement(env, userId, id, patch);
      return updated ? json(updated) : json({ error: "not found" }, 404);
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
      const body = await req.json().catch(() => null);
      if (!body || typeof body !== "object") return json({ error: "invalid json body" }, 400);
      const err = validateInput(body, true);
      if (err) return json({ error: err }, 400);
      const created = await createAchievement(env, userId, body as AchievementInput);
      return json(created, 201);
    }
    return json({ error: "method not allowed" }, 405);
  }

  return json({ error: "not found" }, 404);
}
