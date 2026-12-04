async function resolveGuild(client, guildId) {
  return client.guilds.cache.get(guildId) || client.guilds.fetch(guildId);
}

module.exports = { resolveGuild };
