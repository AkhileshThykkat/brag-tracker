import type { ClassificationInput, ClassificationResult, UserId } from "../../core/types";
import type { ClassificationContext, Classifier } from "../../ports/classifier";
// @ts-expect-error TS5097: the Node native TypeScript loader resolves .ts specifiers at runtime.
import { classifyAchievement } from "../../local/classifier.ts";
// @ts-expect-error TS5097: the Node native TypeScript loader resolves .ts specifiers at runtime.
import { requiredUserId } from "../shared.ts";

export interface HeuristicClassifierOptions {
  clock?: () => string;
}

/** Offline classifier adapter. It has no network or provider dependency. */
export class HeuristicClassifier implements Classifier {
  private readonly clock: () => string;

  constructor(options: HeuristicClassifierOptions = {}) {
    this.clock = options.clock ?? (() => new Date().toISOString());
  }

  async classify(userId: UserId, input: ClassificationInput, _context: ClassificationContext): Promise<ClassificationResult> {
    requiredUserId(userId);
    const result = classifyAchievement(input);
    return {
      kind: result.kind,
      confidence: result.confidence,
      reason: result.reason,
      provider: result.source,
      classifierVersion: result.version,
      classifiedAt: this.clock(),
    };
  }
}

export function createHeuristicClassifier(options?: HeuristicClassifierOptions): HeuristicClassifier {
  return new HeuristicClassifier(options);
}
