import type { Env } from "../types";

export const RUNTIME_DEFAULTS = {
  siteUrl: "https://bragger.online",
  signupMode: "open",
  mcpOAuth: "on",
  classifierProvider: "workers-ai",
  networkMode: "online",
} as const;

export type RuntimeConfig = {
  siteUrl: string;
  signupMode: "open" | "allowlist" | "single-user";
  mcpOAuth: "on" | "off";
  classifierProvider: "workers-ai" | "heuristic";
  networkMode: "online" | "offline";
};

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

function oneOf<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  return value && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

export function runtimeConfig(env: Env): RuntimeConfig {
  return {
    siteUrl: configuredSiteUrl(env.SITE_URL),
    signupMode: oneOf(env.SIGNUP_MODE, ["open", "allowlist", "single-user"], RUNTIME_DEFAULTS.signupMode),
    mcpOAuth: oneOf(env.MCP_OAUTH, ["on", "off"], RUNTIME_DEFAULTS.mcpOAuth),
    classifierProvider: oneOf(env.CLASSIFIER_PROVIDER, ["workers-ai", "heuristic"], RUNTIME_DEFAULTS.classifierProvider),
    networkMode: oneOf(env.NETWORK_MODE, ["online", "offline"], RUNTIME_DEFAULTS.networkMode),
  };
}

export function siteOrigin(env: Env): string {
  return runtimeConfig(env).siteUrl;
}
