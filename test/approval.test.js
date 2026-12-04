const test = require("node:test");
const assert = require("node:assert/strict");
const { approveRequest, rejectRequest } = require("../src/services/approval");
const { createWorld } = require("./support/world");

test("approval invites the applicant to the request's own repository and assigns its role", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.contribot, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.contribot, "rev");

  assert.equal(result.outcome, "approved");
  assert.equal(result.invited, true);
  assert.equal(result.role.status, "granted");
  assert.deepEqual(
    w.fake.invites().map((entry) => [entry.repo, entry.login, entry.installationId]),
    [["siluyla/contribot", "alice", 100]],
  );
  assert.equal(w.fake.repo(100, "siluyla", "lula").invitations.size, 0);
  assert.equal(w.members.u1.set.has("role-contribot"), true);
  assert.equal(w.members.u1.set.has("role-lula"), false);
  const stored = w.requests.get(request.id);
  assert.equal(stored.status, "approved");
  assert.equal(stored.role_pending, 0);
  assert.equal(stored.reviewer_id, "rev");
});

test("requests for different repositories and installations never cross over", async () => {
  const w = createWorld();
  const first = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const second = w.pending(w.repositories.site, "u2", "bob", 1002);
  await approveRequest(w.ctx, w.client, first, w.repositories.lula, "rev");
  await approveRequest(w.ctx, w.client, second, w.repositories.site, "rev");

  assert.deepEqual(
    w.fake.invites().map((entry) => [entry.repo, entry.login, entry.installationId]),
    [
      ["siluyla/lula", "alice", 100],
      ["acme/site", "bob", 200],
    ],
  );
  assert.equal(w.members.u2.set.has("role-acme"), true);
  assert.equal(w.members.u2.set.has("role-lula"), false);
});

test("the configured permission is used for the invitation", async () => {
  const w = createWorld();
  w.registry.updateRepository(w.repositories.lula.id, { permission: "maintain" });
  const repository = w.registry.getRepository(w.repositories.lula.id);
  const request = w.pending(repository, "u1", "alice", 1001);
  await approveRequest(w.ctx, w.client, request, repository, "rev");
  assert.equal(w.fake.invites()[0].permission, "maintain");
});

test("concurrent approvals of one request invite exactly once", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const outcomes = await Promise.all([
    approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev1"),
    approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev2"),
    approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev3"),
  ]);
  assert.deepEqual(outcomes.map((result) => result.outcome).sort(), [
    "approved",
    "handled",
    "handled",
  ]);
  assert.equal(w.fake.invites().length, 1);
  assert.equal(w.requests.get(request.id).status, "approved");
});

test("a processed request cannot be approved again", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  const again = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(again.outcome, "handled");
  assert.equal(w.fake.invites().length, 1);
});

test("a permission failure returns the request to pending without a role", async () => {
  const w = createWorld();
  w.fake.installation(100).permissions = { metadata: "read" };
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.outcome, "github_failed");
  assert.equal(result.error.kind, "permission");
  assert.equal(w.requests.get(request.id).status, "pending");
  assert.equal(w.members.u1.set.size, 0);
  assert.equal(w.fake.invites().length, 0);
});

test("a deleted repository fails permanently and is not retried", async () => {
  const w = createWorld();
  w.fake.removeRepo(100, 11);
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const before = w.fake.log.length;
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.error.kind, "not_found");
  const puts = w.fake.log.slice(before).filter((entry) => entry.method === "PUT");
  assert.equal(puts.length, 1);
  assert.equal(w.requests.get(request.id).status, "pending");
});

test("transient github failures are retried during approval", async () => {
  const w = createWorld();
  w.fake.inject(/^PUT /, [{ status: 502 }, { status: 500 }]);
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.outcome, "approved");
  assert.equal(w.fake.invites().length, 1);
});

test("an uninstalled app is recorded and the request stays pending", async () => {
  const w = createWorld();
  w.fake.uninstall(100);
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.error.kind, "uninstalled");
  assert.equal(w.registry.getInstallation(100).status, "removed");
  assert.equal(w.requests.get(request.id).status, "pending");
  assert.equal(w.ctx.installations.unavailableReason(w.repositories.lula), "installation_removed");
});

test("an existing collaborator is not reported as newly invited", async () => {
  const w = createWorld();
  w.fake.repo(100, "siluyla", "lula").collaborators.add("alice");
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.outcome, "approved");
  assert.equal(result.invited, false);
});

test("a failed role assignment keeps the invitation and marks the role for retry", async () => {
  const w = createWorld({ guild: { failRoleAdd: true } });
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.outcome, "approved");
  assert.equal(result.role.status, "failed");
  assert.equal(w.fake.repo(100, "siluyla", "lula").invitations.has("alice"), true);
  const stored = w.requests.get(request.id);
  assert.equal(stored.status, "approved");
  assert.equal(stored.role_pending, 1);
});

test("no role retry is recorded when role management is off", async () => {
  const w = createWorld({ cfg: { manageRole: false } });
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.role.status, "disabled");
  assert.equal(w.requests.get(request.id).role_pending, 0);
});

test("rejection only works on pending requests", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  assert.equal(rejectRequest(w.ctx, request, "rev", "no thanks"), true);
  const stored = w.requests.get(request.id);
  assert.equal(stored.status, "rejected");
  assert.equal(stored.reject_reason, "no thanks");
  assert.equal(rejectRequest(w.ctx, request, "rev", "again"), false);
  const second = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(second.outcome, "handled");
  assert.equal(w.fake.invites().length, 0);
});

test("a person can be approved for two repositories independently", async () => {
  const w = createWorld();
  const a = w.pending(w.repositories.lula, "u1", "alice", 1001);
  await approveRequest(w.ctx, w.client, a, w.repositories.lula, "rev");
  const b = w.pending(w.repositories.contribot, "u1", "alice", 1001);
  const result = await approveRequest(w.ctx, w.client, b, w.repositories.contribot, "rev");
  assert.equal(result.outcome, "approved");
  assert.equal(w.members.u1.set.has("role-lula"), true);
  assert.equal(w.members.u1.set.has("role-contribot"), true);
});
