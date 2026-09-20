import { writeFile } from "node:fs/promises";

const { openLocalDatabase } = await import("../../src/local/database.ts");
const { loadLocalConfig } = await import("../../src/local/config.ts");
const { LocalStore } = await import("../../src/local/store.ts");
const { createBackup } = await import("../../src/local/portability.ts");

function usage(message) {
  if (message) console.error(`Error: ${message}`);
  console.error("Usage: node --experimental-strip-types scripts/local/backup.mjs [--database PATH] [--output PATH]");
  process.exitCode = 2;
}

const args = process.argv.slice(2);
let databasePath = loadLocalConfig().databasePath;
let outputPath;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === "--database") databasePath = args[++index] ?? usage("--database needs a path");
  else if (arg === "--output") outputPath = args[++index] ?? usage("--output needs a path");
  else usage(`unknown argument: ${arg}`);
}
if (process.exitCode) process.exit(process.exitCode);

const database = await openLocalDatabase(databasePath);
try {
  const backup = createBackup(database, new LocalStore(database));
  const output = `${JSON.stringify(backup, null, 2)}\n`;
  if (outputPath) await writeFile(outputPath, output, { encoding: "utf8", mode: 0o600 });
  else process.stdout.write(output);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
} finally {
  database.close();
}
