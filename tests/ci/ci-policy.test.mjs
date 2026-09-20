import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const workflowPath = join(root, ".github/workflows/ci.yml");
const releaseWorkflowPath = join(root, ".github/workflows/publish-container.yml");

test("CI workflow runs every required verification without deployment credentials", async () => {
  const workflow = await readFile(workflowPath, "utf8");

  for (const marker of [
    "pull_request:",
    "push:",
    "release:",
    "types: [published]",
    "pnpm exec tsc --noEmit",
    "node scripts/ci/run-node-tests.mjs",
    "pnpm run local:smoke",
    "node scripts/selfhost/test-validate-config.mjs",
    "node scripts/docker/smoke-test.mjs",
    "node scripts/ci/run-wrangler-dry-run.mjs",
  ]) {
    assert.match(workflow, new RegExp(escapeRegExp(marker)), `CI workflow must contain ${marker}`);
  }

  assert.match(workflow, /contents:\s*read/);
  assert.doesNotMatch(workflow, /secrets\.(?!GITHUB_TOKEN)/);
  assert.doesNotMatch(workflow, /wrangler\s+deploy(?![^\n]*--dry-run)/);
  assert.doesNotMatch(workflow, /--remote/);
});

test("GHCR publishing is release-event and tag gated", async () => {
  const workflow = await readFile(releaseWorkflowPath, "utf8");
  assert.match(workflow, /release:\s*\n\s*types:\s*\[published\]/);
  assert.match(workflow, /github\.event\.release\.tag_name/);
  assert.match(workflow, /packages:\s*write/);
  assert.match(workflow, /secrets\.GITHUB_TOKEN/);
  assert.match(workflow, /push:\s*true/);
  assert.doesNotMatch(workflow, /wrangler\s+deploy/);
});

test("release verifier accepts a valid tag and rejects an untagged release", () => {
  const script = join(root, "scripts/ci/verify-release.mjs");
  const valid = spawnSync(process.execPath, [script, "v1.2.3"], { cwd: root, encoding: "utf8" });
  assert.equal(valid.status, 0, valid.stderr);

  const invalid = spawnSync(process.execPath, [script, "main"], { cwd: root, encoding: "utf8" });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /release tag must match/);
});

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
