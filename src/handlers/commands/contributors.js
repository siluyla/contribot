const { isAdmin } = require("../../utils/permissions");
const { reply } = require("../../utils/reply");
const { resolveRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { denied, contributorsEmbed } = require("../../ui/embeds");

const LIST_LIMIT = 25;

async function contributors(interaction, ctx) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());

  const chosen = interaction.options.getString("repository");
  if (!chosen) {
    const rows = ctx.requests.listApprovedForGuild(interaction.guildId, LIST_LIMIT);
    const total = ctx.requests.countApprovedForGuild(interaction.guildId);
    return reply(interaction, contributorsEmbed(rows, total, "this server"));
  }

  let repository;
  try {
    repository = resolveRepository(ctx, interaction, chosen);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return reply(interaction, embed);
  }
  const rows = ctx.requests.listApproved(repository.id, LIST_LIMIT);
  const total = ctx.requests.countApproved(repository.id);
  return reply(interaction, contributorsEmbed(rows, total, label(repository)));
}

module.exports = { contributors };
