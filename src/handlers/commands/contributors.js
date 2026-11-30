const { isAdmin } = require("../../utils/permissions");
const { reply } = require("../../utils/reply");
const { denied, contributorsEmbed } = require("../../ui/embeds");

const LIST_LIMIT = 25;

async function contributors(interaction, ctx) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());
  const rows = ctx.repo.listApproved(LIST_LIMIT);
  const total = ctx.repo.countApproved();
  return reply(interaction, contributorsEmbed(rows, total, ctx.cfg));
}

module.exports = { contributors };
