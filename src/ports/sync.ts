import type {
  SyncApplyResult,
  SyncMutation,
  SyncPullRequest,
  SyncPullResult,
} from "../core/sync";
import type { UserId } from "../core/types";

/** Sync seam. Adapters must enforce userId ownership before applying a mutation. */
export interface SyncPort {
  apply(userId: UserId, mutations: readonly SyncMutation[]): Promise<SyncApplyResult[]>;
  pull(request: SyncPullRequest): Promise<SyncPullResult>;
}
