const { reply, replyV2 } = require("../../utils/reply");
const { blockingNotice } = require("../../services/eligibility");
const { selectRepository } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { panelMessage } = require("../../ui/panel");

async function contribution(interaction, ctx) {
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
  const blocked = blockingNotice(ctx, interaction.user.id, repository);
  if (blocked) return reply(interaction, blocked);
  const roleName = await ctx.roles.nameOf(interaction.guild, repository.contributor_role_id);
  return replyV2(interaction, panelMessage(ctx.cfg, repository, roleName));
}

module.exports = { contribution };
