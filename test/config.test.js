const test = require("node:test");
const assert = require("node:assert/strict");
const { loadConfig } = require("../src/config");

const base = {
  DISCORD_TOKEN: "d",
  GITHUB_TOKEN: "g",
  GITHUB_OWNER: "owner",
  GITHUB_REPO: "repo",
  REVIEW_CHANNEL_ID: "1",
};

test("loadConfig applies defaults", () => {
  const cfg = loadConfig(base);
  assert.equal(cfg.permission, "push");
  assert.equal(cfg.cooldownSeconds, 24 * 3600);
  assert.equal(cfg.manageRole, true);
  assert.equal(cfg.contributorRoleName, "Contributor");
});

test("loadConfig reports missing variables", () => {
  assert.throws(() => loadConfig({}), /missing required environment variables/);
});

test("loadConfig rejects invalid permission", () => {
  assert.throws(() => loadConfig({ ...base, GITHUB_PERMISSION: "owner" }), /GITHUB_PERMISSION/);
});

test("loadConfig can disable role management", () => {
  assert.equal(loadConfig({ ...base, MANAGE_CONTRIBUTOR_ROLE: "false" }).manageRole, false);
});

test("loadConfig reads the sync interval and falls back on invalid values", () => {
  assert.equal(loadConfig(base).syncIntervalMinutes, 60);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "15" }).syncIntervalMinutes, 15);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "0" }).syncIntervalMinutes, 0);
  assert.equal(loadConfig({ ...base, SYNC_INTERVAL_MINUTES: "x" }).syncIntervalMinutes, 60);
});
