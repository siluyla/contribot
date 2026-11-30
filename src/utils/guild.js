async function resolveGuild(interaction) {
  if (interaction.guild) return interaction.guild;
  return interaction.client.guilds.fetch(interaction.guildId);
}

module.exports = { resolveGuild };
