function fakeMember(held = []) {
  const set = new Set(held);
  return {
    roles: {
      cache: { has: (id) => set.has(id) },
      add: async (role) => set.add(role.id),
      remove: async (role) => set.delete(role.id),
    },
    set,
  };
}

function fakeGuild({
  id = "g1",
  roles = [],
  members = {},
  channels = {},
  failRoleAdd = false,
} = {}) {
  const created = [];
  const roleMap = new Map(
    roles.map((role) => [role.id, { editable: true, managed: false, ...role }]),
  );
  const guild = {
    id,
    created,
    roles: {
      cache: roleMap,
      fetch: async (roleId) => (roleId ? roleMap.get(roleId) || null : [...roleMap.values()]),
      create: async (data) => {
        const role = {
          id: `new-${created.length}`,
          editable: true,
          managed: false,
          delete: async () => roleMap.delete(role.id),
          ...data,
        };
        created.push(role);
        roleMap.set(role.id, role);
        return role;
      },
    },
    members: {
      fetch: async (userId) => {
        if (!members[userId]) throw Object.assign(new Error("unknown"), { code: 10007 });
        return members[userId];
      },
      fetchMe: async () => ({ id: "bot" }),
    },
    channels: {
      fetch: async (channelId) => channels[channelId] || null,
    },
  };
  if (failRoleAdd) {
    for (const member of Object.values(members)) {
      member.roles.add = async () => {
        throw new Error("missing permissions");
      };
    }
  }
  return guild;
}

function fakeChannel({ type = 0, canPost = true } = {}) {
  const sent = [];
  return {
    type,
    sent,
    send: async (payload) => {
      sent.push(payload);
      return { id: `m${sent.length}` };
    },
    permissionsFor: () => ({ has: () => canPost }),
  };
}

function fakeClient({ guilds = [], channels = {} } = {}) {
  const direct = [];
  const guildMap = new Map(guilds.map((guild) => [guild.id, guild]));
  return {
    direct,
    guilds: {
      cache: guildMap,
      fetch: async (id) => {
        if (!guildMap.has(id)) throw new Error("unknown guild");
        return guildMap.get(id);
      },
    },
    channels: {
      fetch: async (id) => {
        if (!channels[id]) throw new Error("unknown channel");
        return channels[id];
      },
    },
    users: {
      fetch: async (id) => ({ send: async (payload) => direct.push([id, payload]) }),
    },
  };
}

module.exports = { fakeMember, fakeGuild, fakeChannel, fakeClient };
