import test from "node:test";
import assert from "node:assert/strict";
import {
  EXPECTED_MCP_TOOLS,
  assertJsonRpcEnvelope,
  mcpFixtureList,
  validateFixtureCatalog,
} from "./fixtures.mjs";

test("MCP fixture catalog is internally valid", () => {
  assert.equal(validateFixtureCatalog(), true);
  assert.equal(mcpFixtureList.length, 7);
});

test("MCP fixture catalog covers the required transport cases", () => {
  assert.deepEqual(
    mcpFixtureList.map((fixture) => fixture.name),
    ["initialize", "ping", "tools/list", "notifications/initialized", "batch", "empty body", "malformed JSON"],
  );
});

test("expected MCP tool contract remains explicit", () => {
  assert.deepEqual(EXPECTED_MCP_TOOLS, [
    "log_achievement",
    "list_achievements",
    "update_achievement",
    "delete_achievement",
    "rearrange_achievements",
    "export_achievements",
  ]);
});

test("JSON-RPC response assertion rejects non-envelopes", () => {
  assertJsonRpcEnvelope({ jsonrpc: "2.0", id: 1, result: {} });
  assert.throws(() => assertJsonRpcEnvelope([]), /expected a JSON object/);
  assert.throws(() => assertJsonRpcEnvelope({ jsonrpc: "1.0" }), /expected jsonrpc=2.0/);
});
