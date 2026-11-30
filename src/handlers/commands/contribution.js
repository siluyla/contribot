const { reply, replyV2 } = require("../../utils/reply");
const { blockingNotice } = require("../../services/eligibility");
const { panelMessage } = require("../../ui/panel");

async function contribution(interaction, ctx) {
  const blocked = blockingNotice(ctx, interaction.user.id);
  if (blocked) return reply(interaction, blocked);
  return replyV2(interaction, panelMessage(ctx.cfg));
}

module.exports = { contribution };
