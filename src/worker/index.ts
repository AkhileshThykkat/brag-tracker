import type { AchievementInput, Env } from "./types";
import { html, json, redirect, text } from "./lib/http";
import {
  checkPassword,
  clearSessionCookie,
  createSessionCookie,
  hasValidSession,
  isAuthorized,
} from "./lib/auth";
import {
  createAchievement,
  getAchievement,
  getManyAchievements,
  listAchievements,
  updateAchievement,
  validateInput,
} from "./lib/achievements";
import { exportAs } from "./lib/exporters";
import { dashboardPage, loginPage } from "./lib/views";

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const { pathname } = url;

    try {
      // --- Dashboard auth pages ---
      if (pathname === "/login" && req.method === "GET") return html(loginPage());
      if (pathname === "/login" && req.method === "POST") {
        const form = await req.formData();
        const password = String(form.get("password") ?? "");
        if (!checkPassword(password, env)) return html(loginPage("Wrong password"), 401);
        return redirect("/", { "set-cookie": await createSessionCookie(env) });
      }
      if (pathname === "/logout") {
        return redirect("/login", { "set-cookie": clearSessionCookie() });
      }

      // --- Dashboard (human, cookie-gated) ---
      if (pathname === "/") {
        if (!(await hasValidSession(req, env))) return redirect("/login");
        const items = await listAchievements(env);
        return html(dashboardPage(items));
      }

      // --- API (machine token OR human session) ---
      if (pathname.startsWith("/api/")) {
        if (!(await isAuthorized(req, env))) return json({ error: "unauthorized" }, 401);
        return handleApi(req, env, url);
      }

      return json({ error: "not found" }, 404);
    } catch (err) {
      return json({ error: "internal error", detail: String(err) }, 500);
    }
  },
} satisfies ExportedHandler<Env>;

async function handleApi(req: Request, env: Env, url: URL): Promise<Response> {
  const { pathname, searchParams } = url;

  // GET /api/export?format=resume|linkedin&project=&ids=1,2
  if (pathname === "/api/export" && req.method === "GET") {
    const format = searchParams.get("format") ?? "resume";
    const idsParam = searchParams.get("ids");
    let items;
    if (idsParam) {
      const ids = idsParam.split(",").map((s) => Number(s.trim())).filter(Number.isFinite);
      items = await getManyAchievements(env, ids);
    } else {
      items = await listAchievements(env, {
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
      const a = await getAchievement(env, id);
      return a ? json(a) : json({ error: "not found" }, 404);
    }
    if (req.method === "PATCH") {
      const patch = await req.json().catch(() => null);
      if (!patch || typeof patch !== "object") return json({ error: "invalid json body" }, 400);
      const err = validateInput(patch, false);
      if (err) return json({ error: err }, 400);
      const updated = await updateAchievement(env, id, patch);
      return updated ? json(updated) : json({ error: "not found" }, 404);
    }
    return json({ error: "method not allowed" }, 405);
  }

  // /api/achievements
  if (pathname === "/api/achievements") {
    if (req.method === "GET") {
      const items = await listAchievements(env, {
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
      const created = await createAchievement(env, body as AchievementInput);
      return json(created, 201);
    }
    return json({ error: "method not allowed" }, 405);
  }

  return json({ error: "not found" }, 404);
}
