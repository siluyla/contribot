const { resolveGuild } = require("../utils/guild");

async function revokeAccess(ctx, client, repository, login, record) {
  try {
    await ctx.github.removeCollaborator(repository, login);
  } catch (err) {
    ctx.installations.noteFailure(repository, err);
    throw err;
  }

  try {
    ctx.requests.markRemoved(repository.id, login);
  } catch (err) {
    ctx.logger.error("mark removed:", err);
  }

  if (!record || !ctx.roles.enabled) return "skipped";

  try {
    const guild = await resolveGuild(client, repository.guild_id);
    return await ctx.roles.revoke(guild, record.discord_id, repository.contributor_role_id);
  } catch (err) {
    ctx.logger.error("revoke role:", err);
    return "failed";
  }
}

module.exports = { revokeAccess };
