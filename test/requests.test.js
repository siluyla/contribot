const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../src/database/connection");
const { createRequestRepository } = require("../src/database/requests");
const { createRegistry } = require("../src/database/registry");
const { STATUS } = require("../src/constants");

const user = { login: "octocat", id: 583231 };

function setup() {
  const db = openDatabase(":memory:");
  const registry = createRegistry(db);
  registry.upsertInstallation({
    installationId: 100,
    accountId: 1,
    accountLogin: "siluyla",
    accountType: "Organization",
  });
  const make = (githubRepositoryId, name, guildId = "g1") =>
    registry.addRepository({
      installationId: 100,
      githubRepositoryId,
      owner: "siluyla",
      name,
      permission: "push",
      guildId,
      reviewChannelId: "c",
      contributorRoleId: "",
    }).id;
  return { db, requests: createRequestRepository(db), a: make(1, "a"), b: make(2, "b"), make };
}

test("draft lifecycle moves through approval and removal", () => {
  const { requests, a } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  assert.equal(requests.get(id).status, STATUS.draft);
  assert.equal(requests.get(id).repository_id, a);
  assert.ok(requests.transition(id, STATUS.draft, STATUS.pending));
  assert.ok(requests.transition(id, STATUS.pending, STATUS.processing, "9"));
  assert.ok(requests.markApproved(id, "9", true));
  assert.equal(requests.get(id).role_pending, 1);
  assert.equal(requests.approvedByLogin(a, "OCTOCAT").discord_id, "1");
  assert.equal(requests.countApproved(a), 1);
  assert.equal(requests.markRemoved(a, "octocat"), 1);
  assert.equal(requests.countApproved(a), 0);
  assert.equal(requests.get(id).role_pending, 0);
});

test("approval only applies to a request that is being processed", () => {
  const { requests, a } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(id, STATUS.draft, STATUS.pending);
  assert.equal(requests.markApproved(id, "9", false), false);
  assert.equal(requests.get(id).status, STATUS.pending);
});

test("the same person can apply to several repositories but only once to each", () => {
  const { requests, a, b } = setup();
  const first = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(first, STATUS.draft, STATUS.pending);
  const other = requests.createDraft(b, "1", "ada", user, "reason", "");
  assert.ok(requests.transition(other, STATUS.draft, STATUS.pending));
  assert.ok(requests.activeForDiscord("1", a));
  assert.ok(requests.activeForDiscord("1", b));

  const again = requests.createDraft(a, "1", "ada", { login: "another", id: 2 }, "reason", "");
  assert.throws(() => requests.transition(again, STATUS.draft, STATUS.pending));
});

test("a github account cannot be active twice in one repository", () => {
  const { requests, a } = setup();
  const first = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(first, STATUS.draft, STATUS.pending);
  const second = requests.createDraft(a, "2", "bo", user, "reason", "");
  assert.throws(() => requests.transition(second, STATUS.draft, STATUS.pending));
});

test("github accounts stay linked to a single discord user across repositories", () => {
  const { requests, a } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(id, STATUS.draft, STATUS.pending);
  assert.equal(requests.githubTaken(user.id, "2"), true);
  assert.equal(requests.githubTaken(user.id, "1"), false);
});

test("lookups are scoped to the repository", () => {
  const { requests, a, b } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(id, STATUS.draft, STATUS.pending);
  requests.transition(id, STATUS.pending, STATUS.approved, "9");
  assert.equal(requests.approvedByLogin(b, "octocat"), undefined);
  assert.equal(requests.activeForDiscord("1", b), undefined);
  assert.equal(requests.listApproved(b, 10).length, 0);
  assert.equal(requests.allApproved(a).length, 1);
  assert.equal(requests.markRemoved(b, "octocat"), 0);
  assert.equal(requests.countApproved(a), 1);
});

test("guild listings only include repositories of that guild", () => {
  const { requests, make, a } = setup();
  const elsewhere = make(3, "c", "g2");
  const one = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(one, STATUS.draft, STATUS.pending);
  requests.transition(one, STATUS.pending, STATUS.approved, "9");
  const two = requests.createDraft(elsewhere, "2", "bo", { login: "x", id: 9 }, "reason", "");
  requests.transition(two, STATUS.draft, STATUS.pending);
  requests.transition(two, STATUS.pending, STATUS.approved, "9");

  assert.deepEqual(
    requests.listApprovedForGuild("g1", 10).map((row) => row.repository_name),
    ["a"],
  );
  assert.equal(requests.countApprovedForGuild("g1"), 1);
  assert.equal(requests.approvedForDiscordInGuild("2", "g1").length, 0);
  assert.equal(requests.approvedForDiscordInGuild("2", "g2").length, 1);
});

test("rejection is tracked for the cooldown per repository", () => {
  const { requests, a, b } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(id, STATUS.draft, STATUS.pending);
  requests.transition(id, STATUS.pending, STATUS.rejected, "9", "no");
  assert.ok(requests.lastRejection("1", a) > 0);
  assert.equal(requests.lastRejection("1", b), 0);
  assert.equal(requests.lastRejection("2", a), 0);
});

test("recoverStuck returns processing requests to pending", () => {
  const { requests, a } = setup();
  const id = requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.transition(id, STATUS.draft, STATUS.pending);
  requests.transition(id, STATUS.pending, STATUS.processing);
  assert.equal(requests.recoverStuck(), 1);
  assert.equal(requests.get(id).status, STATUS.pending);
});

test("only one draft exists per discord user", () => {
  const { requests, db, a, b } = setup();
  requests.createDraft(a, "1", "ada", user, "reason", "");
  requests.createDraft(b, "1", "ada", user, "reason", "");
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM requests WHERE status = 'draft'").get().n, 1);
});
