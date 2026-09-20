import type { Env } from "../types";

export const RUNTIME_DEFAULTS = {
  siteUrl: "https://bragger.online",
  signupMode: "open",
  mcpOAuth: "on",
  classifierProvider: "workers-ai",
  networkMode: "online",
} as const;

export type SignupMode = "open" | "allowlist" | "single-user";
export type McpOAuthMode = "on" | "off";
export type ClassifierProvider = "workers-ai" | "heuristic" | "none";
export type NetworkMode = "online" | "offline" | "restricted";

export type RuntimeConfig = {
  siteUrl: string;
  signupMode: SignupMode;
  mcpOAuth: McpOAuthMode;
  classifierProvider: ClassifierProvider;
  networkMode: NetworkMode;
};

export type RuntimeMarkers = {
  signup: SignupMode | "invalid";
  mcpOAuth: McpOAuthMode | "invalid";
  classifier: ClassifierProvider | "invalid";
  network: NetworkMode | "invalid";
};

export class RuntimeConfigError extends Error {
  readonly key: string;

  constructor(key: string, value: string) {
    super(`Invalid ${key} runtime value`);
    this.name = "RuntimeConfigError";
    this.key = key;
  }
}

function configuredSiteUrl(value: string | undefined): string {
  if (!value) return RUNTIME_DEFAULTS.siteUrl;
  try {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return RUNTIME_DEFAULTS.siteUrl;
    return url.origin;
  } catch {
    return RUNTIME_DEFAULTS.siteUrl;
  }
}

function oneOf<T extends string>(key: string, value: string | undefined, allowed: readonly T[], fallback: T): T {
  if (value === undefined) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  throw new RuntimeConfigError(key, value);
}

export function runtimeConfig(env: Env): RuntimeConfig {
  return {
    siteUrl: configuredSiteUrl(env.SITE_URL),
    signupMode: oneOf("SIGNUP_MODE", env.SIGNUP_MODE, ["open", "allowlist", "single-user"], RUNTIME_DEFAULTS.signupMode),
    mcpOAuth: oneOf("MCP_OAUTH", env.MCP_OAUTH, ["on", "off"], RUNTIME_DEFAULTS.mcpOAuth),
    classifierProvider: oneOf("CLASSIFIER_PROVIDER", env.CLASSIFIER_PROVIDER, ["workers-ai", "heuristic", "none"], RUNTIME_DEFAULTS.classifierProvider),
    networkMode: oneOf("NETWORK_MODE", env.NETWORK_MODE, ["online", "offline", "restricted"], RUNTIME_DEFAULTS.networkMode),
  };
}

function marker<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T | "invalid" {
  if (value === undefined) return fallback;
  return (allowed as readonly string[]).includes(value) ? (value as T) : "invalid";
}

// Health may disclose the selected modes, but never raw environment values. Invalid
// values are represented by a fixed marker so a misconfiguration cannot echo secrets.
export function runtimeMarkers(env: Env): RuntimeMarkers {
  return {
    signup: marker(env.SIGNUP_MODE, ["open", "allowlist", "single-user"], RUNTIME_DEFAULTS.signupMode),
    mcpOAuth: marker(env.MCP_OAUTH, ["on", "off"], RUNTIME_DEFAULTS.mcpOAuth),
    classifier: marker(env.CLASSIFIER_PROVIDER, ["workers-ai", "heuristic", "none"], RUNTIME_DEFAULTS.classifierProvider),
    network: marker(env.NETWORK_MODE, ["online", "offline", "restricted"], RUNTIME_DEFAULTS.networkMode),
  };
}

export function signupModeAllowsEmail(env: Env, email: string): boolean {
  const normalized = email.trim().toLowerCase();
  const admin = (env.ADMIN_EMAIL ?? "").trim().toLowerCase();
  const config = runtimeConfig(env);

  if (config.signupMode === "open") return true;
  if (admin && normalized === admin) return true;
  if (config.signupMode === "single-user") return false;

  return (env.ALLOWLIST_EMAILS ?? "")
    .split(/[\s,]+/)
    .map((candidate) => candidate.trim().toLowerCase())
    .filter(Boolean)
    .includes(normalized);
}

export function siteOrigin(env: Env): string {
  return runtimeConfig(env).siteUrl;
}
