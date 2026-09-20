import type { ClassificationInput, ClassificationResult, UserId } from "../../core/types";
import type { ClassificationContext, Classifier } from "../../ports/classifier";
// @ts-expect-error TS5097: the Worker bundler resolves .ts specifiers at runtime.
import { requiredUserId } from "../shared.ts";

export interface WorkersAIResponse {
  response?: string;
}

export interface WorkersAIRunner {
  run(model: string, input: { messages: Array<{ role: "system" | "user"; content: string }> }): Promise<WorkersAIResponse>;
}

export interface WorkersAIClassifierOptions {
  model?: string;
  clock?: () => string;
  fallback?: Classifier;
}

/**
 * Adapter for the Workers AI binding. The runner is injected so the shared
 * classifier seam remains testable and no Cloudflare type leaks into ports.
 */
export class WorkersAIClassifier implements Classifier {
  private readonly model: string;
  private readonly clock: () => string;
  private readonly fallback: Classifier | undefined;
  private readonly runner: WorkersAIRunner;

  constructor(runner: WorkersAIRunner, options: WorkersAIClassifierOptions = {}) {
    this.runner = runner;
    this.model = options.model ?? "@cf/meta/llama-3.1-8b-instruct";
    this.clock = options.clock ?? (() => new Date().toISOString());
    this.fallback = options.fallback;
  }

  async classify(userId: UserId, input: ClassificationInput, context: ClassificationContext): Promise<ClassificationResult> {
    requiredUserId(userId);
    if (!context.allowNetwork || (context.requestedProvider && context.requestedProvider !== "workers-ai")) {
      return this.useFallback(userId, input, context, "Workers AI is disabled by runtime policy");
    }
    try {
      const result = await this.runner.run(this.model, {
        messages: [
          {
            role: "system",
            content:
              "Classify this professional achievement entry. Reply with exactly one word: work, personal, or diary.",
          },
          {
            role: "user",
            content: [input.title, input.summary, input.whatIDid, input.impact, input.project, input.skills.join(", ")]
              .filter(Boolean)
              .join(" ")
              .slice(0, 4_000),
          },
        ],
      });
      const word = (result.response ?? "").trim().toLowerCase();
      const kind = word === "personal" || word === "diary" || word === "work" ? word : null;
      if (!kind) return this.useFallback(userId, input, context, "Workers AI returned an unrecognized classification");
      return {
        kind,
        confidence: 0.9,
        reason: "Workers AI returned a valid classification.",
        provider: "workers-ai",
        classifierVersion: "workers-ai-v1",
        classifiedAt: this.clock(),
      };
    } catch {
      return this.useFallback(userId, input, context, "Workers AI classification failed");
    }
  }

  private async useFallback(
    userId: UserId,
    input: ClassificationInput,
    context: ClassificationContext,
    reason: string,
  ): Promise<ClassificationResult> {
    if (this.fallback) {
      const result = await this.fallback.classify(userId, input, context);
      return { ...result, reason: `${reason}; fallback: ${result.reason}` };
    }
    return {
      kind: "work",
      confidence: 0.5,
      reason,
      provider: "workers-ai-unavailable",
      classifierVersion: "workers-ai-v1",
      classifiedAt: this.clock(),
    };
  }
}

export function createWorkersAIClassifier(runner: WorkersAIRunner, options?: WorkersAIClassifierOptions): WorkersAIClassifier {
  return new WorkersAIClassifier(runner, options);
}
