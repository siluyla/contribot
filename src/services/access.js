const { resolveGuild } = require("../utils/guild");

async function revokeAccess(ctx, interaction, login, record) {
  await ctx.github.removeCollaborator(login);

  try {
    ctx.repo.markRemoved(login);
  } catch (err) {
    ctx.logger.error("mark removed:", err);
  }

  if (!record || !ctx.roles.enabled) return "skipped";

  try {
    const guild = await resolveGuild(interaction);
    return await ctx.roles.revoke(guild, record.discord_id);
  } catch (err) {
    ctx.logger.error("revoke role:", err);
    return "failed";
  }
}

module.exports = { revokeAccess };
