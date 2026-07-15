import type { AchievementInput, Env } from "./types";
import { html, json, redirect, text } from "./lib/http";
import {
  clearSessionCookie,
  createSessionCookie,
  hasValidAdminToken,
  resolveUserId,
  sessionUserId,
} from "./lib/auth";
import { changePassword, createUser, listUsers, rotateApiToken, verifyLogin } from "./lib/users";
import { handleMcp } from "./lib/mcp";
import {
  createAchievement,
  getAchievement,
  getManyAchievements,
  listAchievements,
  updateAchievement,
  validateInput,
} from "./lib/achievements";
import { exportAs } from "./lib/exporters";
import { accountPage, dashboardPage, loginPage } from "./lib/views";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;

    try {
      // --- Dashboard auth pages ---
      if (pathname === "/login" && req.method === "GET") return html(loginPage());
      if (pathname === "/login" && req.method === "POST") {
        const form = await req.formData();
        const email = String(form.get("email") ?? "");
        const password = String(form.get("password") ?? "");
        const user = await verifyLogin(env, email, password);
        if (!user) return html(loginPage("Wrong email or password"), 401);
        return redirect("/", { "set-cookie": await createSessionCookie(env, user.id) });
      }
      if (pathname === "/logout") {
        return redirect("/login", { "set-cookie": clearSessionCookie() });
      }

      // --- Account: self-service password change (session-gated) ---
      if (pathname === "/account" || pathname === "/account/password") {
        const userId = await sessionUserId(req, env);
        if (!userId) return redirect("/login");
        if (pathname === "/account") return html(accountPage());
        // POST /account/password
        const form = await req.formData();
        const current = String(form.get("current") ?? "");
        const next = String(form.get("next") ?? "");
        const confirm = String(form.get("confirm") ?? "");
        if (next !== confirm) return html(accountPage({ error: "New passwords do not match" }), 400);
        const result = await changePassword(env, userId, current, next);
        if (result === "ok") return html(accountPage({ ok: true }));
        const msg =
          result === "wrong-current"
            ? "Current password is incorrect"
            : result === "too-short"
              ? "New password must be at least 8 characters"
              : "Could not change password";
        return html(accountPage({ error: msg }), 400);
      }

      // --- Dashboard (human, cookie-gated) ---
      if (pathname === "/") {
        const userId = await sessionUserId(req, env);
        if (!userId) return redirect("/login");
        const items = await listAchievements(env, userId);
        return html(dashboardPage(items));
      }

      // --- Admin: provision + manage users/keys (invite-only) ---
      if (pathname.startsWith("/admin/")) {
        if (!hasValidAdminToken(req, env)) return json({ error: "unauthorized" }, 401);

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
