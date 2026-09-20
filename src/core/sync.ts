import type { Achievement, AchievementId, AchievementPatch, Timestamp, UserId } from "./types";
import type { ValidationIssue, ValidationResult } from "./validation";

export const SYNC_ENTITY = "achievement" as const;
export type SyncOperation = "create" | "update" | "delete";
export type SyncConflictReason =
  | "version-mismatch"
  | "deleted-on-server"
  | "invalid-mutation"
  | "ownership-mismatch";

export interface SyncMutation {
  mutationId: string;
  clientId: string;
  userId: UserId;
  entity: typeof SYNC_ENTITY;
  operation: SyncOperation;
  entityId: AchievementId;
  baseVersion: number | null;
  payload: AchievementPatch | null;
  createdAt: Timestamp;
}

export interface SyncCursor {
  userId: UserId;
  value: string;
  issuedAt: Timestamp;
}

export interface SyncPullRequest {
  userId: UserId;
  cursor: SyncCursor | null;
  limit: number;
}

export interface SyncPullResult {
  userId: UserId;
  cursor: SyncCursor;
  mutations: SyncMutation[];
  hasMore: boolean;
}

export interface SyncConflict {
  conflictId: string;
  userId: UserId;
  mutationId: string;
  entity: typeof SYNC_ENTITY;
  entityId: AchievementId;
  reason: SyncConflictReason;
  expectedVersion: number | null;
  actualVersion: number | null;
  serverRecord: Achievement | null;
  detectedAt: Timestamp;
}

export type SyncApplyStatus = "applied" | "duplicate" | "conflict" | "rejected";

export interface SyncApplyResult {
  userId: UserId;
  mutationId: string;
  status: SyncApplyStatus;
  record: Achievement | null;
  conflict: SyncConflict | null;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const syncIssue = (path: string, message: string): ValidationIssue => ({ path, code: "invalid_value", message });

/** Runtime guard for the wire contract. It deliberately does not validate the
 * achievement payload; the achievement validator owns that contract. */
export function validateSyncMutation(value: unknown): ValidationResult<SyncMutation> {
  if (!isRecord(value)) return { ok: false, issues: [syncIssue("", "sync mutation must be an object")] };
  const requiredStrings = ["mutationId", "clientId", "userId", "entityId", "createdAt"];
  const issues = requiredStrings.flatMap((field) =>
    typeof value[field] === "string" && value[field] !== ""
      ? []
      : [syncIssue(field, `${field} must be a non-empty string`)],
  );
  if (value.entity !== SYNC_ENTITY) issues.push(syncIssue("entity", `entity must be ${SYNC_ENTITY}`));
  if (value.operation !== "create" && value.operation !== "update" && value.operation !== "delete") {
    issues.push(syncIssue("operation", "operation must be create, update, or delete"));
  }
  if (value.baseVersion !== null && (typeof value.baseVersion !== "number" || !Number.isInteger(value.baseVersion) || value.baseVersion < 0)) {
    issues.push(syncIssue("baseVersion", "baseVersion must be null or a non-negative integer"));
  }
  if (value.operation === "delete" && value.payload !== null) issues.push(syncIssue("payload", "delete mutations must have a null payload"));
  if (value.operation !== "delete" && (!isRecord(value.payload) || value.payload === null)) {
    issues.push(syncIssue("payload", "create and update mutations require an object payload"));
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, value: value as unknown as SyncMutation };
}
