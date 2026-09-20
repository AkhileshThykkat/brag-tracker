import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

function read(relativePath) {
  const path = resolve(root, relativePath);
  if (!existsSync(path)) throw new Error(`missing ${relativePath}`);
  return readFileSync(path, "utf8");
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function staticChecks() {
  const dockerfile = read("Dockerfile");
  const compose = read("compose.yaml");
  const dockerignore = read(".dockerignore");
  const docs = read("docs/docker.md");

  assert(/^FROM node:22[-\w.]*/m.test(dockerfile), "Dockerfile must use Node 22");
  assert(dockerfile.includes("COPY --chown=node:node src/local ./src/local"), "Dockerfile must copy the local runtime");
  assert(dockerfile.includes('DATABASE_PATH=/data/bragger.sqlite'), "Dockerfile must persist SQLite under /data");
  assert(dockerfile.includes('CMD ["node", "--experimental-strip-types", "src/local/index.ts"]'), "Dockerfile must use the local TypeScript entrypoint");
  assert(dockerfile.includes("HEALTHCHECK"), "Dockerfile must define a healthcheck");
  assert(compose.includes('127.0.0.1:${BRAGGER_PORT:-8787}:8787'), "Compose must bind the published port to loopback");
  assert(compose.includes("bragger_data:/data"), "Compose must mount the persistent /data volume");
  assert(compose.includes('MCP_OAUTH: "off"'), "Compose must disable MCP OAuth in local mode");
  assert(compose.includes("NETWORK_MODE: offline"), "Compose must use offline mode");
  assert(dockerignore.includes(".env"), "Docker build context must exclude secrets");
  assert(dockerignore.includes("data"), "Docker build context must exclude local data");
  assert(docs.includes("docker compose up --build"), "Docker documentation must include the startup command");
  assert(docs.includes("/setup"), "Docker documentation must describe first-run setup");
}

function hasDocker() {
  return spawnSync("docker", ["version"], { stdio: "ignore" }).status === 0;
}

function runDocker(args) {
  return execFileSync("docker", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
}

function freePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      server.close(() => resolvePort(typeof address === "object" && address ? address.port : 0));
    });
  });
}

async function waitForHealth(port, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastError = "not ready";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/health`);
      const body = await response.json();
      if (response.ok && body.status === "ok" && body.database === "ok" && body.network === "offline") return body;
      lastError = `unexpected health response: ${JSON.stringify(body)}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  throw new Error(`container did not become healthy: ${lastError}`);
}

async function dockerChecks() {
  const suffix = `${process.pid}-${Date.now()}`;
  const image = `bragger-local-smoke:${suffix}`;
  const container = `bragger-local-smoke-${suffix}`;
  const volume = `bragger-local-smoke-data-${suffix}`;
  const port = await freePort();
  try {
    console.log(`Docker detected; building ${image}`);
    runDocker(["build", "--tag", image, "."]);
    runDocker([
      "run",
      "--detach",
      "--name",
      container,
      "--publish",
      `127.0.0.1:${port}:8787`,
      "--volume",
      `${volume}:/data`,
      image,
    ]);
    const health = await waitForHealth(port);
    assert(health.service === "brag-tracker-local", "container health service mismatch");

    const setupResponse = await fetch(`http://127.0.0.1:${port}/setup`, { headers: { accept: "application/json" } });
    const setup = await setupResponse.json();
    assert(setupResponse.ok && setup.setup_required === true, "fresh container must expose the setup path");
    console.log("Docker build, persistent volume mount, healthcheck, offline mode, and setup path passed.");
  } finally {
    spawnSync("docker", ["rm", "--force", container], { cwd: root, stdio: "ignore" });
    spawnSync("docker", ["volume", "rm", volume], { cwd: root, stdio: "ignore" });
    spawnSync("docker", ["rmi", "--force", image], { cwd: root, stdio: "ignore" });
  }
}

try {
  staticChecks();
  console.log("Static Docker packaging checks passed.");
  if (hasDocker()) {
    await dockerChecks();
  } else {
    console.log("Docker is unavailable; skipped image and runtime checks.");
  }
} catch (error) {
  console.error(`Docker smoke test failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
