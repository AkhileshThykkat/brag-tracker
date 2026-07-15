import type { AchievementInput, Env } from "../types";
import { json } from "./http";
import {
  createAchievement,
  getManyAchievements,
  listAchievements,
  updateAchievement,
  validateInput,
} from "./achievements";
import { exportAs } from "./exporters";

// Remote MCP over Streamable HTTP, stateless. Each request is authenticated by
// bearer token (resolved to userId by the caller) and answered with a single
// JSON-RPC response. No SSE / server-initiated streaming — tools are request/response.

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "brag-tracker", version: "0.2.0" };

const SANITIZE_NOTE =
  "IMPORTANT: describe the work in GENERALIZED terms that showcase skill without exposing proprietary/internal system architecture, secret module names, or confidential design.";

const linkSchema = {
  type: "object",
  properties: { label: { type: "string" }, url: { type: "string" } },
  required: ["label", "url"],
};

const TOOLS = [
  {
    name: "log_achievement",
    description:
      "Record a work achievement for the user's resume/LinkedIn. Call whenever a meaningful piece of work is completed. " +
      SANITIZE_NOTE,
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Short name of the achievement" },
        summary: { type: "string", description: "One-line, resume-bullet-ready description" },
        what_i_did: { type: "string", description: "Generalized technical detail of what was done" },
        impact: { type: "string", description: "Outcome / metrics" },
        skills: { type: "array", items: { type: "string" }, description: "Tech/tools/concepts shown" },
        complexity: { type: "string", description: "Why it was non-trivial" },
        project: { type: "string", description: "Generic project label" },
        links: { type: "array", items: linkSchema },
        status: { type: "string", enum: ["shipped", "in-progress", "prototype"] },
        occurred_on: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: "YYYY-MM-DD" },
      },
      required: ["title", "summary"],
    },
  },
  {
    name: "list_achievements",
    description: "List recorded achievements, optionally filtered by project, skill, or status.",
    inputSchema: {
      type: "object",
      properties: {
        project: { type: "string" },
        skill: { type: "string" },
        status: { type: "string", enum: ["shipped", "in-progress", "prototype"] },
      },
    },
  },
  {
    name: "update_achievement",
    description: "Update/enrich an existing achievement by id. Pass only fields to change. " + SANITIZE_NOTE,
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "integer" },
        title: { type: "string" },
        summary: { type: "string" },
        what_i_did: { type: "string" },
        impact: { type: "string" },
        skills: { type: "array", items: { type: "string" } },
        complexity: { type: "string" },
        project: { type: "string" },
        links: { type: "array", items: linkSchema },
        status: { type: "string", enum: ["shipped", "in-progress", "prototype"] },
        occurred_on: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      },
      required: ["id"],
    },
  },
  {
    name: "export_achievements",
    description:
      "Export achievements as ready-to-paste text. format='resume' gives bullets; format='linkedin' gives narrative posts.",
    inputSchema: {
      type: "object",
      properties: {
        format: { type: "string", enum: ["resume", "linkedin"] },
        project: { type: "string" },
        skill: { type: "string" },
        ids: { type: "array", items: { type: "integer" } },
      },
      required: ["format"],
    },
  },
];

function textResult(text: string) {
  return { content: [{ type: "text", text }] };
}
function errorResult(text: string) {
  return { content: [{ type: "text", text }], isError: true };
}

// Run a single tool call for this user. Returns an MCP tool result object.
async function callTool(env: Env, userId: number, name: string, args: any): Promise<any> {
  args = args ?? {};
  switch (name) {
    case "log_achievement": {
      const err = validateInput(args, true);
      if (err) return errorResult(`Invalid input: ${err}`);
      const created = await createAchievement(env, userId, args as AchievementInput);
      return textResult(`Logged achievement #${created.id}: ${created.title}`);
    }
    case "list_achievements": {
      const items = await listAchievements(env, userId, {
        project: args.project,
        skill: args.skill,
        status: args.status,
      });
      return textResult(JSON.stringify(items, null, 2));
    }
    case "update_achievement": {
      if (typeof args.id !== "number") return errorResult("id (number) is required");
      const err = validateInput(args, false);
      if (err) return errorResult(`Invalid input: ${err}`);
      const { id, ...patch } = args;
      const updated = await updateAchievement(env, userId, id, patch);
      return updated
        ? textResult(`Updated achievement #${updated.id}: ${updated.title}`)
        : errorResult(`Achievement #${id} not found`);
    }
    case "export_achievements": {
      const format = args.format ?? "resume";
      const items = args.ids?.length
        ? await getManyAchievements(env, userId, args.ids)
        : await listAchievements(env, userId, { project: args.project, skill: args.skill });
      return textResult(exportAs(format, items));
    }
    default:
      return errorResult(`Unknown tool: ${name}`);
  }
}

// Dispatch one JSON-RPC message. Returns a response object, or null for notifications.
async function handleRpc(env: Env, userId: number, msg: any): Promise<any | null> {
  const { id, method, params } = msg ?? {};
  const isNotification = id === undefined || id === null;

  const ok = (result: any) => ({ jsonrpc: "2.0", id, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id, error: { code, message } });

  try {
    switch (method) {
      case "initialize":
        return ok({
          protocolVersion: params?.protocolVersion ?? PROTOCOL_VERSION,
          capabilities: { tools: {} },
          serverInfo: SERVER_INFO,
        });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null; // notifications get no response
      case "ping":
        return ok({});
      case "tools/list":
        return ok({ tools: TOOLS });
      case "tools/call": {
        const result = await callTool(env, userId, params?.name, params?.arguments);
        return ok(result);
      }
      default:
        return isNotification ? null : fail(-32601, `Method not found: ${method}`);
    }
  } catch (err) {
    return isNotification ? null : fail(-32603, `Internal error: ${String(err)}`);
  }
}

export async function handleMcp(req: Request, env: Env, userId: number): Promise<Response> {
  if (req.method !== "POST") return json({ error: "method not allowed" }, 405);

  const body = await req.json().catch(() => null);
  if (body === null) return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, 400);

  // Support JSON-RPC batch (array) and single message.
  if (Array.isArray(body)) {
    const responses = (await Promise.all(body.map((m) => handleRpc(env, userId, m)))).filter((r) => r !== null);
    if (responses.length === 0) return new Response(null, { status: 202 });
    return json(responses);
  }

  const response = await handleRpc(env, userId, body);
  if (response === null) return new Response(null, { status: 202 });
  return json(response);
}
