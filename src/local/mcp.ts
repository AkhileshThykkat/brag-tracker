// @ts-expect-error TS5097: Node's native TypeScript loader resolves .ts specifiers at runtime.
import { createLinkedInExport, createResumeExport, LocalStore, validateAchievementInput } from "./store.ts";
import type { AchievementInput } from "./types";

const PROTOCOL_VERSION = "2024-11-05";

export const LOCAL_MCP_TOOLS = [
  {
    name: "log_achievement",
    description: "Record a professional achievement in the local Bragger database.",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string" },
        summary: { type: "string" },
        what_i_did: { type: "string" },
        impact: { type: "string" },
        skills: { type: "array", items: { type: "string" } },
        complexity: { type: "string" },
        project: { type: "string" },
        links: { type: "array" },
        status: { type: "string", enum: ["shipped", "in-progress", "prototype"] },
        occurred_on: { type: "string", pattern: "^\\d{4}-\\d{2}-\\d{2}$" },
      },
      required: ["title", "summary"],
    },
  },
  {
    name: "list_achievements",
    description: "List local professional achievements with optional filters.",
    inputSchema: { type: "object", properties: { project: { type: "string" }, skill: { type: "string" }, status: { type: "string" } } },
  },
  {
    name: "update_achievement",
    description: "Update selected fields on a local achievement.",
    inputSchema: { type: "object", properties: { id: { type: "integer" }, title: { type: "string" }, summary: { type: "string" } }, required: ["id"] },
  },
  {
    name: "delete_achievement",
    description: "Delete one local achievement by id.",
    inputSchema: { type: "object", properties: { id: { type: "integer" } }, required: ["id"] },
  },
  {
    name: "rearrange_achievements",
    description: "Persist project-grouped ordering for local achievements.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "export_achievements",
    description: "Export local achievements as resume bullets or LinkedIn-ready text.",
    inputSchema: { type: "object", properties: { format: { type: "string", enum: ["resume", "linkedin"] }, project: { type: "string" }, skill: { type: "string" }, ids: { type: "array" } }, required: ["format"] },
  },
] as const;

interface JsonRpcMessage {
  jsonrpc?: unknown;
  id?: unknown;
  method?: unknown;
  params?: unknown;
}

interface McpResult {
  status: number;
  payload: unknown | null;
}

function textResult(text: string): { content: [{ type: "text"; text: string }] } {
  return { content: [{ type: "text", text }] };
}

function errorResult(text: string): { content: [{ type: "text"; text: string }]; isError: true } {
  return { content: [{ type: "text", text }], isError: true };
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function idValue(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function toolCall(store: LocalStore, userId: number, name: unknown, argumentsValue: unknown): unknown {
  const args = record(argumentsValue);
  switch (name) {
    case "log_achievement": {
      const input = args as unknown as AchievementInput;
      const error = validateAchievementInput(input, true);
      if (error) return errorResult(`Invalid input: ${error}`);
      const achievement = store.createAchievement(userId, input);
      return textResult(`Logged achievement #${achievement.id}: ${achievement.title}`);
    }
    case "list_achievements": {
      const status = args.status;
      if (status !== undefined && status !== "shipped" && status !== "in-progress" && status !== "prototype") {
        return errorResult("status must be shipped, in-progress, or prototype");
      }
      const achievements = store.listAchievements(userId, {
        project: typeof args.project === "string" ? args.project : undefined,
        skill: typeof args.skill === "string" ? args.skill : undefined,
        status: status as "shipped" | "in-progress" | "prototype" | undefined,
      });
      return textResult(JSON.stringify(achievements, null, 2));
    }
    case "update_achievement": {
      const id = idValue(args.id);
      if (id === null) return errorResult("id (integer) is required");
      const { id: _ignored, ...patch } = args;
      const error = validateAchievementInput(patch as Partial<AchievementInput>, false);
      if (error) return errorResult(`Invalid input: ${error}`);
      const achievement = store.updateAchievement(userId, id, patch as Partial<AchievementInput>);
      return achievement ? textResult(`Updated achievement #${id}: ${achievement.title}`) : errorResult(`Achievement #${id} not found`);
    }
    case "delete_achievement": {
      const id = idValue(args.id);
      if (id === null) return errorResult("id (integer) is required");
      return store.deleteAchievement(userId, id) ? textResult(`Deleted achievement #${id}`) : errorResult(`Achievement #${id} not found`);
    }
    case "rearrange_achievements":
      return textResult(`Rearranged ${store.rearrangeAchievements(userId)} achievement(s), grouped by project.`);
    case "export_achievements": {
      const format = args.format;
      if (format !== "resume" && format !== "linkedin") return errorResult("format must be resume or linkedin");
      const ids = Array.isArray(args.ids) && args.ids.every((item) => idValue(item) !== null) ? args.ids as number[] : undefined;
      const achievements = ids
        ? store.getManyAchievements(userId, ids)
        : store.listAchievements(userId, {
            project: typeof args.project === "string" ? args.project : undefined,
            skill: typeof args.skill === "string" ? args.skill : undefined,
            review_state: "approved",
          });
      return textResult(format === "resume" ? createResumeExport(achievements) : createLinkedInExport(achievements));
    }
    default:
      return errorResult(`Unknown tool: ${String(name)}`);
  }
}

function rpc(store: LocalStore, userId: number, message: unknown): unknown | null {
  const input = record(message) as JsonRpcMessage;
  const id = input.id ?? null;
  const notification = input.id === undefined || input.id === null;
  const method = input.method;
  const success = (result: unknown) => ({ jsonrpc: "2.0", id, result });
  const failure = (code: number, messageText: string) => ({ jsonrpc: "2.0", id, error: { code, message: messageText } });

  if (input.jsonrpc !== "2.0" || typeof method !== "string") return notification ? null : failure(-32600, "Invalid Request");
  try {
    switch (method) {
      case "initialize":
        return success({ protocolVersion: PROTOCOL_VERSION, capabilities: { tools: {} }, serverInfo: { name: "brag-tracker-local", version: "0.1.0" } });
      case "notifications/initialized":
      case "notifications/cancelled":
        return null;
      case "ping":
        return success({});
      case "tools/list":
        return success({ tools: LOCAL_MCP_TOOLS });
      case "tools/call": {
        const params = record(input.params);
        return success(toolCall(store, userId, params.name, params.arguments));
      }
      default:
        return notification ? null : failure(-32601, `Method not found: ${method}`);
    }
  } catch (error) {
    return notification ? null : failure(-32603, `Internal error: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function dispatchMcp(store: LocalStore, userId: number, body: unknown): McpResult {
  if (Array.isArray(body)) {
    const responses = body.map((message) => rpc(store, userId, message)).filter((response): response is unknown => response !== null);
    return responses.length === 0 ? { status: 202, payload: null } : { status: 200, payload: responses };
  }
  const response = rpc(store, userId, body);
  return response === null ? { status: 202, payload: null } : { status: 200, payload: response };
}
