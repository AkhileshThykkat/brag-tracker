import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { openLocalDatabase } from "../../src/local/database.ts";
import { createLocalServer } from "../../src/local/server.ts";
import { LocalStore } from "../../src/local/store.ts";

async function withServer(callback) {
  const database = await openLocalDatabase(":memory:");
  const store = new LocalStore(database);
  const owner = store.createOwner({
    name: "Auth Owner",
    email: "auth@example.test",
    password: "correct horse battery staple",
  });
  const server = createLocalServer({
    config: { publicUrl: "http://127.0.0.1", sessionTtlSeconds: 60 },
    database,
    store,
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await callback({ baseUrl, database, store, owner });
  } finally {
    await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
    database.close();
  }
}

async function jsonRequest(baseUrl, path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: { "content-type": "application/json", ...(options.headers ?? {}) },
  });
  const body = await response.json();
  return { response, body };
}

test("rotating through an authenticated bearer request revokes the previous token", async () => {
  await withServer(async ({ baseUrl, database, owner }) => {
    const oldAuth = { authorization: `Bearer ${owner.apiToken}` };
    const first = await jsonRequest(`${baseUrl}`, "/api/achievements", { headers: oldAuth });
    assert.equal(first.response.status, 200);

    const rotated = await jsonRequest(`${baseUrl}`, "/api/auth/token/rotate", { method: "POST", headers: oldAuth, body: "{}" });
    assert.equal(rotated.response.status, 200);
    assert.match(rotated.body.api_token, /^bt_[a-f0-9]{48}$/);
    assert.notEqual(rotated.body.api_token, owner.apiToken);
    assert.equal(rotated.body.revoked_sessions, 0);

    const oldToken = await jsonRequest(`${baseUrl}`, "/api/achievements", { headers: oldAuth });
    assert.equal(oldToken.response.status, 401);
    const newToken = await jsonRequest(`${baseUrl}`, "/api/achievements", {
      headers: { authorization: `Bearer ${rotated.body.api_token}` },
    });
    assert.equal(newToken.response.status, 200);

    const stored = database.get("SELECT api_token_hash FROM users WHERE id = ?", owner.user.id);
    assert.equal(stored.api_token_hash.includes(owner.apiToken), false);
    assert.equal(stored.api_token_hash, createHash("sha256").update(rotated.body.api_token).digest("hex"));
    assert.notEqual(stored.api_token_hash, createHash("sha256").update(owner.apiToken).digest("hex"));
    assert.equal(database.get("SELECT COUNT(*) AS count FROM local_sessions").count, 0);
  });
});

test("rotating through a browser session returns the token once and invalidates that session", async () => {
  await withServer(async ({ baseUrl, store, owner }) => {
    const login = await jsonRequest(`${baseUrl}`, "/login", {
      method: "POST",
      body: JSON.stringify({ email: owner.user.email, password: "correct horse battery staple" }),
    });
    assert.equal(login.response.status, 200);
    const cookie = login.response.headers.get("set-cookie");
    assert.match(cookie, /bragger_local_session=/);

    const rotated = await jsonRequest(`${baseUrl}`, "/api/auth/token/rotate", {
      method: "POST",
      headers: { cookie },
      body: "{}",
    });
    assert.equal(rotated.response.status, 200);
    assert.match(rotated.body.warning, /previous token and browser sessions are revoked/);
    assert.equal(rotated.body.revoked_sessions, 1);
    assert.equal(store.authenticateSession(cookie.match(/bragger_local_session=([^;]+)/)[1]), null);

    const invalidated = await jsonRequest(`${baseUrl}`, "/api/achievements", { headers: { cookie } });
    assert.equal(invalidated.response.status, 401);
    const newToken = await jsonRequest(`${baseUrl}`, "/api/achievements", {
      headers: { authorization: `Bearer ${rotated.body.api_token}` },
    });
    assert.equal(newToken.response.status, 200);
  });
});

test("cookie-authenticated rotation rejects cross-site requests", async () => {
  await withServer(async ({ baseUrl, owner }) => {
    const login = await jsonRequest(`${baseUrl}`, "/login", {
      method: "POST",
      body: JSON.stringify({ email: owner.user.email, password: "correct horse battery staple" }),
    });
    const cookie = login.response.headers.get("set-cookie");
    assert.match(cookie, /bragger_local_session=/);

    const response = await jsonRequest(`${baseUrl}`, "/api/auth/token/rotate", {
      method: "POST",
      headers: { cookie, origin: "https://attacker.example" },
      body: "{}",
    });
    assert.equal(response.response.status, 403);
    assert.equal(response.body.error, "same-origin request required");
    assert.equal((await jsonRequest(`${baseUrl}`, "/api/achievements", { headers: { authorization: `Bearer ${owner.apiToken}` } })).response.status, 200);
  });
});

test("blocked and expired sessions cannot authenticate or rotate credentials", async () => {
  await withServer(async ({ baseUrl, database, store, owner }) => {
    const expired = store.authenticatePassword(owner.user.email, "correct horse battery staple", -1);
    assert.ok(expired);
    assert.equal(store.authenticateSession(expired.sessionToken), null);
    const expiredResponse = await jsonRequest(`${baseUrl}`, "/api/auth/token/rotate", {
      method: "POST",
      headers: { cookie: `bragger_local_session=${encodeURIComponent(expired.sessionToken)}` },
      body: "{}",
    });
    assert.equal(expiredResponse.response.status, 401);

    database.run("UPDATE users SET blocked = 1 WHERE id = ?", owner.user.id);
    assert.equal(store.authenticateToken(owner.apiToken), null);
    const blockedResponse = await jsonRequest(`${baseUrl}`, "/api/auth/token/rotate", {
      method: "POST",
      headers: { authorization: `Bearer ${owner.apiToken}` },
      body: "{}",
    });
    assert.equal(blockedResponse.response.status, 401);
  });
});

test("setup remains one-time and raw credentials are absent from persistent rows", async () => {
  await withServer(async ({ baseUrl, database, owner }) => {
    const secondSetup = await jsonRequest(`${baseUrl}`, "/setup", {
      method: "POST",
      body: JSON.stringify({ name: "Second", email: "second@example.test", password: "another correct password" }),
    });
    assert.equal(secondSetup.response.status, 409);

    const user = database.get("SELECT api_token_hash, password_hash, password_salt FROM users WHERE id = ?", owner.user.id);
    assert.equal(user.api_token_hash.includes(owner.apiToken), false);
    assert.equal(user.password_hash.includes("correct horse battery staple"), false);
    assert.equal(user.password_salt.includes("correct horse battery staple"), false);
  });
});
