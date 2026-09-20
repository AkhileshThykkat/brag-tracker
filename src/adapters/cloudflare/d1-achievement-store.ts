import type { D1Database } from "@cloudflare/workers-types";
import type {
  Achievement,
  AchievementId,
  AchievementInput,
  AchievementListQuery,
  AchievementPage,
  AchievementPatch,
  UserId,
} from "../../core/types";
import type { AchievementStore } from "../../ports/achievements";
// @ts-expect-error TS5097: the Worker bundler resolves .ts specifiers at runtime.
import { validateAchievementInput } from "../../core/validation.ts";
// @ts-expect-error TS5097: the Worker bundler resolves .ts specifiers at runtime.
import { AdapterContractError, assertValid, cursorFor, inputToColumns, mapAchievementRow, numericId, pageLimit, readCursor, requiredUserId } from "../shared.ts";

export interface D1AchievementOptions {
  /** Current production D1 has no sync metadata columns yet. */
  hasSyncMetadata?: boolean;
}

interface D1Row extends Record<string, unknown> {
  id: number;
  user_id: number;
  created_at: string;
}

const BASE_COLUMNS = [
  "id",
  "user_id",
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
  "created_at",
  "sort_order",
  "kind",
];

/**
 * D1 implementation of the shared AchievementStore seam.
 *
 * It targets the repository's existing migrations. `hasSyncMetadata` is an
 * opt-in for a future additive migration; leaving it false is the safe hosted
 * default and maps the legacy row to version 1 / created_at / no tombstone.
 */
export class D1AchievementStore implements AchievementStore {
  private readonly columns: string;
  private readonly database: D1Database;

  constructor(database: D1Database, options: D1AchievementOptions = {}) {
    this.database = database;
    this.columns = options.hasSyncMetadata
      ? `${BASE_COLUMNS.join(", ")}, revision, updated_at, deleted_at`
      : BASE_COLUMNS.join(", ");
  }

  async get(userId: UserId, achievementId: AchievementId): Promise<Achievement | null> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    const deleted = this.hasSyncColumns ? " AND deleted_at IS NULL" : "";
    const row = await this.database
      .prepare(`SELECT ${this.columns} FROM achievements WHERE user_id = ? AND id = ?${deleted}`)
      .bind(owner, id)
      .first<D1Row>();
    return row ? mapAchievementRow(row, userId) : null;
  }

  async list(userId: UserId, query: AchievementListQuery = {}): Promise<AchievementPage> {
    const owner = this.owner(userId);
    const limit = pageLimit(query.limit);
    const cursor = readCursor(query.cursor);
    const clauses = ["user_id = ?"];
    const params: unknown[] = [owner];
    if (this.hasSyncColumns) clauses.push("deleted_at IS NULL");
    if (query.kind === "non-work") clauses.push("kind != 'work'");
    else {
      clauses.push("kind = ?");
      params.push(query.kind ?? "work");
    }
    if (query.project !== undefined) {
      clauses.push("project = ?");
      params.push(query.project);
    }
    if (query.status !== undefined) {
      clauses.push("status = ?");
      params.push(query.status);
    }
    if (query.skill !== undefined) {
      clauses.push("skills LIKE ?");
      params.push(`%"${query.skill}"%`);
    }
    if (cursor) {
      clauses.push("(sort_order > ? OR (sort_order = ? AND (occurred_on < ? OR (occurred_on = ? AND id < ?))))");
      params.push(cursor.sortOrder, cursor.sortOrder, cursor.occurredOn, cursor.occurredOn, cursor.id);
    }
    const result = await this.database
      .prepare(
        `SELECT ${this.columns} FROM achievements WHERE ${clauses.join(" AND ")}
         ORDER BY sort_order ASC, occurred_on DESC, id DESC LIMIT ?`,
      )
      .bind(...params, limit + 1)
      .all<D1Row>();
    const items = (result.results ?? []).slice(0, limit).map((row) => mapAchievementRow(row, userId));
    const hasMore = (result.results ?? []).length > limit;
    return { items, nextCursor: hasMore && items.length ? cursorFor(items[items.length - 1]) : null, hasMore };
  }

  async create(userId: UserId, input: AchievementInput): Promise<Achievement> {
    const owner = this.owner(userId);
    const valid = assertValid(validateAchievementInput(input));
    const columns = inputToColumns(valid);
    const result = await this.database
      .prepare(
        `INSERT INTO achievements
          (user_id, title, summary, what_i_did, impact, skills, complexity, project, links, status, occurred_on, kind)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'work') RETURNING id`,
      )
      .bind(
        owner,
        columns.title,
        columns.summary,
        columns.what_i_did ?? "",
        columns.impact ?? "",
        columns.skills ?? "[]",
        columns.complexity ?? "",
        columns.project ?? "",
        columns.links ?? "[]",
        columns.status ?? "shipped",
        columns.occurred_on ?? new Date().toISOString().slice(0, 10),
      )
      .first<{ id: number }>();
    if (!result) throw new AdapterContractError("write_failed", "created achievement did not return an id");
    const created = await this.get(userId, String(result.id));
    if (!created) throw new AdapterContractError("write_failed", "created achievement could not be read back");
    return created;
  }

  async update(
    userId: UserId,
    achievementId: AchievementId,
    patch: AchievementPatch,
    options: { expectedVersion?: number } = {},
  ): Promise<Achievement | null> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    const valid = assertValid(validateAchievementInput(patch, { partial: true }));
    const columns = inputToColumns(valid);
    if (Object.keys(columns).length === 0) return this.get(userId, achievementId);
    if (options.expectedVersion !== undefined && !this.hasSyncColumns && options.expectedVersion !== 1) return null;
    const sets = Object.keys(columns).map((column) => `${column} = ?`);
    const values = Object.values(columns);
    const where = ["id = ?", "user_id = ?"];
    values.push(id, owner);
    if (this.hasSyncColumns) {
      where.push("deleted_at IS NULL");
      if (options.expectedVersion !== undefined) {
        where.push("revision = ?");
        values.push(options.expectedVersion);
      }
      sets.push("revision = revision + 1", "updated_at = datetime('now')");
    }
    const result = await this.database.prepare(`UPDATE achievements SET ${sets.join(", ")} WHERE ${where.join(" AND ")}`).bind(...values).run();
    if ((result.meta.changes ?? 0) === 0) return null;
    return this.get(userId, achievementId);
  }

  async delete(userId: UserId, achievementId: AchievementId, options: { expectedVersion?: number } = {}): Promise<boolean> {
    const owner = this.owner(userId);
    const id = numericId(achievementId, "achievementId");
    if (options.expectedVersion !== undefined && !this.hasSyncColumns && options.expectedVersion !== 1) return false;
    const where = ["id = ?", "user_id = ?"];
    const values: unknown[] = [id, owner];
    let sql: string;
    if (this.hasSyncColumns) {
      sql = "UPDATE achievements SET deleted_at = datetime('now'), revision = revision + 1, updated_at = datetime('now') WHERE ";
      where.push("deleted_at IS NULL");
      if (options.expectedVersion !== undefined) {
        where.push("revision = ?");
        values.push(options.expectedVersion);
      }
    } else {
      sql = "DELETE FROM achievements WHERE ";
    }
    const result = await this.database.prepare(`${sql}${where.join(" AND ")}`).bind(...values).run();
    return (result.meta.changes ?? 0) > 0;
  }

  async reorder(userId: UserId, orderedAchievementIds: readonly AchievementId[]): Promise<void> {
    const owner = this.owner(userId);
    const ids = orderedAchievementIds.map((id) => numericId(id, "achievementId"));
    if (new Set(ids).size !== ids.length) throw new AdapterContractError("duplicate_id", "orderedAchievementIds must not contain duplicates");
    if (ids.length === 0) return;
    const placeholders = ids.map(() => "?").join(",");
    const existing = await this.database
      .prepare(`SELECT id FROM achievements WHERE user_id = ? AND kind = 'work'${this.hasSyncColumns ? " AND deleted_at IS NULL" : ""} AND id IN (${placeholders})`)
      .bind(owner, ...ids)
      .all<{ id: number }>();
    if ((existing.results ?? []).length !== ids.length) throw new AdapterContractError("ownership_mismatch", "every reordered achievement must belong to userId");
    const statements = ids.map((id, index) => {
      const sql = this.hasSyncColumns
        ? "UPDATE achievements SET sort_order = ?, revision = revision + 1, updated_at = datetime('now') WHERE id = ? AND user_id = ? AND deleted_at IS NULL"
        : "UPDATE achievements SET sort_order = ? WHERE id = ? AND user_id = ?";
      return this.database.prepare(sql).bind(index + 1, id, owner);
    });
    await this.database.batch(statements);
  }

  private get hasSyncColumns(): boolean {
    return this.columns.includes("revision");
  }

  private owner(userId: UserId): number {
    requiredUserId(userId);
    return numericId(userId, "userId");
  }
}

export function createD1AchievementStore(database: D1Database, options?: D1AchievementOptions): D1AchievementStore {
  return new D1AchievementStore(database, options);
}
