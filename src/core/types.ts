/** Runtime-neutral domain types.
 *
 * Adapters convert their native representation at this seam. IDs are strings
 * so a local SQLite integer and a hosted database integer can be normalized
 * without leaking storage details into the shared domain.
 */

export type EntityId = string;
export type UserId = EntityId;
export type AchievementId = EntityId;
export type Timestamp = string;
export type LocalDate = string;

export const ACHIEVEMENT_STATUSES = ["shipped", "in-progress", "prototype"] as const;
export type AchievementStatus = (typeof ACHIEVEMENT_STATUSES)[number];

export const ACHIEVEMENT_KINDS = ["work", "personal", "diary"] as const;
export type AchievementKind = (typeof ACHIEVEMENT_KINDS)[number];

export interface AchievementLink {
  label: string;
  url: string;
}

export interface AchievementInput {
  title: string;
  summary: string;
  whatIDid?: string;
  impact?: string;
  skills?: string[];
  complexity?: string;
  project?: string;
  links?: AchievementLink[];
  status?: AchievementStatus;
  occurredOn?: LocalDate;
}

export type AchievementPatch = Partial<AchievementInput>;

export interface Achievement extends Required<Omit<AchievementInput, "status" | "occurredOn">> {
  id: AchievementId;
  userId: UserId;
  status: AchievementStatus;
  occurredOn: LocalDate;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  version: number;
  sortOrder: number;
  kind: AchievementKind;
  deletedAt: Timestamp | null;
}

export interface AchievementListQuery {
  project?: string;
  skill?: string;
  status?: AchievementStatus;
  kind?: AchievementKind | "non-work";
  cursor?: string;
  limit?: number;
}

export interface AchievementPage {
  items: Achievement[];
  nextCursor: string | null;
  hasMore: boolean;
}

export interface User {
  id: UserId;
  name: string;
  email: string;
  blocked: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface NewUserInput {
  name: string;
  email: string;
}

export interface UserPatch {
  name?: string;
  email?: string;
  blocked?: boolean;
}

export interface ClassificationInput {
  title: string;
  summary: string;
  whatIDid: string;
  impact: string;
  project: string;
  skills: string[];
}

export interface ClassificationResult {
  kind: AchievementKind;
  confidence: number;
  reason: string;
  provider: string;
  classifierVersion: string;
  classifiedAt: Timestamp;
}

export interface ExportOwner {
  id: UserId;
  name: string;
  email: string;
}

export interface ExportSource {
  runtime: "hosted" | "local" | "unknown";
  label?: string;
}

