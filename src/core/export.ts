import type { AchievementKind, AchievementStatus, ExportOwner, ExportSource, LocalDate, Timestamp, UserId } from "./types";

export const EXPORT_SCHEMA = "bragger.export" as const;
export const EXPORT_VERSION = 1 as const;

export interface ExportRecord {
  sourceId: string;
  kind: AchievementKind;
  title: string;
  summary: string;
  whatIDid: string;
  impact: string;
  skills: string[];
  complexity: string;
  project: string;
  links: { label: string; url: string }[];
  status: AchievementStatus;
  occurredOn: LocalDate;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  version: number;
  sortOrder: number;
  deletedAt: Timestamp | null;
}

export interface ExportEnvelope {
  schema: typeof EXPORT_SCHEMA;
  version: typeof EXPORT_VERSION;
  exportedAt: Timestamp;
  source: ExportSource;
  owner: ExportOwner;
  records: ExportRecord[];
}

export interface ExportRequest {
  userId: UserId;
  format: "json" | "markdown" | "resume" | "linkedin";
  achievementIds?: string[];
  includeKinds?: AchievementKind[];
}

export interface ExportArtifact {
  format: ExportRequest["format"];
  contentType: "application/json" | "text/markdown" | "text/plain";
  filename: string;
  content: string;
}

export function isExportEnvelope(value: unknown): value is ExportEnvelope {
  if (typeof value !== "object" || value === null) return false;
  const candidate = value as Partial<ExportEnvelope>;
  return (
    candidate.schema === EXPORT_SCHEMA &&
    candidate.version === EXPORT_VERSION &&
    typeof candidate.exportedAt === "string" &&
    typeof candidate.source === "object" &&
    candidate.source !== null &&
    typeof candidate.owner === "object" &&
    candidate.owner !== null &&
    Array.isArray(candidate.records)
  );
}
