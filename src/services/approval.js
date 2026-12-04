const { STATUS } = require("../constants");
const { resolveGuild } = require("../utils/guild");

async function grantContributorRole(ctx, client, repository, discordId) {
  if (!ctx.roles.enabled || !repository.contributor_role_id) {
    return { status: "disabled", name: "" };
  }
  try {
    const guild = await resolveGuild(client, repository.guild_id);
    return await ctx.roles.grant(guild, discordId, repository.contributor_role_id);
  } catch (err) {
    ctx.logger.error("grant role:", err);
    return { status: "failed", name: "" };
  }
}

async function approveRequest(ctx, client, request, repository, reviewerId) {
  const { requests, github, installations, logger } = ctx;

  if (!requests.transition(request.id, STATUS.pending, STATUS.processing, reviewerId)) {
    return { outcome: "handled" };
  }

  let invited;
  try {
    invited = await github.addCollaborator(repository, request.github_login);
  } catch (err) {
    logger.error("add collaborator:", err);
    installations.noteFailure(repository, err);
    try {
      requests.transition(request.id, STATUS.processing, STATUS.pending);
    } catch (revertErr) {
      logger.error("revert to pending:", revertErr);
    }
    return { outcome: "github_failed", error: err };
  }

  const roleExpected = ctx.roles.enabled && Boolean(repository.contributor_role_id);
  try {
    requests.markApproved(request.id, reviewerId, roleExpected);
  } catch (err) {
    logger.error("approve:", err);
  }

  const role = await grantContributorRole(ctx, client, repository, request.discord_id);
  if (roleExpected && role.status !== "failed") {
    try {
      requests.setRolePending(request.id, false);
    } catch (err) {
      logger.error("clear role pending:", err);
    }
  }
  return { outcome: "approved", invited, role };
}

function rejectRequest(ctx, request, reviewerId, reason) {
  return ctx.requests.transition(request.id, STATUS.pending, STATUS.rejected, reviewerId, reason);
}

module.exports = { approveRequest, rejectRequest, grantContributorRole };
