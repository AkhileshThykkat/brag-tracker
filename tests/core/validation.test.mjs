import assert from "node:assert/strict";
import test from "node:test";
import { CORE_INPUT_LIMITS, validateAchievementInput } from "../../src/core/validation.ts";

test("valid achievement input is normalized at the core seam", () => {
  const result = validateAchievementInput({
    title: "  SQLite foundation  ",
    summary: "  Built a durable local runtime  ",
    skills: ["SQLite", " TypeScript "],
    links: [{ label: " Repo ", url: "https://example.test/repo" }],
    occurredOn: "2026-09-20",
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.value, {
    title: "SQLite foundation",
    summary: "Built a durable local runtime",
    skills: ["SQLite", "TypeScript"],
    links: [{ label: "Repo", url: "https://example.test/repo" }],
    occurredOn: "2026-09-20",
  });
});

test("create validation requires core text while patch validation permits omission", () => {
  const create = validateAchievementInput({ project: "bragger" });
  assert.equal(create.ok, false);
  assert.deepEqual(create.issues.map((item) => item.path), ["title", "summary"]);

  const patch = validateAchievementInput({ project: "bragger" }, { partial: true });
  assert.equal(patch.ok, true);
  assert.deepEqual(patch.value, { project: "bragger" });
});

test("limits and unsafe links are rejected with structured issues", () => {
  const result = validateAchievementInput({
    title: "x".repeat(CORE_INPUT_LIMITS.titleChars + 1),
    summary: "A valid summary",
    skills: Array.from({ length: CORE_INPUT_LIMITS.maxSkills + 1 }, () => "skill"),
    links: [{ label: "secret", url: "https://user:password@example.test" }],
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.path === "title" && item.code === "too_long"));
  assert.ok(result.issues.some((item) => item.path === "skills" && item.code === "too_many"));
  assert.ok(result.issues.some((item) => item.path === "links[0].url" && item.code === "invalid_url"));
});

test("dates and statuses use the shared domain vocabulary", () => {
  const result = validateAchievementInput({
    title: "Entry",
    summary: "Summary",
    occurredOn: "2026-02-30",
    status: "done",
  });

  assert.equal(result.ok, false);
  assert.ok(result.issues.some((item) => item.path === "occurredOn"));
  assert.ok(result.issues.some((item) => item.path === "status"));
});

