import type { Achievement, AchievementInput, AchievementPatch, AchievementStatus, AchievementKind } from "../core/types";
import type { ValidationResult } from "../core/validation";

export class AdapterContractError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AdapterContractError";
    this.code = code;
  }
}

export function numericId(value: string, field: string): number {
  if (!/^[1-9]\d*$/.test(value)) throw new AdapterContractError("invalid_id", `${field} must be a positive numeric identifier`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed)) throw new AdapterContractError("invalid_id", `${field} is outside the safe integer range`);
  return parsed;
}

export function requiredUserId(userId: string): void {
  if (!userId.trim()) throw new AdapterContractError("missing_user", "userId is required for a tenant-scoped operation");
}

export function assertValid<T>(result: ValidationResult<T>): T {
  if (!result.ok) {
    throw new AdapterContractError(
      "invalid_input",
      result.issues.map((issue) => `${issue.path || "input"}: ${issue.message}`).join("; "),
    );
  }
  return result.value;
}

export function asStatus(value: string): AchievementStatus {
  return value === "in-progress" || value === "prototype" ? value : "shipped";
}

export function asKind(value: string): AchievementKind {
  return value === "personal" || value === "diary" ? value : "work";
}

export function parseJson<T>(value: string | null | undefined, fallback: T): T {
  try {
    return value == null ? fallback : (JSON.parse(value) as T);
  } catch {
    return fallback;
  }
}

export function mapAchievementRow(row: Record<string, unknown>, userId: string): Achievement {
  const id = String(row.id);
  const createdAt = String(row.created_at ?? new Date(0).toISOString());
  return {
    id,
    userId,
    title: String(row.title ?? ""),
    summary: String(row.summary ?? ""),
    whatIDid: String(row.what_i_did ?? ""),
    impact: String(row.impact ?? ""),
    skills: parseJson<string[]>(String(row.skills ?? "[]"), []),
    complexity: String(row.complexity ?? ""),
    project: String(row.project ?? ""),
    links: parseJson<{ label: string; url: string }[]>(String(row.links ?? "[]"), []),
    status: asStatus(String(row.status ?? "shipped")),
    occurredOn: String(row.occurred_on ?? createdAt.slice(0, 10)),
    createdAt,
    updatedAt: String(row.updated_at ?? createdAt),
    version: Number(row.revision ?? row.version ?? 1),
    sortOrder: Number(row.sort_order ?? 0),
    kind: asKind(String(row.kind ?? "work")),
    deletedAt: row.deleted_at == null ? null : String(row.deleted_at),
  };
}

export function inputToColumns(input: AchievementInput | AchievementPatch): Record<string, unknown> {
  const columns: Record<string, unknown> = {};
  if (input.title !== undefined) columns.title = input.title;
  if (input.summary !== undefined) columns.summary = input.summary;
  if (input.whatIDid !== undefined) columns.what_i_did = input.whatIDid;
  if (input.impact !== undefined) columns.impact = input.impact;
  if (input.skills !== undefined) columns.skills = JSON.stringify(input.skills);
  if (input.complexity !== undefined) columns.complexity = input.complexity;
  if (input.project !== undefined) columns.project = input.project;
  if (input.links !== undefined) columns.links = JSON.stringify(input.links);
  if (input.status !== undefined) columns.status = input.status;
  if (input.occurredOn !== undefined) columns.occurred_on = input.occurredOn;
  return columns;
}

export function cursorFor(achievement: Achievement): string {
  return encodeURIComponent(JSON.stringify({ sortOrder: achievement.sortOrder, occurredOn: achievement.occurredOn, id: achievement.id }));
}

export function readCursor(value: string | undefined): { sortOrder: number; occurredOn: string; id: number } | null {
  if (!value) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(value)) as Record<string, unknown>;
    if (
      typeof parsed.sortOrder !== "number" ||
      typeof parsed.occurredOn !== "string" ||
      typeof parsed.id !== "string" ||
      !/^[1-9]\d*$/.test(parsed.id)
    ) throw new Error("invalid cursor");
    return { sortOrder: parsed.sortOrder, occurredOn: parsed.occurredOn, id: Number(parsed.id) };
  } catch {
    throw new AdapterContractError("invalid_cursor", "cursor is invalid");
  }
}

export function pageLimit(value: number | undefined): number {
  if (value === undefined) return 50;
  if (!Number.isInteger(value) || value < 1) throw new AdapterContractError("invalid_limit", "limit must be a positive integer");
  return Math.min(value, 100);
}
