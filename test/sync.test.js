const test = require("node:test");
const assert = require("node:assert/strict");
const { createSyncService } = require("../src/services/sync");
const { approveRequest } = require("../src/services/approval");
const { createWorld } = require("./support/world");

function approvedMember(w, repository, discordId, login, githubId, { inRepo = true } = {}) {
  const request = w.pending(repository, discordId, login, githubId);
  w.requests.transition(request.id, "pending", "approved", "9");
  w.db.prepare("UPDATE requests SET updated_at = 1 WHERE id = ?").run(request.id);
  if (inRepo) {
    w.fake
      .repo(repository.installation_id, repository.owner, repository.name)
      .collaborators.add(login);
  }
  return request.id;
}

const sync = (w) => createSyncService(w.ctx, 0);

test("members who left the server lose access to that repository only", async () => {
  const w = createWorld();
  const lula = approvedMember(w, w.repositories.lula, "u1", "alice", 1001);
  const contribot = approvedMember(w, w.repositories.contribot, "u2", "bob", 1002);
  delete w.guild.members.fetch;
  w.guild.members.fetch = async (id) => {
    if (id === "u1") throw Object.assign(new Error("unknown"), { code: 10007 });
    return w.members[id];
  };
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.left, 1);
  assert.equal(w.requests.get(lula).status, "removed");
  assert.equal(w.requests.get(contribot).status, "approved");
  assert.equal(w.fake.repo(100, "siluyla", "lula").collaborators.has("alice"), false);
  assert.equal(w.fake.repo(100, "siluyla", "contribot").collaborators.has("bob"), true);
  assert.equal(w.channels["rev-lula"].sent.length, 1);
  assert.equal(w.channels["rev-contribot"].sent.length, 0);
});

test("a failed github removal keeps the member approved for the next run", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.lula, "u1", "alice", 1001);
  w.guild.members.fetch = async () => {
    throw Object.assign(new Error("unknown"), { code: 10007 });
  };
  w.fake.inject(/^DELETE /, [{ status: 403, body: "denied" }]);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.left, 0);
  assert.equal(w.requests.get(id).status, "approved");
});

test("collaborators and pending invitations are left alone", async () => {
  const w = createWorld();
  const alice = approvedMember(w, w.repositories.lula, "u1", "alice", 1001);
  const bob = approvedMember(w, w.repositories.lula, "u2", "Bob", 1002, { inRepo: false });
  w.fake.repo(100, "siluyla", "lula").invitations.add("bob");
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.lapsed, 0);
  assert.equal(w.requests.get(alice).status, "approved");
  assert.equal(w.requests.get(bob).status, "approved");
});

test("members without access or invitation are marked removed and lose that role only", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  w.members.u1.set.add("role-lula");
  w.members.u1.set.add("role-contribot");
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.lapsed, 1);
  assert.equal(w.requests.get(id).status, "removed");
  assert.equal(w.members.u1.set.has("role-lula"), false);
  assert.equal(w.members.u1.set.has("role-contribot"), true);
  assert.equal(w.client.direct.length, 1);
  assert.match(JSON.stringify(w.client.direct[0][1].embeds[0].data), /siluyla\/lula/);
});

test("nothing is removed when the invitation list cannot be read", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  w.fake.inject(/invitations$/, [{ status: 403, body: "forbidden" }]);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.lapsed, 0);
  assert.equal(w.requests.get(id).status, "approved");
});

test("recently approved requests are skipped", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  w.db
    .prepare("UPDATE requests SET updated_at = ? WHERE id = ?")
    .run(Math.floor(Date.now() / 1000), id);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.checked, 0);
  assert.equal(w.requests.get(id).status, "approved");
});

test("overlapping runs are ignored", async () => {
  const w = createWorld();
  approvedMember(w, w.repositories.lula, "u1", "alice", 1001);
  const service = createSyncService(w.ctx, 20);
  const first = service.runOnce(w.client);
  assert.equal(await service.runOnce(w.client), null);
  await first;
});

test("an unreachable repository is not treated as lost access", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  w.fake.removeRepo(100, 11);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.lapsed, 0);
  assert.equal(w.requests.get(id).status, "approved");
  assert.equal(w.registry.getRepository(w.repositories.lula.id).access_state, "inaccessible");
});

test("disabled repositories and suspended installations are skipped", async () => {
  const w = createWorld();
  const disabled = approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  const suspended = approvedMember(w, w.repositories.site, "u2", "bob", 1002, { inRepo: false });
  w.registry.updateRepository(w.repositories.lula.id, { enabled: 0 });
  w.fake.suspend(200);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(summary.lapsed, 0);
  assert.equal(w.requests.get(disabled).status, "approved");
  assert.equal(w.requests.get(suspended).status, "approved");
});

test("a failing repository does not stop the others", async () => {
  const w = createWorld();
  approvedMember(w, w.repositories.lula, "u1", "alice", 1001, { inRepo: false });
  const healthy = approvedMember(w, w.repositories.site, "u2", "bob", 1002, { inRepo: false });
  w.fake.inject(/\/repos\/siluyla\/lula\/collaborators/, [
    { status: 500 },
    { status: 500 },
    { status: 500 },
    { status: 500 },
  ]);
  const summary = await sync(w).runOnce(w.client);
  assert.equal(w.requests.get(healthy).status, "removed");
  assert.ok(summary.lapsed >= 1);
});

test("a role that failed during approval is granted by the next sync", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const original = w.members.u1.roles.add;
  w.members.u1.roles.add = async () => {
    throw new Error("missing permissions");
  };
  const result = await approveRequest(w.ctx, w.client, request, w.repositories.lula, "rev");
  assert.equal(result.role.status, "failed");
  assert.equal(w.requests.get(request.id).role_pending, 1);
  w.fake.repo(100, "siluyla", "lula").collaborators.add("alice");
  w.db.prepare("UPDATE requests SET updated_at = 1 WHERE id = ?").run(request.id);

  const stillBroken = await sync(w).runOnce(w.client);
  assert.equal(stillBroken.roles, 0);
  assert.equal(w.requests.get(request.id).role_pending, 1);

  w.members.u1.roles.add = original;
  const recovered = await sync(w).runOnce(w.client);
  assert.equal(recovered.roles, 1);
  assert.equal(w.requests.get(request.id).role_pending, 0);
  assert.equal(w.members.u1.set.has("role-lula"), true);
});

test("sync refreshes installations and tracks an uninstalled app", async () => {
  const w = createWorld();
  const id = approvedMember(w, w.repositories.site, "u1", "alice", 1001, { inRepo: false });
  w.fake.uninstall(200);
  await sync(w).runOnce(w.client);
  assert.equal(w.registry.getInstallation(200).status, "removed");
  assert.equal(w.requests.get(id).status, "approved");
});
