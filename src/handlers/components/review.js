const { COLOR, EPHEMERAL, STATUS } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { nowSeconds } = require("../../utils/time");
const { resolveGuild } = require("../../utils/guild");
const { reply, editResponse, followup } = require("../../utils/reply");
const { finalizeReview, sendDirectMessage } = require("../../services/review");
const { notice, denied, alreadyHandled } = require("../../ui/embeds");
const { rejectModal } = require("../../ui/components");

async function grantRole(interaction, ctx, request) {
  if (!ctx.roles.enabled) return { status: "disabled", name: "" };
  try {
    const guild = await resolveGuild(interaction);
    return await ctx.roles.grant(guild, request.discord_id);
  } catch (err) {
    ctx.logger.error("grant role:", err);
    return { status: "failed", name: "" };
  }
}

function approvalMessage(cfg, request, invited, role) {
  const repository = `${cfg.owner}/${cfg.repo}`;
  let description = `Your GitHub account **${request.github_login}** already has access to **${repository}**.`;
  if (invited) {
    description =
      `An invitation to **${repository}** was sent to the GitHub account **${request.github_login}**.\n\n` +
      `Accept it from your email or at https://github.com/${repository}/invitations. The invitation expires after 7 days.`;
  }
  if (role.status === "granted" || role.status === "already") {
    description += `\n\nYou have been given the **${role.name}** role.`;
  }
  return notice("Contributor Request Approved", description, COLOR.success);
}

async function reviewAccept(interaction, ctx, id) {
  const { cfg, repo, github, logger } = ctx;
  if (!isAdmin(interaction, cfg.adminRole)) return reply(interaction, denied());

  const request = repo.get(id);
  if (!request || request.status !== STATUS.pending) return reply(interaction, alreadyHandled());

  await interaction.deferUpdate();
  const reviewer = interaction.user;

  if (!repo.transition(id, STATUS.pending, STATUS.processing, reviewer.id)) {
    return followup(interaction, alreadyHandled());
  }

  let invited;
  try {
    invited = await github.addCollaborator(request.github_login);
  } catch (err) {
    logger.error("add collaborator:", err);
    try {
      repo.transition(id, STATUS.processing, STATUS.pending);
    } catch (revertErr) {
      logger.error("revert to pending:", revertErr);
    }
    return followup(
      interaction,
      notice(
        "GitHub Invitation Failed",
        "GitHub rejected the invitation. The request is still pending. Check the bot token permissions and try again.",
        COLOR.danger,
      ),
    );
  }

  try {
    repo.transition(id, STATUS.processing, STATUS.approved, reviewer.id);
  } catch (err) {
    logger.error("approve:", err);
  }

  const role = await grantRole(interaction, ctx, request);
  await finalizeReview(
    ctx,
    interaction.client,
    request,
    "Approved",
    COLOR.success,
    reviewer.id,
    "",
  );

  if (role.status === "failed") {
    await followup(
      interaction,
      notice(
        "Role Not Assigned",
        `The request was approved but the contributor role could not be assigned to <@${request.discord_id}>. Check that the bot has Manage Roles and that its role sits above the contributor role.`,
        COLOR.warn,
      ),
    );
  }

  return sendDirectMessage(
    ctx,
    interaction.client,
    request.discord_id,
    approvalMessage(cfg, request, invited, role),
  );
}

async function reviewRejectButton(interaction, ctx, id) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());
  const request = ctx.repo.get(id);
  if (!request || request.status !== STATUS.pending) return reply(interaction, alreadyHandled());
  return interaction.showModal(rejectModal(id));
}

async function rejectSubmit(interaction, ctx, id) {
  const { cfg, repo } = ctx;
  if (!isAdmin(interaction, cfg.adminRole)) return reply(interaction, denied());

  await interaction.deferReply({ flags: EPHEMERAL });
  const reviewer = interaction.user;
  const reason = interaction.fields.getTextInputValue("reason").trim();

  const request = repo.get(id);
  if (!request) {
    return editResponse(
      interaction,
      notice("Request Not Found", "This request no longer exists.", COLOR.danger),
    );
  }
  if (!repo.transition(id, STATUS.pending, STATUS.rejected, reviewer.id, reason)) {
    return editResponse(interaction, alreadyHandled());
  }

  await finalizeReview(
    ctx,
    interaction.client,
    request,
    "Rejected",
    COLOR.danger,
    reviewer.id,
    reason,
  );

  let description = "Your contributor request was not approved.";
  if (reason) description += `\n\n**Reason:** ${reason}`;
  if (cfg.cooldownSeconds > 0) {
    description += `\n\nYou can submit a new request <t:${nowSeconds() + cfg.cooldownSeconds}:R>.`;
  }
  await sendDirectMessage(
    ctx,
    interaction.client,
    request.discord_id,
    notice("Contributor Request Rejected", description, COLOR.danger),
  );

  return editResponse(
    interaction,
    notice(
      "Request Rejected",
      `Request #${id} was rejected and the applicant was notified.`,
      COLOR.success,
    ),
  );
}

module.exports = { reviewAccept, reviewRejectButton, rejectSubmit };
