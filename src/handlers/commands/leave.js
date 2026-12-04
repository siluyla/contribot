const { COLOR } = require("../../constants");
const { reply } = require("../../utils/reply");
const { resolveRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { notice } = require("../../ui/embeds");
const { leaveRow } = require("../../ui/components");

async function leave(interaction, ctx) {
  let records = ctx.requests.approvedForDiscordInGuild(interaction.user.id, interaction.guildId);

  const chosen = interaction.options.getString("repository");
  if (chosen) {
    let repository;
    try {
      repository = resolveRepository(ctx, interaction, chosen);
    } catch (err) {
      const embed = failureNotice(err);
      if (!embed) throw err;
      return reply(interaction, embed);
    }
    records = records.filter((record) => record.repository_id === repository.id);
  }

  if (records.length === 0) {
    return reply(
      interaction,
      notice("No Contributor Access", "You do not have contributor access to give up.", COLOR.warn),
    );
  }

  if (records.length > 1) {
    const names = records
      .map((record) => `**${record.repository_owner}/${record.repository_name}**`)
      .join(", ");
    return reply(
      interaction,
      notice(
        "Choose a Repository",
        `You have access to ${names}. Run the command again with the repository option.`,
        COLOR.warn,
      ),
    );
  }

  const record = records[0];
  const repository = ctx.registry.getRepository(record.repository_id);
  return reply(
    interaction,
    notice(
      "Leave the Project",
      `This removes **${record.github_login}** from ${label(repository)} and takes away your contributor role. You can apply again later, but approval is not guaranteed.\n\nThe rules about keeping the source code private still apply after you leave.`,
      COLOR.warn,
    ),
    [leaveRow(record.id)],
  );
}

module.exports = { leave };
