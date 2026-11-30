const { EPHEMERAL } = require("../constants");

const reply = (interaction, embed, components = []) =>
  interaction.reply({ embeds: [embed], components, flags: EPHEMERAL });

const editResponse = (interaction, embed, components = []) =>
  interaction.editReply({ embeds: [embed], components });

const followup = (interaction, embed) =>
  interaction.followUp({ embeds: [embed], flags: EPHEMERAL });

const updateMessage = (interaction, embed) =>
  interaction.update({ embeds: [embed], components: [] });

module.exports = { reply, editResponse, followup, updateMessage };
