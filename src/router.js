const { commandHandlers } = require("./handlers/commands");
const { buttonHandlers, modalHandlers } = require("./handlers/components");
const { autocomplete } = require("./handlers/autocomplete");
const { splitId } = require("./utils/text");
const { reply, followup } = require("./utils/reply");
const { internalError, wrongServer } = require("./ui/embeds");

function createRouter(ctx) {
  async function dispatch(interaction) {
    if (interaction.isAutocomplete()) {
      await autocomplete(interaction, ctx);
      return;
    }
    if (interaction.isChatInputCommand()) {
      const handler = commandHandlers[interaction.commandName];
      if (handler) await handler(interaction, ctx);
      return;
    }
    if (interaction.isButton()) {
      const [action, id] = splitId(interaction.customId);
      const handler = buttonHandlers[action];
      if (handler) await handler(interaction, ctx, id);
      return;
    }
    if (interaction.isModalSubmit()) {
      const [action, id] = splitId(interaction.customId);
      const handler = modalHandlers[action];
      if (handler) await handler(interaction, ctx, id);
    }
  }

  return async function onInteraction(interaction) {
    try {
      if (!interaction.member) return;
      if (ctx.cfg.guildId && interaction.guildId !== ctx.cfg.guildId) {
        if (interaction.isAutocomplete()) await interaction.respond([]);
        else if (interaction.isRepliable()) await reply(interaction, wrongServer());
        return;
      }
      await dispatch(interaction);
    } catch (err) {
      ctx.logger.error("interaction error:", err);
      try {
        if (interaction.deferred || interaction.replied)
          await followup(interaction, internalError());
        else if (interaction.isRepliable()) await reply(interaction, internalError());
      } catch (replyErr) {
        ctx.logger.error("error reply:", replyErr);
      }
    }
  };
}

module.exports = { createRouter };
