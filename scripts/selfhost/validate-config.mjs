#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import { basename, resolve } from "node:path";

const PRODUCTION_WORKER_NAMES = new Set([
  process.env.BRAG_PRODUCTION_WORKER_NAME || "brag-tracker",
]);
const PRODUCTION_DATABASE_NAMES = new Set([
  process.env.BRAG_PRODUCTION_D1_DATABASE_NAME || "brag_tracker",
]);
const PRODUCTION_DATABASE_IDS = new Set([
  (process.env.BRAG_PRODUCTION_D1_DATABASE_ID || "8def16fa-6db1-4615-8001-94c34e2353d7").toLowerCase(),
]);
const PRODUCTION_SITE_ORIGIN = normalizeOrigin(
  process.env.BRAG_PRODUCTION_SITE_URL || "https://bragger.online",
);

const args = process.argv.slice(2);
const allowPlaceholders = args.includes("--allow-placeholders");
const configArg = args.find((arg) => !arg.startsWith("--"));

if (!configArg || args.includes("--help") || args.includes("-h")) {
  printUsage();
  process.exit(configArg ? 0 : 2);
}

const configPath = resolve(configArg);
const configName = basename(configPath);
if (!configName.startsWith("wrangler.selfhost") || !configName.endsWith(".toml")) {
  fail(`refusing to validate ${configName}: pass a wrangler.selfhost*.toml file`);
}

let source;
try {
  source = await readFile(configPath, "utf8");
} catch (error) {
  fail(`cannot read ${configPath}: ${error.message}`);
}

const parsed = parseRelevantToml(source);
const errors = [];

if (!parsed.name) {
  errors.push("missing top-level name");
} else if (PRODUCTION_WORKER_NAMES.has(parsed.name)) {
  errors.push(`Worker name ${JSON.stringify(parsed.name)} is the production Worker name`);
}

if (parsed.d1.length === 0) {
  errors.push("missing [[d1_databases]] binding");
}

for (const [index, database] of parsed.d1.entries()) {
  const label = `D1 binding ${index + 1}`;
  if (!database.binding) errors.push(`${label} is missing binding`);
  if (!database.database_name) {
    errors.push(`${label} is missing database_name`);
  } else if (PRODUCTION_DATABASE_NAMES.has(database.database_name)) {
    errors.push(`${label} uses the production database name ${JSON.stringify(database.database_name)}`);
  }
  if (!database.database_id) {
    errors.push(`${label} is missing database_id`);
  } else if (PRODUCTION_DATABASE_IDS.has(database.database_id.toLowerCase())) {
    errors.push(`${label} uses the production D1 database ID`);
  } else if (isPlaceholder(database.database_id) && !allowPlaceholders) {
    errors.push(`${label} still has a placeholder database_id; replace it before deploying`);
  }
}

const siteUrl = parsed.vars.SITE_URL;
if (!siteUrl) {
  errors.push("[vars].SITE_URL is required");
} else {
  let origin;
  try {
    origin = normalizeOrigin(siteUrl);
  } catch {
    errors.push(`[vars].SITE_URL is not a valid absolute URL: ${JSON.stringify(siteUrl)}`);
  }
  if (origin === PRODUCTION_SITE_ORIGIN) {
    errors.push(`[vars].SITE_URL points at the production site ${JSON.stringify(PRODUCTION_SITE_ORIGIN)}`);
  }
  if (isPlaceholder(siteUrl) && !allowPlaceholders) {
    errors.push("[vars].SITE_URL still has a placeholder; replace it before deploying");
  }
}

for (const [key, allowed] of [
  ["SIGNUP_MODE", new Set(["open", "allowlist", "single-user"])],
  ["CLASSIFIER_PROVIDER", new Set(["workers-ai", "heuristic", "none"])],
  ["MCP_OAUTH", new Set(["on", "off"])],
]) {
  const value = parsed.vars[key];
  if (value && !allowed.has(value)) {
    errors.push(`[vars].${key} must be one of ${[...allowed].join(", ")}; received ${JSON.stringify(value)}`);
  }
}

if (errors.length > 0) {
  console.error(`Self-host config rejected: ${configPath}`);
  for (const error of errors) console.error(`- ${error}`);
  process.exit(1);
}

console.log(`Self-host config accepted: ${configPath}`);
if (allowPlaceholders) console.log("Template placeholders were allowed for this validation.");

function parseRelevantToml(sourceText) {
  let section = "";
  const result = { name: undefined, vars: {}, d1: [] };
  let currentDatabase;

  for (const rawLine of sourceText.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const table = line.match(/^\[\[([^\]]+)\]\]$/);
    if (table) {
      section = table[1];
      if (section === "d1_databases") {
        currentDatabase = {};
        result.d1.push(currentDatabase);
      } else {
        currentDatabase = undefined;
      }
      continue;
    }

    const singleTable = line.match(/^\[([^\]]+)\]$/);
    if (singleTable) {
      section = singleTable[1];
      currentDatabase = undefined;
      continue;
    }

    const assignment = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/);
    if (!assignment) continue;
    const [, key, rawValue] = assignment;
    const value = parseTomlString(rawValue);
    if (value === undefined) continue;

    if (!section && key === "name") result.name = value;
    else if (section === "vars") result.vars[key] = value;
    else if (section === "d1_databases" && currentDatabase) currentDatabase[key] = value;
  }

  return result;
}

function parseTomlString(rawValue) {
  const quoted = rawValue.match(/^(["'])(.*?)\1(?:\s+#.*)?$/);
  if (quoted) return quoted[2];
  const bare = rawValue.match(/^([^#\s]+)(?:\s+#.*)?$/);
  return bare?.[1];
}

function normalizeOrigin(value) {
  const url = new URL(value);
  if (!/^https?:$/.test(url.protocol)) throw new Error("SITE_URL must use HTTP(S)");
  return url.origin.toLowerCase();
}

function isPlaceholder(value) {
  return /REPLACE_WITH|replace-with|example\.com|your-domain|CHANGE_ME|<[^>]+>/i.test(value);
}

function printUsage() {
  console.log("Usage: node scripts/selfhost/validate-config.mjs <wrangler.selfhost.toml> [--allow-placeholders]");
  console.log("       node scripts/selfhost/validate-config.mjs wrangler.selfhost.example.toml --allow-placeholders");
}

function fail(message) {
  console.error(`Self-host config rejected: ${message}`);
  process.exit(2);
}
