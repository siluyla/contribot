const { COLOR } = require("../../constants");
const { reply } = require("../../utils/reply");
const { notice } = require("../../ui/embeds");
const { leaveRow } = require("../../ui/components");

async function leave(interaction, ctx) {
  const record = ctx.repo.approvedForDiscord(interaction.user.id);
  if (!record) {
    return reply(
      interaction,
      notice("No Contributor Access", "You do not have contributor access to give up.", COLOR.warn),
    );
  }
  return reply(
    interaction,
    notice(
      "Leave the Project",
      `This removes **${record.github_login}** from ${ctx.cfg.owner}/${ctx.cfg.repo} and takes away your contributor role. You can apply again later, but approval is not guaranteed.\n\nThe rules about keeping the source code private still apply after you leave.`,
      COLOR.warn,
    ),
    [leaveRow(record.id)],
  );
}

module.exports = { leave };
