import type { Achievement, AchievementInput, Env, Kind } from "../types";
import { classifyEntry } from "./classify";
import { createAchievement, getAchievement, updateAchievement } from "./achievements";

// Write-path business logic: classify the entry, then create/update with the resolved
// kind. Both the MCP tools and the REST API go through here, so non-work entries are
// caught and quarantined no matter which door a client uses.

export interface LogResult {
  achievement: Achievement;
  kind: Kind;
  message: string; // friendly note for non-work entries; "" for plain work
  quarantined: boolean;
}

export async function logAchievement(
  env: Env,
  userId: number,
  input: AchievementInput,
): Promise<LogResult> {
  const { kind, message } = await classifyEntry(env, input);
  const achievement = await createAchievement(env, userId, input, kind);
  return { achievement, kind, message, quarantined: kind !== "work" };
}

// Update, re-classifying only when the edit touched the text fields (so a client can't
// quietly turn a work entry into diary content, but a plain status/date edit skips the
// AI round-trip). Returns null if the entry doesn't exist for this user.
export async function reviseAchievement(
  env: Env,
  userId: number,
  id: number,
  patch: Partial<AchievementInput>,
): Promise<LogResult | null> {
  const existing = await getAchievement(env, userId, id);
  if (!existing) return null;

  const textTouched =
    patch.title !== undefined || patch.summary !== undefined || patch.what_i_did !== undefined;

  let kind: Kind | undefined;
  let message = "";
  if (textTouched) {
    const c = await classifyEntry(env, {
      title: patch.title ?? existing.title,
      summary: patch.summary ?? existing.summary,
      what_i_did: patch.what_i_did ?? existing.what_i_did,
    });
    kind = c.kind;
    message = c.message;
  }

  const achievement = await updateAchievement(env, userId, id, patch, kind);
  if (!achievement) return null;
  return { achievement, kind: achievement.kind, message, quarantined: achievement.kind !== "work" };
}
