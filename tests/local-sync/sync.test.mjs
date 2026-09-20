import assert from "node:assert/strict";
import test from "node:test";
import { openLocalDatabase } from "../../src/local/database.ts";
import { createLocalServer } from "../../src/local/server.ts";
import { LocalStore } from "../../src/local/store.ts";

async function withServer(callback) {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const owner = store.createOwner({
    name: "Sync Owner",
    email: "sync@example.test",
    password: "correct horse battery staple",
  });
  const server = createLocalServer({
    config: { publicUrl: "http://127.0.0.1", sessionTtlSeconds: 60 },
    database,
    store,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await callback({ baseUrl, database, store, owner });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    database.close();
  }
}

async function jsonRequest(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await response.json();
  return { response, body };
}

function auth(owner) {
  return { authorization: `Bearer ${owner.apiToken}` };
}

function createMutation(clientMutationId, data) {
  return { client_mutation_id: clientMutationId, operation: "create", data };
}

test("local records receive revisions and deletes remain as user-scoped tombstones", async () => {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const owner = store.createOwner({ name: "Revision Owner", email: "revision@example.test", password: "correct horse battery staple" });
  const first = store.createAchievement(owner.user.id, { title: "First", summary: "Created locally" });
  assert.equal(first.revision, 1);
  assert.equal(store.listSyncChanges(owner.user.id, 0, 100).changes.length, 1);

  const updated = store.updateAchievement(owner.user.id, first.id, { summary: "Updated locally" });
  assert.equal(updated.revision, 2);
  assert.equal(store.getAchievement(owner.user.id, first.id).summary, "Updated locally");

  assert.equal(store.deleteAchievement(owner.user.id, first.id), true);
  assert.equal(store.getAchievement(owner.user.id, first.id), null);
  assert.equal(store.listAchievements(owner.user.id).length, 0);
  const tombstone = store.listSyncChanges(owner.user.id, 2, 100).changes.find((change) => change.achievement_id === first.id);
  assert.equal(tombstone.operation, "delete");
  assert.equal(tombstone.achievement, null);
  assert.equal(store.getSyncChange(owner.user.id + 1, first.id), null);
  database.close();
});

test("POST sync applies creates, returns cursor changes, and makes retries idempotent", async () => {
  await withServer(async ({ baseUrl, owner, store }) => {
    const headers = auth(owner);
    const created = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ cursor: 0, mutations: [createMutation("create-1", { title: "Offline entry", summary: "Queued while offline" })] }),
    });
    assert.equal(created.response.status, 200);
    assert.equal(created.body.results[0].status, "applied");
    assert.equal(created.body.results[0].revision, 1);
    assert.equal(created.body.changes[0].achievement.title, "Offline entry");
    assert.equal(created.body.cursor, 1);

    const retry = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ cursor: 1, mutations: [createMutation("create-1", { title: "Offline entry", summary: "Queued while offline" })] }),
    });
    assert.equal(retry.response.status, 200);
    assert.equal(retry.body.results[0].status, "duplicate");
    assert.equal(store.listAchievements(owner.user.id).length, 1);

    const pulled = await jsonRequest(baseUrl, "/api/sync?cursor=0&limit=1", { headers });
    assert.equal(pulled.response.status, 200);
    assert.equal(pulled.body.changes.length, 1);
    assert.equal(pulled.body.has_more, false);
  });
});

test("sync reports stale revisions during dry-run and resolves keep-local/keep-server explicitly", async () => {
  await withServer(async ({ baseUrl, owner }) => {
    const headers = auth(owner);
    const created = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ mutations: [createMutation("create-2", { title: "Conflict entry", summary: "Original summary" })] }),
    });
    const id = created.body.results[0].achievement_id;

    const stale = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({
        dry_run: true,
        cursor: 0,
        mutations: [{
          client_mutation_id: "stale-1",
          operation: "update",
          achievement_id: id,
          base_revision: 0,
          data: { summary: "Stale local summary" },
        }],
      }),
    });
    assert.equal(stale.response.status, 200);
    assert.equal(stale.body.dry_run, true);
    assert.equal(stale.body.results[0].status, "conflict");
    assert.equal(stale.body.results[0].server_change.achievement.summary, "Original summary");

    const keptLocal = await jsonRequest(baseUrl, "/api/sync/resolve/keep-local", {
      method: "POST",
      headers,
      body: JSON.stringify({
        achievement_id: id,
        mutation: {
          client_mutation_id: "resolve-local-1",
          operation: "update",
          achievement_id: id,
          base_revision: 0,
          data: { summary: "Chosen local summary" },
        },
      }),
    });
    assert.equal(keptLocal.response.status, 200);
    assert.equal(keptLocal.body.strategy, "keep-local");
    assert.equal(keptLocal.body.result.status, "applied");
    assert.equal(keptLocal.body.change.achievement.summary, "Chosen local summary");

    const keptServer = await jsonRequest(baseUrl, "/api/sync/resolve/keep-server", {
      method: "POST",
      headers,
      body: JSON.stringify({ achievement_id: id }),
    });
    assert.equal(keptServer.response.status, 200);
    assert.equal(keptServer.body.strategy, "keep-server");
    assert.equal(keptServer.body.change.achievement.summary, "Chosen local summary");
  });
});

test("sync retains tombstones, rejects future cursors, and bounds batches", async () => {
  await withServer(async ({ baseUrl, owner }) => {
    const headers = auth(owner);
    const future = await jsonRequest(baseUrl, "/api/sync?cursor=99", { headers });
    assert.equal(future.response.status, 400);
    assert.match(future.body.error, /ahead/);

    const tooMany = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ mutations: Array.from({ length: 101 }, (_, index) => createMutation(`too-many-${index}`, { title: "x", summary: "y" })) }),
    });
    assert.equal(tooMany.response.status, 400);
    assert.match(tooMany.body.error, /exceed/);

    const created = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ mutations: [createMutation("delete-1", { title: "Delete me", summary: "Tombstone" })] }),
    });
    const id = created.body.results[0].achievement_id;
    const deleted = await jsonRequest(baseUrl, "/api/sync", {
      method: "POST",
      headers,
      body: JSON.stringify({ cursor: 1, mutations: [{ client_mutation_id: "delete-2", operation: "delete", achievement_id: id, base_revision: 1 }] }),
    });
    assert.equal(deleted.body.results[0].status, "applied");
    assert.equal(deleted.body.changes[0].operation, "delete");
    assert.equal(deleted.body.changes[0].achievement, null);

    const active = await jsonRequest(baseUrl, "/api/achievements", { headers });
    assert.equal(active.body.achievements.length, 0);
  });
});

