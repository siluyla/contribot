const { COLOR } = require("../constants");

const REASON_GRANT = "Contribot: contributor request approved";
const REASON_REVOKE = "Contribot: contributor access removed";
const UNKNOWN_MEMBER = 10007;

function createRoleService(cfg) {
  let cachedRoleId = cfg.contributorRoleId;

  async function resolveRole(guild) {
    if (cachedRoleId) {
      const cached = guild.roles.cache.get(cachedRoleId);
      if (cached) return cached;
      const fetched = await guild.roles.fetch(cachedRoleId).catch(() => null);
      if (fetched) return fetched;
    }
    const roles = await guild.roles.fetch();
    let role = roles.find((candidate) => candidate.name === cfg.contributorRoleName);
    if (!role) {
      role = await guild.roles.create({
        name: cfg.contributorRoleName,
        color: COLOR.success,
        mentionable: false,
        reason: "Contribot: contributor role created",
      });
    }
    cachedRoleId = role.id;
    return role;
  }

  return {
    enabled: cfg.manageRole,

    async grant(guild, userId) {
      if (!cfg.manageRole) return { status: "disabled", name: "" };
      const role = await resolveRole(guild);
      const member = await guild.members.fetch(userId);
      if (member.roles.cache.has(role.id)) return { status: "already", name: role.name };
      await member.roles.add(role, REASON_GRANT);
      return { status: "granted", name: role.name };
    },

    async revoke(guild, userId) {
      if (!cfg.manageRole) return "disabled";
      const role = await resolveRole(guild);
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
