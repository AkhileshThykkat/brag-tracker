import type { Kind, ReviewState } from "./types.ts";

export const HEURISTIC_CLASSIFIER_SOURCE = "heuristic";
export const HEURISTIC_CLASSIFIER_VERSION = "heuristic-v1";

export interface ClassificationText {
  title: string;
  summary: string;
  what_i_did?: string;
  impact?: string;
  complexity?: string;
  project?: string;
}

export interface ClassificationResult {
  kind: Kind;
  confidence: number;
  review_state: ReviewState;
  source: string;
  version: string;
  reason: string;
}

type Signal = { pattern: RegExp; weight: number; label: string };

const SIGNALS: Record<Kind, readonly Signal[]> = {
  work: [
    { pattern: /\bship(?:ped|ping)?\b/, weight: 3, label: "shipping" },
    { pattern: /\bdeployed?\b|\bdeployment\b/, weight: 3, label: "deployment" },
    { pattern: /\blaunch(?:ed|ing)?\b/, weight: 3, label: "launch" },
    { pattern: /\bbuilt\b|\bbuild(?:ing)?\b/, weight: 2, label: "building" },
    { pattern: /\brefactor(?:ed|ing)?\b|\bmigrat(?:e|ed|ing|ion)\b/, weight: 2, label: "engineering change" },
    { pattern: /\bdebug(?:ged|ging)?\b|\bfixed?\b|\bbug\b/, weight: 2, label: "debugging" },
    { pattern: /\bfeature\b|\bapi\b|\bendpoint\b|\bdatabase\b|\bquery\b|\bpipeline\b/, weight: 2, label: "technical work" },
    { pattern: /\blatency\b|\bthroughput\b|\bperformance\b|\btest coverage\b/, weight: 2, label: "delivery outcome" },
    { pattern: /\bpull request\b|\bpr\b|\bmerge\b|\brelease\b|\barchitecture\b|\binfrastructure\b/, weight: 2, label: "software delivery" },
    { pattern: /\bintegrat(?:e|ed|ing|ion)\b|\bautomat(?:e|ed|ing|ion)\b|\boptimi[sz](?:e|ed|ing|ation)\b/, weight: 2, label: "improvement" },
    { pattern: /\brollout\b|\bincident\b|\bscaled?\b|\bproduction\b|\bcustomer\b|\bteam\b/, weight: 1, label: "professional context" },
  ],
  personal: [
    { pattern: /\bmarathon\b|\bworkout\b|\bgym\b|\bfitness\b|\blost weight\b/, weight: 3, label: "fitness" },
    { pattern: /\bwedding\b|\bmarried\b|\bengaged\b|\bbirthday\b|\banniversary\b/, weight: 3, label: "life event" },
    { pattern: /\bvacation\b|\bholiday\b|\bhobby\b|\bcooked\b|\brecipe\b/, weight: 2, label: "personal activity" },
    { pattern: /\bgraduat(?:ed|ion)\b|\bnewborn\b|\bmy baby\b|\bbought a (?:house|car)\b/, weight: 3, label: "personal milestone" },
    { pattern: /\bmy (?:dog|cat)\b/, weight: 2, label: "personal life" },
  ],
  diary: [
    { pattern: /\bdear diary\b|\bjournal\b|\bnote to self\b|\bvent\b/, weight: 3, label: "journal language" },
    { pattern: /\bi feel\b|\bfeeling\b|\bmy mood\b|\bi felt\b|\bgrateful\b/, weight: 3, label: "reflection language" },
    { pattern: /\bi(?:'m| am) tired\b|\btoday i\b|\breminder to myself\b/, weight: 2, label: "diary language" },
  ],
};

const KINDS: readonly Kind[] = ["work", "personal", "diary"];

function corpus(input: ClassificationText): string {
  return [input.title, input.summary, input.what_i_did, input.impact, input.complexity, input.project]
    .filter((value): value is string => typeof value === "string")
    .join(" ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function score(text: string, signals: readonly Signal[]): { value: number; labels: string[] } {
  let value = 0;
  const labels: string[] = [];
  for (const signal of signals) {
    if (!signal.pattern.test(text)) continue;
    value += signal.weight;
    labels.push(signal.label);
  }
  return { value, labels };
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Classify local records without network access. The rule set and version are
 * deliberately explicit so the same input always produces the same result.
 */
export function classifyAchievement(input: ClassificationText): ClassificationResult {
  const text = corpus(input);
  const scored = KINDS.map((kind) => ({ kind, ...score(text, SIGNALS[kind]) }));
  const ranked = [...scored].sort((left, right) => right.value - left.value || KINDS.indexOf(left.kind) - KINDS.indexOf(right.kind));
  const winner = ranked[0];
  const runnerUp = ranked[1];
  const margin = winner.value - runnerUp.value;

  if (winner.value === 0) {
    return {
      kind: "work",
      confidence: 0.5,
      review_state: "needs-review",
      source: HEURISTIC_CLASSIFIER_SOURCE,
      version: HEURISTIC_CLASSIFIER_VERSION,
      reason: "No strong work, personal, or diary signal was found.",
    };
  }

  const clear = winner.value >= 2 && margin >= 1.5;
  const confidence = clear
    ? rounded(Math.min(0.99, 0.78 + winner.value * 0.03 + margin * 0.04))
    : rounded(Math.min(0.74, 0.52 + winner.value * 0.03));
  return {
    kind: winner.kind,
    confidence,
    review_state: clear ? "approved" : "needs-review",
    source: HEURISTIC_CLASSIFIER_SOURCE,
    version: HEURISTIC_CLASSIFIER_VERSION,
    reason: clear
      ? `Matched ${winner.labels.join(", ")}.`
      : `Signals were ambiguous (${winner.labels.join(", ") || "weak evidence"}).`,
  };
}
