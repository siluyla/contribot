const {
  ChannelType,
  InteractionContextType,
  PermissionFlagsBits,
  SlashCommandBuilder,
} = require("discord.js");

function commandDefinitions() {
  return [
    new SlashCommandBuilder()
      .setName("contribution")
      .setDescription("Apply for contributor access to the private repository")
      .setContexts(InteractionContextType.Guild),
    new SlashCommandBuilder()
      .setName("panel")
      .setDescription("Post the contributor registration panel")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .setContexts(InteractionContextType.Guild)
      .addChannelOption((option) =>
        option
          .setName("channel")
          .setDescription("Channel to post the panel in")
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement),
      ),
    new SlashCommandBuilder()
      .setName("remove")
      .setDescription("Remove a contributor from the private repository")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .setContexts(InteractionContextType.Guild)
      .addStringOption((option) =>
        option
          .setName("github_username")
          .setDescription("GitHub username to remove")
          .setRequired(true),
      ),
    new SlashCommandBuilder()
      .setName("leave")
      .setDescription("Give up your contributor access to the private repository")
      .setContexts(InteractionContextType.Guild),
    new SlashCommandBuilder()
      .setName("contributors")
      .setDescription("List approved contributors")
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
      .setContexts(InteractionContextType.Guild),
  ].map((command) => command.toJSON());
}

module.exports = { commandDefinitions };
