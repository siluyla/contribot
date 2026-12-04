const test = require("node:test");
const assert = require("node:assert/strict");
const { createGithubClient } = require("../src/services/github");
const { createFakeGithub, testKeys } = require("./support/github");

function setup() {
  const fake = createFakeGithub();
  fake.addInstallation({
    id: 100,
    account: { id: 1, login: "siluyla", type: "Organization" },
    repos: [
      { id: 11, owner: "siluyla", name: "lula" },
      { id: 12, owner: "siluyla", name: "contribot" },
    ],
  });
  fake.addInstallation({
    id: 200,
    account: { id: 2, login: "acme", type: "Organization" },
    repos: [{ id: 21, owner: "acme", name: "site" }],
  });
  fake.addUser("alice", 1001);
  const github = createGithubClient({
    appId: "42",
    privateKey: testKeys().privateKey,
    fetchImpl: fake.fetch,
    sleep: async () => {},
    now: fake.now,
    jitter: () => 0,
  });
  const repo = (installationId, owner, name, permission = "push") => ({
    installation_id: installationId,
    owner,
    name,
    permission,
  });
  return { fake, github, repo };
}

test("fetchUser returns users and maps missing and non-user accounts", async () => {
  const { fake, github } = setup();
  fake.addUser("alice", 1001);
  assert.equal((await github.fetchUser(100, "alice")).id, 1001);
  await assert.rejects(github.fetchUser(100, "nobody"), { code: "not_found" });
  fake.inject(/GET \/users\/org/, [
    { status: 200, body: JSON.stringify({ type: "Organization" }) },
  ]);
  await assert.rejects(github.fetchUser(100, "org"), { code: "not_user" });
});

test("addCollaborator distinguishes new invitations from existing access", async () => {
  const { fake, github, repo } = setup();
  const lula = repo(100, "siluyla", "lula");
  assert.equal(await github.addCollaborator(lula, "alice"), true);
  assert.equal(await github.addCollaborator(lula, "alice"), true);
  fake.repo(100, "siluyla", "lula").collaborators.add("alice");
  assert.equal(await github.addCollaborator(lula, "alice"), false);
  assert.equal(fake.invites()[0].permission, "push");
});

test("the permission configured on the repository is the one granted", async () => {
  const { fake, github, repo } = setup();
  await github.addCollaborator(repo(100, "siluyla", "lula", "triage"), "alice");
  await github.addCollaborator(repo(100, "siluyla", "contribot", "maintain"), "alice");
  assert.deepEqual(
    fake.invites().map((entry) => [entry.repo, entry.permission]),
    [
      ["siluyla/lula", "triage"],
      ["siluyla/contribot", "maintain"],
    ],
  );
});

test("invitations go only to the targeted repository", async () => {
  const { fake, github, repo } = setup();
  await github.addCollaborator(repo(100, "siluyla", "contribot"), "alice");
  assert.equal(fake.repo(100, "siluyla", "contribot").invitations.has("alice"), true);
  assert.equal(fake.repo(100, "siluyla", "lula").invitations.has("alice"), false);
  assert.equal((await github.listInvitations(repo(100, "siluyla", "lula"))).size, 0);
  assert.deepEqual(
    [...(await github.listInvitations(repo(100, "siluyla", "contribot")))],
    ["alice"],
  );
});

test("each repository uses the token of its own installation", async () => {
  const { fake, github, repo } = setup();
  fake.addUser("bob", 1002);
  await github.addCollaborator(repo(100, "siluyla", "lula"), "alice");
  await github.addCollaborator(repo(200, "acme", "site"), "bob");
  assert.equal(fake.mints(100).length, 1);
  assert.equal(fake.mints(200).length, 1);
  assert.deepEqual(
    fake.invites().map((entry) => entry.installationId),
    [100, 200],
  );
});

test("a repository outside the installation is not reachable", async () => {
  const { github, repo } = setup();
  await assert.rejects(github.addCollaborator(repo(100, "acme", "site"), "alice"), {
    kind: "not_found",
  });
  await assert.rejects(github.removeCollaborator(repo(200, "siluyla", "lula"), "alice"), {
    kind: "not_found",
  });
});

test("missing administration permission surfaces as a permission error", async () => {
  const { fake, github, repo } = setup();
  fake.installation(100).permissions = { metadata: "read" };
  await assert.rejects(github.addCollaborator(repo(100, "siluyla", "lula"), "alice"), {
    kind: "permission",
  });
});

test("removeCollaborator requires a successful deletion", async () => {
  const { github, repo } = setup();
  await assert.rejects(
    github.removeCollaborator(repo(100, "siluyla", "lula"), "alice"),
    /status 404/,
  );
});

test("removeCollaborator deletes access and pending invitations", async () => {
  const { fake, github, repo } = setup();
  const lula = repo(100, "siluyla", "lula");
  await github.addCollaborator(lula, "alice");
  await github.removeCollaborator(lula, "alice");
  assert.equal(fake.repo(100, "siluyla", "lula").invitations.size, 0);
});

test("isCollaborator maps 204 and 404", async () => {
  const { fake, github, repo } = setup();
  const lula = repo(100, "siluyla", "lula");
  assert.equal(await github.isCollaborator(lula, "alice"), false);
  fake.repo(100, "siluyla", "lula").collaborators.add("alice");
  assert.equal(await github.isCollaborator(lula, "alice"), true);
});

test("listInvitations pages through all results and lowercases logins", async () => {
  const { fake, github, repo } = setup();
  const target = fake.repo(100, "siluyla", "lula");
  for (let i = 0; i < 150; i++) target.invitations.add(`User${i}`);
  const invited = await github.listInvitations(repo(100, "siluyla", "lula"));
  assert.equal(invited.size, 150);
  assert.equal(invited.has("user7"), true);
});

test("installation info and accessible repositories are read with the right credentials", async () => {
  const { fake, github } = setup();
  const info = await github.getInstallation(100);
  assert.equal(info.account.login, "siluyla");
  assert.equal(info.permissions.administration, "write");

  const repos = await github.listInstallationRepositories(100);
  assert.deepEqual(
    repos.map((row) => [row.id, row.owner, row.name]),
    [
      [11, "siluyla", "lula"],
      [12, "siluyla", "contribot"],
    ],
  );
  assert.equal((await github.listInstallationRepositories(200)).length, 1);
  assert.equal(
    fake.log.filter((entry) => entry.type === "request" && entry.auth === "app").length,
    3,
  );
});

test("an expired cached token is refreshed transparently", async () => {
  const { fake, github, repo } = setup();
  await github.isCollaborator(repo(100, "siluyla", "lula"), "alice");
  fake.advance(3500);
  await github.isCollaborator(repo(100, "siluyla", "lula"), "alice");
  assert.equal(fake.mints(100).length, 2);
});

test("transient failures during a collaborator call are retried", async () => {
  const { fake, github, repo } = setup();
  fake.inject(/^PUT /, [{ status: 502 }, { status: 503 }]);
  assert.equal(await github.addCollaborator(repo(100, "siluyla", "lula"), "alice"), true);
  assert.equal(fake.invites().length, 1);
});

test("a suspended installation fails with a suspended error", async () => {
  const { fake, github, repo } = setup();
  fake.suspend(100);
  await assert.rejects(github.addCollaborator(repo(100, "siluyla", "lula"), "alice"), {
    kind: "suspended",
  });
});
