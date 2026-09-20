import assert from "node:assert/strict";
import { openLocalDatabase } from "../../src/local/database.ts";
import { LocalStore } from "../../src/local/store.ts";
import { applyImport, createBackup, planImport } from "../../src/local/portability.ts";

function owner(database, email) {
  return new LocalStore(database).createOwner({ name: "Portability Owner", email, password: "correct horse battery staple" });
}

function createSample(store, userId) {
  store.createAchievement(userId, { title: "SQLite foundation", summary: "Built a durable offline runtime", skills: ["Node.js", "SQLite"], project: "bragger" });
  store.createAchievement(userId, { title: "Personal note", summary: "Kept a private reflection", occurred_on: "2026-09-20" }, "personal");
}

const source = await openLocalDatabase(":memory:");
const sourceStore = new LocalStore(source);
const sourceOwner = owner(source, "source@example.test");
createSample(sourceStore, sourceOwner.user.id);
const backup = createBackup(source, sourceStore, sourceOwner.user.id);
const serialized = JSON.stringify(backup);
assert.equal(serialized.includes("password_hash"), false);
assert.equal(serialized.includes("api_token_hash"), false);
assert.equal(serialized.includes("local_sessions"), false);
assert.equal(backup.records.length, 2);

const target = await openLocalDatabase(":memory:");
const targetStore = new LocalStore(target);
const targetOwner = owner(target, "target@example.test");
const firstPlan = planImport(target, targetStore, targetOwner.user.id, backup);
assert.deepEqual({ creates: firstPlan.creates, skips: firstPlan.skips, conflicts: firstPlan.conflicts, invalid: firstPlan.invalid }, { creates: 2, skips: 0, conflicts: 0, invalid: 0 });
assert.equal(firstPlan.dry_run, true);
const applied = applyImport(target, targetStore, targetOwner.user.id, backup, firstPlan.plan_hash);
assert.equal(applied.applied, 2);
assert.equal(targetStore.listAchievements(targetOwner.user.id, { kind: "work" }).length, 1);
assert.equal(targetStore.listAchievements(targetOwner.user.id, { kind: "personal" }).length, 1);

const repeat = planImport(target, targetStore, targetOwner.user.id, backup);
assert.deepEqual({ creates: repeat.creates, skips: repeat.skips, conflicts: repeat.conflicts }, { creates: 0, skips: 2, conflicts: 0 });

const changed = structuredClone(backup);
changed.records[0].summary = "Changed source summary";
const conflict = planImport(target, targetStore, targetOwner.user.id, changed);
assert.equal(conflict.conflicts, 1);
assert.equal(conflict.creates, 0);

const invalid = structuredClone(backup);
invalid.records.push({ source_id: 900, kind: "work", title: "", summary: "bad", what_i_did: "", impact: "", skills: [], complexity: "", project: "", links: [], status: "shipped", occurred_on: "2026-09-20", source_created_at: "2026-09-20T00:00:00.000Z", sort_order: 0 });
const invalidPlan = planImport(target, targetStore, targetOwner.user.id, invalid);
assert.equal(invalidPlan.invalid, 1);
assert.throws(() => applyImport(target, targetStore, targetOwner.user.id, invalid, invalidPlan.plan_hash), /invalid records/);
assert.equal(targetStore.listAchievements(targetOwner.user.id, { kind: "work" }).length, 1);

target.close();
source.close();
console.log("Local portability tests passed.");
