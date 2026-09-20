import type { ClassificationInput, ClassificationResult, UserId } from "../core/types";

export interface ClassificationContext {
  requestedProvider?: string;
  allowNetwork: boolean;
}

/** Classification seam. The userId makes ownership explicit for stateful or metered adapters. */
export interface Classifier {
  classify(userId: UserId, input: ClassificationInput, context: ClassificationContext): Promise<ClassificationResult>;
}
