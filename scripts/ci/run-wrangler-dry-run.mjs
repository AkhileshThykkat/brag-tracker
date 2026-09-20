import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(new URL("../..", import.meta.url).pathname);
const outputDirectory = await mkdtemp(join(tmpdir(), "bragger-wrangler-dry-run-"));
const environment = { ...process.env };

for (const name of [
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_API_KEY",
  "CLOUDFLARE_EMAIL",
  "CLOUDFLARE_ACCOUNT_ID",
]) {
  delete environment[name];
}

try {
  console.log("Running Wrangler in dry-run mode with Cloudflare credentials removed.");
  const child = spawn(
    process.platform === "win32" ? "pnpm.cmd" : "pnpm",
    ["exec", "wrangler", "deploy", "--dry-run", "--outdir", outputDirectory],
    { cwd: root, env: environment, stdio: "inherit" },
  );

  await new Promise((resolvePromise, reject) => {
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      if (signal) reject(new Error(`Wrangler dry-run terminated by ${signal}`));
      else if (code !== 0) reject(new Error(`Wrangler dry-run exited with code ${code}`));
      else resolvePromise();
    });
  });
} finally {
  await rm(outputDirectory, { recursive: true, force: true });
}

console.log("Wrangler dry-run passed; no deployment was attempted.");
