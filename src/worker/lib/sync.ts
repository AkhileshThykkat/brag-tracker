import type { Achievement, AchievementInput, Env, Kind } from "../types";
import { readJsonBody } from "./limits";
import { json } from "./http";
import { validateInput } from "./achievements";
import { logAchievement, reviseAchievement } from "./achievements_service";

export const MAX_SYNC_BATCH = 100;
export const DEFAULT_SYNC_LIMIT = 100;
const MAX_CLIENT_MUTATION_ID = 160;

type MutationOperation = "create" | "update" | "delete";
type ChangeOperation = "upsert" | "delete";
type MutationStatus = "applied" | "duplicate" | "conflict" | "rejected" | "would-apply";

export interface SyncMutation {
  client_mutation_id: string;
  operation: MutationOperation;
  achievement_id?: number;
  data?: AchievementInput;
  base_revision?: number;
}

export interface SyncChange {
  operation: ChangeOperation;
  achievement_id: number;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
  achievement: Achievement | null;
}

interface SyncMutationResult {
  client_mutation_id: string;
  operation: MutationOperation;
  status: MutationStatus;
  achievement_id?: number;
  revision?: number;
  reason?: string;
  change?: SyncChange | null;
  server_change?: SyncChange | null;
}

interface SyncRequest {
  cursor: number;
  limit: number;
  dry_run: boolean;
  mutations: SyncMutation[];
}

interface SyncResponse {
  cursor: number;
  has_more: boolean;
  changes: SyncChange[];
  dry_run: boolean;
  results: SyncMutationResult[];
}

interface AchievementRow {
  id: number;
  user_id: number;
  title: string;
  summary: string;
  what_i_did: string;
  impact: string;
  skills: string;
  complexity: string;
  project: string;
  links: string;
  status: string;
  occurred_on: string;
  created_at: string;
  sort_order: number;
  kind: Kind;
  revision: number;
  updated_at: string | null;
  deleted_at: string | null;
  classification_source?: string;
  classification_version?: string;
  classification_confidence?: number | null;
  review_state?: "approved" | "needs-review";
}

interface ChangeRow {
  user_id: number;
  revision: number;
  achievement_id: number;
  operation: ChangeOperation;
  updated_at: string;
  deleted_at: string | null;
  record_json: string | null;
}

interface ReceiptRow {
  request_hash: string;
  result_json: string;
}

export class SyncError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "SyncError";
    this.status = status;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function integer(value: unknown, field: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || Number(value) < minimum) {
    throw new SyncError(`${field} must be an integer >= ${minimum}`);
  }
  return Number(value);
}

function parseJsonArray(raw: string): any[] {
  try {
    const value = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function rowToAchievement(row: AchievementRow, revision = row.revision, updatedAt = row.updated_at ?? row.created_at): Achievement {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    what_i_did: row.what_i_did,
    impact: row.impact,
    skills: parseJsonArray(row.skills),
    complexity: row.complexity,
    project: row.project,
    links: parseJsonArray(row.links),
    status: row.status,
    occurred_on: row.occurred_on,
    created_at: row.created_at,
    kind: row.kind,
    revision,
    updated_at: updatedAt,
    deleted_at: row.deleted_at,
    ...(row.sort_order === undefined ? {} : { sort_order: row.sort_order }),
    ...(row.classification_source === undefined ? {} : { classification_source: row.classification_source }),
    ...(row.classification_version === undefined ? {} : { classification_version: row.classification_version }),
    ...(row.classification_confidence === undefined ? {} : { classification_confidence: row.classification_confidence }),
    ...(row.review_state === undefined ? {} : { review_state: row.review_state }),
  };
}

function changeFromAchievement(row: AchievementRow): SyncChange {
  const updatedAt = row.updated_at ?? row.created_at;
  return {
    operation: row.deleted_at ? "delete" : "upsert",
    achievement_id: row.id,
    revision: row.revision,
    updated_at: updatedAt,
    deleted_at: row.deleted_at,
    achievement: row.deleted_at ? null : rowToAchievement(row, row.revision, updatedAt),
  };
}

function changeFromStoredRow(row: ChangeRow): SyncChange {
  if (row.operation === "delete") {
    return {
      operation: "delete",
      achievement_id: row.achievement_id,
      revision: row.revision,
      updated_at: row.updated_at,
      deleted_at: row.deleted_at,
      achievement: null,
    };
  }
  if (!row.record_json) throw new SyncError("stored sync change is missing its record", 500);
  try {
    return {
      operation: "upsert",
      achievement_id: row.achievement_id,
      revision: row.revision,
      updated_at: row.updated_at,
      deleted_at: null,
      achievement: JSON.parse(row.record_json) as Achievement,
    };
  } catch {
    throw new SyncError("stored sync change is invalid", 500);
  }
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value as Record<string, unknown>)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value);
}

async function requestHash(mutation: SyncMutation): Promise<string> {
  const bytes = new TextEncoder().encode(stableStringify(mutation));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function normalizedInput(value: unknown): AchievementInput {
  if (!isRecord(value)) throw new SyncError("mutation data must be an object");
  const allowed = [
    "title",
    "summary",
    "what_i_did",
    "impact",
    "skills",
    "complexity",
    "project",
    "links",
    "status",
    "occurred_on",
  ] as const;
  const result: Record<string, unknown> = {};
  for (const key of allowed) if (key in value) result[key] = value[key];
  return result as unknown as AchievementInput;
}

export function parseSyncMutation(value: unknown, index: number): SyncMutation {
  if (!isRecord(value)) throw new SyncError(`mutation ${index} must be an object`);
  const id = value.client_mutation_id;
  if (typeof id !== "string" || !id.trim() || id.length > MAX_CLIENT_MUTATION_ID) {
    throw new SyncError(`mutation ${index} client_mutation_id must be 1-${MAX_CLIENT_MUTATION_ID} characters`);
  }
  if (value.operation !== "create" && value.operation !== "update" && value.operation !== "delete") {
    throw new SyncError(`mutation ${index} operation must be create, update, or delete`);
  }
  const mutation: SyncMutation = { client_mutation_id: id, operation: value.operation };
  if (value.achievement_id !== undefined) mutation.achievement_id = integer(value.achievement_id, `mutation ${index} achievement_id`, 1);
  if (value.base_revision !== undefined) mutation.base_revision = integer(value.base_revision, `mutation ${index} base_revision`);
  if (value.data !== undefined) mutation.data = normalizedInput(value.data);
  if ((mutation.operation === "create" || mutation.operation === "update") && mutation.data === undefined) {
    throw new SyncError(`mutation ${index} data is required for ${mutation.operation}`);
  }
  if (mutation.operation === "delete" && mutation.data !== undefined) throw new SyncError(`mutation ${index} delete cannot include data`);
  if (mutation.operation === "create" && mutation.achievement_id !== undefined) throw new SyncError(`mutation ${index} create cannot include achievement_id`);
  if ((mutation.operation === "update" || mutation.operation === "delete") && mutation.achievement_id === undefined) {
    throw new SyncError(`mutation ${index} achievement_id is required for ${mutation.operation}`);
  }
  return mutation;
}

export function parseSyncRequest(body: Record<string, unknown>): SyncRequest {
  const cursor = body.cursor === undefined ? 0 : integer(body.cursor, "cursor");
  const limit = body.limit === undefined ? DEFAULT_SYNC_LIMIT : integer(body.limit, "limit", 1);
  if (limit > MAX_SYNC_BATCH) throw new SyncError(`limit cannot exceed ${MAX_SYNC_BATCH}`);
  if (body.dry_run !== undefined && typeof body.dry_run !== "boolean") throw new SyncError("dry_run must be a boolean");
  if (body.mutations !== undefined && !Array.isArray(body.mutations)) throw new SyncError("mutations must be an array");
  const raw = (body.mutations as unknown[] | undefined) ?? [];
  if (raw.length > MAX_SYNC_BATCH) throw new SyncError(`mutations cannot exceed ${MAX_SYNC_BATCH}`);
  return {
    cursor,
    limit,
    dry_run: body.dry_run === true,
    mutations: raw.map(parseSyncMutation),
  };
}

async function userRevision(env: Env, userId: number): Promise<number> {
  const row = await env.DB.prepare("SELECT sync_revision FROM users WHERE id = ?").bind(userId).first<{ sync_revision: number }>();
  if (!row) throw new SyncError("user was not found", 401);
  return Number(row.sync_revision ?? 0);
}

async function nextRevision(env: Env, userId: number): Promise<number> {
  const updated = await env.DB.prepare("UPDATE users SET sync_revision = sync_revision + 1 WHERE id = ?").bind(userId).run();
  if ((updated.meta.changes ?? 0) !== 1) throw new SyncError("user was not found", 401);
  return userRevision(env, userId);
}

async function currentRow(env: Env, userId: number, id: number | undefined): Promise<AchievementRow | null> {
  if (id === undefined) return null;
  return (await env.DB.prepare("SELECT * FROM achievements WHERE user_id = ? AND id = ?").bind(userId, id).first<AchievementRow>()) ?? null;
}

async function currentChange(env: Env, userId: number, id: number | undefined): Promise<SyncChange | null> {
  const row = await currentRow(env, userId, id);
  if (row) return changeFromAchievement(row);
  if (id === undefined) return null;
  const stored = await env.DB.prepare(
    `SELECT user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json
     FROM sync_changes WHERE user_id = ? AND achievement_id = ? ORDER BY revision DESC LIMIT 1`,
  ).bind(userId, id).first<ChangeRow>();
  return stored ? changeFromStoredRow(stored) : null;
}

async function readReceipt(env: Env, userId: number, mutation: SyncMutation): Promise<SyncMutationResult | null> {
  const row = await env.DB.prepare(
    "SELECT request_hash, result_json FROM sync_mutation_receipts WHERE user_id = ? AND client_mutation_id = ?",
  ).bind(userId, mutation.client_mutation_id).first<ReceiptRow>();
  if (!row) return null;
  if (row.request_hash !== await requestHash(mutation)) {
    throw new SyncError("client_mutation_id was already used for a different mutation", 409);
  }
  try {
    return { ...(JSON.parse(row.result_json) as SyncMutationResult), status: "duplicate" };
  } catch {
    throw new SyncError("stored sync receipt is invalid", 500);
  }
}

function baseRevisionMatches(mutation: SyncMutation, current: SyncChange | null): boolean {
  if (mutation.operation === "create") return mutation.base_revision === undefined || mutation.base_revision === 0;
  return mutation.base_revision !== undefined && current !== null && mutation.base_revision === current.revision;
}

function conflict(mutation: SyncMutation, current: SyncChange | null, reason: string): SyncMutationResult {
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
  if (mutation.operation === "create") return validateInput(mutation.data ?? {}, true);
  if (mutation.operation === "update") return validateInput(mutation.data ?? {}, false);
  return null;
}

function achievementSnapshot(achievement: Achievement): string {
  return JSON.stringify(achievement);
}

function achievementContent(achievement: Achievement): Record<string, unknown> {
  return {
    id: achievement.id,
    title: achievement.title,
    summary: achievement.summary,
    what_i_did: achievement.what_i_did,
    impact: achievement.impact,
    skills: achievement.skills,
    complexity: achievement.complexity,
    project: achievement.project,
    links: achievement.links,
    status: achievement.status,
    occurred_on: achievement.occurred_on,
    created_at: achievement.created_at,
    kind: achievement.kind,
  };
}

async function reconcileExistingWrites(env: Env, userId: number): Promise<void> {
  const rows = await env.DB.prepare("SELECT * FROM achievements WHERE user_id = ? ORDER BY id ASC").bind(userId).all<AchievementRow>();
  for (const row of rows.results ?? []) {
    const current = rowToAchievement(row, row.revision, row.updated_at ?? row.created_at);
    const latest = await env.DB.prepare(
      `SELECT user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json
       FROM sync_changes WHERE user_id = ? AND achievement_id = ? ORDER BY revision DESC LIMIT 1`,
    ).bind(userId, row.id).first<ChangeRow>();
    let changed = row.revision === 0 || !latest;
    if (!changed && latest?.operation === "upsert" && latest.record_json) {
      try {
        const previous = JSON.parse(latest.record_json) as Achievement;
        changed = stableStringify(achievementContent(previous)) !== stableStringify(achievementContent(current));
      } catch {
        throw new SyncError("stored sync change is invalid", 500);
      }
    }
    if (!changed) continue;

    const revision = await nextRevision(env, userId);
    const updatedAt = row.updated_at ?? new Date().toISOString();
    const achievement = { ...current, revision, updated_at: updatedAt, deleted_at: null };
    const change: SyncChange = { operation: "upsert", achievement_id: row.id, revision, updated_at: updatedAt, deleted_at: null, achievement };
    await env.DB.batch([
      env.DB.prepare("UPDATE achievements SET revision = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(revision, updatedAt, row.id, userId),
      env.DB.prepare(
        `INSERT INTO sync_changes(user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json)
         VALUES (?, ?, ?, 'upsert', ?, NULL, ?)`,
      ).bind(userId, revision, row.id, updatedAt, achievementSnapshot(change.achievement!)),
    ]);
  }
}

async function writeChange(
  env: Env,
  userId: number,
  change: SyncChange,
  mutation: SyncMutation,
  result: SyncMutationResult,
  metadataSql: D1PreparedStatement,
): Promise<void> {
  await env.DB.batch([
    metadataSql,
    env.DB.prepare(
      `INSERT INTO sync_changes(user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      userId,
      change.revision,
      change.achievement_id,
      change.operation,
      change.updated_at,
      change.deleted_at,
      change.achievement ? achievementSnapshot(change.achievement) : null,
    ),
    env.DB.prepare(
      `INSERT INTO sync_mutation_receipts(user_id, client_mutation_id, request_hash, result_json)
       VALUES (?, ?, ?, ?)`,
    ).bind(userId, mutation.client_mutation_id, await requestHash(mutation), JSON.stringify(result)),
  ]);
}

async function executeMutation(env: Env, userId: number, mutation: SyncMutation, force: boolean, dryRun: boolean): Promise<SyncMutationResult> {
  const current = await currentChange(env, userId, mutation.achievement_id);
  const validationError = validateMutation(mutation);
  if (validationError) {
    return { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "rejected", achievement_id: mutation.achievement_id, reason: validationError, server_change: current };
  }
  if (!force && !baseRevisionMatches(mutation, current)) {
    const reason = mutation.operation === "create"
      ? "create mutations must use base_revision 0 or omit it"
      : current?.deleted_at
        ? "the server record is deleted"
        : mutation.base_revision === undefined
          ? "base_revision is required"
          : "base_revision does not match the server revision";
    return conflict(mutation, current, reason);
  }
  if (mutation.operation === "update" && current?.deleted_at) return conflict(mutation, current, "the server record is deleted");
  if (mutation.operation === "delete" && current?.deleted_at) return conflict(mutation, current, "the server record is already deleted");
  if (mutation.operation !== "create" && !current) {
    return { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "rejected", achievement_id: mutation.achievement_id, reason: "achievement was not found for this user" };
  }
  if (dryRun) {
    return { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "would-apply", achievement_id: mutation.achievement_id, reason: "mutation passed validation and revision checks", server_change: current };
  }

  if (mutation.operation === "create") {
    const created = await logAchievement(env, userId, mutation.data!);
    const revision = await nextRevision(env, userId);
    const updatedAt = new Date().toISOString();
    const achievement = { ...created.achievement, revision, updated_at: updatedAt, deleted_at: null };
    const change: SyncChange = { operation: "upsert", achievement_id: achievement.id, revision, updated_at: updatedAt, deleted_at: null, achievement };
    const result: SyncMutationResult = { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "applied", achievement_id: achievement.id, revision, change };
    await writeChange(env, userId, change, mutation, result, env.DB.prepare("UPDATE achievements SET revision = ?, updated_at = ? WHERE id = ? AND user_id = ?").bind(revision, updatedAt, achievement.id, userId));
    return result;
  }

  if (mutation.operation === "update") {
    const updated = await reviseAchievement(env, userId, mutation.achievement_id!, mutation.data!);
    if (!updated) return conflict(mutation, current, "the record changed or was deleted before update");
    const revision = await nextRevision(env, userId);
    const updatedAt = new Date().toISOString();
    const achievement = { ...updated.achievement, revision, updated_at: updatedAt, deleted_at: null };
    const change: SyncChange = { operation: "upsert", achievement_id: achievement.id, revision, updated_at: updatedAt, deleted_at: null, achievement };
    const result: SyncMutationResult = { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "applied", achievement_id: achievement.id, revision, change };
    await writeChange(env, userId, change, mutation, result, env.DB.prepare("UPDATE achievements SET revision = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL").bind(revision, updatedAt, achievement.id, userId));
    return result;
  }

  const revision = await nextRevision(env, userId);
  const updatedAt = new Date().toISOString();
  const change: SyncChange = { operation: "delete", achievement_id: mutation.achievement_id!, revision, updated_at: updatedAt, deleted_at: updatedAt, achievement: null };
  const result: SyncMutationResult = { client_mutation_id: mutation.client_mutation_id, operation: mutation.operation, status: "applied", achievement_id: mutation.achievement_id, revision, change };
  // Existing API and MCP readers intentionally use the pre-sync achievement
  // queries. Keep their delete behavior unchanged by removing the primary row;
  // the durable tombstone in sync_changes is the hosted sync record.
  await writeChange(env, userId, change, mutation, result, env.DB.prepare(
    "DELETE FROM achievements WHERE id = ? AND user_id = ?",
  ).bind(mutation.achievement_id!, userId));
  return result;
}

async function pull(env: Env, userId: number, cursor: number, limit: number): Promise<{ cursor: number; has_more: boolean; changes: SyncChange[] }> {
  const currentRevision = await userRevision(env, userId);
  if (cursor > currentRevision) throw new SyncError("cursor is ahead of the server");
  const rows = await env.DB.prepare(
    "SELECT user_id, revision, achievement_id, operation, updated_at, deleted_at, record_json FROM sync_changes WHERE user_id = ? AND revision > ? ORDER BY revision ASC LIMIT ?",
  ).bind(userId, cursor, limit).all<ChangeRow>();
  const changes: SyncChange[] = [];
  for (const row of rows.results ?? []) {
    if (row.operation === "delete") {
      changes.push({ operation: "delete", achievement_id: row.achievement_id, revision: row.revision, updated_at: row.updated_at, deleted_at: row.deleted_at, achievement: null });
      continue;
    }
    if (row.record_json) {
      try {
        changes.push({ operation: "upsert", achievement_id: row.achievement_id, revision: row.revision, updated_at: row.updated_at, deleted_at: null, achievement: JSON.parse(row.record_json) as Achievement });
        continue;
      } catch {
        throw new SyncError("stored sync change is invalid", 500);
      }
    }
    // 0007 intentionally leaves legacy rows snapshotless; hydrate those rows
    // from the current tenant-scoped record so the first pull still works.
    const legacy = await currentRow(env, userId, row.achievement_id);
    if (legacy && !legacy.deleted_at) {
      changes.push({
        operation: "upsert",
        achievement_id: row.achievement_id,
        revision: row.revision,
        updated_at: row.updated_at,
        deleted_at: null,
        achievement: rowToAchievement(legacy, row.revision, row.updated_at),
      });
    } else {
      changes.push({
        operation: "delete",
        achievement_id: row.achievement_id,
        revision: row.revision,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
        achievement: null,
      });
    }
  }
  const nextCursor = changes.length ? changes[changes.length - 1].revision : cursor;
  return { cursor: nextCursor, has_more: nextCursor < currentRevision, changes };
}

export async function sync(env: Env, userId: number, request: SyncRequest): Promise<SyncResponse> {
  await userRevision(env, userId);
  // This runs only because the caller explicitly opted into /api/sync. It
  // makes pre-sync REST/MCP writes visible without changing those contracts.
  await reconcileExistingWrites(env, userId);
  const results: SyncMutationResult[] = [];
  for (const mutation of request.mutations) {
    const duplicate = await readReceipt(env, userId, mutation);
    if (duplicate) {
      results.push(duplicate);
      continue;
    }
    const result = await executeMutation(env, userId, mutation, false, request.dry_run);
    results.push(result);
  }
  if (!request.dry_run) {
    for (let index = 0; index < request.mutations.length; index++) {
      const mutation = request.mutations[index];
      const result = results[index];
      if (result.status === "duplicate" || result.status === "would-apply") continue;
      // A receipt is inserted after the change. It is intentionally separate from
      // the achievement write because D1 has no cross-statement transaction API;
      // the unique key still makes retries deterministic.
      await env.DB.prepare(
        `INSERT OR IGNORE INTO sync_mutation_receipts(user_id, client_mutation_id, request_hash, result_json)
         VALUES (?, ?, ?, ?)`,
      ).bind(userId, mutation.client_mutation_id, await requestHash(mutation), JSON.stringify(result)).run();
    }
  }
  return { ...(await pull(env, userId, request.cursor, request.limit)), dry_run: request.dry_run, results };
}

async function resolution(env: Env, userId: number, body: Record<string, unknown>): Promise<Record<string, unknown>> {
  const strategy = body.strategy;
  if (strategy !== "keep-local" && strategy !== "keep-server") throw new SyncError("strategy must be keep-local or keep-server");
  const id = integer(body.achievement_id ?? (isRecord(body.mutation) ? body.mutation.achievement_id : undefined), "achievement_id", 1);
  const serverChange = await currentChange(env, userId, id);
  if (!serverChange) throw new SyncError("achievement was not found for this user", 404);
  if (strategy === "keep-server") return { strategy, change: serverChange };
  if (!isRecord(body.mutation)) throw new SyncError("mutation is required");
  const mutation = parseSyncMutation(body.mutation, 0);
  if (mutation.operation === "create" || mutation.achievement_id !== id) throw new SyncError("keep-local must target the supplied achievement_id");
  const duplicate = await readReceipt(env, userId, mutation);
  const result = duplicate ?? await executeMutation(env, userId, mutation, true, false);
  if (!duplicate && result.status === "applied") {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO sync_mutation_receipts(user_id, client_mutation_id, request_hash, result_json)
       VALUES (?, ?, ?, ?)`,
    ).bind(userId, mutation.client_mutation_id, await requestHash(mutation), JSON.stringify(result)).run();
  }
  return { strategy, result, change: result.change ?? await currentChange(env, userId, id) };
}

export async function handleSyncRequest(req: Request, env: Env, userId: number, url: URL): Promise<Response> {
  if (req.method !== "GET" && req.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: "GET, POST" });
  try {
    let body: Record<string, unknown>;
    if (req.method === "GET") {
      body = { cursor: url.searchParams.get("cursor") === null ? 0 : Number(url.searchParams.get("cursor")), limit: url.searchParams.get("limit") === null ? DEFAULT_SYNC_LIMIT : Number(url.searchParams.get("limit")) };
    } else {
      const parsed = await readJsonBody<Record<string, unknown>>(req);
      if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "request body too large" : "invalid json body" }, parsed.reason === "too_large" ? 413 : 400);
      if (!isRecord(parsed.value)) return json({ error: "invalid json body" }, 400);
      body = parsed.value;
    }
    const response = await sync(env, userId, parseSyncRequest(body));
    return json(response, 200, { "cache-control": "no-store" });
  } catch (error) {
    const status = error instanceof SyncError ? error.status : 500;
    return json({ error: error instanceof Error && status < 500 ? error.message : "sync request failed" }, status);
  }
}

export async function handleSyncResolution(req: Request, env: Env, userId: number, url: URL): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405, { allow: "POST" });
  try {
    const parsed = await readJsonBody<Record<string, unknown>>(req);
    if (!parsed.ok) return json({ error: parsed.reason === "too_large" ? "request body too large" : "invalid json body" }, parsed.reason === "too_large" ? 413 : 400);
    if (!isRecord(parsed.value)) return json({ error: "invalid json body" }, 400);
    const pathStrategy = url.pathname.match(/^\/api\/sync\/resolve\/(keep-local|keep-server)$/)?.[1];
    const body = { ...parsed.value, ...(pathStrategy && parsed.value.strategy === undefined ? { strategy: pathStrategy } : {}) };
    return json(await resolution(env, userId, body), 200, { "cache-control": "no-store" });
  } catch (error) {
    const status = error instanceof SyncError ? error.status : 500;
    return json({ error: error instanceof Error && status < 500 ? error.message : "sync resolution failed" }, status);
  }
}
