import type { AchievementInput, AchievementLink } from "./types";

const VALID_STATUSES = ["shipped", "in-progress", "prototype"] as const;
const VALID_KINDS = ["work", "personal", "diary"] as const;

export const CORE_INPUT_LIMITS = Object.freeze({
  titleChars: 240,
  summaryChars: 4_000,
  detailChars: 8_000,
  projectChars: 240,
  complexityChars: 2_000,
  statusChars: 32,
  dateChars: 10,
  skillChars: 80,
  maxSkills: 32,
  linkLabelChars: 120,
  linkUrlChars: 2_048,
  maxLinks: 32,
} as const);

export type ValidationIssueCode =
  | "required"
  | "type"
  | "too_long"
  | "too_many"
  | "invalid_value"
  | "invalid_url";

export interface ValidationIssue {
  path: string;
  code: ValidationIssueCode;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; issues: ValidationIssue[] };

const STRING_LIMITS: Readonly<Record<string, number>> = {
  title: CORE_INPUT_LIMITS.titleChars,
  summary: CORE_INPUT_LIMITS.summaryChars,
  whatIDid: CORE_INPUT_LIMITS.detailChars,
  impact: CORE_INPUT_LIMITS.detailChars,
  complexity: CORE_INPUT_LIMITS.complexityChars,
  project: CORE_INPUT_LIMITS.projectChars,
  status: CORE_INPUT_LIMITS.statusChars,
  occurredOn: CORE_INPUT_LIMITS.dateChars,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const issue = (path: string, code: ValidationIssueCode, message: string): ValidationIssue => ({ path, code, message });

function isHttpUrl(value: string): boolean {
  if (value !== value.trim() || /[\u0000-\u001f\u007f\s]/.test(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname) && !url.username && !url.password;
  } catch {
    return false;
  }
}

function isLocalDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function readString(
  values: Record<string, unknown>,
  field: string,
  issues: ValidationIssue[],
  required: boolean,
): string | undefined {
  const value = values[field];
  if (value === undefined) {
    if (required) issues.push(issue(field, "required", `${field} is required`));
    return undefined;
  }
  if (typeof value !== "string") {
    issues.push(issue(field, "type", `${field} must be a string`));
    return undefined;
  }
  const max = STRING_LIMITS[field];
  if (max !== undefined && value.length > max) {
    issues.push(issue(field, "too_long", `${field} must be at most ${max} characters`));
  }
  if (required && value.trim().length === 0) {
    issues.push(issue(field, "required", `${field} is required`));
  }
  return value.trim();
}

function readLinks(value: unknown, issues: ValidationIssue[]): AchievementLink[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    issues.push(issue("links", "type", "links must be an array"));
    return undefined;
  }
  if (value.length > CORE_INPUT_LIMITS.maxLinks) {
    issues.push(issue("links", "too_many", `links must contain at most ${CORE_INPUT_LIMITS.maxLinks} items`));
  }
  const links: AchievementLink[] = [];
  value.forEach((entry, index) => {
    if (!isRecord(entry) || typeof entry.label !== "string" || typeof entry.url !== "string") {
      issues.push(issue(`links[${index}]`, "type", "each link must have a label and URL"));
      return;
    }
    if (entry.label.length > CORE_INPUT_LIMITS.linkLabelChars) {
      issues.push(issue(`links[${index}].label`, "too_long", "link label is too long"));
    }
    if (entry.url.length > CORE_INPUT_LIMITS.linkUrlChars) {
      issues.push(issue(`links[${index}].url`, "too_long", "link URL is too long"));
    }
    if (!isHttpUrl(entry.url)) {
      issues.push(issue(`links[${index}].url`, "invalid_url", "link URL must be an absolute HTTP or HTTPS URL without credentials"));
    }
    links.push({ label: entry.label.trim(), url: entry.url.trim() });
  });
  return links;
}

export function validateAchievementInput(input: unknown, options?: { partial?: false }): ValidationResult<AchievementInput>;
export function validateAchievementInput(input: unknown, options: { partial: true }): ValidationResult<Partial<AchievementInput>>;
export function validateAchievementInput(
  input: unknown,
  options: { partial?: boolean } = {},
): ValidationResult<AchievementInput | Partial<AchievementInput>> {
  if (!isRecord(input)) return { ok: false, issues: [issue("", "type", "achievement input must be an object")] };
  const partial = options.partial ?? false;
  const issues: ValidationIssue[] = [];
  const title = readString(input, "title", issues, !partial);
  const summary = readString(input, "summary", issues, !partial);
  const whatIDid = readString(input, "whatIDid", issues, false);
  const impact = readString(input, "impact", issues, false);
  const complexity = readString(input, "complexity", issues, false);
  const project = readString(input, "project", issues, false);
  const status = readString(input, "status", issues, false);
  const occurredOn = readString(input, "occurredOn", issues, false);

  if (status !== undefined && !(VALID_STATUSES as readonly string[]).includes(status)) {
    issues.push(issue("status", "invalid_value", `status must be one of ${VALID_STATUSES.join(", ")}`));
  }
  if (occurredOn !== undefined && !isLocalDate(occurredOn)) {
    issues.push(issue("occurredOn", "invalid_value", "occurredOn must be a valid YYYY-MM-DD date"));
  }

  let skills: string[] | undefined;
  if (input.skills !== undefined) {
    if (!Array.isArray(input.skills)) {
      issues.push(issue("skills", "type", "skills must be an array"));
    } else {
      if (input.skills.length > CORE_INPUT_LIMITS.maxSkills) {
        issues.push(issue("skills", "too_many", `skills must contain at most ${CORE_INPUT_LIMITS.maxSkills} items`));
      }
      skills = [];
      input.skills.forEach((value, index) => {
        if (typeof value !== "string") {
          issues.push(issue(`skills[${index}]`, "type", "each skill must be a string"));
          return;
        }
        if (value.length > CORE_INPUT_LIMITS.skillChars) {
          issues.push(issue(`skills[${index}]`, "too_long", "skill is too long"));
        }
        skills!.push(value.trim());
      });
    }
  }

  const links = readLinks(input.links, issues);
  if (issues.length > 0) return { ok: false, issues };

  const value: Partial<AchievementInput> = {
    ...(title === undefined ? {} : { title }),
    ...(summary === undefined ? {} : { summary }),
    ...(whatIDid === undefined ? {} : { whatIDid }),
    ...(impact === undefined ? {} : { impact }),
    ...(skills === undefined ? {} : { skills }),
    ...(complexity === undefined ? {} : { complexity }),
    ...(project === undefined ? {} : { project }),
    ...(links === undefined ? {} : { links }),
    ...(status === undefined ? {} : { status: status as AchievementInput["status"] }),
    ...(occurredOn === undefined ? {} : { occurredOn }),
  };
  return { ok: true, value };
}

export function isAchievementKind(value: unknown): value is (typeof VALID_KINDS)[number] {
  return typeof value === "string" && (VALID_KINDS as readonly string[]).includes(value);
}
