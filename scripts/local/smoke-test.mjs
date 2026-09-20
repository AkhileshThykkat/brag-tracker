import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const root = process.cwd();
const dataDirectory = await mkdtemp(join(tmpdir(), "bragger-local-smoke-"));
const databasePath = join(dataDirectory, "bragger.sqlite");
const port = 18000 + Math.floor(Math.random() * 1000);
const baseUrl = `http://127.0.0.1:${port}`;
let child;

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function start() {
  child = spawn(process.execPath, ["--experimental-strip-types", "src/local/index.ts"], {
    cwd: root,
    env: { ...process.env, HOST: "127.0.0.1", PORT: String(port), DATABASE_PATH: databasePath },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (chunk) => process.stdout.write(`[local] ${chunk}`));
  child.stderr.on("data", (chunk) => process.stderr.write(`[local] ${chunk}`));
}

async function stop() {
  if (!child || child.exitCode !== null) return;
  child.kill("SIGTERM");
  await new Promise((resolve) => child.once("exit", resolve));
}

async function waitForHealth() {
  const deadline = Date.now() + 8_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.ok) return response.json();
    } catch {
      // The child is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("local server did not become healthy");
}

async function jsonRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await response.json();
  return { response, body };
}

try {
  start();
  const health = await waitForHealth();
  assert(health.status === "ok" && health.database === "ok" && health.migrations === 3, "health check failed");

  const setup = await jsonRequest("/setup", {
    method: "POST",
    body: JSON.stringify({ name: "Smoke Owner", email: "smoke@example.test", password: "correct horse battery staple" }),
  });
  assert(setup.response.status === 201 && typeof setup.body.api_token === "string", "setup failed");
  const token = setup.body.api_token;
  const auth = { authorization: `Bearer ${token}` };

  const login = await jsonRequest("/login", {
    method: "POST",
    body: JSON.stringify({ email: "smoke@example.test", password: "correct horse battery staple" }),
  });
  assert(login.response.ok && login.response.headers.get("set-cookie")?.includes("bragger_local_session="), "password login failed");

  const initial = await jsonRequest("/api/achievements", { headers: auth });
  assert(initial.response.ok && initial.body.achievements.length === 0, "initial achievement list failed");

  const created = await jsonRequest("/api/achievements", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ title: "Local runtime", summary: "Built an offline SQLite foundation", project: "bragger", skills: ["Node.js", "SQLite"] }),
  });
  assert(created.response.status === 201 && created.body.title === "Local runtime", "achievement creation failed");

  const initialized = await jsonRequest("/mcp", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2024-11-05" } }),
  });
  assert(initialized.response.ok && initialized.body.result.serverInfo.name === "brag-tracker-local", "MCP initialize failed");

  const listed = await jsonRequest("/mcp", {
    method: "POST",
    headers: auth,
    body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "list_achievements", arguments: {} } }),
  });
  assert(listed.response.ok && listed.body.result.content[0].text.includes("Local runtime"), "MCP tool call failed");

  await stop();
  start();
  await waitForHealth();
  const persisted = await jsonRequest("/api/achievements", { headers: auth });
  assert(persisted.response.ok && persisted.body.achievements.length === 1, "restart persistence failed");
  console.log("Local runtime smoke test passed: health, setup, API, MCP, and restart persistence.");
} finally {
  await stop();
  await rm(dataDirectory, { recursive: true, force: true });
}
