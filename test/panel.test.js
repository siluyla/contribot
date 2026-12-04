const test = require("node:test");
const assert = require("node:assert/strict");
const { MessageFlags } = require("discord.js");
const { loadConfig } = require("../src/config");
const { panelMessage } = require("../src/ui/panel");
const { testKeys } = require("./support/github");

const env = {
  DISCORD_TOKEN: "d",
  GITHUB_APP_ID: "1",
  GITHUB_APP_PRIVATE_KEY: testKeys().privateKey,
};
const repository = { id: 7, owner: "owner", name: "repo" };

const dump = (overrides = {}, roleName = "Builder", repo = repository) =>
  JSON.stringify(
    panelMessage(loadConfig({ ...env, ...overrides }), repo, roleName).components[0].toJSON(),
  );

test("panel uses components v2 and its button carries the repository id", () => {
  const message = panelMessage(loadConfig(env), repository, "");
  assert.equal(message.flags, MessageFlags.IsComponentsV2);
  assert.equal(message.components.length, 1);
  assert.match(dump(), /"custom_id":"register:7"/);
});

test("panels for different repositories point at their own repository", () => {
  assert.match(dump({}, "", { id: 8, owner: "a", name: "b" }), /"custom_id":"register:8"/);
  assert.doesNotMatch(dump({}, "", { id: 8, owner: "a", name: "b" }), /register:7/);
});

test("panel names the repository and limits access to it", () => {
  const json = dump();
  assert.match(json, /owner\/repo/);
  assert.match(json, /The source code of \*\*repo\*\* is private/);
  assert.match(json, /does not give access to any other repository/);
});

test("panel contains the privacy text, rules and consequences", () => {
  const json = dump();
  assert.match(json, /Why is the source code private/);
  assert.match(json, /Rules for contributors/);
  assert.match(json, /If the rules are broken/);
  assert.match(json, /`\/leave`/);
});

test("panel mentions the role and cooldown", () => {
  const json = dump();
  assert.match(json, /\*\*Builder\*\* role here/);
  assert.match(json, /apply again after a cooldown/);
});

test("panel omits role and cooldown wording when absent", () => {
  const json = dump({ REAPPLY_COOLDOWN_HOURS: "0" }, "");
  assert.doesNotMatch(json, /role here/);
  assert.doesNotMatch(json, /cooldown/);
});

test("panel text stays within the components v2 limit", () => {
  const total = JSON.stringify(
    panelMessage(loadConfig(env), repository, "Builder").components[0].toJSON(),
  ).length;
  assert.ok(total < 6000);
});
