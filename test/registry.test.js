const test = require("node:test");
const assert = require("node:assert/strict");
const { openDatabase } = require("../src/database/connection");
const { createRegistry } = require("../src/database/registry");
const { createRequestRepository } = require("../src/database/requests");
const { STATUS } = require("../src/constants");

function setup() {
  const db = openDatabase(":memory:");
  const registry = createRegistry(db);
  const requests = createRequestRepository(db);
  for (const [installationId, accountId, login] of [
    [100, 1, "siluyla"],
    [200, 2, "acme"],
  ]) {
    registry.upsertInstallation({
      installationId,
      accountId,
      accountLogin: login,
      accountType: "Organization",
    });
  }
  return { db, registry, requests };
}

const repo = (overrides = {}) => ({
  installationId: 100,
  githubRepositoryId: 11,
  owner: "siluyla",
  name: "lula",
  permission: "push",
  guildId: "g1",
  reviewChannelId: "c1",
  contributorRoleId: "r1",
  ...overrides,
});

test("one installation manages several repositories and installations stay separate", () => {
  const { registry } = setup();
  registry.addRepository(repo());
  registry.addRepository(repo({ githubRepositoryId: 12, name: "contribot" }));
  registry.addRepository(
    repo({ installationId: 200, githubRepositoryId: 21, owner: "acme", name: "site" }),
  );
  assert.equal(registry.listForInstallation(100).length, 2);
  assert.equal(registry.listForInstallation(200).length, 1);
  assert.deepEqual(
    registry.listInstallations().map((row) => [row.account_login, row.repository_count]),
    [
      ["acme", 1],
      ["siluyla", 2],
    ],
  );
});

test("a repository cannot be registered twice", () => {
  const { registry } = setup();
  registry.addRepository(repo());
  assert.throws(() => registry.addRepository(repo({ name: "renamed" })), /UNIQUE/);
  assert.throws(
    () => registry.addRepository(repo({ githubRepositoryId: 99, owner: "SILUYLA", name: "LULA" })),
    /UNIQUE/,
  );
});

test("repositories require a known installation", () => {
  const { registry } = setup();
  assert.throws(() => registry.addRepository(repo({ installationId: 999 })), /FOREIGN KEY/);
});

test("invalid permissions are rejected by the database", () => {
  const { registry } = setup();
  assert.throws(() => registry.addRepository(repo({ permission: "owner" })), /CHECK/);
});

test("repositories are listed per guild", () => {
  const { registry } = setup();
  registry.addRepository(repo());
  registry.addRepository(repo({ githubRepositoryId: 12, name: "other", guildId: "g2" }));
  assert.deepEqual(
    registry.listForGuild("g1").map((row) => row.name),
    ["lula"],
  );
  assert.equal(registry.listForGuild("g3").length, 0);
});

test("updates only touch whitelisted columns", () => {
  const { registry } = setup();
  const { id } = registry.addRepository(repo());
  registry.updateRepository(id, {
    permission: "triage",
    enabled: 0,
    guild_id: "evil",
    github_repository_id: 5,
    owner: "x",
  });
  const row = registry.getRepository(id);
  assert.equal(row.permission, "triage");
  assert.equal(row.enabled, 0);
  assert.equal(row.guild_id, "g1");
  assert.equal(row.github_repository_id, 11);
  assert.equal(row.owner, "siluyla");
  assert.equal(registry.listEnabled().length, 0);
});

test("usage separates active requests from history", () => {
  const { registry, requests } = setup();
  const { id } = registry.addRepository(repo());
  const make = (discord, login, ghId, status) => {
    const draft = requests.createDraft(id, discord, "t", { login, id: ghId }, "r", "");
    requests.transition(draft, STATUS.draft, STATUS.pending);
    if (status !== STATUS.pending) requests.transition(draft, STATUS.pending, status);
    return draft;
  };
  make("1", "a", 1, STATUS.approved);
  make("2", "b", 2, STATUS.pending);
  make("3", "c", 3, STATUS.rejected);
  const usage = registry.usage(id);
  assert.equal(usage.active, 2);
  assert.equal(usage.total, 3);
  assert.equal(usage.counts.rejected, 1);
});

test("removing a repository keeps its history and clears drafts only when unused", () => {
  const { registry, requests } = setup();
  const empty = registry.addRepository(repo());
  requests.createDraft(empty.id, "1", "t", { login: "a", id: 1 }, "r", "");
  assert.equal(registry.removeRepository(empty.id), true);
  assert.equal(registry.getRepository(empty.id), undefined);
  assert.equal(registry.usage(empty.id).total, 0);

  const used = registry.addRepository(repo({ githubRepositoryId: 12, name: "used" }));
  const draft = requests.createDraft(used.id, "2", "t", { login: "b", id: 2 }, "r", "");
  requests.transition(draft, STATUS.draft, STATUS.pending);
  requests.transition(draft, STATUS.pending, STATUS.rejected);
  assert.throws(() => registry.removeRepository(used.id), /FOREIGN KEY/);
  assert.equal(registry.usage(used.id).total, 1);
});

test("an installation with repositories cannot be deleted", () => {
  const { registry } = setup();
  registry.addRepository(repo());
  assert.throws(() => registry.deleteInstallation(100), /FOREIGN KEY/);
  assert.equal(registry.deleteInstallation(200), true);
});

test("repository identity can be updated after a rename", () => {
  const { registry } = setup();
  const { id } = registry.addRepository(repo());
  registry.setIdentity(id, "siluyla", "lula-core");
  assert.equal(registry.findBySlug("SILUYLA", "Lula-Core").id, id);
  assert.equal(registry.findByGithubId(11).name, "lula-core");
});

test("installation upserts update the account and status in place", () => {
  const { registry } = setup();
  registry.upsertInstallation({
    installationId: 100,
    accountId: 1,
    accountLogin: "renamed",
    accountType: "Organization",
    status: "suspended",
  });
  const row = registry.getInstallation(100);
  assert.equal(row.account_login, "renamed");
  assert.equal(row.status, "suspended");
  assert.equal(registry.listInstallations().length, 2);
});
