const test = require("node:test");
const assert = require("node:assert/strict");
const { PermissionFlagsBits } = require("discord.js");
const { installation: installationCommand } = require("../src/handlers/commands/installation");
const { autocomplete } = require("../src/handlers/autocomplete");
const { createWorld } = require("./support/world");

function freshWorld() {
  const w = createWorld();
  w.db.exec("DELETE FROM requests; DELETE FROM repositories; DELETE FROM github_installations;");
  return w;
}

test("registering reads the account from github and stores it", async () => {
  const w = freshWorld();
  const { installation } = await w.ctx.installations.register(100);
  assert.equal(installation.account_login, "siluyla");
  assert.equal(installation.account_type, "Organization");
  assert.equal(installation.status, "active");
  await w.ctx.installations.register(200);
  assert.equal(w.registry.listInstallations().length, 2);
});

test("registering requires administration write access", async () => {
  const w = freshWorld();
  w.fake.installation(100).permissions = { metadata: "read", administration: "read" };
  await assert.rejects(w.ctx.installations.register(100), { code: "missing_permission" });
  assert.equal(w.registry.getInstallation(100), undefined);
});

test("registering refuses suspended, unknown and uninstalled installations", async () => {
  const w = freshWorld();
  w.fake.suspend(100);
  await assert.rejects(w.ctx.installations.register(100), { code: "installation_suspended" });
  await assert.rejects(w.ctx.installations.register(999), { code: "installation_not_found" });
  w.fake.uninstall(200);
  await assert.rejects(w.ctx.installations.register(200), { code: "installation_not_found" });
  assert.equal(w.registry.listInstallations().length, 0);
});

test("reconcile marks removed repositories inaccessible and recovers them", async () => {
  const w = createWorld();
  w.fake.removeRepo(100, 11);
  let result = await w.ctx.installations.reconcile(100);
  assert.equal(result.inaccessible, 1);
  assert.equal(w.registry.getRepository(w.repositories.lula.id).access_state, "inaccessible");
  assert.equal(w.registry.getRepository(w.repositories.contribot.id).access_state, "ok");
  assert.equal(
    w.ctx.installations.unavailableReason(w.registry.getRepository(w.repositories.lula.id)),
    "inaccessible",
  );

  w.fake.addRepo(100, { id: 11, owner: "siluyla", name: "lula" });
  result = await w.ctx.installations.reconcile(100);
  assert.equal(result.recovered, 1);
  assert.equal(w.registry.getRepository(w.repositories.lula.id).access_state, "ok");
});

test("reconcile follows repository renames by id", async () => {
  const w = createWorld();
  w.fake.removeRepo(100, 11);
  w.fake.addRepo(100, { id: 11, owner: "siluyla", name: "lula-core" });
  const result = await w.ctx.installations.reconcile(100);
  assert.equal(result.renamed, 1);
  assert.equal(w.registry.getRepository(w.repositories.lula.id).name, "lula-core");
});

test("an uninstalled app is marked removed and a restored one becomes active again", async () => {
  const w = createWorld();
  w.fake.uninstall(100);
  const result = await w.ctx.installations.reconcile(100);
  assert.equal(result.installation.status, "removed");
  assert.equal(w.registry.getInstallation(200).status, "active");
  assert.equal(w.ctx.installations.unavailableReason(w.repositories.lula), "installation_removed");
  assert.equal(w.ctx.installations.unavailableReason(w.repositories.site), null);
});

test("suspension is tracked and lifted", async () => {
  const w = createWorld();
  w.fake.suspend(100);
  await w.ctx.installations.reconcile(100);
  assert.equal(w.registry.getInstallation(100).status, "suspended");
  assert.equal(
    w.ctx.installations.unavailableReason(w.registry.getRepository(w.repositories.lula.id)),
    "installation_suspended",
  );
  w.fake.unsuspend(100);
  await w.ctx.installations.reconcile(100);
  assert.equal(w.registry.getInstallation(100).status, "active");
});

test("unavailableReason is empty for healthy repositories", () => {
  const w = createWorld();
  assert.equal(w.ctx.installations.unavailableReason(w.repositories.lula), null);
});

test("installations do not share repositories", async () => {
  const w = createWorld();
  await w.ctx.installations.reconcile(100);
  await w.ctx.installations.reconcile(200);
  assert.equal(w.registry.getRepository(w.repositories.site.id).access_state, "ok");
  assert.equal(w.registry.listForInstallation(200).length, 1);
  assert.equal(await w.ctx.installations.findRepository(200, "siluyla", "lula"), undefined);
});

function command(w, { admin = true, userId = "u", sub, ownerIds = [], options = {} }) {
  const replies = [];
  w.ctx.cfg = { ...w.ctx.cfg, ownerIds };
  return {
    replies,
    user: { id: userId },
    guildId: "g1",
    memberPermissions: { has: (flag) => admin && flag === PermissionFlagsBits.Administrator },
    member: { roles: [] },
    options: {
      getSubcommand: () => sub,
      getInteger: (name) => options[name] ?? null,
    },
    reply: async (payload) => replies.push(payload),
    deferReply: async () => {},
    editReply: async (payload) => replies.push(payload),
  };
}

test("installation commands follow the operator rules", async () => {
  const w = freshWorld();
  const denied = command(w, { admin: false, sub: "add", options: { installation_id: 100 } });
  await installationCommand(denied, w.ctx);
  assert.equal(denied.replies[0].embeds[0].data.title, "Permission Denied");

  const admin = command(w, { sub: "add", options: { installation_id: 100 } });
  await installationCommand(admin, w.ctx);
  assert.equal(admin.replies[0].embeds[0].data.title, "Installation Registered");

  const notOwner = command(w, {
    userId: "stranger",
    ownerIds: ["owner1"],
    sub: "add",
    options: { installation_id: 200 },
  });
  await installationCommand(notOwner, w.ctx);
  assert.equal(notOwner.replies[0].embeds[0].data.title, "Permission Denied");
  assert.equal(w.registry.getInstallation(200), undefined);

  const owner = command(w, {
    admin: false,
    userId: "owner1",
    ownerIds: ["owner1"],
    sub: "add",
    options: { installation_id: 200 },
  });
  await installationCommand(owner, w.ctx);
  assert.equal(owner.replies[0].embeds[0].data.title, "Installation Registered");
});

test("an installation with repositories cannot be removed", async () => {
  const w = createWorld();
  const blocked = command(w, { sub: "remove", options: { installation_id: 100 } });
  await installationCommand(blocked, w.ctx);
  assert.equal(blocked.replies[0].embeds[0].data.title, "Installation In Use");
  assert.ok(w.registry.getInstallation(100));

  w.db.exec("DELETE FROM requests");
  w.registry.removeRepository(w.repositories.site.id);
  const allowed = command(w, { sub: "remove", options: { installation_id: 200 } });
  await installationCommand(allowed, w.ctx);
  assert.equal(allowed.replies[0].embeds[0].data.title, "Installation Removed");
  assert.equal(w.registry.getInstallation(200), undefined);
});

test("refresh reports the state of every installation", async () => {
  const w = createWorld();
  w.fake.suspend(200);
  const interaction = command(w, { sub: "refresh" });
  await installationCommand(interaction, w.ctx);
  const text = interaction.replies[0].embeds[0].data.description;
  assert.match(text, /siluyla.*active/);
  assert.match(text, /acme.*suspended/);
});

test("the list command never shows credentials", async () => {
  const w = createWorld();
  await w.ctx.github.getInstallation(100);
  const interaction = command(w, { sub: "list" });
  await installationCommand(interaction, w.ctx);
  assert.doesNotMatch(JSON.stringify(interaction.replies[0]), /ghs_|BEGIN|Bearer|eyJ/);
});

test("autocomplete offers only repositories of the current server", async () => {
  const w = createWorld();
  w.registry.addRepository({
    installationId: 100,
    githubRepositoryId: 99,
    owner: "siluyla",
    name: "elsewhere",
    permission: "push",
    guildId: "g2",
    reviewChannelId: "c",
    contributorRoleId: "",
  });
  let offered;
  const interaction = (guildId, admin, value) => ({
    guildId,
    user: { id: "u" },
    memberPermissions: { has: () => admin },
    member: { roles: [] },
    options: { getFocused: () => ({ name: "repository", value }) },
    respond: async (choices) => (offered = choices),
  });
  await autocomplete(interaction("g1", true, ""), w.ctx);
  assert.deepEqual(offered.map((choice) => choice.name).sort(), [
    "acme/site",
    "siluyla/contribot",
    "siluyla/lula",
  ]);
  await autocomplete(interaction("g1", true, "lul"), w.ctx);
  assert.equal(offered.length, 1);
  await autocomplete(interaction("g3", true, ""), w.ctx);
  assert.equal(offered.length, 0);
  w.registry.updateRepository(w.repositories.lula.id, { enabled: 0 });
  await autocomplete(interaction("g1", false, "lula"), w.ctx);
  assert.equal(offered.length, 0);
});
