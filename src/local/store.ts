import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import type { LocalDatabase } from "./database";
// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { classifyAchievement } from "./classifier.ts";
import type {
  Achievement,
  AchievementInput,
  AchievementStatus,
  Kind,
  ListFilters,
  LocalUser,
  LocalTokenRotation,
  ReviewState,
  SyncChange,
  SyncPage,
} from "./types.ts";

const VALID_STATUSES = new Set<AchievementStatus>(["shipped", "in-progress", "prototype"]);
const MAX_TITLE = 240;
const MAX_TEXT = 20_000;
const MAX_SKILLS = 40;
const MAX_LINKS = 20;

export interface AchievementRow {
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
  status: AchievementStatus;
  occurred_on: string;
  created_at: string;
  sort_order: number;
  kind: Kind;
  classification_source: string;
  classification_version: string;
  classification_confidence: number | null;
  review_state: ReviewState;
  revision: number;
  updated_at: string;
  deleted_at: string | null;
}

interface UserRow {
  id: number;
  name: string;
  email: string;
  blocked: number;
  created_at: string;
}

function hashToken(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function newToken(prefix: string): string {
  return `${prefix}${randomBytes(24).toString("hex")}`;
}

function encodePassword(password: string, salt = randomBytes(16)): { encoded: string; salt: string } {
  const derived = scryptSync(password, salt, 32, { N: 16_384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return { encoded: `scrypt$${salt.toString("base64url")}$${derived.toString("base64url")}`, salt: salt.toString("base64url") };
}

function passwordMatches(password: string, encoded: string): boolean {
  const [algorithm, saltValue, digestValue] = encoded.split("$");
  if (algorithm !== "scrypt" || !saltValue || !digestValue) return false;
  try {
    const expected = Buffer.from(digestValue, "base64url");
    const actual = scryptSync(password, Buffer.from(saltValue, "base64url"), expected.length, {
      N: 16_384,
      r: 8,
      p: 1,
      maxmem: 32 * 1024 * 1024,
    });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function rowToAchievement(row: AchievementRow): Achievement {
  return {
    id: row.id,
    title: row.title,
    summary: row.summary,
    what_i_did: row.what_i_did,
    impact: row.impact,
    skills: parseJson<string[]>(row.skills, []),
    complexity: row.complexity,
    project: row.project,
    links: parseJson<{ label: string; url: string }[]>(row.links, []),
    status: row.status,
    occurred_on: row.occurred_on,
    created_at: row.created_at,
    kind: row.kind,
    sort_order: row.sort_order,
    classification_source: row.classification_source,
    classification_version: row.classification_version,
    classification_confidence: row.classification_confidence,
    review_state: row.review_state,
    revision: row.revision,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
  };
}

export function rowToSyncChange(row: AchievementRow): SyncChange {
  return {
    operation: row.deleted_at ? "delete" : "upsert",
    achievement_id: row.id,
    revision: row.revision,
    updated_at: row.updated_at,
    deleted_at: row.deleted_at,
    achievement: row.deleted_at ? null : rowToAchievement(row),
  };
}

function rowToUser(row: UserRow): LocalUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    blocked: Boolean(row.blocked),
    created_at: row.created_at,
  };
}

export function validateAchievementInput(input: Partial<AchievementInput>, requireCore: boolean): string | null {
  if (requireCore && !input.title?.trim()) return "title is required";
  if (requireCore && !input.summary?.trim()) return "summary is required";
  if (input.title !== undefined && (!input.title.trim() || input.title.length > MAX_TITLE)) return `title must be 1-${MAX_TITLE} characters`;
  if (input.summary !== undefined && input.summary.length > MAX_TEXT) return `summary is too long`;
  for (const [key, value] of Object.entries(input)) {
    if (["what_i_did", "impact", "complexity", "project"].includes(key) && typeof value === "string" && value.length > MAX_TEXT) {
      return `${key} is too long`;
    }
  }
  if (input.status !== undefined && !VALID_STATUSES.has(input.status)) return "status must be shipped, in-progress, or prototype";
  if (input.occurred_on !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.occurred_on)) return "occurred_on must be YYYY-MM-DD";
  if (input.skills !== undefined && (!Array.isArray(input.skills) || input.skills.length > MAX_SKILLS || input.skills.some((item) => typeof item !== "string"))) {
    return `skills must be an array of at most ${MAX_SKILLS} strings`;
  }
  if (input.links !== undefined && (!Array.isArray(input.links) || input.links.length > MAX_LINKS)) return `links must contain at most ${MAX_LINKS} items`;
  if (input.links?.some((link) => !link || typeof link.label !== "string" || typeof link.url !== "string")) return "links must contain label and url strings";
  return null;
}

export class LocalStore {
  private readonly database: LocalDatabase;

  constructor(database: LocalDatabase) {
    this.database = database;
  }

  ownerCount(): number {
    return Number(this.database.get<{ count: number }>("SELECT COUNT(*) AS count FROM users")?.count ?? 0);
  }

  createOwner(input: { name: string; email: string; password: string }): { user: LocalUser; apiToken: string } {
    if (this.ownerCount() > 0) throw new Error("local owner already exists");
    if (!input.name.trim() || !input.email.trim() || input.password.length < 12) {
      throw new Error("name, email, and a password of at least 12 characters are required");
    }
    const apiToken = newToken("bt_");
    const password = encodePassword(input.password);
    const result = this.database.run(
      `INSERT INTO users(name, email, api_token_hash, password_hash, password_salt)
       VALUES (?, ?, ?, ?, ?)` ,
      input.name.trim(),
      input.email.trim().toLowerCase(),
      hashToken(apiToken),
      password.encoded,
      password.salt,
    );
    const user = this.database.get<UserRow>(
      "SELECT id, name, email, blocked, created_at FROM users WHERE id = ?",
      Number(result.lastInsertRowid),
    );
    if (!user) throw new Error("owner was created but could not be read back");
    return { user: rowToUser(user), apiToken };
  }

  authenticateToken(token: string): number | null {
    if (!token.trim()) return null;
    const row = this.database.get<{ id: number }>(
      "SELECT id FROM users WHERE api_token_hash = ? AND blocked = 0",
      hashToken(token),
    );
    return row?.id ?? null;
  }

  authenticatePassword(email: string, password: string, sessionTtlSeconds: number): { userId: number; sessionToken: string } | null {
    const row = this.database.get<UserRow & { password_hash: string }>(
      "SELECT id, name, email, blocked, created_at, password_hash FROM users WHERE email = ?",
      email.trim().toLowerCase(),
    );
    if (!row || row.blocked || !passwordMatches(password, row.password_hash)) return null;
    const sessionToken = newToken("ls_");
    this.database.run(
      "INSERT INTO local_sessions(token_hash, user_id, expires_at) VALUES (?, ?, ?)",
      hashToken(sessionToken),
      row.id,
      Math.floor(Date.now() / 1000) + sessionTtlSeconds,
    );
    return { userId: row.id, sessionToken };
  }

  authenticateSession(token: string): number | null {
    if (!token.trim()) return null;
    const row = this.database.get<{ id: number }>(
      `SELECT users.id
       FROM local_sessions JOIN users ON users.id = local_sessions.user_id
       WHERE local_sessions.token_hash = ? AND local_sessions.expires_at > ? AND users.blocked = 0`,
      hashToken(token),
      Math.floor(Date.now() / 1000),
    );
    return row?.id ?? null;
  }

  rotateApiToken(userId: number): LocalTokenRotation | null {
    const existing = this.database.get<UserRow>(
      "SELECT id, name, email, blocked, created_at FROM users WHERE id = ?",
      userId,
    );
    if (!existing || existing.blocked) return null;

    const apiToken = newToken("bt_");
    const rotation = this.database.transaction(() => {
      const updated = this.database.run(
        "UPDATE users SET api_token_hash = ? WHERE id = ? AND blocked = 0",
        hashToken(apiToken),
        userId,
      );
      if (updated.changes !== 1) return null;
      // A token rotation is also a credential-policy boundary. Existing
      // browser sessions are revoked so a previously authenticated browser
      // cannot outlive the credential change.
      const revokedSessions = this.database.run("DELETE FROM local_sessions WHERE user_id = ?", userId).changes;
      return { revokedSessions };
    });
    if (!rotation) return null;

    const user = this.database.get<UserRow>(
      "SELECT id, name, email, blocked, created_at FROM users WHERE id = ?",
      userId,
    );
    if (!user || user.blocked) return null;
    return { user: rowToUser(user), apiToken, revokedSessions: rotation.revokedSessions };
  }

  getAchievement(userId: number, id: number): Achievement | null {
    const row = this.database.get<AchievementRow>("SELECT * FROM achievements WHERE user_id = ? AND id = ? AND deleted_at IS NULL", userId, id);
    return row ? rowToAchievement(row) : null;
  }

  getSyncRow(userId: number, id: number): AchievementRow | null {
    return this.database.get<AchievementRow>("SELECT * FROM achievements WHERE user_id = ? AND id = ?", userId, id) ?? null;
  }

  getSyncChange(userId: number, id: number): SyncChange | null {
    const row = this.getSyncRow(userId, id);
    return row ? rowToSyncChange(row) : null;
  }

  listSyncChanges(userId: number, cursor: number, limit: number): SyncPage {
    const rows = this.database.all<AchievementRow>(
      "SELECT * FROM achievements WHERE user_id = ? AND revision > ? ORDER BY revision ASC, id ASC LIMIT ?",
      userId,
      cursor,
      limit,
    );
    const currentRevision = this.database.get<{ sync_revision: number }>("SELECT sync_revision FROM users WHERE id = ?", userId)?.sync_revision ?? cursor;
    const changes = rows.map(rowToSyncChange);
    const nextCursor = changes.length ? changes[changes.length - 1].revision : cursor;
    return { cursor: nextCursor, has_more: nextCursor < currentRevision, changes };
  }

  private nextRevision(userId: number): number {
    this.database.run("UPDATE users SET sync_revision = sync_revision + 1 WHERE id = ?", userId);
    const row = this.database.get<{ sync_revision: number }>("SELECT sync_revision FROM users WHERE id = ?", userId);
    if (!row) throw new Error("user not found");
    return row.sync_revision;
  }

  private syncTimestamp(): string {
    return new Date().toISOString();
  }

  listAchievements(userId: number, filters: ListFilters = {}): Achievement[] {
    const clauses = ["user_id = ?", "deleted_at IS NULL"];
    const params: (string | number)[] = [userId];
    if (filters.kind === "non-work") clauses.push("kind != 'work'");
    else if (filters.kind !== "all") {
      clauses.push("kind = ?");
      params.push(filters.kind ?? "work");
    }
    if (filters.project) {
      clauses.push("project = ?");
      params.push(filters.project);
    }
    if (filters.skill) {
      clauses.push("skills LIKE ?");
      params.push(`%"${filters.skill}"%`);
    }
    if (filters.status) {
      clauses.push("status = ?");
      params.push(filters.status);
    }
    if (filters.review_state) {
      clauses.push("review_state = ?");
      params.push(filters.review_state);
    }
    return this.database
      .all<AchievementRow>(
        `SELECT * FROM achievements WHERE ${clauses.join(" AND ")} ORDER BY sort_order ASC, occurred_on DESC, id DESC`,
        ...params,
      )
      .map(rowToAchievement);
  }

  createAchievement(userId: number, input: AchievementInput, kind: Kind = "work"): Achievement {
    const validationError = validateAchievementInput(input, true);
    if (validationError) throw new Error(validationError);
    const classification = classifyAchievement(input);
    // A caller that explicitly creates a personal or diary record owns that
    // kind. The normal work path may be quarantined when the heuristic is
    // confident, while ambiguous content remains work until reviewed.
    const resolvedKind = kind === "work" && classification.review_state === "approved" ? classification.kind : kind;
    return this.database.transaction(() => {
      const revision = this.nextRevision(userId);
      const updatedAt = this.syncTimestamp();
      const result = this.database.run(
        `INSERT INTO achievements
          (user_id, title, summary, what_i_did, impact, skills, complexity, project, links, status, occurred_on, kind,
           classification_source, classification_version, classification_confidence, review_state, revision, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        userId,
        input.title.trim(),
        input.summary.trim(),
        input.what_i_did?.trim() ?? "",
        input.impact?.trim() ?? "",
        JSON.stringify(input.skills ?? []),
        input.complexity?.trim() ?? "",
        input.project?.trim() ?? "",
        JSON.stringify(input.links ?? []),
        input.status ?? "shipped",
        input.occurred_on ?? new Date().toISOString().slice(0, 10),
        resolvedKind,
        classification.source,
        classification.version,
        classification.confidence,
        classification.review_state,
        revision,
        updatedAt,
      );
      return this.getAchievement(userId, Number(result.lastInsertRowid))!;
    });
  }

  updateAchievement(userId: number, id: number, patch: Partial<AchievementInput>): Achievement | null {
    const validationError = validateAchievementInput(patch, false);
    if (validationError) throw new Error(validationError);
    const existing = this.getAchievement(userId, id);
    if (!existing) return null;
    const fields: string[] = [];
    const values: (string | number | null)[] = [];
    const set = (field: string, value: string | number | null) => {
      fields.push(`${field} = ?`);
      values.push(value);
    };
    if (patch.title !== undefined) set("title", patch.title.trim());
    if (patch.summary !== undefined) set("summary", patch.summary.trim());
    if (patch.what_i_did !== undefined) set("what_i_did", patch.what_i_did.trim());
    if (patch.impact !== undefined) set("impact", patch.impact.trim());
    if (patch.skills !== undefined) set("skills", JSON.stringify(patch.skills));
    if (patch.complexity !== undefined) set("complexity", patch.complexity.trim());
    if (patch.project !== undefined) set("project", patch.project.trim());
    if (patch.links !== undefined) set("links", JSON.stringify(patch.links));
    if (patch.status !== undefined) set("status", patch.status);
    if (patch.occurred_on !== undefined) set("occurred_on", patch.occurred_on);
    const textEdited = ["title", "summary", "what_i_did", "impact", "complexity", "project"].some((field) => field in patch);
    if (textEdited) {
      const classification = classifyAchievement({
        title: patch.title ?? existing.title,
        summary: patch.summary ?? existing.summary,
        what_i_did: patch.what_i_did ?? existing.what_i_did,
        impact: patch.impact ?? existing.impact,
        complexity: patch.complexity ?? existing.complexity,
        project: patch.project ?? existing.project,
      });
      // Low-confidence edits do not silently move a record between work,
      // personal, and diary. They retain their current kind and wait for review.
      if (classification.review_state === "approved") set("kind", classification.kind);
      set("classification_source", classification.source);
      set("classification_version", classification.version);
      set("classification_confidence", classification.confidence);
      set("review_state", classification.review_state);
    }
    if (fields.length === 0) return this.getAchievement(userId, id);
    return this.database.transaction(() => {
      const revision = this.nextRevision(userId);
      fields.push("revision = ?", "updated_at = ?");
      values.push(revision, this.syncTimestamp(), id, userId);
      this.database.run(`UPDATE achievements SET ${fields.join(", ")} WHERE id = ? AND user_id = ? AND deleted_at IS NULL`, ...values);
      return this.getAchievement(userId, id);
    });
  }

  listReviewQueue(userId: number): Achievement[] {
    return this.listAchievements(userId, { kind: "all", review_state: "needs-review" });
  }

  reviewAchievement(userId: number, id: number, reviewState: ReviewState, kind?: Kind): Achievement | null {
    const existing = this.getAchievement(userId, id);
    if (!existing) return null;
    if (kind && kind !== "work" && kind !== "personal" && kind !== "diary") throw new Error("kind must be work, personal, or diary");
    if (reviewState !== "approved" && reviewState !== "needs-review") throw new Error("review_state must be approved or needs-review");
    const fields = ["review_state = ?"];
    const values: (string | number)[] = [reviewState];
    if (kind) {
      fields.push("kind = ?");
      values.push(kind);
    }
    if (reviewState === "approved") {
      fields.push("classification_source = ?", "classification_version = ?", "classification_confidence = ?");
      values.push("manual", "manual-v1", 1);
    }
    return this.database.transaction(() => {
      fields.push("revision = ?", "updated_at = ?");
      values.push(this.nextRevision(userId), this.syncTimestamp(), id, userId);
      this.database.run(`UPDATE achievements SET ${fields.join(", ")} WHERE id = ? AND user_id = ? AND deleted_at IS NULL`, ...values);
      return this.getAchievement(userId, id);
    });
  }

  deleteAchievement(userId: number, id: number): boolean {
    const existing = this.getAchievement(userId, id);
    if (!existing) return false;
    return this.database.transaction(() => {
      const revision = this.nextRevision(userId);
      const updatedAt = this.syncTimestamp();
      return this.database.run(
        "UPDATE achievements SET deleted_at = ?, revision = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
        updatedAt,
        revision,
        updatedAt,
        id,
        userId,
      ).changes > 0;
    });
  }

  rearrangeAchievements(userId: number): number {
    const rows = this.database.all<{ id: number }>(
      "SELECT id FROM achievements WHERE user_id = ? AND kind = 'work' ORDER BY project ASC, occurred_on DESC, id DESC",
      userId,
    );
    return this.database.transaction(() => {
      rows.forEach((row, index) => {
        const revision = this.nextRevision(userId);
        this.database.run(
          "UPDATE achievements SET sort_order = ?, revision = ?, updated_at = ? WHERE id = ? AND user_id = ? AND deleted_at IS NULL",
          index + 1,
          revision,
          this.syncTimestamp(),
          row.id,
          userId,
        );
      });
      return rows.length;
    });
  }

  getManyAchievements(userId: number, ids: number[]): Achievement[] {
    if (ids.length === 0) return [];
    const placeholders = ids.map(() => "?").join(",");
    return this.database
      .all<AchievementRow>(
        `SELECT * FROM achievements WHERE user_id = ? AND deleted_at IS NULL AND kind = 'work' AND review_state = 'approved' AND id IN (${placeholders}) ORDER BY occurred_on DESC, id DESC`,
        userId,
        ...ids,
      )
      .map(rowToAchievement);
  }
}

export function createResumeExport(achievements: Achievement[]): string {
  return achievements
    .filter((item) => item.kind === "work" && item.review_state !== "needs-review")
    .map((item) => {
      const suffix = item.impact ? ` — ${item.impact}` : "";
      return `- ${item.summary}${suffix}`;
    })
    .join("\n");
}

export function createLinkedInExport(achievements: Achievement[]): string {
  return achievements
    .filter((item) => item.kind === "work" && item.review_state !== "needs-review")
    .map((item) => {
      const skills = item.skills.length ? ` Skills: ${item.skills.join(", ")}.` : "";
      return `${item.title}\n\n${item.summary}${item.impact ? ` ${item.impact}` : ""}${skills}`;
    })
    .join("\n\n---\n\n");
}
