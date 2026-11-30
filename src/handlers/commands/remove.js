const { COLOR, EPHEMERAL, LOGIN_PATTERN } = require("../../constants");
const { isAdmin } = require("../../utils/permissions");
const { normalizeLogin } = require("../../utils/text");
const { reply, editResponse } = require("../../utils/reply");
const { revokeAccess } = require("../../services/access");
const { notice, denied } = require("../../ui/embeds");

function roleNote(result, record) {
  if (result === "revoked") {
    return `\n\nThe contributor role was removed from <@${record.discord_id}>.`;
  }
  if (result === "failed") {
    return "\n\nThe contributor role could not be removed. Check the bot role position and permissions.";
  }
  return "";
}

async function remove(interaction, ctx) {
  const { cfg, repo, logger } = ctx;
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

  let result;
  try {
    result = await revokeAccess(ctx, interaction, login, record);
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

  return editResponse(
    interaction,
    notice(
      "Contributor Removed",
      `**${login}** no longer has access to ${cfg.owner}/${cfg.repo}.${roleNote(result, record)}`,
      COLOR.success,
    ),
  );
}

module.exports = { remove };
