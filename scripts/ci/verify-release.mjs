import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

const eventPath = process.env.GITHUB_EVENT_PATH;
const event = eventPath ? JSON.parse(await readFile(eventPath, "utf8")) : undefined;
const explicitTag = process.argv[2];
const tag = explicitTag ?? event?.release?.tag_name ?? process.env.GITHUB_REF_NAME;
if (!tag || !/^v\d+\.\d+\.\d+(?:[-.][0-9A-Za-z.-]+)?$/.test(tag)) {
  fail(`release tag must match vMAJOR.MINOR.PATCH; received ${tag || "none"}`);
}

const workflow = await readFile(resolve(".github/workflows/publish-container.yml"), "utf8");
const requiredMarkers = [
  "release:",
  "types: [published]",
  "github.event.release.tag_name",
  "packages: write",
  "secrets.GITHUB_TOKEN",
  "push: true",
];

for (const marker of requiredMarkers) {
  if (!workflow.includes(marker)) fail(`GHCR workflow is missing required release marker: ${marker}`);
}

if (workflow.includes("CLOUDFLARE_API_TOKEN") || workflow.includes("wrangler deploy")) {
  fail("GHCR publishing workflow must not deploy the hosted Worker");
}

if (eventPath && !explicitTag) {
  if (event.action !== "published") fail("GitHub release event must have action=published");
  if (event.release?.tag_name !== tag) fail("release event tag does not match the verified tag");
}

console.log(`Release verification passed for ${tag}. GHCR publishing is gated by the tagged release workflow.`);

function fail(message) {
  console.error(`Release verification failed: ${message}`);
  process.exit(1);
}
