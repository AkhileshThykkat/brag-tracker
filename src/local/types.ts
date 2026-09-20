export type Kind = "work" | "personal" | "diary";
export type AchievementStatus = "shipped" | "in-progress" | "prototype";
export type ReviewState = "approved" | "needs-review";

export interface AchievementInput {
  title: string;
  summary: string;
  what_i_did?: string;
  impact?: string;
  skills?: string[];
  complexity?: string;
  project?: string;
  links?: { label: string; url: string }[];
  status?: AchievementStatus;
  occurred_on?: string;
}

export interface Achievement extends AchievementInput {
  id: number;
  title: string;
  summary: string;
  what_i_did: string;
  impact: string;
  skills: string[];
  complexity: string;
  project: string;
  links: { label: string; url: string }[];
  status: AchievementStatus;
  occurred_on: string;
  created_at: string;
  kind: Kind;
  sort_order: number;
  classification_source?: string;
  classification_version?: string;
  classification_confidence?: number | null;
  review_state?: ReviewState;
  revision?: number;
  updated_at?: string;
  deleted_at?: string | null;
}

export interface LocalUser {
  id: number;
  name: string;
  email: string;
  blocked: boolean;
  created_at: string;
}

export interface LocalTokenRotation {
  user: LocalUser;
  apiToken: string;
  revokedSessions: number;
}

export interface HealthStatus {
  status: "ok" | "degraded";
  service: "brag-tracker-local";
  database: "ok" | "error";
  migrations: number;
  network: "offline";
}

export interface ListFilters {
  project?: string;
  skill?: string;
  status?: AchievementStatus;
  kind?: Kind | "non-work" | "all";
  review_state?: ReviewState;
}

export type SyncMutationOperation = "create" | "update" | "delete";
export type SyncChangeOperation = "upsert" | "delete";
export type SyncMutationStatus = "applied" | "duplicate" | "conflict" | "rejected" | "would-apply";
export type SyncResolutionStrategy = "keep-local" | "keep-server";

export interface SyncMutation {
  client_mutation_id: string;
  operation: SyncMutationOperation;
  achievement_id?: number;
  data?: AchievementInput;
  base_revision?: number;
}

export interface SyncChange {
  operation: SyncChangeOperation;
  achievement_id: number;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
  achievement: Achievement | null;
}

export interface SyncMutationResult {
  client_mutation_id: string;
  operation: SyncMutationOperation;
  status: SyncMutationStatus;
  achievement_id?: number;
  revision?: number;
  reason?: string;
  change?: SyncChange | null;
  server_change?: SyncChange | null;
}

export interface SyncPage {
  cursor: number;
  has_more: boolean;
  changes: SyncChange[];
}

export interface SyncResponse extends SyncPage {
  dry_run: boolean;
  results: SyncMutationResult[];
}
