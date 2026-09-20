import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { loadLocalConfig, type LocalConfig } from "./config.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { openLocalDatabase, type LocalDatabase, LocalRuntimeError } from "./database.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { dispatchMcp } from "./mcp.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { createLinkedInExport, createResumeExport, LocalStore, validateAchievementInput } from "./store.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { LocalSyncError, parseSyncRequest, resolveSyncConflict, sync } from "./sync.ts";
import type { AchievementInput, AchievementStatus, Kind, ReviewState } from "./types";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { renderDashboard, renderLoginPage, renderSetupPage, renderTokenPage } from "./views.ts";

const MAX_BODY_BYTES = 1_000_000;
const SESSION_COOKIE = "bragger_local_session";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; base-uri 'none'",
};

export interface LocalServerContext {
  config: LocalConfig;
  database: LocalDatabase;
  store: LocalStore;
}

function sendJson(response: ServerResponse, payload: unknown, status = 200, headers: Record<string, string> = {}): void {
  const body = JSON.stringify(payload);
  response.writeHead(status, { ...JSON_HEADERS, ...SECURITY_HEADERS, ...headers, "content-length": Buffer.byteLength(body) });
  response.end(body);
}

function sendText(response: ServerResponse, body: string, status = 200, headers: Record<string, string> = {}): void {
  response.writeHead(status, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "no-store",
    ...SECURITY_HEADERS,
    ...headers,
    "content-length": Buffer.byteLength(body),
  });
  response.end(body);
}

function methodNotAllowed(response: ServerResponse, allow: string): void {
  sendJson(response, { error: "method not allowed" }, 405, { allow });
}

function parseCookies(request: IncomingMessage): Map<string, string> {
  const cookies = new Map<string, string>();
  for (const part of request.headers.cookie?.split(";") ?? []) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    cookies.set(part.slice(0, separator).trim(), decodeURIComponent(part.slice(separator + 1).trim()));
  }
  return cookies;
}

function authenticate(request: IncomingMessage, store: LocalStore): number | null {
  const authorization = request.headers.authorization;
  if (authorization?.startsWith("Bearer ")) return store.authenticateToken(authorization.slice("Bearer ".length).trim());
  const session = parseCookies(request).get(SESSION_COOKIE);
  return session ? store.authenticateSession(session) : null;
}

function allowsCredentialMutation(request: IncomingMessage, publicUrl: string): boolean {
  // Bearer-authenticated clients already present an explicit credential. A
  // browser cookie request must carry a same-origin signal when the client
  // provides one, preventing cross-site rotation attempts.
  if (request.headers.authorization) return true;
  if (request.headers["sec-fetch-site"] === "cross-site") return false;
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).origin === new URL(publicUrl).origin;
  } catch {
    return false;
  }
}

function requestBody(request: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer | string) => {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error(`request body exceeds ${MAX_BODY_BYTES} bytes`));
        request.destroy();
        return;
      }
      chunks.push(buffer);
    });
    request.on("end", () => {
      if (size === 0) return resolve({});
      const raw = Buffer.concat(chunks).toString("utf8");
      if (request.headers["content-type"]?.split(";", 1)[0].trim() === "application/x-www-form-urlencoded") {
        return resolve(Object.fromEntries(new URLSearchParams(raw)));
      }
      try {
        const parsed: unknown = JSON.parse(raw);
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON body must be an object");
        resolve(parsed as Record<string, unknown>);
      } catch (error) {
        reject(new Error(`invalid JSON body: ${error instanceof Error ? error.message : String(error)}`));
      }
    });
    request.on("error", reject);
  });
}

function parseAchievementInput(body: Record<string, unknown>): AchievementInput {
  return body as unknown as AchievementInput;
}

function parseStatus(value: string | null): AchievementStatus | undefined {
  return value === "shipped" || value === "in-progress" || value === "prototype" ? value : undefined;
}

function parseKind(value: string | null): Kind | "non-work" | "all" | undefined {
  return value === "work" || value === "personal" || value === "diary" || value === "non-work" || value === "all" ? value : undefined;
}

function parseReviewState(value: unknown): ReviewState | undefined {
  return value === "approved" || value === "needs-review" ? value : undefined;
}

function prefersHtml(request: IncomingMessage): boolean {
  const accept = request.headers.accept ?? "";
  return accept.includes("text/html") || request.headers["content-type"]?.startsWith("application/x-www-form-urlencoded") === true;
}

function sendHtml(response: ServerResponse, body: string, status = 200, headers: Record<string, string> = {}): void {
  response.writeHead(status, {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    ...SECURITY_HEADERS,
    ...headers,
    "content-length": Buffer.byteLength(body),
  });
  response.end(body);
}

function redirect(response: ServerResponse, location: string, headers: Record<string, string> = {}): void {
  response.writeHead(303, { location, "cache-control": "no-store", ...SECURITY_HEADERS, ...headers });
  response.end();
}

function textValue(body: Record<string, unknown>, key: string): string {
  return typeof body[key] === "string" ? body[key] : "";
}

function parseSkills(value: string): string[] {
  return value.split(",").map((skill) => skill.trim()).filter(Boolean);
}

function parseLinks(value: string): { label: string; url: string }[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const separator = line.indexOf("|");
      if (separator < 0) return { label: "Link", url: line };
      return { label: line.slice(0, separator).trim() || "Link", url: line.slice(separator + 1).trim() };
    })
    .filter((link) => link.url);
}

function parseAchievementForm(body: Record<string, unknown>): AchievementInput {
  const input: AchievementInput = {
    title: textValue(body, "title"),
    summary: textValue(body, "summary"),
    what_i_did: textValue(body, "what_i_did"),
    impact: textValue(body, "impact"),
    skills: parseSkills(textValue(body, "skills")),
    complexity: textValue(body, "complexity"),
    project: textValue(body, "project"),
    links: parseLinks(textValue(body, "links")),
    status: parseStatus(textValue(body, "status")) ?? "shipped",
  };
  const occurredOn = textValue(body, "occurred_on");
  if (occurredOn) input.occurred_on = occurredOn;
  return input;
}

function dashboardFilters(searchParams: URLSearchParams): { query?: string; project?: string; skill?: string; status?: AchievementStatus } {
  return {
    query: searchParams.get("q")?.trim() || undefined,
    project: searchParams.get("project")?.trim() || undefined,
    skill: searchParams.get("skill")?.trim() || undefined,
    status: parseStatus(searchParams.get("status")),
  };
}

function filterDashboardAchievements(
  achievements: ReturnType<LocalStore["listAchievements"]>,
  filters: { query?: string; project?: string; skill?: string; status?: AchievementStatus },
) {
  const query = filters.query?.toLowerCase();
  return achievements.filter((achievement) => {
    if (filters.project && achievement.project !== filters.project) return false;
    if (filters.skill && !achievement.skills.includes(filters.skill)) return false;
    if (filters.status && achievement.status !== filters.status) return false;
    if (query && ![achievement.title, achievement.summary, achievement.project, achievement.what_i_did, achievement.impact].some((value) => value.toLowerCase().includes(query))) return false;
    return true;
  });
}

function dashboardPage(context: LocalServerContext, userId: number, searchParams: URLSearchParams, error?: string): string {
  const allAchievements = context.store.listAchievements(userId, { kind: "work" });
  const filters = dashboardFilters(searchParams);
  const projects = [...new Set(allAchievements.map((achievement) => achievement.project).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const skills = [...new Set(allAchievements.flatMap((achievement) => achievement.skills))].sort((a, b) => a.localeCompare(b));
  return renderDashboard({
    allAchievements,
    achievements: filterDashboardAchievements(allAchievements, filters),
    filters,
    projects,
    skills,
    notice: searchParams.get("notice") ?? undefined,
    error,
  });
}

function htmlUnauthorized(response: ServerResponse): void {
  redirect(response, "/login");
}

async function handleRequest(request: IncomingMessage, response: ServerResponse, context: LocalServerContext): Promise<void> {
  const url = new URL(request.url ?? "/", context.config.publicUrl);
  const { pathname, searchParams } = url;

  if (pathname === "/health") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    try {
      sendJson(response, { status: "ok", service: "brag-tracker-local", ...context.database.health(), network: "offline" });
    } catch {
      sendJson(response, { status: "degraded", service: "brag-tracker-local", database: "error", network: "offline" }, 503);
    }
    return;
  }

  if (pathname === "/" || pathname === "/dashboard") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    if (context.store.ownerCount() === 0) return sendHtml(response, renderSetupPage());
    const userId = authenticate(request, context.store);
    if (!userId) return sendHtml(response, renderLoginPage());
    return sendHtml(response, dashboardPage(context, userId, searchParams));
  }

  if (pathname === "/setup") {
    if (request.method === "GET") {
      if (!prefersHtml(request)) return sendJson(response, { setup_required: context.store.ownerCount() === 0, mode: context.config.signupMode });
      return sendHtml(response, context.store.ownerCount() === 0 ? renderSetupPage() : renderLoginPage("This local instance is already configured."));
    }
    if (request.method !== "POST") return methodNotAllowed(response, "GET, POST");
    if (context.store.ownerCount() > 0) {
      return prefersHtml(request) ? sendHtml(response, renderSetupPage("This local instance is already configured."), 409) : sendJson(response, { error: "owner already configured" }, 409);
    }
    try {
      const body = await requestBody(request);
      const created = context.store.createOwner({
        name: textValue(body, "name"),
        email: textValue(body, "email"),
        password: textValue(body, "password"),
      });
      if (prefersHtml(request)) return sendHtml(response, renderTokenPage(created.user, created.apiToken), 201);
      return sendJson(response, { user: created.user, api_token: created.apiToken, warning: "The API token is shown once. Store it securely." }, 201);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid setup request";
      return prefersHtml(request) ? sendHtml(response, renderSetupPage(message), 400) : sendJson(response, { error: message }, 400);
    }
  }

  if (pathname === "/login") {
    if (request.method === "GET") {
      if (context.store.ownerCount() === 0) return sendHtml(response, renderSetupPage());
      return sendHtml(response, renderLoginPage());
    }
    if (request.method !== "POST") return methodNotAllowed(response, "GET, POST");
    try {
      const body = await requestBody(request);
      const loggedIn = context.store.authenticatePassword(textValue(body, "email"), textValue(body, "password"), context.config.sessionTtlSeconds);
      if (!loggedIn) {
        return prefersHtml(request) ? sendHtml(response, renderLoginPage("Email or password is incorrect."), 401) : sendJson(response, { error: "invalid credentials" }, 401);
      }
      const cookie = `${SESSION_COOKIE}=${encodeURIComponent(loggedIn.sessionToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${context.config.sessionTtlSeconds}`;
      if (prefersHtml(request)) return redirect(response, "/", { "set-cookie": cookie });
      return sendJson(response, { authenticated: true }, 200, { "set-cookie": cookie });
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid login request";
      return prefersHtml(request) ? sendHtml(response, renderLoginPage(message), 400) : sendJson(response, { error: message }, 400);
    }
  }

  if (pathname === "/logout") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    const cookie = `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`;
    if (prefersHtml(request)) return redirect(response, "/login", { "set-cookie": cookie });
    return sendJson(response, { authenticated: false }, 200, { "set-cookie": cookie });
  }

  if (pathname === "/achievements" && request.method === "POST") {
    const userId = authenticate(request, context.store);
    if (!userId) return prefersHtml(request) ? htmlUnauthorized(response) : sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    try {
      const body = await requestBody(request);
      const input = prefersHtml(request) ? parseAchievementForm(body) : parseAchievementInput(body);
      const validationError = validateAchievementInput(input, true);
      if (validationError) return prefersHtml(request) ? sendHtml(response, dashboardPage(context, userId, new URLSearchParams(), validationError), 400) : sendJson(response, { error: validationError }, 400);
      const created = context.store.createAchievement(userId, input);
      if (prefersHtml(request)) return redirect(response, "/?notice=created");
      return sendJson(response, created, 201);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid request";
      return prefersHtml(request) ? sendHtml(response, dashboardPage(context, userId, new URLSearchParams(), message), 400) : sendJson(response, { error: message }, 400);
    }
  }

  const formIdMatch = pathname.match(/^\/achievements\/(\d+)$/);
  if (formIdMatch && request.method === "POST") {
    const userId = authenticate(request, context.store);
    if (!userId) return prefersHtml(request) ? htmlUnauthorized(response) : sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    const id = Number(formIdMatch[1]);
    try {
      const body = await requestBody(request);
      const updated = context.store.updateAchievement(userId, id, parseAchievementForm(body));
      if (!updated) return prefersHtml(request) ? sendHtml(response, dashboardPage(context, userId, new URLSearchParams(), "Achievement not found."), 404) : sendJson(response, { error: "not found" }, 404);
      return prefersHtml(request) ? redirect(response, "/?notice=updated") : sendJson(response, updated);
    } catch (error) {
      const message = error instanceof Error ? error.message : "invalid request";
      return prefersHtml(request) ? sendHtml(response, dashboardPage(context, userId, new URLSearchParams(), message), 400) : sendJson(response, { error: message }, 400);
    }
  }

  const deleteFormMatch = pathname.match(/^\/achievements\/(\d+)\/delete$/);
  if (deleteFormMatch && request.method === "POST") {
    const userId = authenticate(request, context.store);
    if (!userId) return prefersHtml(request) ? htmlUnauthorized(response) : sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    const id = Number(deleteFormMatch[1]);
    const deleted = context.store.deleteAchievement(userId, id);
    if (!deleted) return prefersHtml(request) ? sendHtml(response, dashboardPage(context, userId, new URLSearchParams(), "Achievement not found."), 404) : sendJson(response, { error: "not found" }, 404);
    return prefersHtml(request) ? redirect(response, "/?notice=deleted") : sendJson(response, { deleted: id });
  }

  if (pathname === "/mcp") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    const userId = authenticate(request, context.store);
    if (!userId) return sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    const raw = await new Promise<string>((resolve, reject) => {
      let size = 0;
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        size += buffer.length;
        if (size > MAX_BODY_BYTES) {
          reject(new Error("request body too large"));
          request.destroy();
          return;
        }
        chunks.push(buffer);
      });
      request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
      request.on("error", reject);
    });
    if (!raw.trim()) return sendJson(response, { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Empty request body" } }, 400);
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return sendJson(response, { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);
    }
    const result = dispatchMcp(context.store, userId, parsed);
    if (result.payload === null) {
      response.writeHead(result.status, { ...SECURITY_HEADERS });
      response.end();
      return;
    }
    return sendJson(response, result.payload, result.status);
  }

  if (!pathname.startsWith("/api/")) return sendJson(response, { error: "not found" }, 404);
  const userId = authenticate(request, context.store);
  if (!userId) return sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });

  if (pathname === "/api/auth/token/rotate") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    if (!allowsCredentialMutation(request, context.config.publicUrl)) {
      return sendJson(response, { error: "same-origin request required" }, 403);
    }
    const rotated = context.store.rotateApiToken(userId);
    if (!rotated) return sendJson(response, { error: "unauthorized" }, 401, { "www-authenticate": "Bearer" });
    return sendJson(response, {
      user: rotated.user,
      api_token: rotated.apiToken,
      revoked_sessions: rotated.revokedSessions,
      warning: "The API token is shown once. Store it securely. The previous token and browser sessions are revoked immediately.",
    });
  }

  if (pathname === "/api/sync") {
    if (request.method !== "GET" && request.method !== "POST") return methodNotAllowed(response, "GET, POST");
    try {
      const body = request.method === "POST" ? await requestBody(request) : {
        cursor: Number(searchParams.get("cursor") ?? "0"),
        limit: Number(searchParams.get("limit") ?? "100"),
      };
      const parsed = parseSyncRequest(body);
      return sendJson(response, sync(context.database, context.store, userId, parsed));
    } catch (error) {
      const status = error instanceof LocalSyncError ? error.status : 400;
      return sendJson(response, { error: error instanceof Error ? error.message : "invalid sync request" }, status);
    }
  }

  const syncResolutionPath = pathname.match(/^\/api\/sync\/resolve(?:\/(keep-local|keep-server))?$/);
  if (syncResolutionPath) {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    try {
      const body = await requestBody(request);
      if (syncResolutionPath[1] && body.strategy === undefined) body.strategy = syncResolutionPath[1];
      return sendJson(response, resolveSyncConflict(context.database, context.store, userId, body));
    } catch (error) {
      const status = error instanceof LocalSyncError ? error.status : 400;
      return sendJson(response, { error: error instanceof Error ? error.message : "invalid sync resolution" }, status);
    }
  }

  if (pathname === "/api/achievements") {
    if (request.method === "GET") {
      const status = parseStatus(searchParams.get("status"));
      const requestedKind = searchParams.get("kind");
      const kind = requestedKind ? parseKind(requestedKind) : undefined;
      if (requestedKind && !kind) return sendJson(response, { error: "kind must be work, personal, diary, non-work, or all" }, 400);
      const requestedReviewState = searchParams.get("review_state");
      const reviewState = requestedReviewState === "approved" || requestedReviewState === "needs-review" ? requestedReviewState : undefined;
      if (requestedReviewState && !reviewState) return sendJson(response, { error: "review_state must be approved or needs-review" }, 400);
      const achievements = context.store.listAchievements(userId, {
        project: searchParams.get("project") ?? undefined,
        skill: searchParams.get("skill") ?? undefined,
        status,
        kind,
        review_state: reviewState,
      });
      return sendJson(response, { achievements });
    }
    if (request.method === "POST") {
      try {
        const body = await requestBody(request);
        const input = parseAchievementInput(body);
        const validationError = validateAchievementInput(input, true);
        if (validationError) return sendJson(response, { error: validationError }, 400);
        return sendJson(response, context.store.createAchievement(userId, input), 201);
      } catch (error) {
        return sendJson(response, { error: error instanceof Error ? error.message : "invalid request" }, 400);
      }
    }
    return methodNotAllowed(response, "GET, POST");
  }

  if (pathname === "/api/review") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    return sendJson(response, { achievements: context.store.listReviewQueue(userId) });
  }

  if (pathname === "/api/export") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    const format = searchParams.get("format") ?? "resume";
    if (format !== "resume" && format !== "linkedin") return sendJson(response, { error: "format must be resume or linkedin" }, 400);
    const achievements = context.store.listAchievements(userId, {
      project: searchParams.get("project") ?? undefined,
      skill: searchParams.get("skill") ?? undefined,
      review_state: "approved",
    });
    return sendText(response, format === "resume" ? createResumeExport(achievements) : createLinkedInExport(achievements));
  }

  if (pathname === "/api/rearrange") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    return sendJson(response, { reordered: context.store.rearrangeAchievements(userId) });
  }

  const reviewMatch = pathname.match(/^\/api\/achievements\/(\d+)\/review$/);
  if (reviewMatch) {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    try {
      const body = await requestBody(request);
      const reviewState = parseReviewState(body.review_state);
      const kind = body.kind === undefined ? undefined : parseKind(typeof body.kind === "string" ? body.kind : null);
      if (!reviewState) return sendJson(response, { error: "review_state must be approved or needs-review" }, 400);
      if (body.kind !== undefined && (!kind || kind === "non-work" || kind === "all")) {
        return sendJson(response, { error: "kind must be work, personal, or diary" }, 400);
      }
      const achievement = context.store.reviewAchievement(userId, Number(reviewMatch[1]), reviewState, kind as Kind | undefined);
      return achievement ? sendJson(response, achievement) : sendJson(response, { error: "not found" }, 404);
    } catch (error) {
      return sendJson(response, { error: error instanceof Error ? error.message : "invalid review request" }, 400);
    }
  }

  const idMatch = pathname.match(/^\/api\/achievements\/(\d+)$/);
  if (idMatch) {
    const id = Number(idMatch[1]);
    if (request.method === "GET") {
      const achievement = context.store.getAchievement(userId, id);
      return achievement ? sendJson(response, achievement) : sendJson(response, { error: "not found" }, 404);
    }
    if (request.method === "PATCH") {
      try {
        const body = await requestBody(request);
        const validationError = validateAchievementInput(body as Partial<AchievementInput>, false);
        if (validationError) return sendJson(response, { error: validationError }, 400);
        const achievement = context.store.updateAchievement(userId, id, body as Partial<AchievementInput>);
        return achievement ? sendJson(response, achievement) : sendJson(response, { error: "not found" }, 404);
      } catch (error) {
        return sendJson(response, { error: error instanceof Error ? error.message : "invalid request" }, 400);
      }
    }
    if (request.method === "DELETE") {
      const deleted = context.store.deleteAchievement(userId, id);
      return sendJson(response, deleted ? { deleted: id } : { error: "not found" }, deleted ? 200 : 404);
    }
    return methodNotAllowed(response, "GET, PATCH, DELETE");
  }

  sendJson(response, { error: "not found" }, 404);
}

export function createLocalServer(context: LocalServerContext): Server {
  return createServer((request, response) => {
    handleRequest(request, response, context).catch((error: unknown) => {
      if (!response.headersSent) sendJson(response, { error: "internal error", detail: error instanceof Error ? error.message : String(error) }, 500);
      else response.destroy();
    });
  });
}

export async function startLocalServer(config = loadLocalConfig()): Promise<{ server: Server; context: LocalServerContext }> {
  const database = await openLocalDatabase(config.databasePath);
  const context: LocalServerContext = { config, database, store: new LocalStore(database) };
  const server = createLocalServer(context);
  try {
    await new Promise<void>((resolve, reject) => {
      const onError = (error: Error) => {
        server.off("listening", onListening);
        reject(error);
      };
      const onListening = () => {
        server.off("error", onError);
        resolve();
      };
      server.once("error", onError);
      server.once("listening", onListening);
      server.listen(config.port, config.host);
    });
  } catch (error) {
    database.close();
    throw error;
  }
  return { server, context };
}

export function formatStartupError(error: unknown): string {
  if (error instanceof LocalRuntimeError) return error.message;
  return error instanceof Error ? error.message : String(error);
}
