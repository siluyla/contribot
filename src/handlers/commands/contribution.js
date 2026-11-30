const { reply } = require("../../utils/reply");
const { blockingNotice } = require("../../services/eligibility");
const { panelEmbed } = require("../../ui/embeds");
const { registerRow } = require("../../ui/components");

async function contribution(interaction, ctx) {
  const blocked = blockingNotice(ctx, interaction.user.id);
  if (blocked) return reply(interaction, blocked);
  return reply(interaction, panelEmbed(), [registerRow()]);
}

module.exports = { contribution };
