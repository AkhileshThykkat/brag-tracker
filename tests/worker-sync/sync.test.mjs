import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn, spawnSync } from "node:child_process";
import test, { after, before } from "node:test";

const root = join(import.meta.dirname, "../..");
const port = 8797;
const baseUrl = `http://127.0.0.1:${port}`;
let persistPath;
let worker;
let token;

async function jsonRequest(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
  return { response, body: await response.json() };
}

function auth() {
  return { authorization: `Bearer ${token}` };
}

async function waitForWorker() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${baseUrl}/health`);
      if (response.status === 200 || response.status === 503) return;
    } catch {
      // Wrangler is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error("Worker did not start in time");
}

before(async () => {
  persistPath = await mkdtemp(join(tmpdir(), "bragger-worker-sync-"));
  const migration = spawnSync("pnpm", ["exec", "wrangler", "d1", "migrations", "apply", "brag_tracker", "--local", "--persist-to", persistPath], {
    cwd: root,
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(migration.status, 0, `${migration.stdout}\n${migration.stderr}`);

  worker = spawn("pnpm", [
    "exec", "wrangler", "dev", "--local", "--port", String(port), "--persist-to", persistPath,
    "--var", "ADMIN_TOKEN:sync-test-admin",
    "--var", "ADMIN_EMAIL:sync-admin@example.test",
    "--var", "JWT_SECRET:sync-test-jwt",
    "--show-interactive-dev-session=false",
  ], { cwd: root, stdio: "ignore" });
  await waitForWorker();

  const provisioned = await jsonRequest("/admin/users", {
    method: "POST",
    headers: { authorization: "Bearer sync-test-admin" },
    body: JSON.stringify({ name: "Hosted Sync Tester", email: "hosted-sync@example.test" }),
  });
  assert.equal(provisioned.response.status, 201, JSON.stringify(provisioned.body));
  token = provisioned.body.apiToken;
  assert.match(token, /^bt_[a-f0-9]{48}$/);
});

after(async () => {
  if (worker && !worker.killed) worker.kill("SIGTERM");
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (persistPath) await rm(persistPath, { recursive: true, force: true });
});

test("parser enforces the local-compatible mutation contract and batch bound", async () => {
  const headers = auth();
  const missingId = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: [{ client_mutation_id: "m-2", operation: "update", data: {} }] }),
  });
  assert.equal(missingId.response.status, 400);
  assert.match(missingId.body.error, /achievement_id is required/);

  const tooMany = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: Array.from({ length: 101 }, (_, index) => ({ client_mutation_id: `m-${index}`, operation: "delete", achievement_id: 1 })) }),
  });
  assert.equal(tooMany.response.status, 400);
  assert.match(tooMany.body.error, /exceed/);

  const invalidLimit = await jsonRequest("/api/sync?limit=0", { headers });
  assert.equal(invalidLimit.response.status, 400);
  assert.match(invalidLimit.body.error, /limit/);
});

test("POST sync applies creates, pulls changes, and makes retries idempotent", async () => {
  const headers = auth();
  const mutation = {
    client_mutation_id: "create-1",
    operation: "create",
    data: { title: "Hosted sync", summary: "Shipped the hosted sync contract", project: "bragger" },
  };
  const created = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ cursor: 0, mutations: [mutation] }),
  });
  assert.equal(created.response.status, 200, JSON.stringify(created.body));
  assert.equal(created.body.results[0].status, "applied");
  assert.equal(created.body.results[0].revision, 1);
  assert.equal(created.body.changes[0].achievement.title, "Hosted sync");
  assert.equal(created.body.cursor, 1);

  const retry = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ cursor: 1, mutations: [mutation] }),
  });
  assert.equal(retry.response.status, 200);
  assert.equal(retry.body.results[0].status, "duplicate");

  const changedMutation = { ...mutation, data: { ...mutation.data, summary: "Different payload" } };
  const reused = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: [changedMutation] }),
  });
  assert.equal(reused.response.status, 409);
});

test("stale revisions produce conflicts and explicit resolution can keep local", async () => {
  const headers = auth();
  const created = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: [{ client_mutation_id: "create-2", operation: "create", data: { title: "Conflict", summary: "Original" } }] }),
  });
  const id = created.body.results[0].achievement_id;

  const stale = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ dry_run: true, mutations: [{ client_mutation_id: "stale-1", operation: "update", achievement_id: id, base_revision: 0, data: { summary: "Local choice" } }] }),
  });
  assert.equal(stale.response.status, 200);
  assert.equal(stale.body.dry_run, true);
  assert.equal(stale.body.results[0].status, "conflict");
  assert.equal(stale.body.results[0].server_change.achievement.summary, "Original");

  const resolved = await jsonRequest(`/api/sync/resolve/keep-local`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      achievement_id: id,
      mutation: { client_mutation_id: "resolve-1", operation: "update", achievement_id: id, base_revision: 0, data: { summary: "Local choice" } },
    }),
  });
  assert.equal(resolved.response.status, 200, JSON.stringify(resolved.body));
  assert.equal(resolved.body.strategy, "keep-local");
  assert.equal(resolved.body.result.status, "applied");
  assert.equal(resolved.body.change.achievement.summary, "Local choice");

  const server = await jsonRequest(`/api/sync/resolve/keep-server`, {
    method: "POST",
    headers,
    body: JSON.stringify({ achievement_id: id }),
  });
  assert.equal(server.response.status, 200);
  assert.equal(server.body.change.achievement.summary, "Local choice");
});

test("GET sync bounds cursors and preserves tombstones while normal API reads stay work-only", async () => {
  const headers = auth();
  const future = await jsonRequest("/api/sync?cursor=999", { headers });
  assert.equal(future.response.status, 400);
  assert.match(future.body.error, /ahead/);

  const created = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: [{ client_mutation_id: "create-3", operation: "create", data: { title: "Delete me", summary: "Tombstone" } }] }),
  });
  const id = created.body.results[0].achievement_id;
  const deleted = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({ mutations: [{ client_mutation_id: "delete-3", operation: "delete", achievement_id: id, base_revision: created.body.results[0].revision }] }),
  });
  assert.equal(deleted.body.results[0].status, "applied");
  assert.equal(deleted.body.changes.at(-1).operation, "delete");
  assert.equal(deleted.body.changes.at(-1).achievement, null);

  const active = await jsonRequest("/api/achievements", { headers });
  assert.equal(active.response.status, 200);
  assert.equal(active.body.achievements.some((item) => item.id === id), false);
});

test("an opt-in pull reconciles a record written through the existing REST path", async () => {
  const headers = auth();
  const created = await jsonRequest("/api/achievements", {
    method: "POST",
    headers,
    body: JSON.stringify({ title: "Existing API write", summary: "Remains compatible" }),
  });
  assert.equal(created.response.status, 201);
  const id = created.body.id;

  const pulled = await jsonRequest("/api/sync?cursor=0&limit=100", { headers });
  assert.equal(pulled.response.status, 200);
  assert.equal(pulled.body.changes.some((change) => change.achievement?.title === "Existing API write"), true);

  const deleted = await jsonRequest("/api/sync", {
    method: "POST",
    headers,
    body: JSON.stringify({
      mutations: [{
        client_mutation_id: "delete-legacy-api-write",
        operation: "delete",
        achievement_id: id,
        base_revision: pulled.body.changes.find((change) => change.achievement_id === id).revision,
      }],
    }),
  });
  assert.equal(deleted.response.status, 200, JSON.stringify(deleted.body));
  assert.equal(deleted.body.results[0].status, "applied");

  const afterDelete = await jsonRequest("/api/sync?cursor=0&limit=100", { headers });
  const legacySnapshot = afterDelete.body.changes.find((change) => change.achievement_id === id && change.operation === "upsert");
  assert.equal(legacySnapshot?.achievement?.title, "Existing API write");
});
