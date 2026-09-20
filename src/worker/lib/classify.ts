import type { Env, Kind } from "../types";
import { runtimeConfig } from "./runtime";

// Work-vs-not classification for achievements. brag-tracker is a professional log, so a
// "ran my first marathon" (personal win) or "felt burned out today" (diary) must not land
// on the résumé. We classify, then the caller quarantines anything non-work.
//
// Two tiers, so it's strong in prod and still works offline:
//   1. Workers AI (env.AI) — the real classifier when the binding is present.
//   2. Deterministic keyword heuristic — fallback for local dev / if AI is unbound or errors.
// A third explicit mode, `none`, skips classification and treats the entry as work.
// The hard guarantee (non-work never reaches an export) comes from quarantine downstream,
// not from either classifier being perfect.

export interface Classification {
  kind: Kind;
  message: string; // shown to the user; empty for plain work entries
}

interface EntryText {
  title: string;
  summary: string;
  what_i_did?: string;
}

function corpus(e: EntryText): string {
  return [e.title, e.summary, e.what_i_did ?? ""].join(" ").toLowerCase();
}

// --- Tier 2: heuristic -------------------------------------------------------

const DIARY = /\b(dear diary|today i|i feel|feeling|i felt|my mood|grateful|i'm tired|i am tired|journal|vent|note to self|reminder to myself)\b/;
const PERSONAL = /\b(marathon|wedding|married|engaged|birthday|vacation|holiday|gym|workout|lost weight|my baby|newborn|graduated|graduation|anniversary|bought a (house|car)|my dog|my cat|hobby|cooked|recipe)\b/;
const WORK = /\b(shipped|deployed|launched|built|refactor|migrat|debug|fixed|bug|feature|api|endpoint|database|query|pipeline|latency|throughput|pull request|\bpr\b|merge|release|architecture|infrastructure|integrat|automat|optimi[sz]e|rollout|incident|scaled|test coverage)\b/;

function heuristicKind(text: string): Kind {
  if (WORK.test(text)) return "work";
  if (PERSONAL.test(text)) return "personal";
  if (DIARY.test(text)) return "diary";
  // Default to work: a bare "improved onboarding flow" reads as work, and quarantine will
  // still contain anything that later looks non-work. Bias toward not blocking real work.
  return "work";
}

// --- Tier 1: Workers AI ------------------------------------------------------

async function aiKind(env: Env, text: string): Promise<Kind | null> {
  const config = runtimeConfig(env);
  if (
    !env.AI ||
    config.classifierProvider !== "workers-ai" ||
    config.networkMode !== "online"
  ) {
    return null;
  }
  try {
    const res = (await env.AI.run("@cf/meta/llama-3.1-8b-instruct", {
      messages: [
        {
          role: "system",
          content:
            "You classify a single log entry for a PROFESSIONAL achievement tracker. " +
            "Reply with exactly one word: 'work' (a job/professional/technical accomplishment), " +
            "'personal' (a personal-life achievement like fitness, family, hobbies), or " +
            "'diary' (a feeling, mood, or journal note with no achievement). Reply with the word only.",
        },
        { role: "user", content: text.slice(0, 1500) },
      ],
    })) as { response?: string };
    const word = (res.response ?? "").toLowerCase();
    if (word.includes("personal")) return "personal";
    if (word.includes("diary")) return "diary";
    if (word.includes("work")) return "work";
    return null;
  } catch {
    return null; // any AI failure -> fall back to the heuristic
  }
}

// --- Messages ----------------------------------------------------------------

function messageFor(kind: Kind, e: EntryText): string {
  if (kind === "personal") {
    return (
      `Good to hear you achieved this — genuinely, congratulations. ` +
      `One thing though: brag-tracker only keeps *work* achievements for your résumé and LinkedIn, ` +
      `so I've set this aside on your "Not work" page instead of your professional log.`
    );
  }
  if (kind === "diary") {
    return (
      `Noted — you wanted to jot down: "${e.summary || e.title}". ` +
      `I hear you. brag-tracker isn't a diary or journal though; it only tracks work achievements, ` +
      `so this won't appear on your résumé. It's parked on your "Not work" page.`
    );
  }
  return "";
}

export async function classifyEntry(env: Env, e: EntryText): Promise<Classification> {
  const config = runtimeConfig(env);
  if (config.classifierProvider === "none") return { kind: "work", message: "" };
  const text = corpus(e);
  const kind = (await aiKind(env, text)) ?? heuristicKind(text);
  return { kind, message: messageFor(kind, e) };
}
