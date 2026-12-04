const { COLOR, EPHEMERAL, STATUS } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { nowSeconds } = require("../../utils/time");
const { reply, editResponse, followup } = require("../../utils/reply");
const { finalizeReview, sendDirectMessage } = require("../../services/review");
const { approveRequest, rejectRequest } = require("../../services/approval");
const { resolveRepository, label } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { githubFailure } = require("../../ui/problems");
const { notice, denied, alreadyHandled } = require("../../ui/embeds");
const { rejectModal } = require("../../ui/components");

function approvalMessage(repository, request, invited, role) {
  const slug = label(repository);
  let description = `Your GitHub account **${request.github_login}** already has access to **${slug}**.`;
  if (invited) {
    description =
      `An invitation to **${slug}** was sent to the GitHub account **${request.github_login}**.\n\n` +
      `Accept it from your email or at https://github.com/${slug}/invitations. The invitation expires after 7 days.`;
  }
  if (role.status === "granted" || role.status === "already") {
    description += `\n\nYou have been given the **${role.name}** role.`;
  }
  return notice("Contributor Request Approved", description, COLOR.success);
}

async function reviewAccept(interaction, ctx, id) {
  const { requests } = ctx;
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());

  const request = requests.get(id);
  if (!request || request.status !== STATUS.pending) return reply(interaction, alreadyHandled());

  let repository;
  try {
    repository = resolveRepository(ctx, interaction, request.repository_id, {
      requireOperable: true,
    });
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return reply(interaction, embed);
  }

  await interaction.deferUpdate();
  const reviewer = interaction.user;

  const result = await approveRequest(ctx, interaction.client, request, repository, reviewer.id);

  if (result.outcome === "handled") return followup(interaction, alreadyHandled());
  if (result.outcome === "github_failed") {
    return followup(
      interaction,
      githubFailure("GitHub Invitation Failed", result.error).setFooter({
        text: "The request is still pending and can be accepted again.",
      }),
    );
  }

  await finalizeReview(
    ctx,
    interaction.client,
    request,
    repository,
    "Approved",
    COLOR.success,
    reviewer.id,
    "",
  );

  if (result.role.status === "failed") {
    await followup(
      interaction,
      notice(
        "Role Not Assigned",
        `The request was approved but the contributor role could not be assigned to <@${request.discord_id}>. It will be retried automatically. Check that the bot has Manage Roles and that its role sits above the contributor role.`,
        COLOR.warn,
      ),
    );
  }

  return sendDirectMessage(
    ctx,
    interaction.client,
    request.discord_id,
    approvalMessage(repository, request, result.invited, result.role),
  );
}

async function reviewRejectButton(interaction, ctx, id) {
  if (!isAdmin(interaction, ctx.cfg.adminRole)) return reply(interaction, denied());
  const request = ctx.requests.get(id);
  if (!request || request.status !== STATUS.pending) return reply(interaction, alreadyHandled());
  try {
    resolveRepository(ctx, interaction, request.repository_id);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return reply(interaction, embed);
  }
  return interaction.showModal(rejectModal(id));
}

async function rejectSubmit(interaction, ctx, id) {
  const { cfg, requests } = ctx;
  if (!isAdmin(interaction, cfg.adminRole)) return reply(interaction, denied());

  await interaction.deferReply({ flags: EPHEMERAL });
  const reviewer = interaction.user;
  const reason = interaction.fields.getTextInputValue("reason").trim();

  const request = requests.get(id);
  if (!request) {
    return editResponse(
      interaction,
      notice("Request Not Found", "This request no longer exists.", COLOR.danger),
    );
  }

  let repository;
  try {
    repository = resolveRepository(ctx, interaction, request.repository_id);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return editResponse(interaction, embed);
  }

  if (!rejectRequest(ctx, request, reviewer.id, reason)) {
    return editResponse(interaction, alreadyHandled());
  }

  await finalizeReview(
    ctx,
    interaction.client,
    request,
    repository,
    "Rejected",
    COLOR.danger,
    reviewer.id,
    reason,
  );

  let description = `Your contributor request for **${label(repository)}** was not approved.`;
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
