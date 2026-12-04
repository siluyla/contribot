const { isAdmin, isOperator } = require("../utils/permissions");
const { label } = require("../services/scope");

const MAX_CHOICES = 25;
const MAX_NAME = 100;

async function autocomplete(interaction, ctx) {
  const focused = interaction.options.getFocused(true);
  const query = String(focused.value || "").toLowerCase();
  let choices = [];

  if (focused.name === "repository") {
    const admin = isAdmin(interaction, ctx.cfg.adminRole);
    choices = ctx.registry
      .listForGuild(interaction.guildId)
      .filter((repository) => admin || repository.enabled)
      .filter((repository) => label(repository).toLowerCase().includes(query))
      .map((repository) => ({
        name: label(repository).slice(0, MAX_NAME),
        value: String(repository.id),
      }));
  } else if (focused.name === "installation" && isOperator(interaction, ctx.cfg)) {
    choices = ctx.registry
      .listInstallations()
      .filter((row) => row.account_login.toLowerCase().includes(query))
      .map((row) => ({
        name: `${row.account_login} (${row.installation_id})`.slice(0, MAX_NAME),
        value: String(row.installation_id),
      }));
  }

  await interaction.respond(choices.slice(0, MAX_CHOICES));
}

module.exports = { autocomplete };
