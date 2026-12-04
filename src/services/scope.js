const { AppError } = require("../utils/errors");

function resolveRepository(ctx, interaction, rawId, { requireOperable = false } = {}) {
  const id = Number.parseInt(rawId, 10);
  if (!Number.isInteger(id) || id <= 0) throw new AppError("not_found");
  const repository = ctx.registry.getRepository(id);
  if (!repository || repository.guild_id !== interaction.guildId) throw new AppError("not_found");
  if (requireOperable) {
    const reason = ctx.installations.unavailableReason(repository);
    if (reason) throw new AppError(reason);
  }
  return repository;
}

function selectRepository(ctx, interaction, rawId, { requireOperable = false } = {}) {
  if (rawId) return resolveRepository(ctx, interaction, rawId, { requireOperable });
  const candidates = ctx.registry
    .listForGuild(interaction.guildId)
    .filter((repository) => !requireOperable || !ctx.installations.unavailableReason(repository));
  if (candidates.length === 0) throw new AppError("none");
  if (candidates.length > 1) throw new AppError("ambiguous");
  return candidates[0];
}

const label = (repository) => `${repository.owner}/${repository.name}`;

module.exports = { resolveRepository, selectRepository, label };
