const { COLOR } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { reply } = require("../../utils/reply");
const { selectRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { notice, denied } = require("../../ui/embeds");
const { panelMessage } = require("../../ui/panel");

async function panel(interaction, ctx) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());

  let repository;
  try {
    repository = selectRepository(ctx, interaction, interaction.options.getString("repository"), {
      requireOperable: true,
    });
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return reply(interaction, embed);
  }

  const channel = interaction.options.getChannel("channel") || interaction.channel;
  const roleName = await ctx.roles.nameOf(interaction.guild, repository.contributor_role_id);
  try {
    await channel.send(panelMessage(ctx.cfg, repository, roleName));
  } catch (err) {
    ctx.logger.error("post panel:", err);
    return reply(
      interaction,
      notice(
        "Panel Not Posted",
        "The panel could not be posted. Check that the bot can view and send messages in that channel.",
        COLOR.danger,
      ),
    );
  }
  return reply(
    interaction,
    notice(
      "Panel Posted",
      `The registration panel for **${label(repository)}** was posted in <#${channel.id}>.`,
      COLOR.success,
    ),
  );
}

module.exports = { panel };
