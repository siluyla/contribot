const test = require("node:test");
const assert = require("node:assert/strict");
const { createRoleService } = require("../src/services/roles");
const { fakeGuild, fakeMember } = require("./support/discord");

const cfg = { manageRole: true };

test("ensure creates a role when none is given and reuses an existing one", async () => {
  const { roles } = { roles: createRoleService(cfg) };
  const guild = fakeGuild({ roles: [{ id: "r1", name: "Builders" }] });
  const created = await roles.ensure(guild, "", "Lula Contributor");
  assert.equal(created.name, "Lula Contributor");
  assert.equal(guild.created.length, 1);
  assert.equal((await roles.ensure(guild, "r1", "ignored")).name, "Builders");
  assert.equal(guild.created.length, 1);
  await assert.rejects(roles.ensure(guild, "missing", "x"), { code: "role_not_found" });
});

test("grant assigns the configured role and reports already assigned", async () => {
  const member = fakeMember();
  const guild = fakeGuild({ roles: [{ id: "r1", name: "Builders" }], members: { u1: member } });
  const service = createRoleService(cfg);
  assert.deepEqual(await service.grant(guild, "u1", "r1"), { status: "granted", name: "Builders" });
  assert.deepEqual(await service.grant(guild, "u1", "r1"), { status: "already", name: "Builders" });
});

test("grant fails when the configured role was deleted", async () => {
  const guild = fakeGuild({ members: { u1: fakeMember() } });
  await assert.rejects(createRoleService(cfg).grant(guild, "u1", "gone"), {
    code: "role_not_found",
  });
});

test("different repositories use different roles", async () => {
  const member = fakeMember();
  const guild = fakeGuild({
    roles: [
      { id: "r1", name: "A" },
      { id: "r2", name: "B" },
    ],
    members: { u1: member },
  });
  const service = createRoleService(cfg);
  await service.grant(guild, "u1", "r1");
  assert.equal(member.set.has("r1"), true);
  assert.equal(member.set.has("r2"), false);
});

test("revoke removes the role and tolerates members who left", async () => {
  const member = fakeMember(["r1"]);
  const guild = fakeGuild({ roles: [{ id: "r1", name: "A" }], members: { u1: member } });
  const service = createRoleService(cfg);
  assert.equal(await service.revoke(guild, "u1", "r1"), "revoked");
  assert.equal(await service.revoke(guild, "u1", "r1"), "absent");
  assert.equal(await service.revoke(guild, "gone", "r1"), "absent");
});

test("nameOf returns the role name or nothing", async () => {
  const guild = fakeGuild({ roles: [{ id: "r1", name: "Builders" }] });
  const service = createRoleService(cfg);
  assert.equal(await service.nameOf(guild, "r1"), "Builders");
  assert.equal(await service.nameOf(guild, "gone"), "");
  assert.equal(await service.nameOf(guild, ""), "");
});

test("role service does nothing when disabled or without a role", async () => {
  const service = createRoleService({ manageRole: false });
  assert.equal(service.enabled, false);
  assert.equal((await service.grant({}, "u1", "r1")).status, "disabled");
  assert.equal(await service.revoke({}, "u1", "r1"), "disabled");
  assert.equal((await createRoleService(cfg).grant({}, "u1", "")).status, "disabled");
});
