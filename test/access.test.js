const test = require("node:test");
const assert = require("node:assert/strict");
const { revokeAccess } = require("../src/services/access");
const { createWorld } = require("./support/world");

async function setup() {
  const world = createWorld();
  const { ctx, fake, repositories } = world;
  const record = world.pending(repositories.lula, "u1", "alice", 1001);
  world.requests.transition(record.id, "pending", "approved", "9");
  fake.repo(100, "siluyla", "lula").collaborators.add("alice");
  world.members.u1.set.add("role-lula");
  return { ...world, record: world.requests.get(record.id) };
}

test("revokeAccess removes github access, database state and the role", async () => {
  const { ctx, client, repositories, record, members, fake, requests } = await setup();
  const result = await revokeAccess(ctx, client, repositories.lula, "alice", record);
  assert.equal(result, "revoked");
  assert.equal(fake.repo(100, "siluyla", "lula").collaborators.has("alice"), false);
  assert.equal(requests.get(record.id).status, "removed");
  assert.equal(members.u1.set.has("role-lula"), false);
});

test("revokeAccess stops before touching state when github fails", async () => {
  const { ctx, client, repositories, record, fake, requests } = await setup();
  fake.inject(/^DELETE /, [{ status: 403, body: "denied" }]);
  await assert.rejects(revokeAccess(ctx, client, repositories.lula, "alice", record), {
    kind: "permission",
  });
  assert.equal(requests.get(record.id).status, "approved");
});

test("revokeAccess only affects the repository it was given", async () => {
  const { ctx, client, repositories, record, fake, requests, members } = await setup();
  const other = ctx.registry.getRepository(repositories.contribot.id);
  fake.repo(100, "siluyla", "contribot").collaborators.add("alice");
  members.u1.set.add("role-contribot");
  const second = ctx.requests.createDraft(
    other.id,
    "u1",
    "t",
    { login: "alice", id: 1001 },
    "r",
    "",
  );
  requests.transition(second, "draft", "pending");
  requests.transition(second, "pending", "approved", "9");

  await revokeAccess(ctx, client, repositories.lula, "alice", record);
  assert.equal(requests.get(second).status, "approved");
  assert.equal(fake.repo(100, "siluyla", "contribot").collaborators.has("alice"), true);
  assert.equal(members.u1.set.has("role-contribot"), true);
  assert.equal(members.u1.set.has("role-lula"), false);
});

test("revokeAccess reports role failures without throwing", async () => {
  const { ctx, client, repositories, record, guild } = await setup();
  guild.roles.cache.delete("role-lula");
  guild.roles.fetch = async () => null;
  assert.equal(await revokeAccess(ctx, client, repositories.lula, "alice", record), "failed");
});

test("revokeAccess skips roles without a record or when disabled", async () => {
  const noRecord = await setup();
  assert.equal(
    await revokeAccess(
      noRecord.ctx,
      noRecord.client,
      noRecord.repositories.lula,
      "alice",
      undefined,
    ),
    "skipped",
  );
  const disabled = await setup();
  disabled.ctx.roles = { ...disabled.ctx.roles, enabled: false };
  assert.equal(
    await revokeAccess(
      disabled.ctx,
      disabled.client,
      disabled.repositories.lula,
      "alice",
      disabled.record,
    ),
    "skipped",
  );
});

test("an uninstalled app is recorded when removal fails", async () => {
  const { ctx, client, repositories, record, fake, registry } = await setup();
  fake.uninstall(100);
  await assert.rejects(revokeAccess(ctx, client, repositories.lula, "alice", record), {
    kind: "uninstalled",
  });
  assert.equal(registry.getInstallation(100).status, "removed");
});
