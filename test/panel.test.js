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

const dump = (overrides = {}) =>
  JSON.stringify(panelMessage(loadConfig({ ...env, ...overrides })).components[0].toJSON());

test("panel uses components v2 and contains the register button", () => {
  const message = panelMessage(loadConfig(env));
  assert.equal(message.flags, MessageFlags.IsComponentsV2);
  assert.equal(message.components.length, 1);
  assert.match(dump(), /"custom_id":"register"/);
});

test("panel names the repository and limits access to it", () => {
  const json = dump();
  assert.match(json, /owner\/repo/);
  assert.match(json, /does not give access to any other repository/);
});

test("panel contains the privacy text, rules and consequences", () => {
  const json = dump();
  assert.match(json, /Why is the source code private/);
  assert.match(json, /Rules for contributors/);
  assert.match(json, /If the rules are broken/);
  assert.match(json, /`\/leave`/);
});

test("panel mentions the configured role and cooldown", () => {
  const json = dump({ CONTRIBUTOR_ROLE_NAME: "Builder" });
  assert.match(json, /\*\*Builder\*\* role here/);
  assert.match(json, /apply again after a cooldown/);
});

test("panel omits role and cooldown wording when disabled", () => {
  const json = dump({ MANAGE_CONTRIBUTOR_ROLE: "false", REAPPLY_COOLDOWN_HOURS: "0" });
  assert.doesNotMatch(json, /role here/);
  assert.doesNotMatch(json, /cooldown/);
});

test("panel text stays within the components v2 limit", () => {
  const total = JSON.stringify(panelMessage(loadConfig(env)).components[0].toJSON()).length;
  assert.ok(total < 6000);
});
