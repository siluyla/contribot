const test = require("node:test");
const assert = require("node:assert/strict");
const { PermissionFlagsBits } = require("discord.js");
const { reviewAccept, rejectSubmit } = require("../src/handlers/components/review");
const { draftConfirm } = require("../src/handlers/components/draft");
const { registerButton } = require("../src/handlers/components/register");
const { createWorld } = require("./support/world");

function interactionFor(world, { admin = true, guildId = "g1", userId = "reviewer", fields } = {}) {
  const replies = [];
  const interaction = {
    guildId,
    client: world.client,
    user: { id: userId, username: "u" },
    memberPermissions: { has: (flag) => admin && flag === PermissionFlagsBits.Administrator },
    member: { roles: [] },
    fields: { getTextInputValue: (id) => (fields && fields[id]) || "" },
    replies,
    reply: async (payload) => replies.push(["reply", payload]),
    deferReply: async () => replies.push(["defer"]),
    deferUpdate: async () => replies.push(["deferUpdate"]),
    editReply: async (payload) => replies.push(["edit", payload]),
    followUp: async (payload) => replies.push(["followUp", payload]),
    update: async (payload) => replies.push(["update", payload]),
    showModal: async (modal) => replies.push(["modal", modal]),
  };
  return interaction;
}

const titleOf = (entry) => entry[1].embeds[0].data.title;

test("accepting from the right guild approves and notifies the applicant", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const interaction = interactionFor(w);
  await reviewAccept(interaction, w.ctx, request.id);
  assert.equal(w.requests.get(request.id).status, "approved");
  assert.equal(w.fake.invites().length, 1);
  assert.equal(w.client.direct.length, 1);
  assert.match(JSON.stringify(w.client.direct[0][1].embeds[0].data), /siluyla\/lula/);
});

test("non-administrators cannot accept or reject", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const accept = interactionFor(w, { admin: false });
  await reviewAccept(accept, w.ctx, request.id);
  assert.equal(titleOf(accept.replies[0]), "Permission Denied");
  const reject = interactionFor(w, { admin: false });
  await rejectSubmit(reject, w.ctx, request.id);
  assert.equal(titleOf(reject.replies[0]), "Permission Denied");
  assert.equal(w.requests.get(request.id).status, "pending");
  assert.equal(w.fake.invites().length, 0);
});

test("a reviewer from another server cannot act on a repository", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const accept = interactionFor(w, { guildId: "other-guild" });
  await reviewAccept(accept, w.ctx, request.id);
  assert.equal(titleOf(accept.replies[0]), "Repository Not Found");
  const reject = interactionFor(w, { guildId: "other-guild", fields: { reason: "x" } });
  await rejectSubmit(reject, w.ctx, request.id);
  assert.equal(titleOf(reject.replies.at(-1)), "Repository Not Found");
  assert.equal(w.requests.get(request.id).status, "pending");
  assert.equal(w.fake.invites().length, 0);
});

test("accepting is refused for disabled repositories and suspended installations", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  w.registry.updateRepository(w.repositories.lula.id, { enabled: 0 });
  const closed = interactionFor(w);
  await reviewAccept(closed, w.ctx, request.id);
  assert.equal(titleOf(closed.replies[0]), "Applications Closed");

  w.registry.updateRepository(w.repositories.lula.id, { enabled: 1 });
  w.registry.setInstallationStatus(100, "suspended");
  const suspended = interactionFor(w);
  await reviewAccept(suspended, w.ctx, request.id);
  assert.equal(titleOf(suspended.replies[0]), "Installation Suspended");
  assert.equal(w.fake.invites().length, 0);
});

test("accepting an unassigned legacy request is refused", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  w.db.pragma("foreign_keys = OFF");
  w.db.prepare("UPDATE requests SET repository_id = NULL WHERE id = ?").run(request.id);
  const interaction = interactionFor(w);
  await reviewAccept(interaction, w.ctx, request.id);
  assert.equal(titleOf(interaction.replies[0]), "Repository Not Found");
  assert.equal(w.fake.invites().length, 0);
});

test("a github failure during accept leaves the request pending and exposes no secrets", async () => {
  const w = createWorld();
  w.fake.installation(100).permissions = { metadata: "read" };
  const request = w.pending(w.repositories.lula, "u1", "alice", 1001);
  const interaction = interactionFor(w);
  await reviewAccept(interaction, w.ctx, request.id);
  const failure = interaction.replies.find((entry) => entry[0] === "followUp");
  assert.equal(failure[1].embeds[0].data.title, "GitHub Invitation Failed");
  assert.doesNotMatch(JSON.stringify(failure), /ghs_|Bearer|BEGIN/);
  assert.equal(w.requests.get(request.id).status, "pending");
});

test("rejecting notifies the applicant with the repository name", async () => {
  const w = createWorld();
  const request = w.pending(w.repositories.contribot, "u1", "alice", 1001);
  const interaction = interactionFor(w, { fields: { reason: "not now" } });
  await rejectSubmit(interaction, w.ctx, request.id);
  assert.equal(w.requests.get(request.id).status, "rejected");
  const dm = JSON.stringify(w.client.direct[0][1].embeds[0].data);
  assert.match(dm, /siluyla\/contribot/);
  assert.match(dm, /not now/);
});

test("the register button resolves the repository and refuses other servers", async () => {
  const w = createWorld();
  const ok = interactionFor(w, { userId: "u1" });
  await registerButton(ok, w.ctx, w.repositories.contribot.id);
  assert.equal(ok.replies[0][0], "modal");
  assert.match(
    JSON.stringify(ok.replies[0][1].toJSON()),
    new RegExp(`register_modal:${w.repositories.contribot.id}`),
  );

  const foreign = interactionFor(w, { userId: "u1", guildId: "elsewhere" });
  await registerButton(foreign, w.ctx, w.repositories.contribot.id);
  assert.equal(titleOf(foreign.replies[0]), "Repository Not Found");
});

test("an outdated panel works with a single repository and asks for a new panel otherwise", async () => {
  const w = createWorld();
  const many = interactionFor(w, { userId: "u1" });
  await registerButton(many, w.ctx, 0);
  assert.equal(titleOf(many.replies[0]), "Outdated Panel");

  w.registry.updateRepository(w.repositories.contribot.id, { enabled: 0 });
  w.registry.updateRepository(w.repositories.site.id, { enabled: 0 });
  const single = interactionFor(w, { userId: "u1" });
  await registerButton(single, w.ctx, 0);
  assert.equal(single.replies[0][0], "modal");
});

test("confirming a draft posts to the repository's own review channel", async () => {
  const w = createWorld();
  const draft = w.requests.createDraft(
    w.repositories.contribot.id,
    "u1",
    "tag",
    { login: "alice", id: 1001 },
    "reason",
    "",
  );
  const interaction = interactionFor(w, { userId: "u1" });
  await draftConfirm(interaction, w.ctx, draft);
  assert.equal(w.channels["rev-contribot"].sent.length, 1);
  assert.equal(w.channels["rev-lula"].sent.length, 0);
  assert.match(
    JSON.stringify(w.channels["rev-contribot"].sent[0].embeds[0].data),
    /siluyla\/contribot/,
  );
  assert.equal(w.requests.get(draft).status, "pending");
});

test("confirming a draft is refused when the repository left its server scope", async () => {
  const w = createWorld();
  const draft = w.requests.createDraft(
    w.repositories.contribot.id,
    "u1",
    "tag",
    { login: "alice", id: 1001 },
    "reason",
    "",
  );
  const interaction = interactionFor(w, { userId: "u1", guildId: "elsewhere" });
  await draftConfirm(interaction, w.ctx, draft);
  assert.equal(titleOf(interaction.replies[0]), "Repository Not Found");
  assert.equal(w.requests.get(draft).status, "draft");
});
