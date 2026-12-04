const { COLOR, EPHEMERAL } = require("../../constants");
const { isOperator } = require("../../utils/permissions");
const { AppError } = require("../../utils/errors");
const { reply, editResponse } = require("../../utils/reply");
const { failureNotice } = require("../failure");
const { notice, denied, installationListEmbed } = require("../../ui/embeds");

const installationId = (interaction, required) => {
  const value = interaction.options.getInteger("installation_id", required);
  return value === null ? null : value;
};

async function add(interaction, ctx) {
  const { installation, info } = await ctx.installations.register(
    installationId(interaction, true),
  );
  return editResponse(
    interaction,
    notice(
      "Installation Registered",
      `Installation ${installation.installation_id} for **${installation.account_login}** (${installation.account_type}) is ready. Administration permission: **${info.administration}**.\n\nAdd repositories with \`/repository add\`.`,
      COLOR.success,
    ),
  );
}

async function list(interaction, ctx) {
  const embed = installationListEmbed(ctx.registry.listInstallations());
  if (ctx.cfg.githubAppSlug) {
    embed.setFooter({
      text: `Install the app: https://github.com/apps/${ctx.cfg.githubAppSlug}/installations/new`,
    });
  }
  return editResponse(interaction, embed);
}

async function refresh(interaction, ctx) {
  const wanted = installationId(interaction, false);
  const rows = wanted
    ? [ctx.registry.getInstallation(wanted)].filter(Boolean)
    : ctx.registry.listInstallations();
  if (wanted && rows.length === 0) throw new AppError("installation_not_found");

  const lines = [];
  for (const row of rows) {
    try {
      const result = await ctx.installations.reconcile(row.installation_id);
      const state = result.installation.status;
      let line = `**${result.installation.account_login}** - ${state}`;
      if (state === "active") {
        line += ` - ${result.total} repositories visible, ${result.inaccessible} unreachable, ${result.renamed} renamed`;
        if (result.info && result.info.administration !== "write") {
          line += " - Administration write access is missing";
        }
      }
      lines.push(line);
    } catch (err) {
      ctx.logger.error(`refresh installation ${row.installation_id}:`, err);
      lines.push(`**${row.account_login}** - GitHub could not be reached`);
    }
  }
  const description = lines.length > 0 ? lines.join("\n") : "No installations are registered yet.";
  return editResponse(interaction, notice("Installations Refreshed", description, COLOR.info));
}

async function remove(interaction, ctx) {
  const id = installationId(interaction, true);
  const installation = ctx.registry.getInstallation(id);
  if (!installation) throw new AppError("installation_not_found");
  if (ctx.registry.listForInstallation(id).length > 0) throw new AppError("installation_in_use");
  ctx.registry.deleteInstallation(id);
  ctx.github.forgetInstallation(id);
  return editResponse(
    interaction,
    notice(
      "Installation Removed",
      `**${installation.account_login}** is no longer used by Contribot. The GitHub App stays installed until you uninstall it on GitHub.`,
      COLOR.success,
    ),
  );
}

const subcommands = { add, list, refresh, remove };

async function installation(interaction, ctx) {
  if (!isOperator(interaction, ctx.cfg)) return reply(interaction, denied());
  await interaction.deferReply({ flags: EPHEMERAL });
  try {
    return await subcommands[interaction.options.getSubcommand()](interaction, ctx);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    if (err.kind) ctx.logger.error("installation command:", err);
    return editResponse(interaction, embed);
  }
}

module.exports = { installation };
