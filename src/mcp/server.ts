#!/usr/bin/env node
/**
 * Brag Tracker MCP server (local stdio).
 *
 * Exposes tools so Claude Code can record achievements automatically as work
 * gets done. Talks to the Cloudflare Worker over HTTPS with a bearer token.
 *
 * Config (env vars, set in the Claude Code MCP config):
 *   BRAG_API_URL   e.g. https://brag-tracker.<subdomain>.workers.dev
 *   BRAG_API_TOKEN the API_TOKEN secret set on the Worker
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const API_URL = (process.env.BRAG_API_URL ?? "").replace(/\/$/, "");
const API_TOKEN = process.env.BRAG_API_TOKEN ?? "";

if (!API_URL || !API_TOKEN) {
  console.error("brag-tracker MCP: BRAG_API_URL and BRAG_API_TOKEN must be set.");
  process.exit(1);
}

async function api(path: string, method: string, body?: unknown): Promise<any> {
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${API_TOKEN}`,
      "content-type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const txt = await res.text();
  if (!res.ok) throw new Error(`API ${method} ${path} -> ${res.status}: ${txt}`);
  const ct = res.headers.get("content-type") ?? "";
  return ct.includes("application/json") ? JSON.parse(txt) : txt;
}

const linkSchema = z.object({ label: z.string(), url: z.string().url() });

const SANITIZE_NOTE =
  "IMPORTANT: describe the work in GENERALIZED terms that showcase skill without exposing proprietary/internal system architecture, secret module names, or confidential design. e.g. 'built a prepaid wallet with a two-phase payment-webhook flow across two providers' — NOT internal component names or the end-to-end secret design.";

const PROJECT_NOTE =
  "ALWAYS confirm with the user which project this belongs to before calling. First call list_achievements to see existing project labels and reuse the matching one VERBATIM — do not invent a new label for work that belongs to an existing project. Only create a new project label when the user confirms it is genuinely new work.";

const server = new McpServer({ name: "brag-tracker", version: "0.1.0" });

server.tool(
  "log_achievement",
  "Record a work achievement for the user's resume/LinkedIn. Call this whenever a meaningful piece of work is completed (a feature shipped, a hard bug fixed, a system designed, a refactor landed). " +
    PROJECT_NOTE +
    " " +
    SANITIZE_NOTE,
  {
    title: z.string().describe("Short name of the achievement"),
    summary: z.string().describe("One-line, resume-bullet-ready description"),
    what_i_did: z.string().optional().describe("Generalized technical detail of what was actually done"),
    impact: z.string().optional().describe("Outcome / metrics (use numbers when known)"),
    skills: z.array(z.string()).optional().describe("Tech, tools, and concepts demonstrated"),
    complexity: z.string().optional().describe("Why this was non-trivial (counters 'it was simple')"),
    project: z.string().optional().describe("Generic project label, confirmed with the user; reuse an existing label verbatim for existing projects. No confidential names."),
    links: z.array(linkSchema).optional().describe("PR/commit/doc links: {label, url}"),
    status: z.enum(["shipped", "in-progress", "prototype"]).optional(),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().describe("YYYY-MM-DD; defaults to today"),
  },
  async (input) => {
    const created = await api("/api/achievements", "POST", input);
    return { content: [{ type: "text", text: `Logged achievement #${created.id}: ${created.title}` }] };
  },
);

server.tool(
  "list_achievements",
  "List recorded achievements, optionally filtered by project, skill, or status.",
  {
    project: z.string().optional(),
    skill: z.string().optional(),
    status: z.enum(["shipped", "in-progress", "prototype"]).optional(),
  },
  async (input) => {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(input)) if (v) qs.set(k, String(v));
    const data = await api(`/api/achievements?${qs}`, "GET");
    return { content: [{ type: "text", text: JSON.stringify(data.achievements, null, 2) }] };
  },
);

server.tool(
  "update_achievement",
  "Update or enrich an existing achievement by id. Only pass the fields you want to change. " +
    "Prefer updating an existing project's achievement over logging a new one for continued work on the same project. " +
    SANITIZE_NOTE,
  {
    id: z.number().int().positive(),
    title: z.string().optional(),
    summary: z.string().optional(),
    what_i_did: z.string().optional(),
    impact: z.string().optional(),
    skills: z.array(z.string()).optional(),
    complexity: z.string().optional(),
    project: z.string().optional(),
    links: z.array(linkSchema).optional(),
    status: z.enum(["shipped", "in-progress", "prototype"]).optional(),
    occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  },
  async ({ id, ...patch }) => {
    const updated = await api(`/api/achievements/${id}`, "PATCH", patch);
    return { content: [{ type: "text", text: `Updated achievement #${updated.id}: ${updated.title}` }] };
  },
);

server.tool(
  "delete_achievement",
  "Permanently delete an achievement by id. Use to remove duplicates or entries folded into another. This cannot be undone.",
  {
    id: z.number().int().positive(),
  },
  async ({ id }) => {
    await api(`/api/achievements/${id}`, "DELETE");
    return { content: [{ type: "text", text: `Deleted achievement #${id}` }] };
  },
);

server.tool(
  "rearrange_achievements",
  "Reorder all achievements so entries of the same project are grouped together (projects alphabetical, newest-first within each). Takes no arguments; operates on the existing entries and persists the new order.",
  {},
  async () => {
    const res = await api("/api/rearrange", "POST", {});
    return { content: [{ type: "text", text: `Rearranged ${res.reordered} achievement(s), grouped by project.` }] };
  },
);

server.tool(
  "export_achievements",
  "Export achievements as ready-to-paste text. format='resume' gives bullet points; format='linkedin' gives narrative posts.",
  {
    format: z.enum(["resume", "linkedin"]),
    project: z.string().optional(),
    skill: z.string().optional(),
    ids: z.array(z.number().int().positive()).optional().describe("Specific achievement ids to export"),
  },
  async ({ format, project, skill, ids }) => {
    const qs = new URLSearchParams({ format });
    if (project) qs.set("project", project);
    if (skill) qs.set("skill", skill);
    if (ids?.length) qs.set("ids", ids.join(","));
    const out = await api(`/api/export?${qs}`, "GET");
    return { content: [{ type: "text", text: String(out) }] };
  },
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error("brag-tracker MCP server running on stdio");
