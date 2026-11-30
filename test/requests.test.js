const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../src/database/connection");
const { createRequestRepository } = require("../src/database/requests");
const { STATUS } = require("../src/constants");

const user = { login: "octocat", id: 583231 };

function setup() {
  const db = openDatabase(":memory:");
  return { db, repo: createRequestRepository(db) };
}

test("draft lifecycle moves through approval and removal", () => {
  const { repo } = setup();
  const id = repo.createDraft("1", "ada", user, "reason", "");
  assert.equal(repo.get(id).status, STATUS.draft);
  assert.ok(repo.transition(id, STATUS.draft, STATUS.pending));
  assert.ok(repo.transition(id, STATUS.pending, STATUS.processing, "9"));
  assert.ok(repo.transition(id, STATUS.processing, STATUS.approved, "9"));
  assert.equal(repo.approvedByLogin("OCTOCAT").discord_id, "1");
  assert.equal(repo.countApproved(), 1);
  assert.equal(repo.markRemoved("octocat"), 1);
  assert.equal(repo.countApproved(), 0);
});

test("approvedForDiscord returns only approved requests", () => {
  const { repo } = setup();
  const id = repo.createDraft("1", "ada", user, "reason", "");
  repo.transition(id, STATUS.draft, STATUS.pending);
  assert.equal(repo.approvedForDiscord("1"), undefined);
  repo.transition(id, STATUS.pending, STATUS.approved, "9");
  assert.equal(repo.approvedForDiscord("1").github_login, "octocat");
  assert.equal(repo.approvedForDiscord("2"), undefined);
});

test("only one active request per discord user", () => {
  const { repo } = setup();
  const first = repo.createDraft("1", "ada", user, "reason", "");
  repo.transition(first, STATUS.draft, STATUS.pending);
  const second = repo.createDraft("1", "ada", { login: "other", id: 2 }, "reason", "");
  assert.throws(() => repo.transition(second, STATUS.draft, STATUS.pending));
});

test("github account cannot be shared between discord users", () => {
  const { repo } = setup();
  const id = repo.createDraft("1", "ada", user, "reason", "");
  repo.transition(id, STATUS.draft, STATUS.pending);
  assert.equal(repo.githubTaken(user.id, "2"), true);
  assert.equal(repo.githubTaken(user.id, "1"), false);
});

test("recoverStuck returns processing requests to pending", () => {
  const { repo } = setup();
  const id = repo.createDraft("1", "ada", user, "reason", "");
  repo.transition(id, STATUS.draft, STATUS.pending);
  repo.transition(id, STATUS.pending, STATUS.processing);
  assert.equal(repo.recoverStuck(), 1);
  assert.equal(repo.get(id).status, STATUS.pending);
});

test("rejection is tracked for cooldown", () => {
  const { repo } = setup();
  const id = repo.createDraft("1", "ada", user, "reason", "");
  repo.transition(id, STATUS.draft, STATUS.pending);
  repo.transition(id, STATUS.pending, STATUS.rejected, "9", "no");
  assert.ok(repo.lastRejection("1") > 0);
  assert.equal(repo.lastRejection("2"), 0);
});
