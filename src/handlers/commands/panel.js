const { COLOR } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { reply } = require("../../utils/reply");
const { notice, denied, panelEmbed } = require("../../ui/embeds");
const { registerRow } = require("../../ui/components");

async function panel(interaction, ctx) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());
  const channel = interaction.options.getChannel("channel") || interaction.channel;
  try {
    await channel.send({ embeds: [panelEmbed()], components: [registerRow()] });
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
    notice("Panel Posted", `The registration panel was posted in <#${channel.id}>.`, COLOR.success),
  );
}

module.exports = { panel };
