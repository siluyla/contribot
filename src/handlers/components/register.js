const { COLOR, EPHEMERAL, LOGIN_PATTERN, SUBMIT_GAP_MS } = require("../../constants");
const { normalizeLogin } = require("../../utils/text");
const { reply, editResponse } = require("../../utils/reply");
const { blockingNotice } = require("../../services/eligibility");
const { notice, profileEmbed } = require("../../ui/embeds");
const { draftRow, registerModal } = require("../../ui/components");

async function registerButton(interaction, ctx) {
  const blocked = blockingNotice(ctx, interaction.user.id);
  if (blocked) return reply(interaction, blocked);
  return interaction.showModal(registerModal());
}

async function registerSubmit(interaction, ctx) {
  const { repo, github, throttle, logger } = ctx;
  const user = interaction.user;
  const login = normalizeLogin(interaction.fields.getTextInputValue("github_username"));
  const reason = interaction.fields.getTextInputValue("reason").trim();
  const links = interaction.fields.getTextInputValue("links").trim();

  await interaction.deferReply({ flags: EPHEMERAL });

  if (!LOGIN_PATTERN.test(login)) {
    return editResponse(
      interaction,
      notice(
        "Invalid Username",
        "The GitHub username format is not valid. Use the register button to try again.",
        COLOR.danger,
      ),
    );
  }

  const blocked = blockingNotice(ctx, user.id);
  if (blocked) return editResponse(interaction, blocked);

  if (throttle(user.id, SUBMIT_GAP_MS)) {
    return editResponse(
      interaction,
      notice("Slow Down", "Please wait a few seconds before trying again.", COLOR.warn),
    );
  }

  let githubUser;
  try {
    githubUser = await github.fetchUser(login);
  } catch (err) {
    if (err.code === "not_found") {
      return editResponse(
        interaction,
        notice("Account Not Found", `No GitHub user named **${login}** exists.`, COLOR.danger),
      );
    }
    if (err.code === "not_user") {
      return editResponse(
        interaction,
        notice(
          "Unsupported Account",
          "Only personal GitHub accounts can be registered.",
          COLOR.danger,
        ),
      );
    }
    logger.error("fetch github user:", err);
    return editResponse(
      interaction,
      notice(
        "GitHub Unavailable",
        "GitHub could not be reached. Please try again shortly.",
        COLOR.danger,
      ),
    );
  }

  if (repo.githubTaken(githubUser.id, user.id)) {
    return editResponse(
      interaction,
      notice(
        "Account Already Registered",
        "This GitHub account is already linked to another Discord user.",
        COLOR.danger,
      ),
    );
  }

  const id = repo.createDraft(user.id, user.username, githubUser, reason, links);
  const embed = profileEmbed(
    githubUser,
    "Confirm Your GitHub Account",
    "Review the profile below. Confirm only if this account belongs to you.",
    COLOR.info,
  );
  return editResponse(interaction, embed, [draftRow(id)]);
}

module.exports = { registerButton, registerSubmit };
