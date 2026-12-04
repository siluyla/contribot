const { openDatabase } = require("../../src/database/connection");
const { createRequestRepository } = require("../../src/database/requests");
const { createRegistry } = require("../../src/database/registry");
const { createGithubClient } = require("../../src/services/github");
const { createRoleService } = require("../../src/services/roles");
const { createInstallationService } = require("../../src/services/installations");
const { createFakeGithub, testKeys } = require("./github");
const { fakeGuild, fakeMember, fakeChannel, fakeClient } = require("./discord");

function silentLogger() {
  const entries = [];
  const push =
    (level) =>
    (...args) =>
      entries.push([level, ...args]);
  return { entries, info: push("info"), warn: push("warn"), error: push("error") };
}

function createWorld(overrides = {}) {
  const keys = testKeys();
  const fake = createFakeGithub();
  fake.addInstallation({
    id: 100,
    account: { id: 1, login: "siluyla", type: "Organization" },
    repos: [
      { id: 11, owner: "siluyla", name: "lula" },
      { id: 12, owner: "siluyla", name: "contribot" },
      { id: 13, owner: "siluyla", name: "website" },
    ],
  });
  fake.addInstallation({
    id: 200,
    account: { id: 2, login: "acme", type: "Organization" },
    repos: [{ id: 21, owner: "acme", name: "site" }],
  });
  for (const [login, id] of [
    ["alice", 1001],
    ["bob", 1002],
    ["carol", 1003],
  ]) {
    fake.addUser(login, id);
  }

  const cfg = {
    manageRole: true,
    adminRole: "",
    ownerIds: [],
    guildId: "",
    cooldownSeconds: 0,
    defaultPermission: "push",
    contributorRoleName: "Contributor",
    syncIntervalMinutes: 0,
    githubAppSlug: "",
    ...overrides.cfg,
  };

  const db = openDatabase(":memory:");
  const registry = createRegistry(db);
  const requests = createRequestRepository(db);
  const logger = silentLogger();
  const github = createGithubClient({
    appId: "42",
    privateKey: keys.privateKey,
    fetchImpl: fake.fetch,
    sleep: async () => {},
    now: fake.now,
    jitter: () => 0,
  });

  const members = {
    u1: fakeMember(),
    u2: fakeMember(),
    u3: fakeMember(),
  };
  const channels = {
    "rev-lula": fakeChannel(),
    "rev-contribot": fakeChannel(),
    "rev-acme": fakeChannel(),
    "rev-new": fakeChannel(),
    voice: fakeChannel({ type: 2 }),
    mute: fakeChannel({ canPost: false }),
  };
  const guild = fakeGuild({
    id: "g1",
    channels,
    roles: [
      { id: "role-lula", name: "Lula Contributor" },
      { id: "role-contribot", name: "Contribot Contributor" },
      { id: "role-acme", name: "Acme Contributor" },
      { id: "role-stuck", name: "Stuck", editable: false },
      { id: "role-bot", name: "Bot", managed: true },
    ],
    members,
    ...overrides.guild,
  });
  const client = fakeClient({ guilds: [guild], channels });

  const ctx = {
    cfg,
    db,
    registry,
    requests,
    github,
    roles: createRoleService(cfg),
    logger,
  };
  ctx.installations = createInstallationService(ctx);

  for (const [installationId, accountId, login] of [
    [100, 1, "siluyla"],
    [200, 2, "acme"],
  ]) {
    registry.upsertInstallation({
      installationId,
      accountId,
      accountLogin: login,
      accountType: "Organization",
    });
  }

  const add = (installationId, githubRepositoryId, owner, name, role, channel, guildId = "g1") =>
    registry.getRepository(
      registry.addRepository({
        installationId,
        githubRepositoryId,
        owner,
        name,
        permission: "push",
        guildId,
        reviewChannelId: channel,
        contributorRoleId: role,
      }).id,
    );

  const repositories = {
    lula: add(100, 11, "siluyla", "lula", "role-lula", "rev-lula"),
    contribot: add(100, 12, "siluyla", "contribot", "role-contribot", "rev-contribot"),
    site: add(200, 21, "acme", "site", "role-acme", "rev-acme"),
  };

  function pending(repository, discordId, login, githubId) {
    const draft = requests.createDraft(
      repository.id,
      discordId,
      `tag-${discordId}`,
      { login, id: githubId },
      "reason",
      "",
    );
    requests.transition(draft, "draft", "pending");
    return requests.get(draft);
  }

  return {
    ctx,
    fake,
    client,
    guild,
    members,
    channels,
    repositories,
    pending,
    db,
    registry,
    requests,
    logger,
  };
}

module.exports = { createWorld, silentLogger };
