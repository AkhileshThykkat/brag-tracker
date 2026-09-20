import test from "node:test";
import assert from "node:assert/strict";
import { isHttpUrl, INPUT_LIMITS, readBodyText } from "../../src/worker/lib/limits.ts";
import { secureHeaders } from "../../src/worker/lib/http.ts";
import { RUNTIME_DEFAULTS, runtimeConfig } from "../../src/worker/lib/runtime.ts";

test("achievement links accept absolute http(s) URLs only", () => {
  assert.equal(isHttpUrl("https://example.com/project#readme"), true);
  assert.equal(isHttpUrl("http://localhost:8787/docs"), true);
  assert.equal(isHttpUrl("javascript:alert(1)"), false);
  assert.equal(isHttpUrl("data:text/html,hello"), false);
  assert.equal(isHttpUrl("https://user:pass@example.com"), false);
  assert.equal(isHttpUrl(" https://example.com"), false);
});

test("body reader enforces the centralized byte limit", async () => {
  const small = await readBodyText(new Request("https://bragger.online", { body: "{}", method: "POST" }), 16);
  assert.deepEqual(small, { ok: true, text: "{}" });

  const large = await readBodyText(
    new Request("https://bragger.online", { body: "x".repeat(INPUT_LIMITS.requestBodyBytes + 1), method: "POST" }),
    INPUT_LIMITS.requestBodyBytes,
  );
  assert.deepEqual(large, { ok: false, reason: "too_large" });
});

test("runtime defaults preserve the hosted deployment", () => {
  const config = runtimeConfig({});
  assert.equal(config.siteUrl, RUNTIME_DEFAULTS.siteUrl);
  assert.equal(config.mcpOAuth, "on");
  assert.equal(config.signupMode, "open");
  assert.equal(config.classifierProvider, "workers-ai");
  assert.equal(config.networkMode, "online");
});

test("shared response headers include the browser and machine baseline", () => {
  const headers = secureHeaders({ "content-type": "application/json" });
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("x-frame-options"), "DENY");
  assert.equal(headers.get("content-security-policy")?.includes("frame-ancestors 'none'"), true);
});

test("shared response headers preserve multiple cookies", () => {
  const input = new Headers();
  input.append("set-cookie", "bt_oauth_state=state; Path=/");
  input.append("set-cookie", "bt_oauth_verifier=verifier; Path=/");
  const output = secureHeaders(input);
  const cookies = typeof output.getSetCookie === "function" ? output.getSetCookie() : [];
  assert.deepEqual(cookies, ["bt_oauth_state=state; Path=/", "bt_oauth_verifier=verifier; Path=/"]);
});
