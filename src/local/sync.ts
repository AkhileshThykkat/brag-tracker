import { createHash } from "node:crypto";
import type { LocalDatabase } from "./database.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { LocalStore, validateAchievementInput } from "./store.ts";
import type {
  AchievementInput,
  SyncChange,
  SyncMutation,
  SyncMutationResult,
  SyncResponse,
  SyncResolutionStrategy,
} from "./types.ts";

export const MAX_SYNC_BATCH = 100;
export const DEFAULT_SYNC_LIMIT = 100;
const MAX_CLIENT_MUTATION_ID = 160;

export class LocalSyncError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "LocalSyncError";
    this.status = status;
  }
}

interface SyncRequest {
  cursor: number;
  limit: number;
  dry_run: boolean;
  mutations: SyncMutation[];
}

interface StoredReceipt {
  request_hash: string;
  result_json: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown, field: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum) throw new LocalSyncError(`${field} must be an integer >= ${minimum}`);
  return Number(value);
}

function normalizedInput(value: unknown): AchievementInput {
  if (!isRecord(value)) throw new LocalSyncError("mutation data must be an object");
  const allowed = ["title", "summary", "what_i_did", "impact", "skills", "complexity", "project", "links", "status", "occurred_on"] as const;
  const input: Record<string, unknown> = {};
  for (const key of allowed) if (key in value) input[key] = value[key];
  return input as unknown as AchievementInput;
}

export function parseSyncMutation(value: unknown, index: number): SyncMutation {
  if (!isRecord(value)) throw new LocalSyncError(`mutation ${index} must be an object`);
  const clientMutationId = value.client_mutation_id;
  if (typeof clientMutationId !== "string" || !clientMutationId.trim() || clientMutationId.length > MAX_CLIENT_MUTATION_ID) {
    throw new LocalSyncError(`mutation ${index} client_mutation_id must be 1-${MAX_CLIENT_MUTATION_ID} characters`);
  }
  if (value.operation !== "create" && value.operation !== "update" && value.operation !== "delete") {
    throw new LocalSyncError(`mutation ${index} operation must be create, update, or delete`);
  }
  const mutation: SyncMutation = {
    client_mutation_id: clientMutationId,
    operation: value.operation,
  };
  if (value.achievement_id !== undefined) mutation.achievement_id = integer(value.achievement_id, `mutation ${index} achievement_id`, 1);
  if (value.base_revision !== undefined) mutation.base_revision = integer(value.base_revision, `mutation ${index} base_revision`);
  if (value.data !== undefined) mutation.data = normalizedInput(value.data);
  if ((mutation.operation === "update" || mutation.operation === "create") && mutation.data === undefined) {
    throw new LocalSyncError(`mutation ${index} data is required for ${mutation.operation}`);
  }
  if (mutation.operation === "delete" && mutation.data !== undefined) throw new LocalSyncError(`mutation ${index} delete cannot include data`);
  if (mutation.operation === "create" && mutation.achievement_id !== undefined) throw new LocalSyncError(`mutation ${index} create cannot include achievement_id`);
  if ((mutation.operation === "update" || mutation.operation === "delete") && mutation.achievement_id === undefined) {
    throw new LocalSyncError(`mutation ${index} achievement_id is required for ${mutation.operation}`);
  }
  return mutation;
}

export function parseSyncRequest(body: Record<string, unknown>): SyncRequest {
  const cursor = body.cursor === undefined ? 0 : integer(body.cursor, "cursor");
  const limit = body.limit === undefined ? DEFAULT_SYNC_LIMIT : integer(body.limit, "limit", 1);
  if (limit > MAX_SYNC_BATCH) throw new LocalSyncError(`limit cannot exceed ${MAX_SYNC_BATCH}`);
  const dryRun = body.dry_run === undefined ? false : body.dry_run;
  if (typeof dryRun !== "boolean") throw new LocalSyncError("dry_run must be a boolean");
  if (body.mutations !== undefined && !Array.isArray(body.mutations)) throw new LocalSyncError("mutations must be an array");
  const rawMutations = (body.mutations as unknown[] | undefined) ?? [];
  if (rawMutations.length > MAX_SYNC_BATCH) throw new LocalSyncError(`mutations cannot exceed ${MAX_SYNC_BATCH}`);
  return {
    cursor,
    limit,
    dry_run: dryRun,
    mutations: rawMutations.map(parseSyncMutation),
  };
}

function requestHash(mutation: SyncMutation): string {
  return createHash("sha256").update(JSON.stringify(mutation)).digest("hex");
}

function readReceipt(database: LocalDatabase, userId: number, mutation: SyncMutation): SyncMutationResult | null {
  const receipt = database.get<StoredReceipt>(
    "SELECT request_hash, result_json FROM local_sync_receipts WHERE user_id = ? AND client_mutation_id = ?",
    userId,
    mutation.client_mutation_id,
  );
  if (!receipt) return null;
  if (receipt.request_hash !== requestHash(mutation)) throw new LocalSyncError("client_mutation_id was already used for a different mutation", 409);
  let result: SyncMutationResult;
  try {
    result = JSON.parse(receipt.result_json) as SyncMutationResult;
  } catch {
    throw new LocalSyncError("stored sync receipt is invalid", 500);
  }
  return { ...result, status: "duplicate" };
}

function storeReceipt(database: LocalDatabase, userId: number, mutation: SyncMutation, result: SyncMutationResult): void {
  database.run(
    `INSERT INTO local_sync_receipts(user_id, client_mutation_id, request_hash, result_json)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id, client_mutation_id) DO NOTHING`,
    userId,
    mutation.client_mutation_id,
    requestHash(mutation),
    JSON.stringify(result),
  );
}

function currentChange(store: LocalStore, userId: number, id: number | undefined): SyncChange | null {
  return id === undefined ? null : store.getSyncChange(userId, id);
}

function baseRevisionMatches(mutation: SyncMutation, current: SyncChange | null): boolean {
  if (mutation.operation === "create") return mutation.base_revision === undefined || mutation.base_revision === 0;
  return mutation.base_revision !== undefined && current !== null && mutation.base_revision === current.revision;
}

function conflictResult(mutation: SyncMutation, current: SyncChange | null, reason: string): SyncMutationResult {
  return {
    client_mutation_id: mutation.client_mutation_id,
    operation: mutation.operation,
    status: "conflict",
    achievement_id: mutation.achievement_id,
    reason,
    server_change: current,
  };
}

function validateMutation(mutation: SyncMutation): string | null {
  if (mutation.operation === "create" && mutation.data) return validateAchievementInput(mutation.data, true);
  if (mutation.operation === "update" && mutation.data) return validateAchievementInput(mutation.data, false);
  return null;
}

function executeMutation(
  store: LocalStore,
  userId: number,
  mutation: SyncMutation,
  force: boolean,
  dryRun: boolean,
): SyncMutationResult {
  const current = currentChange(store, userId, mutation.achievement_id);
  const validationError = validateMutation(mutation);
  if (validationError) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      operation: mutation.operation,
      status: "rejected",
      achievement_id: mutation.achievement_id,
      reason: validationError,
      server_change: current,
    };
  }
  if (!force && !baseRevisionMatches(mutation, current)) {
    const reason = mutation.operation === "create"
      ? "create mutations must use base_revision 0 or omit it"
      : current?.deleted_at
        ? "the server record is deleted"
        : mutation.base_revision === undefined
          ? "base_revision is required"
          : "base_revision does not match the server revision";
    return conflictResult(mutation, current, reason);
  }
  if (mutation.operation === "update" && current?.deleted_at) return conflictResult(mutation, current, "the server record is deleted");
  if (mutation.operation === "delete" && current?.deleted_at) return conflictResult(mutation, current, "the server record is already deleted");
  if (mutation.operation !== "create" && !current) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      operation: mutation.operation,
      status: "rejected",
      achievement_id: mutation.achievement_id,
      reason: "achievement was not found for this user",
    };
  }
  if (dryRun) {
    return {
      client_mutation_id: mutation.client_mutation_id,
      operation: mutation.operation,
      status: "would-apply",
      achievement_id: mutation.achievement_id,
      reason: "mutation passed validation and revision checks",
      server_change: current,
    };
  }

  if (mutation.operation === "create") {
    const created = store.createAchievement(userId, mutation.data!);
    return {
      client_mutation_id: mutation.client_mutation_id,
      operation: mutation.operation,
      status: "applied",
      achievement_id: created.id,
      revision: created.revision,
      change: store.getSyncChange(userId, created.id),
    };
  }
  if (mutation.operation === "update") {
    const updated = store.updateAchievement(userId, mutation.achievement_id!, mutation.data!);
    if (!updated) return conflictResult(mutation, current, "the record changed or was deleted before update");
    return {
      client_mutation_id: mutation.client_mutation_id,
      operation: mutation.operation,
      status: "applied",
      achievement_id: updated.id,
      revision: updated.revision,
      change: store.getSyncChange(userId, updated.id),
    };
  }
  const deleted = store.deleteAchievement(userId, mutation.achievement_id!);
  if (!deleted) return conflictResult(mutation, current, "the record changed or was deleted before delete");
  return {
    client_mutation_id: mutation.client_mutation_id,
    operation: mutation.operation,
    status: "applied",
    achievement_id: mutation.achievement_id,
    revision: store.getSyncChange(userId, mutation.achievement_id!)?.revision,
    change: store.getSyncChange(userId, mutation.achievement_id!),
  };
}

function pull(store: LocalStore, userId: number, cursor: number, limit: number): SyncResponse {
  const page = store.listSyncChanges(userId, cursor, limit);
  return { ...page, dry_run: false, results: [] };
}

export function sync(database: LocalDatabase, store: LocalStore, userId: number, request: SyncRequest): SyncResponse {
  const existing = database.get<{ sync_revision: number }>("SELECT sync_revision FROM users WHERE id = ?", userId);
  if (!existing) throw new LocalSyncError("user was not found", 401);
  if (request.cursor > existing.sync_revision) throw new LocalSyncError("cursor is ahead of the server", 400);

  const run = (): SyncMutationResult[] => {
    const results: SyncMutationResult[] = [];
    for (const mutation of request.mutations) {
      const duplicate = readReceipt(database, userId, mutation);
      if (duplicate) {
        results.push(duplicate);
        continue;
      }
      const result = executeMutation(store, userId, mutation, false, request.dry_run);
      results.push(result);
      if (!request.dry_run) storeReceipt(database, userId, mutation, result);
    }
    return results;
  };

  const results = request.dry_run ? run() : database.transaction(run);
  const page = store.listSyncChanges(userId, request.cursor, request.limit);
  return {
    ...page,
    dry_run: request.dry_run,
    results,
  };
}

function resolutionMutation(body: Record<string, unknown>): SyncMutation {
  const value = body.mutation ?? body;
  if (!isRecord(value)) throw new LocalSyncError("mutation is required");
  return parseSyncMutation(value, 0);
}

export function resolveSyncConflict(database: LocalDatabase, store: LocalStore, userId: number, body: Record<string, unknown>): Record<string, unknown> {
  const strategy = body.strategy;
  if (strategy !== "keep-local" && strategy !== "keep-server") throw new LocalSyncError("strategy must be keep-local or keep-server");
  const id = integer(body.achievement_id ?? (isRecord(body.mutation) ? body.mutation.achievement_id : undefined), "achievement_id", 1);
  const serverChange = store.getSyncChange(userId, id);
  if (!serverChange) throw new LocalSyncError("achievement was not found for this user", 404);
  if (strategy === "keep-server") return { strategy: "keep-server" satisfies SyncResolutionStrategy, change: serverChange };

  const mutation = resolutionMutation(body);
  if (mutation.operation === "create" || mutation.achievement_id !== id) throw new LocalSyncError("keep-local must target the supplied achievement_id");
  const run = () => {
    const duplicate = readReceipt(database, userId, mutation);
    if (duplicate) return duplicate;
    const result = executeMutation(store, userId, mutation, true, false);
    if (result.status === "applied") storeReceipt(database, userId, mutation, result);
    return result;
  };
  const result = database.transaction(run);
  return { strategy: "keep-local" satisfies SyncResolutionStrategy, result, change: result.change ?? store.getSyncChange(userId, id) };
}
