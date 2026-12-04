const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SectionBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
  ThumbnailBuilder,
} = require("discord.js");
const { COLOR, COMPONENTS_V2, ID, INVITATION_DAYS, PANEL_THUMBNAIL } = require("../constants");

const text = (content) => new TextDisplayBuilder().setContent(content);
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

const why = (repository) =>
  "## Why is the source code private?\n" +
  `The source code of **${repository.name}** is private. It is not open source and it is not meant to be seen, ` +
  "copied or reused outside of the team. Access is given only to people the maintainers trust, " +
  "so every request is reviewed by hand. Approval is not guaranteed and can take some time.";

const RULES =
  "## Rules for contributors\n" +
  "- **Do not leak the source code.** No sharing, reposting, publishing or sending it to anyone, " +
  "and no uploading it or your forks to public places\n" +
  "- **Keep secrets private.** Never commit tokens, keys or private configuration, and never ask others for them\n" +
  "- **Do not reuse the code** in your own projects without permission from the maintainers\n" +
  "- **Do not share your access** with anyone\n" +
  "- **Work through pull requests** and follow the maintainers' instructions\n\n" +
  "You can leave at any time with `/leave`. These rules still apply after you leave.";

const CONSEQUENCES =
  "## If the rules are broken\n" +
  "Your access is removed immediately and you may be banned from the server. " +
  "Reapplying is not guaranteed.\n\n" +
  "By pressing **Register** you confirm that you have read and agree to these rules.";

function beforeApplying(cfg, roleName) {
  const rejected =
    cfg.cooldownSeconds > 0
      ? "Empty or copied requests may be rejected, and you can apply again after a cooldown."
      : "Empty or copied requests may be rejected.";
  const invitation = `a GitHub invitation by email that expires after ${INVITATION_DAYS} days`;
  const approved = roleName
    ? `${invitation}, the **${roleName}** role here, and a direct message from the bot`
    : `${invitation} and a direct message from the bot`;
  return (
    "## Before you apply\n" +
    "You need a personal GitHub account, and each Discord user can register only one. " +
    "Be honest about what you want to contribute and include links to your previous work if you have any. " +
    `${rejected} Once approved, you get ${approved}, so keep your direct messages open.`
  );
}

function panelMessage(cfg, repository, roleName = "") {
  const header = new SectionBuilder()
    .addTextDisplayComponents(
      text("## Contributor Registration"),
      text(
        `Apply for contributor access to **${repository.owner}/${repository.name}**. This does not give access to any other repository.`,
      ),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(PANEL_THUMBNAIL));

  const button = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ID.register}:${repository.id}`)
      .setLabel("Register")
      .setStyle(ButtonStyle.Primary),
  );

  const container = new ContainerBuilder()
    .setAccentColor(COLOR.info)
    .addSectionComponents(header)
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(why(repository)))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(beforeApplying(cfg, roleName)))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(RULES))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(CONSEQUENCES))
    .addSeparatorComponents(divider())
    .addActionRowComponents(button);

  return { components: [container], flags: COMPONENTS_V2 };
}

module.exports = { panelMessage };
