#!/usr/bin/env node

import assert from "node:assert/strict";
import {
  EXPECTED_MCP_TOOLS,
  assertJsonRpcEnvelope,
  fixtureBody,
  mcpFixtures,
  validateFixtureCatalog,
} from "../../tests/contract/fixtures.mjs";

const baseUrl = process.env.BRAGGER_TEST_BASE_URL?.trim().replace(/\/$/, "");
const bearerToken = process.env.BRAGGER_TEST_BEARER_TOKEN?.trim();

function pass(message) {
  console.log(`  ✓ ${message}`);
}

function skip(message) {
  console.log(`  - ${message}`);
}

function fail(message) {
  throw new Error(message);
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    fail(`${label}: expected JSON, received ${JSON.stringify(text.slice(0, 200))}`);
  }
}

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`, options);
  } catch (error) {
    fail(
      `Could not reach ${baseUrl}. Start the Worker first (for example: pnpm dev), then rerun with ` +
        `BRAGGER_TEST_BASE_URL=${baseUrl}. ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  const text = await response.text();
  return { response, text };
}

function jsonRequest(body, headers = {}) {
  return {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: fixtureBody(body),
  };
}

function assertErrorResponse(payload, fixture) {
  assertJsonRpcEnvelope(payload, fixture.name);
  assert.equal(payload.error?.code, fixture.expected.code, `${fixture.name}: JSON-RPC error code`);
}

async function checkHealth() {
  const { response, text } = await request("/health");
  const payload = parseJson(text, "GET /health");
  assert.ok([200, 503].includes(response.status), `GET /health: unexpected HTTP ${response.status}`);
  assert.deepEqual(Object.keys(payload).sort(), ["database", "service", "status"]);
  assert.equal(payload.service, "brag-tracker");
  if (response.status === 200) {
    assert.deepEqual(payload, { status: "ok", service: "brag-tracker", database: "ok" });
  } else {
    assert.deepEqual(payload, { status: "degraded", service: "brag-tracker", database: "unavailable" });
  }
  pass(`GET /health -> ${response.status} (${payload.status})`);
}

async function checkUnauthenticatedMcp() {
  const { response, text } = await request("/mcp", jsonRequest(mcpFixtures.initialize));
  if (response.status === 401) {
    const challenge = response.headers.get("www-authenticate") ?? "";
    assert.match(challenge, /^Bearer /i, "unauthenticated /mcp: WWW-Authenticate Bearer challenge");
    pass("POST /mcp without credentials -> 401 with Bearer challenge");
    return false;
  }
  if (response.status === 200) {
    pass("POST /mcp without credentials -> 200 (local DEV_EMAIL bypass)");
    return true;
  }
  fail(`POST /mcp without credentials: expected 401 or local 200, received ${response.status}: ${text.slice(0, 200)}`);
}

async function checkAuthenticatedMcp() {
  const auth = bearerToken ? { authorization: `Bearer ${bearerToken}` } : {};
  const cases = [
    [mcpFixtures.initialize, (payload) => {
      assertJsonRpcEnvelope(payload, "initialize");
      assert.equal(payload.id, 1);
      assert.equal(payload.result?.serverInfo?.name, "brag-tracker");
      assert.ok(payload.result?.capabilities?.tools);
    }],
    [mcpFixtures.ping, (payload) => {
      assertJsonRpcEnvelope(payload, "ping");
      assert.equal(payload.id, 2);
      assert.deepEqual(payload.result, {});
    }],
    [mcpFixtures.toolsList, (payload) => {
      assertJsonRpcEnvelope(payload, "tools/list");
      const names = payload.result?.tools?.map((tool) => tool.name);
      assert.deepEqual(names, EXPECTED_MCP_TOOLS);
    }],
  ];

  for (const [fixture, validate] of cases) {
    const { response, text } = await request("/mcp", jsonRequest(fixture, auth));
    assert.equal(response.status, fixture.expected.status, `${fixture.name}: HTTP status`);
    validate(parseJson(text, fixture.name));
    pass(`POST /mcp ${fixture.name}`);
  }

  for (const fixture of [mcpFixtures.empty, mcpFixtures.malformed]) {
    const { response, text } = await request("/mcp", jsonRequest(fixture, auth));
    assert.equal(response.status, fixture.expected.status, `${fixture.name}: HTTP status`);
    assertErrorResponse(parseJson(text, fixture.name), fixture);
    pass(`POST /mcp ${fixture.name}`);
  }

  {
    const fixture = mcpFixtures.notification;
    const { response, text } = await request("/mcp", jsonRequest(fixture, auth));
    assert.equal(response.status, fixture.expected.status, "notification: HTTP status");
    assert.equal(text, "", "notification: response body");
    pass("POST /mcp notification -> 202 with empty body");
  }

  {
    const fixture = mcpFixtures.batch;
    const { response, text } = await request("/mcp", jsonRequest(fixture, auth));
    assert.equal(response.status, fixture.expected.status, "batch: HTTP status");
    const payload = parseJson(text, "batch");
    assert.ok(Array.isArray(payload), "batch: expected response array");
    assert.deepEqual(payload.map((item) => item.id), fixture.expected.responseIds);
    pass("POST /mcp batch omits the notification response");
  }
}

async function main() {
  validateFixtureCatalog();
  console.log("Contract fixture validation");
  pass("fixture catalog is valid");

  if (!baseUrl) {
    console.log("\nHTTP contract checks skipped.");
    console.log("Prerequisite: start a Worker and set BRAGGER_TEST_BASE_URL, for example:");
    console.log("  pnpm dev");
    console.log("  BRAGGER_TEST_BASE_URL=http://localhost:8787 node scripts/contract/run.mjs");
    return;
  }

  console.log(`\nHTTP contract checks against ${baseUrl}`);
  await checkHealth();
  const localOrAuthenticated = await checkUnauthenticatedMcp();
  if (!localOrAuthenticated && !bearerToken) {
    skip("authenticated MCP cases require BRAGGER_TEST_BEARER_TOKEN or a local DEV_EMAIL bypass");
    return;
  }
  await checkAuthenticatedMcp();
}

main().catch((error) => {
  console.error(`\nContract check failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
