const { COLOR, EPHEMERAL, LOGIN_PATTERN, SUBMIT_GAP_MS } = require("../../constants");
const { AppError } = require("../../utils/errors");
const { normalizeLogin } = require("../../utils/text");
const { reply, editResponse } = require("../../utils/reply");
const { blockingNotice } = require("../../services/eligibility");
const { resolveRepository, selectRepository } = require("../../services/scope");
const { failureNotice } = require("../failure");
const { notice, profileEmbed } = require("../../ui/embeds");
const { draftRow, registerModal } = require("../../ui/components");

function panelRepository(ctx, interaction, id) {
  if (id) return resolveRepository(ctx, interaction, id, { requireOperable: true });
  try {
    return selectRepository(ctx, interaction, null, { requireOperable: true });
  } catch (err) {
    if (err instanceof AppError && err.code === "ambiguous") throw new AppError("outdated_panel");
    throw err;
  }
}

async function registerButton(interaction, ctx, id) {
  let repository;
  try {
    repository = panelRepository(ctx, interaction, id);
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return reply(interaction, embed);
  }
  const blocked = blockingNotice(ctx, interaction.user.id, repository);
  if (blocked) return reply(interaction, blocked);
  return interaction.showModal(registerModal(repository.id));
}

async function registerSubmit(interaction, ctx, id) {
  const { requests, github, throttle, logger } = ctx;
  const user = interaction.user;
  const login = normalizeLogin(interaction.fields.getTextInputValue("github_username"));
  const reason = interaction.fields.getTextInputValue("reason").trim();
  const links = interaction.fields.getTextInputValue("links").trim();

  await interaction.deferReply({ flags: EPHEMERAL });

  let repository;
  try {
    repository = resolveRepository(ctx, interaction, id, { requireOperable: true });
  } catch (err) {
    const embed = failureNotice(err);
    if (!embed) throw err;
    return editResponse(interaction, embed);
  }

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

  const blocked = blockingNotice(ctx, user.id, repository);
  if (blocked) return editResponse(interaction, blocked);

  if (throttle(user.id, SUBMIT_GAP_MS)) {
    return editResponse(
      interaction,
      notice("Slow Down", "Please wait a few seconds before trying again.", COLOR.warn),
    );
  }

  let githubUser;
  try {
    githubUser = await github.fetchUser(repository.installation_id, login);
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
    ctx.installations.noteFailure(repository, err);
    return editResponse(
      interaction,
      notice(
        "GitHub Unavailable",
        "GitHub could not be reached. Please try again shortly.",
        COLOR.danger,
      ),
    );
  }

  if (requests.githubTaken(githubUser.id, user.id)) {
    return editResponse(
      interaction,
      notice(
        "Account Already Registered",
        "This GitHub account is already linked to another Discord user.",
        COLOR.danger,
      ),
    );
  }

  const draftId = requests.createDraft(
    repository.id,
    user.id,
    user.username,
    githubUser,
    reason,
    links,
  );
  const embed = profileEmbed(
    githubUser,
    "Confirm Your GitHub Account",
    `Review the profile below. Confirm only if this account belongs to you. You are applying for **${repository.owner}/${repository.name}**.`,
    COLOR.info,
  );
  return editResponse(interaction, embed, [draftRow(draftId)]);
}

module.exports = { registerButton, registerSubmit };
