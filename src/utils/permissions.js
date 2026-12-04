const { PermissionFlagsBits } = require("discord.js");

function isAdmin(interaction, adminRoleId) {
  const permissions = interaction.memberPermissions;
  if (permissions && permissions.has(PermissionFlagsBits.Administrator)) return true;
  if (!adminRoleId || !interaction.member) return false;
  const roles = interaction.member.roles;
  if (Array.isArray(roles)) return roles.includes(adminRoleId);
  if (roles && roles.cache) return roles.cache.has(adminRoleId);
  return false;
}

function isOperator(interaction, cfg) {
  if (cfg.ownerIds.length > 0) return cfg.ownerIds.includes(interaction.user.id);
  return isAdmin(interaction, cfg.adminRole);
}

module.exports = { isAdmin, isOperator };
