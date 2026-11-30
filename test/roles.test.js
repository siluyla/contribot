const test = require("node:test");
const assert = require("node:assert/strict");
const { createRoleService } = require("../src/services/roles");

function fakeGuild({ roles = [], members = {} } = {}) {
  const created = [];
  const roleMap = new Map(roles.map((role) => [role.id, role]));
  const collection = {
    cache: roleMap,
    fetch: async (id) => {
      if (id) return roleMap.get(id) || null;
      const all = [...roleMap.values()];
      return { find: (fn) => all.find(fn) };
    },
    create: async (data) => {
      const role = { id: `new-${created.length}`, ...data };
      created.push(role);
      roleMap.set(role.id, role);
      return role;
    },
  };
  const memberStore = {
    fetch: async (id) => {
      if (!members[id]) throw Object.assign(new Error("unknown"), { code: 10007 });
      return members[id];
    },
  };
  return { guild: { roles: collection, members: memberStore }, created };
}

function fakeMember(held = []) {
  const set = new Set(held);
  return {
    roles: {
      cache: { has: (id) => set.has(id) },
      add: async (role) => set.add(role.id),
      remove: async (role) => set.delete(role.id),
    },
    set,
  };
}

const cfg = { manageRole: true, contributorRoleId: "", contributorRoleName: "Contributor" };

test("grant creates the role when it does not exist and assigns it", async () => {
  const member = fakeMember();
  const { guild, created } = fakeGuild({ members: { u1: member } });
  const result = await createRoleService(cfg).grant(guild, "u1");
  assert.equal(result.status, "granted");
  assert.equal(result.name, "Contributor");
  assert.equal(created.length, 1);
  assert.ok(member.set.has(created[0].id));
});

test("grant reuses an existing role by id and reports already assigned", async () => {
  const member = fakeMember(["r1"]);
  const { guild, created } = fakeGuild({
    roles: [{ id: "r1", name: "Builders" }],
    members: { u1: member },
  });
  const result = await createRoleService({ ...cfg, contributorRoleId: "r1" }).grant(guild, "u1");
  assert.deepEqual(result, { status: "already", name: "Builders" });
  assert.equal(created.length, 0);
});

test("revoke removes the role and tolerates members who left", async () => {
  const member = fakeMember(["r1"]);
  const { guild } = fakeGuild({
    roles: [{ id: "r1", name: "Contributor" }],
    members: { u1: member },
  });
  const service = createRoleService({ ...cfg, contributorRoleId: "r1" });
  assert.equal(await service.revoke(guild, "u1"), "revoked");
  assert.equal(await service.revoke(guild, "u1"), "absent");
  assert.equal(await service.revoke(guild, "gone"), "absent");
});

test("role service does nothing when disabled", async () => {
  const service = createRoleService({ ...cfg, manageRole: false });
  assert.equal(service.enabled, false);
  assert.equal((await service.grant({}, "u1")).status, "disabled");
  assert.equal(await service.revoke({}, "u1"), "disabled");
});
