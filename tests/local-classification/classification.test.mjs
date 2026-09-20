import assert from "node:assert/strict";
import test from "node:test";
import { openLocalDatabase } from "../../src/local/database.ts";
import { classifyAchievement } from "../../src/local/classifier.ts";
import { dispatchMcp } from "../../src/local/mcp.ts";
import { createLocalServer } from "../../src/local/server.ts";
import { createLinkedInExport, createResumeExport, LocalStore } from "../../src/local/store.ts";

function owner(database, email = "classification@example.test") {
  return new LocalStore(database).createOwner({
    name: "Classification Owner",
    email,
    password: "correct horse battery staple",
  });
}

test("the heuristic is deterministic and routes clear and ambiguous text correctly", () => {
  const inputs = [
    { title: "API migration", summary: "Shipped a safer database migration" },
    { title: "First marathon", summary: "Finished a marathon after months of training" },
    { title: "Daily note", summary: "I feel tired and need to journal today" },
    { title: "A small update", summary: "Made progress on something" },
  ];

  assert.deepEqual(classifyAchievement(inputs[0]), classifyAchievement(inputs[0]));
  assert.equal(classifyAchievement(inputs[0]).kind, "work");
  assert.equal(classifyAchievement(inputs[0]).review_state, "approved");
  assert.equal(classifyAchievement(inputs[1]).kind, "personal");
  assert.equal(classifyAchievement(inputs[1]).review_state, "approved");
  assert.equal(classifyAchievement(inputs[2]).kind, "diary");
  assert.equal(classifyAchievement(inputs[2]).review_state, "approved");
  assert.equal(classifyAchievement(inputs[3]).review_state, "needs-review");
  assert.equal(classifyAchievement(inputs[3]).source, "heuristic");
  assert.equal(classifyAchievement(inputs[3]).version, "heuristic-v1");
});

test("new records and text edits persist classification metadata", async () => {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const createdOwner = owner(database);
  const userId = createdOwner.user.id;

  assert.equal(database.migrationVersion, 4);

  const work = store.createAchievement(userId, {
    title: "API migration",
    summary: "Shipped a safer database migration",
  });
  assert.deepEqual(
    {
      kind: work.kind,
      classification_source: work.classification_source,
      classification_version: work.classification_version,
      review_state: work.review_state,
    },
    { kind: "work", classification_source: "heuristic", classification_version: "heuristic-v1", review_state: "approved" },
  );
  assert.equal(work.classification_confidence > 0.5, true);

  const ambiguous = store.createAchievement(userId, { title: "A note", summary: "Made progress on something" });
  assert.equal(ambiguous.kind, "work");
  assert.equal(ambiguous.review_state, "needs-review");

  const reclassified = store.updateAchievement(userId, work.id, {
    title: "First marathon",
    summary: "Finished a marathon after months of training",
  });
  assert.equal(reclassified?.kind, "personal");
  assert.equal(reclassified?.review_state, "approved");

  const needsReview = store.updateAchievement(userId, work.id, {
    title: "A small update",
    summary: "Made progress on something",
  });
  assert.equal(needsReview?.kind, "personal");
  assert.equal(needsReview?.review_state, "needs-review");

  const approved = store.reviewAchievement(userId, work.id, "approved", "work");
  assert.equal(approved?.kind, "work");
  assert.equal(approved?.review_state, "approved");
  assert.equal(approved?.classification_source, "manual");
  assert.equal(approved?.classification_version, "manual-v1");
  assert.equal(approved?.classification_confidence, 1);

  database.close();
});

test("review queue, exports, and MCP list preserve work-only boundaries and metadata", async () => {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const createdOwner = owner(database, "boundaries@example.test");
  const userId = createdOwner.user.id;
  const work = store.createAchievement(userId, { title: "Release pipeline", summary: "Deployed the release pipeline" });
  const personal = store.createAchievement(userId, { title: "First marathon", summary: "Finished a marathon" });
  const diary = store.createAchievement(userId, { title: "Daily note", summary: "I feel tired today" });

  const queue = store.listReviewQueue(userId);
  assert.equal(queue.length, 0);
  assert.equal(store.listAchievements(userId, { kind: "personal" })[0].kind, "personal");
  assert.equal(store.listAchievements(userId, { kind: "diary" })[0].kind, "diary");

  const resume = createResumeExport([work, personal, diary]);
  const linkedIn = createLinkedInExport([work, personal, diary]);
  assert.match(resume, /Deployed the release pipeline/);
  assert.doesNotMatch(resume, /Finished a marathon|I feel tired/);
  assert.match(linkedIn, /Release pipeline/);
  assert.doesNotMatch(linkedIn, /First marathon|Daily note/);

  const mcp = dispatchMcp(store, userId, {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "list_achievements", arguments: {} },
  });
  const listed = JSON.parse(mcp.payload.result.content[0].text);
  assert.equal(listed.length, 1);
  assert.equal(listed[0].classification_source, "heuristic");
  assert.equal(listed[0].review_state, "approved");

  const ambiguous = store.createAchievement(userId, { title: "A note", summary: "Made progress on something" });
  assert.equal(store.listReviewQueue(userId).some((item) => item.id === ambiguous.id), true);
  assert.equal(personal.kind, "personal");
  assert.equal(diary.kind, "diary");
  database.close();
});

test("HTTP API exposes the review queue and additive metadata", async () => {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const createdOwner = owner(database, "http-classification@example.test");
  const userId = createdOwner.user.id;
  const server = createLocalServer({
    config: { publicUrl: "http://127.0.0.1", sessionTtlSeconds: 60 },
    database,
    store,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const headers = { authorization: `Bearer ${createdOwner.apiToken}`, "content-type": "application/json" };

  try {
    const createdResponse = await fetch(`${baseUrl}/api/achievements`, {
      method: "POST",
      headers,
      body: JSON.stringify({ title: "A note", summary: "Made progress on something" }),
    });
    const created = await createdResponse.json();
    assert.equal(createdResponse.status, 201);
    assert.equal(created.review_state, "needs-review");
    assert.equal(created.classification_source, "heuristic");

    const queueResponse = await fetch(`${baseUrl}/api/review`, { headers });
    const queue = await queueResponse.json();
    assert.equal(queueResponse.status, 200);
    assert.equal(queue.achievements[0].id, created.id);

    const reviewResponse = await fetch(`${baseUrl}/api/achievements/${created.id}/review`, {
      method: "POST",
      headers,
      body: JSON.stringify({ review_state: "approved", kind: "work" }),
    });
    const reviewed = await reviewResponse.json();
    assert.equal(reviewResponse.status, 200);
    assert.equal(reviewed.review_state, "approved");
    assert.equal(reviewed.classification_source, "manual");

    const listResponse = await fetch(`${baseUrl}/api/achievements`, { headers });
    const listed = await listResponse.json();
    assert.equal(listed.achievements[0].classification_version, "manual-v1");
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    database.close();
  }
});
