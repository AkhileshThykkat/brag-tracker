import type { Achievement, AchievementInput, Env, Kind } from "../types";
import { INPUT_LIMITS, hasAcceptableLength, isHttpUrl } from "./limits";

const VALID_STATUS = new Set(["shipped", "in-progress", "prototype"]);

interface Row {
  id: number;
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
}

function parseJsonArray(raw: string): any[] {
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function rowToAchievement(row: Row): Achievement {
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
  };
}

// Returns an error string, or null when valid.
export function validateInput(input: Partial<AchievementInput>, requireCore: boolean): string | null {
  const values = input as Record<string, unknown>;
  const stringFields: Array<[keyof AchievementInput, number]> = [
    ["title", INPUT_LIMITS.titleChars],
    ["summary", INPUT_LIMITS.summaryChars],
    ["what_i_did", INPUT_LIMITS.detailChars],
    ["impact", INPUT_LIMITS.detailChars],
    ["complexity", INPUT_LIMITS.complexityChars],
    ["project", INPUT_LIMITS.projectChars],
    ["status", INPUT_LIMITS.statusChars],
    ["occurred_on", 10],
  ];
  for (const [field, maxChars] of stringFields) {
    const value = values[field];
    if (value === undefined) continue;
    if (typeof value !== "string") return `${field} must be a string`;
    if (!hasAcceptableLength(value, maxChars)) return `${field} is too long`;
  }

  if (requireCore) {
    if (typeof values.title !== "string" || !values.title.trim()) return "title is required";
    if (typeof values.summary !== "string" || !values.summary.trim()) return "summary is required";
  }
  if (typeof input.status === "string" && !VALID_STATUS.has(input.status)) {
    return `status must be one of ${[...VALID_STATUS].join(", ")}`;
  }
  if (typeof input.occurred_on === "string" && !/^\d{4}-\d{2}-\d{2}$/.test(input.occurred_on)) {
    return "occurred_on must be YYYY-MM-DD";
  }
  if (input.skills !== undefined) {
    if (!Array.isArray(input.skills)) return "skills must be an array";
    if (input.skills.length > INPUT_LIMITS.maxSkills) return `skills must contain at most ${INPUT_LIMITS.maxSkills} items`;
    if (input.skills.some((skill) => !hasAcceptableLength(skill, INPUT_LIMITS.skillChars))) {
      return `each skill must be a string of at most ${INPUT_LIMITS.skillChars} characters`;
    }
  }
  if (input.links !== undefined) {
    if (!Array.isArray(input.links)) return "links must be an array";
    if (input.links.length > INPUT_LIMITS.maxLinks) return `links must contain at most ${INPUT_LIMITS.maxLinks} items`;
    for (const link of input.links) {
      if (!link || typeof link !== "object") return "each link must have a label and URL";
      if (!hasAcceptableLength(link.label, INPUT_LIMITS.linkLabelChars)) return "link labels are invalid or too long";
      if (!hasAcceptableLength(link.url, INPUT_LIMITS.linkUrlChars) || !isHttpUrl(link.url)) {
        return "links must use absolute http or https URLs without embedded credentials";
      }
    }
  }
  return null;
}

export async function listAchievements(
  env: Env,
  userId: number,
  filters: { project?: string; skill?: string; status?: string; kind?: Kind | "non-work" } = {},
): Promise<Achievement[]> {
  const clauses: string[] = ["user_id = ?"];
  const binds: unknown[] = [userId];
  // Quarantine by default: with no explicit kind, only WORK entries are returned. So every
  // existing caller (dashboard, exports) is work-only automatically, and code that forgets
  // to filter still can't leak a personal/diary entry. Pass kind:"non-work" for the
  // quarantine page, or a specific kind to target one.
  if (filters.kind === "non-work") {
    clauses.push("kind != 'work'");
  } else {
    clauses.push("kind = ?");
    binds.push(filters.kind ?? "work");
  }
  if (filters.project) {
    clauses.push("project = ?");
    binds.push(filters.project);
  }
  if (filters.status) {
    clauses.push("status = ?");
    binds.push(filters.status);
  }
  if (filters.skill) {
    // skills is a JSON text array; LIKE match is good enough for a single-user tool.
    clauses.push("skills LIKE ?");
    binds.push(`%"${filters.skill}"%`);
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  // sort_order is the persisted rank set by rearrange (0 = unranked, floats to
  // top); date/id break ties so a fresh DB with no ranks still reads newest-first.
  const sql = `SELECT * FROM achievements ${where} ORDER BY sort_order ASC, occurred_on DESC, id DESC`;
  const { results } = await env.DB.prepare(sql).bind(...binds).all<Row>();
  return (results ?? []).map(rowToAchievement);
}

export async function getAchievement(env: Env, userId: number, id: number): Promise<Achievement | null> {
  const row = await env.DB.prepare("SELECT * FROM achievements WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .first<Row>();
  return row ? rowToAchievement(row) : null;
}

export async function getManyAchievements(env: Env, userId: number, ids: number[]): Promise<Achievement[]> {
  if (ids.length === 0) return [];
  const placeholders = ids.map(() => "?").join(",");
  // Work-only: export by id must never pull a quarantined entry onto a résumé.
  const sql = `SELECT * FROM achievements WHERE user_id = ? AND kind = 'work' AND id IN (${placeholders}) ORDER BY occurred_on DESC, id DESC`;
  const { results } = await env.DB.prepare(sql).bind(userId, ...ids).all<Row>();
  return (results ?? []).map(rowToAchievement);
}

// Tenant-scoped delete. Returns true if a row was actually removed (i.e. it
// existed and belonged to this user), false otherwise — the WHERE user_id
// guard means another tenant's id can never be touched.
export async function deleteAchievement(env: Env, userId: number, id: number): Promise<boolean> {
  const { meta } = await env.DB.prepare("DELETE FROM achievements WHERE id = ? AND user_id = ?")
    .bind(id, userId)
    .run();
  return (meta.changes ?? 0) > 0;
}

// Re-cluster this user's achievements so entries of the same project sit
// together (projects alphabetical, newest-first within each), and persist that
// as sort_order 1..N. Returns the number of rows reordered.
export async function rearrangeByProject(env: Env, userId: number): Promise<number> {
  const { results } = await env.DB.prepare(
    `SELECT id FROM achievements WHERE user_id = ? AND kind = 'work'
     ORDER BY project ASC, occurred_on DESC, id DESC`,
  )
    .bind(userId)
    .all<{ id: number }>();
  const ids = (results ?? []).map((r) => r.id);
  if (ids.length === 0) return 0;

  // One batch so the reorder is atomic — no half-ranked state if a write fails.
  const stmt = env.DB.prepare("UPDATE achievements SET sort_order = ? WHERE id = ? AND user_id = ?");
  await env.DB.batch(ids.map((id, i) => stmt.bind(i + 1, id, userId)));
  return ids.length;
}

export async function createAchievement(
  env: Env,
  userId: number,
  input: AchievementInput,
  kind: Kind = "work",
): Promise<Achievement> {
  const occurred = input.occurred_on ?? new Date().toISOString().slice(0, 10);
  const result = await env.DB.prepare(
    `INSERT INTO achievements
       (user_id, title, summary, what_i_did, impact, skills, complexity, project, links, status, occurred_on, kind)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     RETURNING id`,
  )
    .bind(
      userId,
      input.title.trim(),
      input.summary.trim(),
      input.what_i_did ?? "",
      input.impact ?? "",
      JSON.stringify(input.skills ?? []),
      input.complexity ?? "",
      input.project ?? "",
      JSON.stringify(input.links ?? []),
      input.status ?? "shipped",
      occurred,
      kind,
    )
    .first<{ id: number }>();
  // getAchievement is unscoped by kind, so it still returns the just-created row.
  const created = await getAchievement(env, userId, result!.id);
  return created!;
}

export async function updateAchievement(
  env: Env,
  userId: number,
  id: number,
  patch: Partial<AchievementInput>,
  kind?: Kind,
): Promise<Achievement | null> {
  const existing = await getAchievement(env, userId, id);
  if (!existing) return null;

  const sets: string[] = [];
  const binds: unknown[] = [];
  const setField = (col: string, value: unknown) => {
    sets.push(`${col} = ?`);
    binds.push(value);
  };

  // Re-classified kind (only passed when the edit touched the text fields).
  if (kind !== undefined) setField("kind", kind);

  if (patch.title !== undefined) setField("title", patch.title.trim());
  if (patch.summary !== undefined) setField("summary", patch.summary.trim());
  if (patch.what_i_did !== undefined) setField("what_i_did", patch.what_i_did);
  if (patch.impact !== undefined) setField("impact", patch.impact);
  if (patch.skills !== undefined) setField("skills", JSON.stringify(patch.skills));
  if (patch.complexity !== undefined) setField("complexity", patch.complexity);
  if (patch.project !== undefined) setField("project", patch.project);
  if (patch.links !== undefined) setField("links", JSON.stringify(patch.links));
  if (patch.status !== undefined) setField("status", patch.status);
  if (patch.occurred_on !== undefined) setField("occurred_on", patch.occurred_on);

  if (sets.length === 0) return existing;
  binds.push(id, userId);
  await env.DB.prepare(`UPDATE achievements SET ${sets.join(", ")} WHERE id = ? AND user_id = ?`)
    .bind(...binds)
    .run();
  return getAchievement(env, userId, id);
}
