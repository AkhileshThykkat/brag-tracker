import { createHash, randomUUID } from "node:crypto";
import type { LocalDatabase } from "./database.ts";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { LocalStore, validateAchievementInput } from "./store.ts";
import type { Achievement, AchievementInput, Kind } from "./types.ts";

export const BACKUP_FORMAT = "bragger-local-backup" as const;
export const BACKUP_VERSION = 1 as const;

const PORTABILITY_INSTANCE_KEY = "portability_instance_id";
const MAX_RECORDS = 25_000;
const RECORD_KEYS = new Set([
  "source_id",
  "kind",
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
  "source_created_at",
  "sort_order",
]);
const KINDS = new Set<Kind>(["work", "personal", "diary"]);

export interface BackupAchievement {
  source_id: number;
  kind: Kind;
  title: string;
  summary: string;
  what_i_did: string;
  impact: string;
  skills: string[];
  complexity: string;
  project: string;
  links: { label: string; url: string }[];
  status: Achievement["status"];
  occurred_on: string;
  source_created_at: string;
  sort_order: number;
}

export interface BackupEnvelope {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  exported_at: string;
  source: { instance_id: string };
  records: BackupAchievement[];
}

interface RawBackupEnvelope {
  format?: unknown;
  version?: unknown;
  exported_at?: unknown;
  source?: unknown;
  records?: unknown;
}

export interface ImportDetail {
  index: number;
  source_id?: number;
  action: "create" | "skip" | "conflict" | "invalid";
  reason: string;
}

export interface ImportReport {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  dry_run: boolean;
  plan_hash: string;
  total_records: number;
  creates: number;
  skips: number;
  conflicts: number;
  invalid: number;
  applied: number;
  details: ImportDetail[];
}

interface NormalizedImportRecord {
  index: number;
  record: BackupAchievement;
  contentHash: string;
}

interface ImportPlan {
  envelope: BackupEnvelope;
  valid: NormalizedImportRecord[];
  invalid: ImportDetail[];
  decisions: Array<NormalizedImportRecord & { action: Exclude<ImportDetail["action"], "invalid">; reason: string; existingId?: number }>;
  report: ImportReport;
}

export class PortabilityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PortabilityError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasOnlyKeys(value: Record<string, unknown>, allowed: Set<string>): boolean {
  return Object.keys(value).every((key) => allowed.has(key));
}

function canonicalContent(value: Pick<BackupAchievement, "kind" | "title" | "summary" | "what_i_did" | "impact" | "skills" | "complexity" | "project" | "links" | "status" | "occurred_on">): string {
  return JSON.stringify({
    kind: value.kind,
    title: value.title,
    summary: value.summary,
    what_i_did: value.what_i_did,
    impact: value.impact,
    skills: value.skills,
    complexity: value.complexity,
    project: value.project,
    links: value.links,
    status: value.status,
    occurred_on: value.occurred_on,
  });
}

function contentHash(value: Pick<BackupAchievement, "kind" | "title" | "summary" | "what_i_did" | "impact" | "skills" | "complexity" | "project" | "links" | "status" | "occurred_on">): string {
  return createHash("sha256").update(canonicalContent(value)).digest("hex");
}

function hashPlan(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function normalizeRecord(value: unknown, index: number): BackupAchievement | string {
  if (!isRecord(value)) return "record must be an object";
  if (!hasOnlyKeys(value, RECORD_KEYS)) return "record contains unsupported fields";
  if (!Number.isSafeInteger(value.source_id) || Number(value.source_id) < 1) return "source_id must be a positive integer";
  if (typeof value.kind !== "string" || !KINDS.has(value.kind as Kind)) return "kind must be work, personal, or diary";

  const requiredStrings = ["title", "summary", "what_i_did", "impact", "complexity", "project", "occurred_on", "source_created_at"];
  for (const key of requiredStrings) {
    if (typeof value[key] !== "string") return `${key} must be a string`;
  }
  if (!Array.isArray(value.skills) || value.skills.some((item) => typeof item !== "string")) return "skills must be an array of strings";
  if (!Array.isArray(value.links) || value.links.some((item) => !isRecord(item) || typeof item.label !== "string" || typeof item.url !== "string")) {
    return "links must contain label and url strings";
  }
  if (!Number.isSafeInteger(value.sort_order) || Number(value.sort_order) < 0) return "sort_order must be a non-negative integer";
  if (value.status !== "shipped" && value.status !== "in-progress" && value.status !== "prototype") return "status is invalid";

  const sourceId = Number(value.source_id);
  const title = value.title as string;
  const summary = value.summary as string;
  const whatIDid = value.what_i_did as string;
  const impact = value.impact as string;
  const skills = value.skills as string[];
  const complexity = value.complexity as string;
  const project = value.project as string;
  const links = (value.links as Record<string, unknown>[]).map((link) => ({ label: link.label as string, url: link.url as string }));
  const status = value.status as Achievement["status"];
  const occurredOn = value.occurred_on as string;
  const sourceCreatedAt = value.source_created_at as string;
  const sortOrder = Number(value.sort_order);
  const input: AchievementInput = {
    title,
    summary,
    what_i_did: whatIDid,
    impact,
    skills,
    complexity,
    project,
    links,
    status,
    occurred_on: occurredOn,
  };
  const validationError = validateAchievementInput(input, true);
  if (validationError) return validationError;
  return {
    source_id: sourceId,
    kind: value.kind as Kind,
    ...input,
    what_i_did: input.what_i_did ?? "",
    impact: input.impact ?? "",
    skills: input.skills ?? [],
    complexity: input.complexity ?? "",
    project: input.project ?? "",
    links: input.links ?? [],
    status: input.status ?? "shipped",
    occurred_on: input.occurred_on!,
    source_created_at: sourceCreatedAt,
    sort_order: sortOrder,
  };
}

function parseEnvelope(value: unknown): { envelope: BackupEnvelope; records: NormalizedImportRecord[]; invalid: ImportDetail[] } {
  if (!isRecord(value)) throw new PortabilityError("backup must be a JSON object");
  const raw = value as RawBackupEnvelope;
  if (raw.format !== BACKUP_FORMAT) throw new PortabilityError(`backup format must be ${BACKUP_FORMAT}`);
  if (raw.version !== BACKUP_VERSION) throw new PortabilityError(`unsupported backup version: ${String(raw.version)}`);
  if (typeof raw.exported_at !== "string" || !raw.exported_at) throw new PortabilityError("exported_at is required");
  if (!isRecord(raw.source) || typeof raw.source.instance_id !== "string" || !raw.source.instance_id.trim()) {
    throw new PortabilityError("source.instance_id is required");
  }
  const source = raw.source as Record<string, unknown>;
  if (!Array.isArray(raw.records)) throw new PortabilityError("records must be an array");
  if (raw.records.length > MAX_RECORDS) throw new PortabilityError(`records cannot exceed ${MAX_RECORDS}`);

  const valid: NormalizedImportRecord[] = [];
  const invalid: ImportDetail[] = [];
  const sourceIds = new Set<number>();
  raw.records.forEach((item, index) => {
    const normalized = normalizeRecord(item, index);
    if (typeof normalized === "string") {
      const sourceId = isRecord(item) && Number.isSafeInteger(item.source_id) ? Number(item.source_id) : undefined;
      invalid.push({ index, source_id: sourceId, action: "invalid", reason: normalized });
      return;
    }
    if (sourceIds.has(normalized.source_id)) {
      invalid.push({ index, source_id: normalized.source_id, action: "invalid", reason: "source_id is duplicated in the backup" });
      return;
    }
    sourceIds.add(normalized.source_id);
    valid.push({ index, record: normalized, contentHash: contentHash(normalized) });
  });

  const envelope = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exported_at: raw.exported_at,
    source: { instance_id: source.instance_id as string },
    records: raw.records as BackupAchievement[],
  } satisfies BackupEnvelope;
  return { envelope, records: valid, invalid };
}

function ensurePortabilitySchema(database: LocalDatabase): string {
  database.db.exec(`
    CREATE TABLE IF NOT EXISTS local_portability_records (
      source_instance_id TEXT NOT NULL,
      source_record_id INTEGER NOT NULL,
      achievement_id INTEGER NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
      content_hash TEXT NOT NULL,
      imported_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (source_instance_id, source_record_id)
    );
    CREATE INDEX IF NOT EXISTS idx_local_portability_achievement
      ON local_portability_records(achievement_id);
  `);
  const existing = database.get<{ value: string }>("SELECT value FROM local_metadata WHERE key = ?", PORTABILITY_INSTANCE_KEY);
  if (existing?.value) return existing.value;
  const instanceId = randomUUID();
  database.run("INSERT OR IGNORE INTO local_metadata(key, value) VALUES (?, ?)", PORTABILITY_INSTANCE_KEY, instanceId);
  return database.get<{ value: string }>("SELECT value FROM local_metadata WHERE key = ?", PORTABILITY_INSTANCE_KEY)?.value ?? instanceId;
}

export function prepareLocalPortability(database: LocalDatabase): string {
  return ensurePortabilitySchema(database);
}

export function resolveLocalOwnerId(database: LocalDatabase): number {
  const users = database.all<{ id: number }>("SELECT id FROM users ORDER BY id ASC");
  if (users.length !== 1) throw new PortabilityError(`expected exactly one local owner, found ${users.length}`);
  return users[0].id;
}

function allAchievements(store: LocalStore, userId: number): Achievement[] {
  return [
    ...store.listAchievements(userId, { kind: "work" }),
    ...store.listAchievements(userId, { kind: "personal" }),
    ...store.listAchievements(userId, { kind: "diary" }),
  ];
}

function toBackupAchievement(achievement: Achievement): BackupAchievement {
  return {
    source_id: achievement.id,
    kind: achievement.kind,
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
    source_created_at: achievement.created_at,
    sort_order: achievement.sort_order,
  };
}

export function createBackup(database: LocalDatabase, store: LocalStore, userId = resolveLocalOwnerId(database)): BackupEnvelope {
  const instanceId = ensurePortabilitySchema(database);
  const records = allAchievements(store, userId).map(toBackupAchievement);
  database.transaction(() => {
    for (const record of records) {
      database.run(
        `INSERT INTO local_portability_records(source_instance_id, source_record_id, achievement_id, content_hash)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(source_instance_id, source_record_id) DO UPDATE SET
           achievement_id = excluded.achievement_id,
           content_hash = excluded.content_hash`,
        instanceId,
        record.source_id,
        record.source_id,
        contentHash(record),
      );
    }
  });
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exported_at: new Date().toISOString(), source: { instance_id: instanceId }, records };
}

function buildPlan(database: LocalDatabase, store: LocalStore, userId: number, value: unknown): ImportPlan {
  const parsed = parseEnvelope(value);
  const targetInstanceId = ensurePortabilitySchema(database);
  const existing = allAchievements(store, userId);
  const byHash = new Map<string, Achievement>();
  for (const achievement of existing) byHash.set(contentHash(toBackupAchievement(achievement)), achievement);

  const decisions: ImportPlan["decisions"] = [];
  for (const item of parsed.records) {
    const mapping = database.get<{ achievement_id: number; content_hash: string }>(
      `SELECT achievement_id, content_hash FROM local_portability_records
       WHERE source_instance_id = ? AND source_record_id = ?`,
      parsed.envelope.source.instance_id,
      item.record.source_id,
    );
    const sameSourceRecord = mapping ?? (parsed.envelope.source.instance_id === targetInstanceId
      ? database.get<{ achievement_id: number; content_hash: string }>(
          "SELECT id AS achievement_id, '' AS content_hash FROM achievements WHERE user_id = ? AND id = ?",
          userId,
          item.record.source_id,
        )
      : undefined);
    if (sameSourceRecord) {
      const sameContent = mapping ? sameSourceRecord.content_hash === item.contentHash : byHash.get(item.contentHash)?.id === sameSourceRecord.achievement_id;
      decisions.push({ ...item, action: sameContent ? "skip" : "conflict", reason: sameContent ? "already restored" : "source record changed", existingId: sameSourceRecord.achievement_id });
      continue;
    }
    const duplicate = byHash.get(item.contentHash);
    if (duplicate) {
      decisions.push({ ...item, action: "skip", reason: "identical content already exists", existingId: duplicate.id });
      continue;
    }
    decisions.push({ ...item, action: "create", reason: "new record" });
    byHash.set(item.contentHash, {
      id: -1,
      ...item.record,
      created_at: "",
      sort_order: item.record.sort_order,
    });
  }

  const details: ImportDetail[] = [
    ...decisions.map(({ index, record, action, reason }) => ({ index, source_id: record.source_id, action, reason })),
    ...parsed.invalid,
  ].sort((a, b) => a.index - b.index);
  const planHash = hashPlan({
    source: parsed.envelope.source,
    records: decisions.map(({ index, record, action, reason, existingId, contentHash: recordHash }) => ({
      index,
      source_id: record.source_id,
      action,
      reason,
      existing_id: existingId ?? null,
      content_hash: recordHash,
    })),
    invalid: parsed.invalid,
  });
  const report: ImportReport = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    dry_run: true,
    plan_hash: planHash,
    total_records: parsed.envelope.records.length,
    creates: decisions.filter((item) => item.action === "create").length,
    skips: decisions.filter((item) => item.action === "skip").length,
    conflicts: decisions.filter((item) => item.action === "conflict").length,
    invalid: parsed.invalid.length,
    applied: 0,
    details,
  };
  return { envelope: parsed.envelope, valid: parsed.records, invalid: parsed.invalid, decisions, report };
}

export function planImport(database: LocalDatabase, store: LocalStore, userId: number, value: unknown): ImportReport {
  ensurePortabilitySchema(database);
  return buildPlan(database, store, userId, value).report;
}

function toInput(record: BackupAchievement): AchievementInput {
  return {
    title: record.title,
    summary: record.summary,
    what_i_did: record.what_i_did,
    impact: record.impact,
    skills: record.skills,
    complexity: record.complexity,
    project: record.project,
    links: record.links,
    status: record.status,
    occurred_on: record.occurred_on,
  };
}

export function applyImport(database: LocalDatabase, store: LocalStore, userId: number, value: unknown, expectedPlanHash: string): ImportReport {
  ensurePortabilitySchema(database);
  return database.transaction(() => {
    const plan = buildPlan(database, store, userId, value);
    if (plan.report.plan_hash !== expectedPlanHash) throw new PortabilityError("database or backup changed since dry-run; run dry-run again");
    if (plan.report.invalid > 0) throw new PortabilityError("import contains invalid records; fix the backup and run dry-run again");
    for (const decision of plan.decisions) {
      if (decision.action === "create") {
        const achievement = store.createAchievement(userId, toInput(decision.record), decision.record.kind);
        database.run("UPDATE achievements SET sort_order = ? WHERE id = ? AND user_id = ?", decision.record.sort_order, achievement.id, userId);
        database.run(
          `INSERT INTO local_portability_records(source_instance_id, source_record_id, achievement_id, content_hash)
           VALUES (?, ?, ?, ?) ON CONFLICT(source_instance_id, source_record_id) DO NOTHING`,
          plan.envelope.source.instance_id,
          decision.record.source_id,
          achievement.id,
          decision.contentHash,
        );
      } else if (decision.action === "skip" && decision.existingId !== undefined) {
        database.run(
          `INSERT INTO local_portability_records(source_instance_id, source_record_id, achievement_id, content_hash)
           VALUES (?, ?, ?, ?) ON CONFLICT(source_instance_id, source_record_id) DO NOTHING`,
          plan.envelope.source.instance_id,
          decision.record.source_id,
          decision.existingId,
          decision.contentHash,
        );
      }
    }
    return { ...plan.report, dry_run: false, applied: plan.report.creates };
  });
}
