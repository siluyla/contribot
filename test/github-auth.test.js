const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { createHttp } = require("../src/github/http");
const { createAppAuth, createInstallationTokens } = require("../src/github/auth");
const { createFakeGithub, testKeys } = require("./support/github");

function setup() {
  const keys = testKeys();
  const fake = createFakeGithub();
  fake.addInstallation({ id: 100, account: { id: 1, login: "a", type: "Organization" } });
  fake.addInstallation({ id: 200, account: { id: 2, login: "b", type: "User" } });
  const http = createHttp({ fetchImpl: fake.fetch, sleep: async () => {}, now: fake.now });
  const appAuth = createAppAuth({ appId: "42", privateKey: keys.privateKey, now: fake.now });
  const tokens = createInstallationTokens({ appAuth, http, now: fake.now });
  return { keys, fake, http, appAuth, tokens };
}

test("the app jwt is signed with the private key and expires within ten minutes", () => {
  const { keys, fake, appAuth } = setup();
  const [head, claims, signature] = appAuth.jwt().split(".");
  const valid = crypto.verify(
    "RSA-SHA256",
    Buffer.from(`${head}.${claims}`),
    keys.publicKey,
    Buffer.from(signature, "base64url"),
  );
  assert.equal(valid, true);
  assert.deepEqual(JSON.parse(Buffer.from(head, "base64url")), { alg: "RS256", typ: "JWT" });
  const payload = JSON.parse(Buffer.from(claims, "base64url"));
  assert.equal(payload.iss, "42");
  assert.ok(payload.iat < fake.now());
  assert.ok(payload.exp - fake.now() <= 600);
  assert.ok(payload.exp > fake.now());
});

test("installation tokens are cached until close to expiry", async () => {
  const { fake, tokens } = setup();
  const first = await tokens.get(100);
  assert.equal(await tokens.get(100), first);
  assert.equal(fake.mints(100).length, 1);

  fake.advance(3600 - 400);
  assert.equal(await tokens.get(100), first);
  assert.equal(fake.mints(100).length, 1);

  fake.advance(200);
  const refreshed = await tokens.get(100);
  assert.notEqual(refreshed, first);
  assert.equal(fake.mints(100).length, 2);
});

test("an expired token is never reused", async () => {
  const { fake, tokens } = setup();
  const first = await tokens.get(100);
  fake.advance(7200);
  assert.notEqual(await tokens.get(100), first);
});

test("each installation gets its own token", async () => {
  const { fake, tokens } = setup();
  const a = await tokens.get(100);
  const b = await tokens.get(200);
  assert.notEqual(a, b);
  assert.equal(fake.mints(100).length, 1);
  assert.equal(fake.mints(200).length, 1);
});

test("concurrent requests share one token mint", async () => {
  const { fake, tokens } = setup();
  const results = await Promise.all([tokens.get(100), tokens.get(100), tokens.get(100)]);
  assert.equal(new Set(results).size, 1);
  assert.equal(fake.mints(100).length, 1);
});

test("a rejected token is dropped and replaced once", async () => {
  const { fake, http, tokens } = setup();
  fake.addUser("alice", 1);
  const first = await tokens.get(100);
  fake.revokeTokens();
  const res = await http.call("GET", "/installation/repositories", {
    provider: tokens.provider(100),
  });
  assert.equal(res.status, 200);
  assert.notEqual(await tokens.get(100), first);
  assert.equal(fake.mints(100).length, 2);
});

test("uninstalled and suspended installations are reported as such", async () => {
  const { fake, tokens } = setup();
  fake.suspend(100);
  await assert.rejects(tokens.get(100), { kind: "suspended" });
  fake.uninstall(200);
  await assert.rejects(tokens.get(200), { kind: "uninstalled" });
  await assert.rejects(tokens.get(999), { kind: "uninstalled" });
});

test("a suspended installation can mint again once restored", async () => {
  const { fake, tokens } = setup();
  fake.suspend(100);
  await assert.rejects(tokens.get(100), { kind: "suspended" });
  fake.unsuspend(100);
  assert.match(await tokens.get(100), /^ghs_/);
});

test("an incomplete token response is rejected", async () => {
  const keys = testKeys();
  const http = {
    call: async () => ({ status: 201, body: JSON.stringify({ token: "ghs_x" }) }),
  };
  const appAuth = createAppAuth({ appId: "1", privateKey: keys.privateKey });
  const tokens = createInstallationTokens({ appAuth, http });
  await assert.rejects(tokens.get(1), /incomplete token response/);
});
