import { readFile } from "node:fs/promises";

const { openLocalDatabase } = await import("../../src/local/database.ts");
const { loadLocalConfig } = await import("../../src/local/config.ts");
const { LocalStore } = await import("../../src/local/store.ts");
const { applyImport, planImport, resolveLocalOwnerId } = await import("../../src/local/portability.ts");

function usage(message) {
  if (message) console.error(`Error: ${message}`);
  console.error("Usage: node --experimental-strip-types scripts/local/import.mjs BACKUP.json [--dry-run | --apply --plan-hash HASH] [--database PATH]");
  process.exitCode = 2;
}

const args = process.argv.slice(2);
let backupPath;
let databasePath = loadLocalConfig().databasePath;
let mode = "dry-run";
let planHash;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (!arg.startsWith("--") && !backupPath) backupPath = arg;
  else if (arg === "--database") databasePath = args[++index] ?? usage("--database needs a path");
  else if (arg === "--dry-run") mode = "dry-run";
  else if (arg === "--apply") mode = "apply";
  else if (arg === "--plan-hash") planHash = args[++index] ?? usage("--plan-hash needs a value");
  else usage(`unknown argument: ${arg}`);
}
if (!backupPath) usage("a backup path is required");
if (mode === "apply" && !planHash) usage("--apply requires the plan hash printed by a previous --dry-run");
if (process.exitCode) process.exit(process.exitCode);

const database = await openLocalDatabase(databasePath);
try {
  const value = JSON.parse(await readFile(backupPath, "utf8"));
  const store = new LocalStore(database);
  const ownerId = resolveLocalOwnerId(database);
  const report = mode === "apply" ? applyImport(database, store, ownerId, value, planHash) : planImport(database, store, ownerId, value);
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  database.close();
}
