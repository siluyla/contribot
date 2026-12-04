const { COLOR, EPHEMERAL } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { reply, editResponse } = require("../../utils/reply");
const {
  addRepository,
  configureRepository,
  enableRepository,
  disableRepository,
  removeRepository,
} = require("../../services/repositories");
const { resolveRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { notice, denied, repositoryEmbed, repositoryListEmbed } = require("../../ui/embeds");

const target = (interaction, ctx) =>
  resolveRepository(ctx, interaction, interaction.options.getString("repository", true));

async function add(interaction, ctx) {
  const options = interaction.options;
  const result = await addRepository(ctx, interaction.guild, {
    installationId: options.getString("installation"),
    slug: options.getString("repository", true),
    channelId: options.getChannel("review_channel", true).id,
    roleId: (options.getRole("role") || {}).id || "",
    permission: options.getString("permission") || "",
    adoptLegacy: options.getBoolean("adopt_legacy") || false,
  });
  const { repository } = result;
  let description = `**${label(repository)}** is now set up. Requests are reviewed in <#${repository.review_channel_id}> and approved contributors receive **${repository.permission}** access.`;
  if (result.roleCreated) {
    description += `\n\nThe contributor role <@&${repository.contributor_role_id}> was created.`;
  }
  if (result.adopted > 0) {
    description += `\n\n${result.adopted} existing request${result.adopted === 1 ? " was" : "s were"} linked to this repository.`;
  }
  description += "\n\nPost the registration panel with `/panel`.";
  return editResponse(interaction, notice("Repository Added", description, COLOR.success));
}

async function remove(interaction, ctx) {
  const repository = target(interaction, ctx);
  removeRepository(ctx, repository);
  return editResponse(
    interaction,
    notice(
      "Repository Removed",
      `**${label(repository)}** is no longer managed by Contribot. Nobody lost access on GitHub.`,
      COLOR.success,
    ),
  );
}

async function list(interaction, ctx) {
  return editResponse(
    interaction,
    repositoryListEmbed(ctx.registry.listForGuild(interaction.guildId)),
  );
}

async function info(interaction, ctx) {
  const repository = target(interaction, ctx);
  const installation = ctx.registry.getInstallation(repository.installation_id);
  const usage = ctx.registry.usage(repository.id);
  return editResponse(interaction, repositoryEmbed(repository, installation, usage));
}

async function enable(interaction, ctx) {
  const repository = await enableRepository(ctx, target(interaction, ctx));
  return editResponse(
    interaction,
    notice("Repository Enabled", `**${label(repository)}** accepts requests again.`, COLOR.success),
  );
}

async function disable(interaction, ctx) {
  const repository = disableRepository(ctx, target(interaction, ctx));
  return editResponse(
    interaction,
    notice(
      "Repository Disabled",
      `**${label(repository)}** no longer accepts requests. Existing contributors keep their access.`,
      COLOR.success,
    ),
  );
}

async function configure(interaction, ctx) {
  const options = interaction.options;
  const repository = target(interaction, ctx);
  const channel = options.getChannel("review_channel");
  const role = options.getRole("role");
  const updated = await configureRepository(ctx, interaction.guild, repository, {
    channelId: channel ? channel.id : "",
    roleId: role ? role.id : "",
    permission: options.getString("permission") || "",
  });
  return editResponse(
    interaction,
    notice(
      "Repository Updated",
      `**${label(updated)}** was updated. A new permission level applies to future approvals only.`,
      COLOR.success,
    ),
  );
}

const subcommands = { add, remove, list, info, enable, disable, configure };

async function repository(interaction, ctx) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());
  await interaction.deferReply({ flags: EPHEMERAL });
  try {
    return await subcommands[interaction.options.getSubcommand()](interaction, ctx);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    if (err.kind) ctx.logger.error("repository command:", err);
    return editResponse(interaction, embed);
  }
}

module.exports = { repository };
