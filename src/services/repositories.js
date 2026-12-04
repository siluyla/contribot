const { ChannelType, PermissionFlagsBits } = require("discord.js");
const { VALID_PERMISSIONS, INSTALLATION_STATUS } = require("../constants");
const { AppError, isConstraintError } = require("../utils/errors");

const SLUG_PART = /^[A-Za-z0-9_.-]{1,100}$/;
const POST_PERMISSIONS = [
  PermissionFlagsBits.ViewChannel,
  PermissionFlagsBits.SendMessages,
  PermissionFlagsBits.EmbedLinks,
];

function parseSlug(input, defaultOwner) {
  const value = String(input ?? "")
    .trim()
    .replace(/^https?:\/\/github\.com\//i, "")
    .replace(/\.git$/i, "")
    .replace(/\/+$/, "");
  const parts = value.split("/");
  if (parts.length === 1 && defaultOwner) parts.unshift(defaultOwner);
  const valid =
    parts.length === 2 && parts.every((part) => SLUG_PART.test(part) && !/^\.+$/.test(part));
  if (!valid) throw new AppError("invalid_repository");
  return { owner: parts[0], name: parts[1] };
}

function pickInstallation(registry, rawId) {
  if (rawId) {
    const installation = registry.getInstallation(Number.parseInt(rawId, 10));
    if (!installation) throw new AppError("installation_not_found");
    return installation;
  }
  const active = registry
    .listInstallations()
    .filter((installation) => installation.status === INSTALLATION_STATUS.active);
  if (active.length !== 1) throw new AppError("installation_required");
  return active[0];
}

async function validateChannel(guild, channelId) {
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  const allowed = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
  if (!channel || !allowed.includes(channel.type)) throw new AppError("channel_invalid");
  const me = await guild.members.fetchMe();
  const permissions = channel.permissionsFor(me);
  if (!permissions || !permissions.has(POST_PERMISSIONS)) {
    throw new AppError("channel_permissions");
  }
  return channel;
}

async function validateRole(ctx, guild, roleId) {
  let role;
  try {
    role = await ctx.roles.ensure(guild, roleId, "");
  } catch (err) {
    if (err.code === "role_not_found") throw err;
    throw new AppError("role_not_found");
  }
  if (role.id === guild.id || role.managed) throw new AppError("role_invalid");
  if (ctx.roles.enabled && !role.editable) throw new AppError("role_not_editable");
  return role;
}

function validatePermission(permission) {
  if (!VALID_PERMISSIONS.includes(permission)) throw new AppError("invalid_permission");
  return permission;
}

async function addRepository(ctx, guild, input) {
  const { registry, installations, roles, cfg } = ctx;
  const permission = validatePermission(input.permission || cfg.defaultPermission);

  const known = pickInstallation(registry, input.installationId);
  const { installation } = await installations.refresh(known.installation_id);
  if (installation.status === INSTALLATION_STATUS.removed) {
    throw new AppError("installation_removed");
  }
  if (installation.status === INSTALLATION_STATUS.suspended) {
    throw new AppError("installation_suspended");
  }

  const { owner, name } = parseSlug(input.slug, installation.account_login);
  const live = await installations.findRepository(installation.installation_id, owner, name);
  if (!live) throw new AppError("repository_not_accessible");
  if (registry.findByGithubId(live.id)) throw new AppError("already_configured");

  await validateChannel(guild, input.channelId);

  let roleId = "";
  let created = null;
  if (roles.enabled) {
    if (input.roleId) {
      roleId = (await validateRole(ctx, guild, input.roleId)).id;
    } else {
      created = await roles.ensure(guild, "", `${live.name} ${cfg.contributorRoleName}`);
      roleId = created.id;
    }
  }

  const legacy = registry.legacyRepository().toLowerCase();
  const matchesLegacy = legacy === `${live.owner}/${live.name}`.toLowerCase();

  try {
    const result = registry.addRepository(
      {
        installationId: installation.installation_id,
        githubRepositoryId: live.id,
        owner: live.owner,
        name: live.name,
        permission,
        guildId: guild.id,
        reviewChannelId: input.channelId,
        contributorRoleId: roleId,
      },
      { adoptLegacyRequests: Boolean(input.adoptLegacy) || matchesLegacy },
    );
    return {
      repository: registry.getRepository(result.id),
      adopted: result.adopted,
      roleCreated: Boolean(created),
    };
  } catch (err) {
    if (created) await created.delete("Contribot: repository was not added").catch(() => {});
    if (isConstraintError(err)) throw new AppError("already_configured");
    throw err;
  }
}

async function configureRepository(ctx, guild, repository, changes) {
  const fields = {};
  if (changes.permission) fields.permission = validatePermission(changes.permission);
  if (changes.channelId) {
    await validateChannel(guild, changes.channelId);
    fields.review_channel_id = changes.channelId;
  }
  if (changes.roleId) {
    if (!ctx.roles.enabled) throw new AppError("roles_disabled");
    fields.contributor_role_id = (await validateRole(ctx, guild, changes.roleId)).id;
  }
  if (Object.keys(fields).length === 0) throw new AppError("nothing_to_change");
  ctx.registry.updateRepository(repository.id, fields);
  return ctx.registry.getRepository(repository.id);
}

async function enableRepository(ctx, repository) {
  await ctx.installations.reconcile(repository.installation_id);
  const current = ctx.registry.getRepository(repository.id);
  const wasDisabled = { ...current, enabled: 1 };
  const reason = ctx.installations.unavailableReason(wasDisabled);
  if (reason) throw new AppError(reason);
  ctx.registry.updateRepository(repository.id, { enabled: 1 });
  return ctx.registry.getRepository(repository.id);
}

function disableRepository(ctx, repository) {
  ctx.registry.updateRepository(repository.id, { enabled: 0 });
  return ctx.registry.getRepository(repository.id);
}

function removeRepository(ctx, repository) {
  const usage = ctx.registry.usage(repository.id);
  if (usage.active > 0) throw new AppError("repository_in_use");
  try {
    ctx.registry.removeRepository(repository.id);
  } catch (err) {
    if (isConstraintError(err)) throw new AppError("repository_has_history");
    throw err;
  }
  return usage;
}

module.exports = {
  parseSlug,
  pickInstallation,
  addRepository,
  configureRepository,
  enableRepository,
  disableRepository,
  removeRepository,
};
