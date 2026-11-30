const test = require("node:test");
const assert = require("node:assert/strict");
const { MessageFlags } = require("discord.js");
const { loadConfig } = require("../src/config");
const { panelMessage } = require("../src/ui/panel");

const env = {
  DISCORD_TOKEN: "d",
  GITHUB_TOKEN: "g",
  GITHUB_OWNER: "owner",
  GITHUB_REPO: "repo",
  REVIEW_CHANNEL_ID: "1",
};

const dump = (cfg) => JSON.stringify(panelMessage(cfg).components[0].toJSON());

test("panel uses components v2 and contains the register button", () => {
  const message = panelMessage(loadConfig(env));
  assert.equal(message.flags, MessageFlags.IsComponentsV2);
  assert.equal(message.components.length, 1);
  assert.match(dump(loadConfig(env)), /"custom_id":"register"/);
});

test("panel names the repository and limits access to it", () => {
  const json = dump(loadConfig(env));
  assert.match(json, /owner\/repo/);
  assert.match(json, /only, no other repositories/);
});

test("panel reflects permission, role and cooldown settings", () => {
  const json = dump(
    loadConfig({ ...env, GITHUB_PERMISSION: "triage", CONTRIBUTOR_ROLE_NAME: "Builder" }),
  );
  assert.match(json, /Triage/);
  assert.match(json, /Builder/);
  assert.match(json, /24 hours/);
});

test("panel omits role and cooldown lines when disabled", () => {
  const json = dump(
    loadConfig({ ...env, MANAGE_CONTRIBUTOR_ROLE: "false", REAPPLY_COOLDOWN_HOURS: "0" }),
  );
  assert.doesNotMatch(json, /role on this server/);
  assert.doesNotMatch(json, /apply again/);
});
