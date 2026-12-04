const { Client, Events, GatewayIntentBits } = require("discord.js");
const { DRAFT_PURGE_INTERVAL_MS } = require("./constants");
const { commandDefinitions } = require("./handlers/commands");
const { createRouter } = require("./router");

function createBot(ctx) {
  const { cfg, requests, db, logger } = ctx;
  const client = new Client({ intents: [GatewayIntentBits.Guilds] });

  client.on(Events.InteractionCreate, createRouter(ctx));

  client.once(Events.ClientReady, async (ready) => {
    try {
      await ready.application.commands.set(commandDefinitions(), cfg.guildId || undefined);
      logger.info("bot is running");
      ctx.sync.start(ready);
    } catch (err) {
      logger.error("register commands:", err);
      process.exit(1);
    }
  });

  const purge = setInterval(() => {
    try {
      requests.purgeDrafts();
    } catch (err) {
      logger.error("purge drafts:", err);
    }
  }, DRAFT_PURGE_INTERVAL_MS);
  purge.unref();

  async function shutdown() {
    logger.info("shutting down");
    clearInterval(purge);
    ctx.sync.stop();
    await client.destroy();
    db.close();
    process.exit(0);
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
  process.on("unhandledRejection", (err) => logger.error("unhandled rejection:", err));

  return { client, start: () => client.login(cfg.discordToken) };
}

module.exports = { createBot };
