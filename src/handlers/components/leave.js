const { COLOR, STATUS } = require("../../constants");
const { editResponse, updateMessage } = require("../../utils/reply");
const { revokeAccess } = require("../../services/access");
const { resolveRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { notice } = require("../../ui/embeds");

async function leaveCancel(interaction) {
  return updateMessage(
    interaction,
    notice("Leave Cancelled", "Your access was not changed.", COLOR.info),
  );
}

async function leaveConfirm(interaction, ctx, id) {
  const { requests, logger } = ctx;
  const record = requests.get(id);

  if (!record || record.discord_id !== interaction.user.id || record.status !== STATUS.approved) {
    return updateMessage(
      interaction,
      notice("Nothing to Remove", "You no longer have contributor access.", COLOR.warn),
    );
  }

  let repository;
  try {
    repository = resolveRepository(ctx, interaction, record.repository_id);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return updateMessage(interaction, embed);
  }

  await interaction.deferUpdate();

  let result;
  try {
    result = await revokeAccess(ctx, interaction.client, repository, record.github_login, record);
  } catch (err) {
    logger.error("leave remove collaborator:", err);
    return editResponse(
      interaction,
      notice(
        "Removal Failed",
        "Your access could not be removed right now. Please try again later or contact a maintainer.",
        COLOR.danger,
      ),
    );
  }

  try {
    const channel = await interaction.client.channels.fetch(repository.review_channel_id);
    await channel.send({
      embeds: [
        notice(
          "Contributor Left",
          `<@${record.discord_id}> removed their own access for **${record.github_login}** in **${label(repository)}**.`,
          COLOR.warn,
        ),
      ],
    });
  } catch (err) {
    logger.error("leave notice:", err);
  }

  let description = `**${record.github_login}** no longer has access to ${label(repository)}.`;
  if (result === "revoked") description += " Your contributor role was removed.";
  if (result === "failed") {
    description += " The contributor role could not be removed, please ask a maintainer.";
  }
  return editResponse(interaction, notice("Access Removed", description, COLOR.success));
}

module.exports = { leaveCancel, leaveConfirm };
