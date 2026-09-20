import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { loadLocalConfig, type LocalConfig } from "./config.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { openLocalDatabase, type LocalDatabase, LocalRuntimeError } from "./database.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { dispatchMcp } from "./mcp.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { createLinkedInExport, createResumeExport, LocalStore, validateAchievementInput } from "./store.ts";
import type { AchievementInput, AchievementStatus } from "./types";

const MAX_BODY_BYTES = 1_000_000;
const SESSION_COOKIE = "bragger_local_session";
const JSON_HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'",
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
      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("JSON body must be an object");
        resolve(parsed as Record<string, unknown>);
      } catch (error) {
        reject(new Error(`invalid JSON body: ${error instanceof Error ? error.message : String(error)}`));
      }
    });
    request.on("error", reject);
  });
}

function htmlPage(context: LocalServerContext): string {
  const setupRequired = context.store.ownerCount() === 0;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Bragger local</title><style>
:root{font-family:system-ui,sans-serif;color:#27231e;background:#f8f2e8}body{max-width:760px;margin:0 auto;padding:4rem 1.5rem;line-height:1.6}code{font-family:ui-monospace,monospace}a{color:#b84a28}strong{color:#b84a28}
</style></head><body><p><strong>BRAGGER / LOCAL</strong></p><h1>Your work, kept locally.</h1>
<p>This instance uses SQLite at <code>${escapeHtml(context.config.databasePath)}</code> and makes no outbound network requests.</p>
<p>${setupRequired ? "Create the first owner through <code>POST /setup</code>." : "The local owner is configured. Use the local dashboard or MCP client against this server."}</p>
<p>Health: <a href="/health"><code>/health</code></a> · MCP: <code>${escapeHtml(context.config.publicUrl)}/mcp</code></p>
</body></html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character] ?? character);
}

function parseAchievementInput(body: Record<string, unknown>): AchievementInput {
  return body as unknown as AchievementInput;
}

function parseStatus(value: string | null): AchievementStatus | undefined {
  return value === "shipped" || value === "in-progress" || value === "prototype" ? value : undefined;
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

  if (pathname === "/") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    response.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", ...SECURITY_HEADERS });
    response.end(htmlPage(context));
    return;
  }

  if (pathname === "/setup") {
    if (request.method === "GET") return sendJson(response, { setup_required: context.store.ownerCount() === 0, mode: context.config.signupMode });
    if (request.method !== "POST") return methodNotAllowed(response, "GET, POST");
    if (context.store.ownerCount() > 0) return sendJson(response, { error: "owner already configured" }, 409);
    try {
      const body = await requestBody(request);
      const created = context.store.createOwner({
        name: typeof body.name === "string" ? body.name : "",
        email: typeof body.email === "string" ? body.email : "",
        password: typeof body.password === "string" ? body.password : "",
      });
      return sendJson(response, { user: created.user, api_token: created.apiToken, warning: "The API token is shown once. Store it securely." }, 201);
    } catch (error) {
      return sendJson(response, { error: error instanceof Error ? error.message : "invalid setup request" }, 400);
    }
  }

  if (pathname === "/login") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    try {
      const body = await requestBody(request);
      const loggedIn = context.store.authenticatePassword(
        typeof body.email === "string" ? body.email : "",
        typeof body.password === "string" ? body.password : "",
        context.config.sessionTtlSeconds,
      );
      if (!loggedIn) return sendJson(response, { error: "invalid credentials" }, 401);
      return sendJson(response, { authenticated: true }, 200, {
        "set-cookie": `${SESSION_COOKIE}=${encodeURIComponent(loggedIn.sessionToken)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${context.config.sessionTtlSeconds}`,
      });
    } catch (error) {
      return sendJson(response, { error: error instanceof Error ? error.message : "invalid login request" }, 400);
    }
  }

  if (pathname === "/logout") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    return sendJson(response, { authenticated: false }, 200, { "set-cookie": `${SESSION_COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0` });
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

  if (pathname === "/api/achievements") {
    if (request.method === "GET") {
      const status = parseStatus(searchParams.get("status"));
      const achievements = context.store.listAchievements(userId, {
        project: searchParams.get("project") ?? undefined,
        skill: searchParams.get("skill") ?? undefined,
        status,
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

  if (pathname === "/api/export") {
    if (request.method !== "GET") return methodNotAllowed(response, "GET");
    const format = searchParams.get("format") ?? "resume";
    if (format !== "resume" && format !== "linkedin") return sendJson(response, { error: "format must be resume or linkedin" }, 400);
    const achievements = context.store.listAchievements(userId, { project: searchParams.get("project") ?? undefined, skill: searchParams.get("skill") ?? undefined });
    return sendText(response, format === "resume" ? createResumeExport(achievements) : createLinkedInExport(achievements));
  }

  if (pathname === "/api/rearrange") {
    if (request.method !== "POST") return methodNotAllowed(response, "POST");
    return sendJson(response, { reordered: context.store.rearrangeAchievements(userId) });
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
