const { COLOR } = require("../constants");
const { AppError } = require("../utils/errors");

const REASON_GRANT = "Contribot: contributor request approved";
const REASON_REVOKE = "Contribot: contributor access removed";
const REASON_CREATE = "Contribot: contributor role created";
const UNKNOWN_MEMBER = 10007;

function createRoleService(cfg) {
  async function fetchRole(guild, roleId) {
    const cached = guild.roles.cache.get(roleId);
    if (cached) return cached;
    const fetched = await guild.roles.fetch(roleId).catch(() => null);
    if (!fetched) throw new AppError("role_not_found");
    return fetched;
  }

  return {
    enabled: cfg.manageRole,

    async nameOf(guild, roleId) {
      if (!cfg.manageRole || !roleId) return "";
      try {
        return (await fetchRole(guild, roleId)).name;
      } catch {
        return "";
      }
    },

    async ensure(guild, roleId, name) {
      if (roleId) return fetchRole(guild, roleId);
      return guild.roles.create({
        name,
        color: COLOR.success,
        mentionable: false,
        reason: REASON_CREATE,
      });
    },

    async grant(guild, userId, roleId) {
      if (!cfg.manageRole || !roleId) return { status: "disabled", name: "" };
      const role = await fetchRole(guild, roleId);
      const member = await guild.members.fetch(userId);
      if (member.roles.cache.has(role.id)) return { status: "already", name: role.name };
      await member.roles.add(role, REASON_GRANT);
      return { status: "granted", name: role.name };
    },

    async revoke(guild, userId, roleId) {
      if (!cfg.manageRole || !roleId) return "disabled";
      const role = await fetchRole(guild, roleId);
      let member;
      try {
        member = await guild.members.fetch(userId);
      } catch (err) {
        if (err.code === UNKNOWN_MEMBER) return "absent";
        throw err;
      }
      if (!member.roles.cache.has(role.id)) return "absent";
      await member.roles.remove(role, REASON_REVOKE);
      return "revoked";
    },
  };
}

module.exports = { createRoleService };
