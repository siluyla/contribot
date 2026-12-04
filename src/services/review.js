const { EmbedBuilder } = require("discord.js");
const { truncate } = require("../utils/text");

async function finalizeReview(ctx, client, request, repository, label, color, reviewerId, note) {
  if (!request.review_message_id) return;
  try {
    const channel = await client.channels.fetch(repository.review_channel_id);
    const message = await channel.messages.fetch(request.review_message_id);
    if (message.embeds.length === 0) return;
    let decision = `${label} by <@${reviewerId}>`;
    if (note) decision += `\n${truncate(note, 500)}`;
    const embed = EmbedBuilder.from(message.embeds[0])
      .setColor(color)
      .setTitle(`Contributor Request #${request.id} - ${label}`)
      .addFields({ name: "Decision", value: decision });
    await message.edit({ embeds: [embed], components: [] });
  } catch (err) {
    ctx.logger.error("update review message:", err);
  }
}

async function sendDirectMessage(ctx, client, userId, embed) {
  try {
    const user = await client.users.fetch(userId);
    await user.send({ embeds: [embed] });
  } catch (err) {
    ctx.logger.error("direct message:", err);
  }
}

module.exports = { finalizeReview, sendDirectMessage };
