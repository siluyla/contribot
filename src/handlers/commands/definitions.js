const {
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");
const { VALID_PERMISSIONS } = require("../../constants");

const permissionChoices = VALID_PERMISSIONS.map((value) => ({ name: value, value }));
const reviewChannelTypes = [ChannelType.GuildText, ChannelType.GuildAnnouncement];

const withRepository = (builder, description = "Repository", required = false) =>
  builder.addStringOption((option) =>
    option
      .setName("repository")
      .setDescription(description)
      .setAutocomplete(true)
      .setRequired(required),
  );

const repositorySubcommand = (name, description) => (sub) =>
  withRepository(sub.setName(name).setDescription(description), "Repository", true);

function commandDefinitions() {
  return [
    withRepository(
      new SlashCommandBuilder()
        .setName("contribution")
        .setDescription("Apply for contributor access to a private repository")
        .setContexts(InteractionContextType.Guild),
    ),
    withRepository(
      new SlashCommandBuilder()
        .setName("panel")
        .setDescription("Post the contributor registration panel")
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setContexts(InteractionContextType.Guild)
        .addChannelOption((option) =>
          option
            .setName("channel")
            .setDescription("Channel to post the panel in")
            .addChannelTypes(...reviewChannelTypes),
        ),
    ),
    withRepository(
      new SlashCommandBuilder()
        .setName("remove")
        .setDescription("Remove a contributor from a private repository")
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setContexts(InteractionContextType.Guild)
        .addStringOption((option) =>
          option
            .setName("github_username")
            .setDescription("GitHub username to remove")
            .setRequired(true),
        ),
    ),
    withRepository(
      new SlashCommandBuilder()
        .setName("leave")
        .setDescription("Give up your contributor access to a private repository")
        .setContexts(InteractionContextType.Guild),
    ),
    withRepository(
      new SlashCommandBuilder()
        .setName("contributors")
        .setDescription("List approved contributors")
        .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
        .setContexts(InteractionContextType.Guild),
    ),
    new SlashCommandBuilder()
      .setName("repository")
      .setDescription("Manage the repositories Contribot controls")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .setContexts(InteractionContextType.Guild)
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Start managing a repository from a GitHub App installation")
          .addStringOption((option) =>
            option
              .setName("repository")
              .setDescription("owner/name, or just the name for the installation account")
              .setRequired(true),
          )
          .addChannelOption((option) =>
            option
              .setName("review_channel")
              .setDescription("Channel where requests are reviewed")
              .addChannelTypes(...reviewChannelTypes)
              .setRequired(true),
          )
          .addStringOption((option) =>
            option
              .setName("installation")
              .setDescription("GitHub App installation, optional with a single installation")
              .setAutocomplete(true),
          )
          .addRoleOption((option) =>
            option
              .setName("role")
              .setDescription("Existing contributor role, created when omitted"),
          )
          .addStringOption((option) =>
            option
              .setName("permission")
              .setDescription("Access granted on approval")
              .addChoices(...permissionChoices),
          )
          .addBooleanOption((option) =>
            option
              .setName("adopt_legacy")
              .setDescription("Link requests from before the multi-repository upgrade"),
          ),
      )
      .addSubcommand(repositorySubcommand("remove", "Stop managing a repository"))
      .addSubcommand((sub) =>
        sub.setName("list").setDescription("List repositories in this server"),
      )
      .addSubcommand(repositorySubcommand("info", "Show a repository's configuration"))
      .addSubcommand(repositorySubcommand("enable", "Accept requests for a repository again"))
      .addSubcommand(repositorySubcommand("disable", "Stop accepting requests for a repository"))
      .addSubcommand((sub) =>
        withRepository(
          sub.setName("configure").setDescription("Change a repository's settings"),
          "Repository",
          true,
        )
          .addChannelOption((option) =>
            option
              .setName("review_channel")
              .setDescription("New review channel")
              .addChannelTypes(...reviewChannelTypes),
          )
          .addRoleOption((option) => option.setName("role").setDescription("New contributor role"))
          .addStringOption((option) =>
            option
              .setName("permission")
              .setDescription("Access granted on future approvals")
              .addChoices(...permissionChoices),
          ),
      ),
    new SlashCommandBuilder()
      .setName("installation")
      .setDescription("Manage GitHub App installations")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .setContexts(InteractionContextType.Guild)
      .addSubcommand((sub) =>
        sub
          .setName("add")
          .setDescription("Register an installation of the GitHub App")
          .addIntegerOption((option) =>
            option
              .setName("installation_id")
              .setDescription("Numeric installation ID from the GitHub installation URL")
              .setMinValue(1)
              .setRequired(true),
          ),
      )
      .addSubcommand((sub) => sub.setName("list").setDescription("List registered installations"))
      .addSubcommand((sub) =>
        sub
          .setName("refresh")
          .setDescription("Re-check installations and their repositories with GitHub")
          .addIntegerOption((option) =>
            option
              .setName("installation_id")
              .setDescription("Only this installation")
              .setMinValue(1),
          ),
      )
      .addSubcommand((sub) =>
        sub
          .setName("remove")
          .setDescription("Forget an installation that has no repositories")
          .addIntegerOption((option) =>
            option
              .setName("installation_id")
              .setDescription("Installation to forget")
              .setMinValue(1)
              .setRequired(true),
          ),
      ),
  ].map((command) => command.toJSON());
}

module.exports = { commandDefinitions };
