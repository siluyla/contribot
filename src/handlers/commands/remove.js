const { COLOR, EPHEMERAL, LOGIN_PATTERN } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { normalizeLogin } = require("../../utils/text");
const { resolveGuild } = require("../../utils/guild");
const { reply, editResponse } = require("../../utils/reply");
const { notice, denied } = require("../../ui/embeds");

async function remove(interaction, ctx) {
  const { cfg, repo, github, roles, logger } = ctx;
  if (!isAdmin(interaction, cfg.adminRole)) return reply(interaction, denied());

  const login = normalizeLogin(interaction.options.getString("github_username", true));
  if (!LOGIN_PATTERN.test(login)) {
    return reply(
      interaction,
      notice("Invalid Username", "Enter a valid GitHub username.", COLOR.danger),
    );
  }

  await interaction.deferReply({ flags: EPHEMERAL });

  let record;
  try {
    record = repo.approvedByLogin(login);
  } catch (err) {
    logger.error("lookup contributor:", err);
  }

  try {
    await github.removeCollaborator(login);
  } catch (err) {
    logger.error("remove collaborator:", err);
    return editResponse(
      interaction,
      notice(
        "Removal Failed",
        "GitHub rejected the request. Check the bot token permissions and the username.",
        COLOR.danger,
      ),
    );
  }

  try {
    repo.markRemoved(login);
  } catch (err) {
    logger.error("mark removed:", err);
  }

  let roleNote = "";
  if (record && roles.enabled) {
    try {
      const guild = await resolveGuild(interaction);
      const result = await roles.revoke(guild, record.discord_id);
      if (result === "revoked")
        roleNote = `\n\nThe contributor role was removed from <@${record.discord_id}>.`;
    } catch (err) {
      logger.error("revoke role:", err);
      roleNote =
        "\n\nThe contributor role could not be removed. Check the bot role position and permissions.";
    }
  }

  return editResponse(
    interaction,
    notice(
      "Contributor Removed",
      `**${login}** no longer has access to ${cfg.owner}/${cfg.repo}.${roleNote}`,
      COLOR.success,
    ),
  );
}

module.exports = { remove };
