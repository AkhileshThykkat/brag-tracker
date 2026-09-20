import type {
  Achievement,
  AchievementId,
  AchievementInput,
  AchievementListQuery,
  AchievementPage,
  AchievementPatch,
  UserId,
} from "../core/types";

export interface AchievementWriteOptions {
  expectedVersion?: number;
}

/** Storage seam for achievements. Every method is tenant-scoped by userId. */
export interface AchievementStore {
  get(userId: UserId, achievementId: AchievementId): Promise<Achievement | null>;
  list(userId: UserId, query?: AchievementListQuery): Promise<AchievementPage>;
  create(userId: UserId, input: AchievementInput): Promise<Achievement>;
  update(userId: UserId, achievementId: AchievementId, patch: AchievementPatch, options?: AchievementWriteOptions): Promise<Achievement | null>;
  delete(userId: UserId, achievementId: AchievementId, options?: AchievementWriteOptions): Promise<boolean>;
  reorder(userId: UserId, orderedAchievementIds: readonly AchievementId[]): Promise<void>;
}
