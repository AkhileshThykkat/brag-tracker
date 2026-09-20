import { readdir } from "node:fs/promises";
import { spawn } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

async function findTests(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await findTests(path)));
    } else if (entry.isFile() && entry.name.endsWith(".test.mjs")) {
      files.push(path);
    }
  }

  return files;
}

const testFiles = (await findTests(resolve(root, "tests"))).sort();
if (testFiles.length === 0) {
  console.error("CI test discovery found no tests under tests/");
  process.exit(1);
}

console.log(`Running ${testFiles.length} Node test files.`);
const child = spawn(process.execPath, ["--test", ...testFiles], {
  cwd: root,
  stdio: "inherit",
});

child.on("error", (error) => {
  console.error(`Unable to start Node tests: ${error.message}`);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  if (signal) {
    console.error(`Node tests terminated by ${signal}.`);
    process.exitCode = 1;
  } else {
    process.exitCode = code ?? 1;
  }
});
