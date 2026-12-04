const test = require("node:test");
const assert = require("node:assert/strict");
const { PermissionFlagsBits } = require("discord.js");
const {
  parseSlug,
  addRepository,
  configureRepository,
  enableRepository,
  disableRepository,
  removeRepository,
} = require("../src/services/repositories");
const { repository: repositoryCommand } = require("../src/handlers/commands/repository");
const { createWorld } = require("./support/world");

const input = (overrides = {}) => ({
  installationId: "100",
  slug: "website",
  channelId: "rev-new",
  roleId: "",
  permission: "",
  adoptLegacy: false,
  ...overrides,
});

test("parseSlug accepts owner/name, urls and bare names and rejects anything else", () => {
  assert.deepEqual(parseSlug("a/b", "x"), { owner: "a", name: "b" });
  assert.deepEqual(parseSlug("https://github.com/a/b.git", "x"), { owner: "a", name: "b" });
  assert.deepEqual(parseSlug("b", "x"), { owner: "x", name: "b" });
  for (const bad of ["", "a/b/c", "../etc", "a/..", "a b/c", "a/b?x=1", "/", "a//b"]) {
    assert.throws(() => parseSlug(bad, "x"), { code: "invalid_repository" }, bad);
  }
});

test("adding a repository validates it against the installation and stores the configuration", async () => {
  const w = createWorld();
  const result = await addRepository(w.ctx, w.guild, input());
  const row = result.repository;
  assert.equal(row.owner, "siluyla");
  assert.equal(row.name, "website");
  assert.equal(row.github_repository_id, 13);
  assert.equal(row.installation_id, 100);
  assert.equal(row.guild_id, "g1");
  assert.equal(row.review_channel_id, "rev-new");
  assert.equal(row.permission, "push");
  assert.equal(row.enabled, 1);
  assert.equal(result.roleCreated, true);
  assert.equal(w.guild.created[0].name, "website Contributor");
  assert.equal(row.contributor_role_id, w.guild.created[0].id);
});

test("an existing role and permission are used when given", async () => {
  const w = createWorld();
  const result = await addRepository(
    w.ctx,
    w.guild,
    input({ roleId: "role-acme", permission: "triage" }),
  );
  assert.equal(result.repository.contributor_role_id, "role-acme");
  assert.equal(result.repository.permission, "triage");
  assert.equal(result.roleCreated, false);
  assert.equal(w.guild.created.length, 0);
});

test("the owner and name are checked against what the installation can see", async () => {
  const w = createWorld();
  await assert.rejects(addRepository(w.ctx, w.guild, input({ slug: "siluyla/secret" })), {
    code: "repository_not_accessible",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ slug: "acme/site" })), {
    code: "repository_not_accessible",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ slug: "../x" })), {
    code: "invalid_repository",
  });
  assert.equal(w.registry.listForGuild("g1").length, 3);
});

test("a repository of another installation can be added through that installation", async () => {
  const w = createWorld();
  w.fake.addRepo(200, { id: 22, owner: "acme", name: "docs" });
  const result = await addRepository(
    w.ctx,
    w.guild,
    input({ installationId: "200", slug: "docs" }),
  );
  assert.equal(result.repository.installation_id, 200);
  assert.equal(result.repository.owner, "acme");
});

test("an installation must be chosen when several are active", async () => {
  const w = createWorld();
  await assert.rejects(addRepository(w.ctx, w.guild, input({ installationId: "" })), {
    code: "installation_required",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ installationId: "999" })), {
    code: "installation_not_found",
  });
});

test("a single active installation is picked automatically", async () => {
  const w = createWorld();
  w.registry.setInstallationStatus(200, "removed");
  const result = await addRepository(w.ctx, w.guild, input({ installationId: "" }));
  assert.equal(result.repository.installation_id, 100);
});

test("duplicate repositories are refused", async () => {
  const w = createWorld();
  await assert.rejects(addRepository(w.ctx, w.guild, input({ slug: "SILUYLA/LULA" })), {
    code: "already_configured",
  });
});

test("suspended and uninstalled installations are refused", async () => {
  const w = createWorld();
  w.fake.suspend(100);
  await assert.rejects(addRepository(w.ctx, w.guild, input()), { code: "installation_suspended" });
  w.fake.unsuspend(100);
  w.fake.uninstall(100);
  await assert.rejects(addRepository(w.ctx, w.guild, input()), { code: "installation_removed" });
});

test("discord targets are validated", async () => {
  const w = createWorld();
  await assert.rejects(addRepository(w.ctx, w.guild, input({ channelId: "missing" })), {
    code: "channel_invalid",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ channelId: "voice" })), {
    code: "channel_invalid",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ channelId: "mute" })), {
    code: "channel_permissions",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ roleId: "nope" })), {
    code: "role_not_found",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ roleId: "role-stuck" })), {
    code: "role_not_editable",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ roleId: "role-bot" })), {
    code: "role_invalid",
  });
  await assert.rejects(addRepository(w.ctx, w.guild, input({ roleId: "g1" })), {
    code: "role_not_found",
  });
  assert.equal(w.guild.created.length, 0);
  assert.equal(w.registry.findByGithubId(13), undefined);
});

test("an invalid permission is refused", async () => {
  const w = createWorld();
  await assert.rejects(addRepository(w.ctx, w.guild, input({ permission: "owner" })), {
    code: "invalid_permission",
  });
});

test("no role is created or stored when role management is off", async () => {
  const w = createWorld({ cfg: { manageRole: false } });
  w.ctx.roles = require("../src/services/roles").createRoleService(w.ctx.cfg);
  const result = await addRepository(w.ctx, w.guild, input());
  assert.equal(result.repository.contributor_role_id, "");
  assert.equal(w.guild.created.length, 0);
});

test("a created role is cleaned up when the repository cannot be saved", async () => {
  const w = createWorld();
  const original = w.registry.addRepository;
  w.registry.addRepository = () => {
    throw Object.assign(new Error("UNIQUE"), { code: "SQLITE_CONSTRAINT_UNIQUE" });
  };
  await assert.rejects(addRepository(w.ctx, w.guild, input()), { code: "already_configured" });
  assert.equal(w.guild.roles.cache.has(w.guild.created[0].id), false);
  w.registry.addRepository = original;
});

test("existing legacy requests are adopted when the repository matches", async () => {
  const w = createWorld();
  w.registry.addRepository = (
    (add) => (data, options) =>
      add(data, options)
  )(w.registry.addRepository);
  w.db
    .prepare("INSERT INTO meta (key, value) VALUES ('legacy_repository', 'siluyla/website')")
    .run();
  w.db
    .prepare(
      "INSERT INTO requests (discord_id, discord_tag, github_login, github_id, status, created_at, updated_at) VALUES ('u9','x','old',77,'approved',1,1)",
    )
    .run();
  const result = await addRepository(w.ctx, w.guild, input());
  assert.equal(result.adopted, 1);
  assert.equal(w.requests.countApproved(result.repository.id), 1);
});

test("configuring validates the new values and keeps the identity", async () => {
  const w = createWorld();
  const updated = await configureRepository(w.ctx, w.guild, w.repositories.lula, {
    channelId: "rev-new",
    roleId: "role-acme",
    permission: "maintain",
  });
  assert.equal(updated.review_channel_id, "rev-new");
  assert.equal(updated.contributor_role_id, "role-acme");
  assert.equal(updated.permission, "maintain");
  assert.equal(updated.guild_id, "g1");
  assert.equal(updated.github_repository_id, 11);
  await assert.rejects(configureRepository(w.ctx, w.guild, updated, {}), {
    code: "nothing_to_change",
  });
  await assert.rejects(configureRepository(w.ctx, w.guild, updated, { channelId: "voice" }), {
    code: "channel_invalid",
  });
  assert.equal(w.registry.getRepository(updated.id).review_channel_id, "rev-new");
});

test("disabling and enabling toggle applications", async () => {
  const w = createWorld();
  assert.equal(disableRepository(w.ctx, w.repositories.lula).enabled, 0);
  assert.equal(
    w.ctx.installations.unavailableReason(w.registry.getRepository(w.repositories.lula.id)),
    "disabled",
  );
  const enabled = await enableRepository(w.ctx, w.repositories.lula);
  assert.equal(enabled.enabled, 1);
});

test("enabling is refused while the repository is unreachable", async () => {
  const w = createWorld();
  disableRepository(w.ctx, w.repositories.lula);
  w.fake.removeRepo(100, 11);
  await assert.rejects(enableRepository(w.ctx, w.repositories.lula), { code: "inaccessible" });
  assert.equal(w.registry.getRepository(w.repositories.lula.id).enabled, 0);

  const other = createWorld();
  disableRepository(other.ctx, other.repositories.lula);
  other.fake.suspend(100);
  await assert.rejects(enableRepository(other.ctx, other.repositories.lula), {
    code: "installation_suspended",
  });
});

test("repositories with pending applications or contributors cannot be removed", async () => {
  const w = createWorld();
  w.pending(w.repositories.lula, "u1", "alice", 1001);
  assert.throws(() => removeRepository(w.ctx, w.repositories.lula), { code: "repository_in_use" });
  assert.ok(w.registry.getRepository(w.repositories.lula.id));

  const approved = w.pending(w.repositories.contribot, "u2", "bob", 1002);
  w.requests.transition(approved.id, "pending", "approved", "9");
  assert.throws(() => removeRepository(w.ctx, w.repositories.contribot), {
    code: "repository_in_use",
  });
});

test("repositories with only history are kept and unused ones are removed", async () => {
  const w = createWorld();
  const past = w.pending(w.repositories.lula, "u1", "alice", 1001);
  w.requests.transition(past.id, "pending", "rejected", "9");
  assert.throws(() => removeRepository(w.ctx, w.repositories.lula), {
    code: "repository_has_history",
  });
  assert.equal(w.requests.get(past.id).repository_id, w.repositories.lula.id);

  removeRepository(w.ctx, w.repositories.site);
  assert.equal(w.registry.getRepository(w.repositories.site.id), undefined);
});

function commandInteraction(w, { admin, guildId = "g1", sub, options = {} }) {
  const replies = [];
  return {
    replies,
    guildId,
    guild: w.guild,
    memberPermissions: { has: (flag) => admin && flag === PermissionFlagsBits.Administrator },
    member: { roles: [] },
    options: {
      getSubcommand: () => sub,
      getString: (name) => options[name] ?? null,
      getChannel: (name) => (options[name] ? { id: options[name] } : null),
      getRole: () => null,
      getBoolean: () => null,
    },
    reply: async (payload) => replies.push(["reply", payload]),
    deferReply: async () => replies.push(["defer"]),
    editReply: async (payload) => replies.push(["edit", payload]),
  };
}

const lastTitle = (interaction) => interaction.replies.at(-1)[1].embeds[0].data.title;

test("repository commands are restricted to administrators", async () => {
  const w = createWorld();
  for (const sub of ["add", "remove", "list", "info", "enable", "disable", "configure"]) {
    const interaction = commandInteraction(w, {
      admin: false,
      sub,
      options: { repository: String(w.repositories.lula.id) },
    });
    await repositoryCommand(interaction, w.ctx);
    assert.equal(lastTitle(interaction), "Permission Denied", sub);
  }
  assert.equal(w.registry.getRepository(w.repositories.lula.id).enabled, 1);
});

test("repository commands cannot touch repositories of another server", async () => {
  const w = createWorld();
  for (const sub of ["remove", "info", "enable", "disable", "configure"]) {
    const interaction = commandInteraction(w, {
      admin: true,
      guildId: "other",
      sub,
      options: { repository: String(w.repositories.lula.id), permission: "admin" },
    });
    await repositoryCommand(interaction, w.ctx);
    assert.equal(lastTitle(interaction), "Repository Not Found", sub);
  }
  const row = w.registry.getRepository(w.repositories.lula.id);
  assert.equal(row.enabled, 1);
  assert.equal(row.permission, "push");

  const list = commandInteraction(w, { admin: true, guildId: "other", sub: "list" });
  await repositoryCommand(list, w.ctx);
  assert.match(JSON.stringify(list.replies.at(-1)[1].embeds[0].data), /No repositories/);
});

test("the info command shows configuration without credentials", async () => {
  const w = createWorld();
  await w.ctx.github.addCollaborator(w.repositories.lula, "alice");
  const interaction = commandInteraction(w, {
    admin: true,
    sub: "info",
    options: { repository: String(w.repositories.lula.id) },
  });
  await repositoryCommand(interaction, w.ctx);
  const text = JSON.stringify(interaction.replies.at(-1)[1].embeds[0].data);
  assert.match(text, /siluyla\/lula/);
  assert.match(text, /Permission Granted/);
  assert.doesNotMatch(text, /ghs_|BEGIN|Bearer|eyJ/);
});

test("the add command reports validation problems clearly", async () => {
  const w = createWorld();
  const interaction = commandInteraction(w, {
    admin: true,
    sub: "add",
    options: { installation: "100", repository: "siluyla/ghost", review_channel: "rev-new" },
  });
  await repositoryCommand(interaction, w.ctx);
  assert.equal(lastTitle(interaction), "Repository Not Accessible");
});

test("github failures in commands are shown without internal details", async () => {
  const w = createWorld();
  w.fake.inject(/^GET \/app\/installations\/100$/, [
    { status: 500, body: "secret ghs_abcdefghijklmnopqrstuvwxyz0123" },
    { status: 500, body: "x" },
    { status: 500, body: "x" },
    { status: 500, body: "x" },
  ]);
  const interaction = commandInteraction(w, {
    admin: true,
    sub: "add",
    options: { installation: "100", repository: "website", review_channel: "rev-new" },
  });
  await repositoryCommand(interaction, w.ctx);
  const text = JSON.stringify(interaction.replies.at(-1)[1]);
  assert.match(text, /GitHub Request Failed/);
  assert.doesNotMatch(text, /ghs_|secret/);
});
