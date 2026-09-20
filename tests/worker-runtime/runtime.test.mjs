import test from "node:test";
import assert from "node:assert/strict";
import {
  RUNTIME_DEFAULTS,
  RuntimeConfigError,
  runtimeConfig,
  runtimeMarkers,
  signupModeAllowsEmail,
} from "../../src/worker/lib/runtime.ts";

const DB = {
  prepare() {
    return { first: async () => ({ ok: 1 }) };
  },
};

function env(overrides = {}) {
  return {
    DB,
    ADMIN_TOKEN: "admin-token",
    ADMIN_EMAIL: "owner@example.com",
    JWT_SECRET: "jwt-secret",
    ...overrides,
  };
}

test("absent runtime variables preserve the hosted defaults", () => {
  const config = runtimeConfig(env());
  assert.deepEqual(config, {
    siteUrl: RUNTIME_DEFAULTS.siteUrl,
    signupMode: "open",
    mcpOAuth: "on",
    classifierProvider: "workers-ai",
    networkMode: "online",
  });
});

test("signup modes control new Google accounts", () => {
  assert.equal(signupModeAllowsEmail(env({ SIGNUP_MODE: "open" }), "new@example.com"), true);

  const allowlist = env({
    SIGNUP_MODE: "allowlist",
    ALLOWLIST_EMAILS: "invited@example.com, second@example.com",
  });
  assert.equal(signupModeAllowsEmail(allowlist, "INVITED@example.com"), true);
  assert.equal(signupModeAllowsEmail(allowlist, "owner@example.com"), true);
  assert.equal(signupModeAllowsEmail(allowlist, "blocked@example.com"), false);

  const singleUser = env({ SIGNUP_MODE: "single-user" });
  assert.equal(signupModeAllowsEmail(singleUser, "owner@example.com"), true);
  assert.equal(signupModeAllowsEmail(singleUser, "new@example.com"), false);
});

test("all self-host runtime modes are explicit and typed", () => {
  assert.equal(runtimeConfig(env({ SIGNUP_MODE: "open" })).signupMode, "open");
  assert.equal(runtimeConfig(env({ SIGNUP_MODE: "allowlist" })).signupMode, "allowlist");
  assert.equal(runtimeConfig(env({ SIGNUP_MODE: "single-user" })).signupMode, "single-user");
  assert.equal(runtimeConfig(env({ MCP_OAUTH: "off" })).mcpOAuth, "off");
  assert.equal(runtimeConfig(env({ CLASSIFIER_PROVIDER: "heuristic" })).classifierProvider, "heuristic");
  assert.equal(runtimeConfig(env({ CLASSIFIER_PROVIDER: "none" })).classifierProvider, "none");
  assert.equal(runtimeConfig(env({ NETWORK_MODE: "offline" })).networkMode, "offline");
  assert.equal(runtimeConfig(env({ NETWORK_MODE: "restricted" })).networkMode, "restricted");
});


test("invalid runtime values fail closed and never fall back to hosted behavior", () => {
  assert.throws(
    () => runtimeConfig(env({ NETWORK_MODE: "allow-everything-secret" })),
    (error) => error instanceof RuntimeConfigError && error.key === "NETWORK_MODE",
  );
  assert.deepEqual(runtimeMarkers(env({ NETWORK_MODE: "allow-everything-secret" })), {
    signup: "open",
    mcpOAuth: "on",
    classifier: "workers-ai",
    network: "invalid",
  });
});
