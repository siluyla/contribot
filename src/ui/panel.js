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
const {
  COLOR,
  COMPONENTS_V2,
  ID,
  INVITATION_DAYS,
  PANEL_THUMBNAIL,
  PERMISSION_LABEL,
} = require("../constants");

const text = (content) => new TextDisplayBuilder().setContent(content);
const divider = () => new SeparatorBuilder().setSpacing(SeparatorSpacingSize.Small);

function requirements(cfg) {
  const lines = [
    "- A personal GitHub account, organization accounts are not accepted",
    "- One GitHub account per Discord user",
    "- A short description of what you want to contribute",
  ];
  if (cfg.cooldownSeconds > 0) {
    const hours = Math.round(cfg.cooldownSeconds / 3600);
    lines.push(`- After a rejection you can apply again in ${hours} hour${hours === 1 ? "" : "s"}`);
  }
  return lines.join("\n");
}

function benefits(cfg) {
  const level = PERMISSION_LABEL[cfg.permission] || cfg.permission;
  const lines = [
    `- **${level}** access to **${cfg.owner}/${cfg.repo}** only, no other repositories`,
    `- A repository invitation by email, valid for ${INVITATION_DAYS} days`,
  ];
  if (cfg.manageRole) lines.push(`- The **${cfg.contributorRoleName}** role on this server`);
  return lines.join("\n");
}

function panelMessage(cfg) {
  const header = new SectionBuilder()
    .addTextDisplayComponents(
      text("## Contributor Registration"),
      text(`Apply for contributor access to **${cfg.owner}/${cfg.repo}**.`),
    )
    .setThumbnailAccessory(new ThumbnailBuilder().setURL(PANEL_THUMBNAIL));

  const button = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(ID.register).setLabel("Register").setStyle(ButtonStyle.Primary),
  );

  const container = new ContainerBuilder()
    .setAccentColor(COLOR.info)
    .addSectionComponents(header)
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(
      text(
        "### How it works\n" +
          "1. Select **Register** and enter your GitHub username\n" +
          "2. Confirm the GitHub profile shown belongs to you\n" +
          "3. The maintainers review your request\n" +
          "4. You receive a direct message with the decision",
      ),
    )
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(`### Before you apply\n${requirements(cfg)}`))
    .addSeparatorComponents(divider())
    .addTextDisplayComponents(text(`### What you get\n${benefits(cfg)}`))
    .addSeparatorComponents(divider())
    .addActionRowComponents(button);

  return { components: [container], flags: COMPONENTS_V2 };
}

module.exports = { panelMessage };
