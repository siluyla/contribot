const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { loadConfig } = require("../src/config");
const { testKeys } = require("./support/github");

const pem = testKeys().privateKey;
const base = { DISCORD_TOKEN: "d", GITHUB_APP_ID: "123", GITHUB_APP_PRIVATE_KEY: pem };

test("loadConfig applies defaults", () => {
  const cfg = loadConfig(base);
  assert.equal(cfg.defaultPermission, "push");
  assert.equal(cfg.cooldownSeconds, 24 * 3600);
  assert.equal(cfg.manageRole, true);
  assert.equal(cfg.contributorRoleName, "Contributor");
  assert.equal(cfg.githubAppId, "123");
  assert.deepEqual([...cfg.ownerIds], []);
});

test("loadConfig reports missing variables", () => {
  assert.throws(() => loadConfig({}), /missing required environment variables/);
  assert.throws(
    () => loadConfig({ DISCORD_TOKEN: "d", GITHUB_APP_ID: "1" }),
    /GITHUB_APP_PRIVATE_KEY/,
  );
});

test("the private key accepts escaped newlines, base64 and a file", () => {
  const escaped = pem.trim().replace(/\n/g, "\\n");
  assert.equal(
    loadConfig({ ...base, GITHUB_APP_PRIVATE_KEY: escaped }).githubPrivateKey,
    pem.trim(),
  );
  const encoded = Buffer.from(pem).toString("base64");
  assert.match(
    loadConfig({ ...base, GITHUB_APP_PRIVATE_KEY: encoded }).githubPrivateKey,
    /BEGIN PRIVATE KEY/,
  );
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "key-")), "app.pem");
  fs.writeFileSync(file, pem);
  const fromFile = loadConfig({
    DISCORD_TOKEN: "d",
    GITHUB_APP_ID: "1",
    GITHUB_APP_PRIVATE_KEY_PATH: file,
  });
  assert.match(fromFile.githubPrivateKey, /BEGIN PRIVATE KEY/);
});

test("an invalid private key is rejected without echoing it", () => {
  assert.throws(
    () => loadConfig({ ...base, GITHUB_APP_PRIVATE_KEY: "not-a-key-secret-value" }),
    (err) => /not a valid PEM/.test(err.message) && !/secret-value/.test(err.message),
  );
});

test("the private key is hidden from enumeration and serialization", () => {
  const cfg = loadConfig(base);
  assert.equal(Object.keys(cfg).includes("githubPrivateKey"), false);
  assert.doesNotMatch(JSON.stringify(cfg), /BEGIN/);
  assert.doesNotMatch(require("node:util").inspect(cfg), /BEGIN/);
});

test("loadConfig rejects an invalid default permission", () => {
  assert.throws(
    () => loadConfig({ ...base, GITHUB_DEFAULT_PERMISSION: "owner" }),
    /GITHUB_DEFAULT_PERMISSION/,
  );
  assert.equal(loadConfig({ ...base, GITHUB_PERMISSION: "triage" }).defaultPermission, "triage");
  assert.equal(
    loadConfig({ ...base, GITHUB_PERMISSION: "triage", GITHUB_DEFAULT_PERMISSION: "maintain" })
      .defaultPermission,
    "maintain",
  );
});

test("the old token is ignored and legacy repository variables are remembered", () => {
  const cfg = loadConfig({
    ...base,
    GITHUB_TOKEN: "ghp_old",
    GITHUB_OWNER: "siluyla",
    GITHUB_REPO: "lula",
  });
  assert.equal(cfg.legacyRepository, "siluyla/lula");
  assert.equal("githubToken" in cfg, false);
  assert.equal(loadConfig(base).legacyRepository, "");
});

test("loadConfig can disable role management", () => {
  assert.equal(loadConfig({ ...base, MANAGE_CONTRIBUTOR_ROLE: "false" }).manageRole, false);
});

test("loadConfig parses owner ids", () => {
  assert.deepEqual(
    [...loadConfig({ ...base, OWNER_USER_IDS: "1, 2,,3" }).ownerIds],
    ["1", "2", "3"],
  );
});

test("loadConfig reads the sync interval and falls back on invalid values", () => {
  assert.equal(loadConfig(base).syncIntervalMinutes, 60);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "15" }).syncIntervalMinutes, 15);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "0" }).syncIntervalMinutes, 0);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "x" }).syncIntervalMinutes, 60);
});
