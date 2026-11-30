const { EPHEMERAL, COMPONENTS_V2 } = require("../constants");

const reply = (interaction, embed, components = []) =>
  interaction.reply({ embeds: [embed], components, flags: EPHEMERAL });

const replyV2 = (interaction, message) =>
  interaction.reply({ components: message.components, flags: EPHEMERAL | COMPONENTS_V2 });

const editResponse = (interaction, embed, components = []) =>
  interaction.editReply({ embeds: [embed], components });

const followup = (interaction, embed) =>
  interaction.followUp({ embeds: [embed], flags: EPHEMERAL });

const updateMessage = (interaction, embed) =>
  interaction.update({ embeds: [embed], components: [] });

module.exports = { reply, replyV2, editResponse, followup, updateMessage };
