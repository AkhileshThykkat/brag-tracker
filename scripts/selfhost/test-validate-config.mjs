#!/usr/bin/env node

import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";

const validator = join(process.cwd(), "scripts/selfhost/validate-config.mjs");
const tempDir = await mkdtemp(join(tmpdir(), "bragger-selfhost-"));

const safeConfig = `name = "brag-tracker-alice"\n\n[vars]\nSITE_URL = "https://bragger-alice.example"\nSIGNUP_MODE = "single-user"\nCLASSIFIER_PROVIDER = "heuristic"\nMCP_OAUTH = "off"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "brag_tracker_alice"\ndatabase_id = "11111111-1111-4111-8111-111111111111"\n`;
const productionConfig = safeConfig
  .replace('name = "brag-tracker-alice"', 'name = "brag-tracker"')
  .replace('brag_tracker_alice', 'brag_tracker')
  .replace('11111111-1111-4111-8111-111111111111', '8def16fa-6db1-4615-8001-94c34e2353d7')
  .replace('https://bragger-alice.example', 'https://bragger.online');
const safePath = join(tempDir, "wrangler.selfhost.safe.toml");
const productionPath = join(tempDir, "wrangler.selfhost.production.toml");

try {
  await writeFile(safePath, safeConfig);
  await writeFile(productionPath, productionConfig);

  const accepted = await run(safePath);
  assert(accepted.code === 0, `safe fixture should pass (exit ${accepted.code})`);
  assert(accepted.stdout.includes("Self-host config accepted"), "safe fixture should report acceptance");

  const rejected = await run(productionPath);
  assert(rejected.code === 1, `production fixture should fail validation (exit ${rejected.code})`);
  for (const marker of ["production Worker name", "production database name", "production D1 database ID", "production site"]) {
    assert(rejected.stderr.includes(marker), `production fixture should report ${marker}`);
  }

  console.log("Self-host config guard fixtures passed.");
} finally {
  await rm(tempDir, { recursive: true, force: true });
}

function run(configPath) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [validator, configPath], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => resolve({ code, stdout, stderr }));
  });
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
