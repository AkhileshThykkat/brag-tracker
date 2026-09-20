import { resolve } from "node:path";

export type AuthMode = "local";
export type SignupMode = "single-user";
export type ClassifierProvider = "heuristic" | "none";
export type McpOauthMode = "off";
export type NetworkMode = "offline";

export interface LocalConfig {
  host: string;
  port: number;
  publicUrl: string;
  databasePath: string;
  authMode: AuthMode;
  signupMode: SignupMode;
  classifierProvider: ClassifierProvider;
  mcpOauth: McpOauthMode;
  networkMode: NetworkMode;
  sessionTtlSeconds: number;
}

export class LocalConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LocalConfigError";
  }
}

function envValue(env: NodeJS.ProcessEnv, key: string, fallback: string): string {
  const value = env[key]?.trim();
  return value === undefined || value === "" ? fallback : value;
}

function positiveInteger(value: string, key: string, maximum: number): number {
  if (!/^\d+$/.test(value)) throw new LocalConfigError(`${key} must be a positive integer`);
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > maximum) {
    throw new LocalConfigError(`${key} must be between 1 and ${maximum}`);
  }
  return parsed;
}

function oneOf<T extends string>(value: string, key: string, allowed: readonly T[]): T {
  if (!allowed.includes(value as T)) {
    throw new LocalConfigError(`${key} must be one of ${allowed.join(", ")}`);
  }
  return value as T;
}

/**
 * Read only local-runtime configuration. This intentionally does not parse
 * wrangler.toml or inherit Cloudflare secrets.
 */
export function loadLocalConfig(env: NodeJS.ProcessEnv = process.env): LocalConfig {
  const host = envValue(env, "HOST", "127.0.0.1");
  const port = positiveInteger(envValue(env, "PORT", "8787"), "PORT", 65535);
  const publicUrl = envValue(env, "PUBLIC_URL", `http://${host}:${port}`);

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(publicUrl);
  } catch {
    throw new LocalConfigError("PUBLIC_URL must be an absolute http(s) URL");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new LocalConfigError("PUBLIC_URL must use http or https");
  }

  const databasePath = resolve(envValue(env, "DATABASE_PATH", "./data/bragger.sqlite"));
  const authMode = oneOf(envValue(env, "AUTH_MODE", "local"), "AUTH_MODE", ["local"] as const);
  const signupMode = oneOf(envValue(env, "SIGNUP_MODE", "single-user"), "SIGNUP_MODE", ["single-user"] as const);
  const classifierProvider = oneOf(
    envValue(env, "CLASSIFIER_PROVIDER", "heuristic"),
    "CLASSIFIER_PROVIDER",
    ["heuristic", "none"] as const,
  );
  const mcpOauth = oneOf(envValue(env, "MCP_OAUTH", "off"), "MCP_OAUTH", ["off"] as const);
  const networkMode = oneOf(envValue(env, "NETWORK_MODE", "offline"), "NETWORK_MODE", ["offline"] as const);
  const sessionTtlSeconds = positiveInteger(envValue(env, "SESSION_TTL_SECONDS", "604800"), "SESSION_TTL_SECONDS", 31_536_000);

  return {
    host,
    port,
    publicUrl: parsedUrl.toString().replace(/\/$/, ""),
    databasePath,
    authMode,
    signupMode,
    classifierProvider,
    mcpOauth,
    networkMode,
    sessionTtlSeconds,
  };
}
