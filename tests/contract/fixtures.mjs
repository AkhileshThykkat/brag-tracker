/**
 * Dependency-free JSON-RPC fixtures for the Streamable HTTP MCP contract.
 *
 * Keep these as plain data so they can be consumed by node:test, the HTTP
 * runner, or another language without duplicating protocol edge cases.
 */

export const EXPECTED_MCP_TOOLS = [
  "log_achievement",
  "list_achievements",
  "update_achievement",
  "delete_achievement",
  "rearrange_achievements",
  "export_achievements",
];

export const mcpFixtures = Object.freeze({
  initialize: {
    name: "initialize",
    body: {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2024-11-05",
        capabilities: {},
        clientInfo: { name: "bragger-contract-tests", version: "1.0.0" },
      },
    },
    expected: { kind: "response", status: 200, method: "initialize" },
  },
  ping: {
    name: "ping",
    body: { jsonrpc: "2.0", id: 2, method: "ping" },
    expected: { kind: "response", status: 200, method: "ping" },
  },
  toolsList: {
    name: "tools/list",
    body: { jsonrpc: "2.0", id: 3, method: "tools/list" },
    expected: { kind: "response", status: 200, method: "tools/list" },
  },
  notification: {
    name: "notifications/initialized",
    body: { jsonrpc: "2.0", method: "notifications/initialized" },
    expected: { kind: "notification", status: 202 },
  },
  batch: {
    name: "batch",
    body: [
      { jsonrpc: "2.0", id: 10, method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 11, method: "tools/list" },
    ],
    expected: { kind: "batch", status: 200, responseIds: [10, 11] },
  },
  empty: {
    name: "empty body",
    rawBody: "",
    expected: { kind: "error", status: 400, code: -32600 },
  },
  malformed: {
    name: "malformed JSON",
    rawBody: "{\"jsonrpc\":\"2.0\",",
    expected: { kind: "error", status: 400, code: -32700 },
  },
});

export const mcpFixtureList = Object.freeze(Object.values(mcpFixtures));

export function jsonBody(value) {
  return JSON.stringify(value);
}

export function fixtureBody(fixture) {
  return fixture.rawBody ?? jsonBody(fixture.body);
}

export function assertJsonRpcEnvelope(value, label = "response") {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label}: expected a JSON object`);
  }
  if (value.jsonrpc !== "2.0") {
    throw new Error(`${label}: expected jsonrpc=2.0`);
  }
  return value;
}

export function validateFixtureCatalog() {
  const ids = new Set();
  for (const fixture of mcpFixtureList) {
    if (!fixture.name || !fixture.expected) throw new Error("fixture is missing name or expected metadata");
    if (fixture.body === undefined && fixture.rawBody === undefined) {
      throw new Error(`${fixture.name}: missing body`);
    }
    if (fixture.body !== undefined && fixture.rawBody !== undefined) {
      throw new Error(`${fixture.name}: body and rawBody are mutually exclusive`);
    }
    if (fixture.body && !Array.isArray(fixture.body) && fixture.body.id !== undefined) {
      if (ids.has(fixture.body.id)) throw new Error(`${fixture.name}: duplicate request id`);
      ids.add(fixture.body.id);
    }
  }
  return true;
}
