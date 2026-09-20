import assert from "node:assert/strict";
import test from "node:test";
import { openLocalDatabase } from "../../src/local/database.ts";
import { LocalStore } from "../../src/local/store.ts";
import { D1AchievementStore } from "../../src/adapters/cloudflare/d1-achievement-store.ts";
import { D1Identity } from "../../src/adapters/cloudflare/d1-identity.ts";
import { WorkersAIClassifier } from "../../src/adapters/cloudflare/workers-ai-classifier.ts";
import { HeuristicClassifier } from "../../src/adapters/local/heuristic-classifier.ts";
import { SqliteAchievementStore } from "../../src/adapters/local/sqlite-achievement-store.ts";
import { SqliteIdentity } from "../../src/adapters/local/sqlite-identity.ts";

function row(id, userId = 1) {
  return {
    id,
    user_id: userId,
    title: "Release pipeline",
    summary: "Deployed the release pipeline",
    what_i_did: "Built the deployment guard",
    impact: "Fewer failed releases",
    skills: '["TypeScript","Cloudflare"]',
    complexity: "Required staged rollout",
    project: "Bragger",
    links: '[{"label":"Repo","url":"https://example.test/repo"}]',
    status: "shipped",
    occurred_on: "2026-09-20",
    created_at: "2026-09-20T00:00:00.000Z",
    sort_order: 0,
    kind: "work",
  };
}

class ScriptedD1 {
  constructor() {
    this.firstResults = [];
    this.allResults = [];
    this.runs = [];
    this.batches = [];
  }

  prepare(sql) {
    return new ScriptedStatement(this, sql);
  }
  async nextFirst() {
    return this.firstResults.shift() ?? null;
  }
  async nextAll() {
    return { results: this.allResults.shift() ?? [] };
  }
}

class ScriptedStatement {
  constructor(database, sql) {
    this.database = database;
    this.sql = sql;
    this.values = [];
  }
  bind(...values) {
    this.values = values;
    return this;
  }
  first() {
    this.database.runs.push({ operation: "first", sql: this.sql, values: this.values });
    return this.database.nextFirst();
  }
  all() {
    this.database.runs.push({ operation: "all", sql: this.sql, values: this.values });
    return this.database.nextAll();
  }
  async run() {
    this.database.runs.push({ operation: "run", sql: this.sql, values: this.values });
    return { meta: { changes: 1 } };
  }
}

test("SQLite achievement adapter implements tenant-scoped CRUD, paging, versions, and soft delete", async () => {
  const database = await openLocalDatabase(":memory:");
  const legacy = new LocalStore(database);
  const owner = legacy.createOwner({ name: "Owner", email: "adapter@example.test", password: "correct horse battery staple" });
  const store = new SqliteAchievementStore(database);
  const created = await store.create(String(owner.user.id), {
    title: "Release pipeline",
    summary: "Deployed the release pipeline",
    skills: ["TypeScript"],
    links: [{ label: "Repo", url: "https://example.test/repo" }],
  });

  assert.equal(created.userId, String(owner.user.id));
  assert.equal(created.version, 1);
  assert.equal((await store.get(String(owner.user.id), created.id))?.title, "Release pipeline");
  assert.equal(await store.get("999", created.id), null);

  const updated = await store.update(String(owner.user.id), created.id, { impact: "Fewer failed releases" }, { expectedVersion: 1 });
  assert.equal(updated?.impact, "Fewer failed releases");
  assert.equal(updated?.version, 2);
  assert.equal(await store.update(String(owner.user.id), created.id, { summary: "stale" }, { expectedVersion: 1 }), null);

  const page = await store.list(String(owner.user.id), { limit: 1 });
  assert.equal(page.items.length, 1);
  assert.equal(page.hasMore, false);
  assert.equal(await store.delete(String(owner.user.id), created.id, { expectedVersion: 2 }), true);
  assert.equal(await store.get(String(owner.user.id), created.id), null);
  database.close();
});

test("D1 achievement adapter maps rows and binds the tenant to every operation", async () => {
  const database = new ScriptedD1();
  database.firstResults.push(row(7), null, { id: 8 }, row(8));
  database.allResults.push([row(7)]);
  const store = new D1AchievementStore(database);

  const fetched = await store.get("1", "7");
  assert.equal(fetched?.id, "7");
  assert.equal(fetched?.userId, "1");
  assert.equal(await store.get("2", "7"), null);
  const created = await store.create("1", { title: "New", summary: "Created" });
  assert.equal(created.id, "8");
  const listed = await store.list("1", { limit: 10 });
  assert.equal(listed.items[0].id, "7");
  assert.equal(database.runs.every((call) => call.values.includes(1) || call.values.includes(2)), true);
  assert.match(database.runs[0].sql, /user_id = \?/);
});

test("local identity adapter keeps bearer and browser sessions tenant-scoped", async () => {
  const database = await openLocalDatabase(":memory:");
  const legacy = new LocalStore(database);
  const owner = legacy.createOwner({ name: "Owner", email: "identity@example.test", password: "correct horse battery staple" });
  const identity = new SqliteIdentity(database, () => 1_000);

  assert.equal((await identity.authenticateBearer(owner.apiToken))?.userId, String(owner.user.id));
  assert.equal((await identity.authenticatePassword({ email: owner.user.email, password: "wrong" })), null);
  assert.equal((await identity.authenticatePassword({ email: owner.user.email, password: "correct horse battery staple" }))?.method, "session");
  const session = await identity.createSession(String(owner.user.id), 60);
  assert.equal((await identity.resolveSession(session.id))?.user.email, owner.user.email);
  await identity.revokeSession(String(owner.user.id), session.id);
  assert.equal(await identity.resolveSession(session.id), null);
  database.close();
});

test("classifier adapters preserve the user-scoped classifier seam and offline fallback", async () => {
  const local = new HeuristicClassifier({ clock: () => "2026-09-20T00:00:00.000Z" });
  const localResult = await local.classify(
    "1",
    { title: "API migration", summary: "Shipped a safer database migration", whatIDid: "Built the migration" , impact: "Less downtime", project: "Bragger", skills: [] },
    { allowNetwork: false },
  );
  assert.equal(localResult.kind, "work");
  assert.equal(localResult.provider, "heuristic");

  const calls = [];
  const cloud = new WorkersAIClassifier(
    { run: async (model, input) => { calls.push({ model, input }); return { response: "personal" }; } },
    { clock: () => "2026-09-20T00:00:00.000Z", fallback: local },
  );
  const result = await cloud.classify("1", { title: "Marathon", summary: "Finished a marathon", whatIDid: "Trained", impact: "", project: "", skills: [] }, { allowNetwork: true });
  assert.equal(result.kind, "personal");
  assert.equal(result.provider, "workers-ai");
  assert.equal(calls.length, 1);
  const fallback = await cloud.classify("1", { title: "API", summary: "Built an API", whatIDid: "", impact: "", project: "", skills: [] }, { allowNetwork: false });
  assert.equal(fallback.provider, "heuristic");
});

test("D1 identity adapter uses hashed bearer tokens and explicit session hooks", async () => {
  const database = new ScriptedD1();
  database.firstResults.push({ id: 3, name: "Hosted", email: "hosted@example.test", blocked: 0, created_at: "2026-09-20T00:00:00.000Z" });
  const identity = new D1Identity(database, {
    resolveSession: async (sessionId) => sessionId === "signed" ? { email: "hosted@example.test", name: "Hosted" } : null,
  });
  const bearer = await identity.authenticateBearer("token");
  assert.equal(bearer?.userId, "3");
  database.firstResults.push({ id: 3, name: "Hosted", email: "hosted@example.test", blocked: 0, created_at: "2026-09-20T00:00:00.000Z" });
  assert.equal((await identity.resolveSession("signed"))?.method, "oauth");
  assert.equal(await identity.authenticatePassword({ email: "hosted@example.test", password: "ignored" }), null);
  assert.match(database.runs[0].values[0], /^[0-9a-f]{64}$/);
});
