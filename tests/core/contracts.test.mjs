import assert from "node:assert/strict";
import test from "node:test";
import { EXPORT_SCHEMA, EXPORT_VERSION, isExportEnvelope } from "../../src/core/export.ts";
import { validateSyncMutation } from "../../src/core/sync.ts";

test("export envelopes have an explicit, versioned wire identity", () => {
  const envelope = {
    schema: EXPORT_SCHEMA,
    version: EXPORT_VERSION,
    exportedAt: "2026-09-20T00:00:00.000Z",
    source: { runtime: "local" },
    owner: { id: "user-1", name: "Owner", email: "owner@example.test" },
    records: [],
  };

  assert.equal(isExportEnvelope(envelope), true);
  assert.equal(isExportEnvelope({ ...envelope, version: 2 }), false);
  assert.equal(isExportEnvelope({ ...envelope, schema: "other.export" }), false);
});

test("sync mutations require tenant identity and operation-specific payloads", () => {
  const base = {
    mutationId: "mutation-1",
    clientId: "client-1",
    userId: "user-1",
    entity: "achievement",
    operation: "update",
    entityId: "achievement-1",
    baseVersion: 3,
    payload: { summary: "Updated" },
    createdAt: "2026-09-20T00:00:00.000Z",
  };

  assert.equal(validateSyncMutation(base).ok, true);
  assert.equal(validateSyncMutation({ ...base, userId: "" }).ok, false);
  assert.equal(validateSyncMutation({ ...base, operation: "delete", payload: {} }).ok, false);
  assert.equal(validateSyncMutation({ ...base, baseVersion: -1 }).ok, false);
});

