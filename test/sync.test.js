const test = require("node:test");
const assert = require("node:assert/strict");
const { createSyncService } = require("../src/services/sync");

function setup({ records, left = [], collaborators = [], invited = [], invitationsError } = {}) {
  const events = [];
  const removed = [];
  const ctx = {
    cfg: {
      guildId: "g1",
      reviewChannel: "c1",
      owner: "o",
      repo: "r",
      syncIntervalMinutes: 60,
    },
    repo: {
      allApproved: () => records,
      markRemoved: (login) => removed.push(login),
    },
    github: {
      listInvitations: async () => {
        if (invitationsError) throw invitationsError;
        return new Set(invited);
      },
      isCollaborator: async (login) => collaborators.includes(login),
      removeCollaborator: async (login) => events.push(["github-remove", login]),
    },
    roles: {
      enabled: true,
      revoke: async (guild, id) => events.push(["role-revoke", id]),
    },
    logger: { error: () => {}, info: () => {} },
  };
  const guild = {
    members: {
      fetch: async (id) => {
        if (left.includes(id)) throw Object.assign(new Error("unknown"), { code: 10007 });
        return {};
      },
    },
  };
  const client = {
    guilds: { fetch: async () => guild, cache: new Map() },
    channels: { fetch: async () => ({ send: async () => events.push(["notice"]) }) },
    users: { fetch: async (id) => ({ send: async () => events.push(["dm", id]) }) },
  };
  return { ctx, client, events, removed };
}

const old = (id, login) => ({ discord_id: id, github_login: login, updated_at: 1 });

test("members who left the server lose github access", async () => {
  const { ctx, client, events, removed } = setup({
    records: [old("u1", "alice")],
    left: ["u1"],
    collaborators: ["alice"],
  });
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.left, 1);
  assert.deepEqual(removed, ["alice"]);
  assert.ok(events.some((e) => e[0] === "github-remove" && e[1] === "alice"));
});

test("a failed github removal keeps the member approved for the next run", async () => {
  const { ctx, client, removed } = setup({ records: [old("u1", "alice")], left: ["u1"] });
  ctx.github.removeCollaborator = async () => {
    throw new Error("github down");
  };
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.left, 0);
  assert.deepEqual(removed, []);
});

test("collaborators and pending invitations are left alone", async () => {
  const { ctx, client, removed } = setup({
    records: [old("u1", "alice"), old("u2", "Bob")],
    collaborators: ["alice"],
    invited: ["bob"],
  });
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.lapsed, 0);
  assert.deepEqual(removed, []);
});

test("approved users with no access and no invitation are marked removed", async () => {
  const { ctx, client, events, removed } = setup({ records: [old("u1", "alice")] });
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.lapsed, 1);
  assert.deepEqual(removed, ["alice"]);
  assert.ok(events.some((e) => e[0] === "role-revoke" && e[1] === "u1"));
  assert.ok(events.some((e) => e[0] === "dm" && e[1] === "u1"));
});

test("nothing is removed when the invitation list cannot be read", async () => {
  const { ctx, client, removed } = setup({
    records: [old("u1", "alice")],
    invitationsError: new Error("forbidden"),
  });
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.lapsed, 0);
  assert.deepEqual(removed, []);
});

test("recently approved requests are skipped", async () => {
  const { ctx, client, removed } = setup({
    records: [
      { discord_id: "u1", github_login: "alice", updated_at: Math.floor(Date.now() / 1000) },
    ],
  });
  const summary = await createSyncService(ctx, 0).runOnce(client);
  assert.equal(summary.checked, 0);
  assert.deepEqual(removed, []);
});

test("overlapping runs are ignored", async () => {
  const { ctx, client } = setup({ records: [old("u1", "alice")], collaborators: ["alice"] });
  const service = createSyncService(ctx, 20);
  const first = service.runOnce(client);
  assert.equal(await service.runOnce(client), null);
  await first;
});
