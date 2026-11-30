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

module.exports = { isAdmin };
