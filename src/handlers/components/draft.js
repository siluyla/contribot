const { COLOR, STATUS, DRAFT_TTL_SECONDS } = require("../../constants");
const { isConstraintError } = require("../../utils/errors");
const { nowSeconds } = require("../../utils/time");
const { editResponse, updateMessage } = require("../../utils/reply");
const { notice, reviewEmbed } = require("../../ui/embeds");
const { reviewButtons } = require("../../ui/components");

async function draftCancel(interaction, ctx, id) {
  ctx.repo.deleteDraft(id, interaction.user.id);
  return updateMessage(
    interaction,
    notice("Registration Cancelled", "No request was submitted.", COLOR.warn),
  );
}

async function draftConfirm(interaction, ctx, id) {
  const { cfg, repo, github, logger } = ctx;
  const user = interaction.user;
  const request = repo.get(id);

  if (
    !request ||
    request.discord_id !== user.id ||
    request.status !== STATUS.draft ||
    nowSeconds() - request.created_at > DRAFT_TTL_SECONDS
  ) {
    return updateMessage(
      interaction,
      notice(
        "Confirmation Expired",
        "This confirmation is no longer valid. Select Register to start again.",
        COLOR.danger,
      ),
    );
  }

  await interaction.deferUpdate();

  let githubUser;
  try {
    githubUser = await github.fetchUser(request.github_login);
    if (githubUser.id !== request.github_id) throw new Error("github account id changed");
  } catch (err) {
    logger.error("reverify github user:", err);
    return editResponse(
      interaction,
      notice(
        "Verification Failed",
        "The GitHub account could not be verified. Select Register to start again.",
        COLOR.danger,
      ),
    );
  }

  let moved;
  try {
    moved = repo.transition(id, STATUS.draft, STATUS.pending);
  } catch (err) {
    if (isConstraintError(err)) {
      return editResponse(
        interaction,
        notice(
          "Request Not Allowed",
          "You or this GitHub account already has an active request or contributor access.",
          COLOR.danger,
        ),
      );
    }
    throw err;
  }

  if (!moved) {
    return editResponse(
      interaction,
      notice("Confirmation Expired", "This request was already handled.", COLOR.warn),
    );
  }

  let message;
  try {
    const channel = await interaction.client.channels.fetch(cfg.reviewChannel);
    message = await channel.send({
      embeds: [reviewEmbed(request, githubUser)],
      components: reviewButtons(id),
    });
  } catch (err) {
    logger.error("send review message:", err);
    try {
      repo.transition(id, STATUS.pending, STATUS.draft);
    } catch (revertErr) {
      logger.error("revert to draft:", revertErr);
    }
    return editResponse(
      interaction,
      notice(
        "Submission Failed",
        "The request could not be delivered to the reviewers. Please try again later.",
        COLOR.danger,
      ),
    );
  }

  try {
    repo.setReviewMessage(id, message.id);
  } catch (err) {
    logger.error("store review message:", err);
  }

  return editResponse(
    interaction,
    notice(
      "Request Submitted",
      "Your request was sent to the maintainers. You will receive a direct message when it has been reviewed.",
      COLOR.success,
    ),
  );
}

module.exports = { draftCancel, draftConfirm };
