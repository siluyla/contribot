const { AppError } = require("../utils/errors");
const { GithubError, KIND } = require("../github/errors");
const { createHttp } = require("../github/http");
const { createAppAuth, createInstallationTokens } = require("../github/auth");

const INVITATION_MAX_PAGES = 20;
const REPOSITORY_MAX_PAGES = 50;
const PAGE_SIZE = 100;

const enc = encodeURIComponent;

function parse(body) {
  try {
    return JSON.parse(body);
  } catch {
    throw new GithubError(KIND.request, "github returned an unreadable response");
  }
}

function createGithubClient({ appId, privateKey, fetchImpl, sleep, now, jitter, http, auth }) {
  const transport = http || createHttp({ fetchImpl, sleep, now, jitter });
  const appAuth = auth || createAppAuth({ appId, privateKey, now });
  const tokens = createInstallationTokens({ appAuth, http: transport, now });

  const collaboratorPath = (repository, login) =>
    `/repos/${enc(repository.owner)}/${enc(repository.name)}/collaborators/${enc(login)}`;

  const asInstallation = (repository) => tokens.provider(repository.installation_id);

  async function paginate(path, provider, maxPages, pick) {
    const items = [];
    for (let page = 1; page <= maxPages; page++) {
      const separator = path.includes("?") ? "&" : "?";
      const res = await transport.call(
        "GET",
        `${path}${separator}per_page=${PAGE_SIZE}&page=${page}`,
        { provider },
      );
      const rows = pick(parse(res.body));
      items.push(...rows);
      if (rows.length < PAGE_SIZE) break;
    }
    return items;
  }

  return {
    async fetchUser(installationId, login) {
      const res = await transport.call("GET", `/users/${enc(login)}`, {
        provider: tokens.provider(installationId),
        tolerate: [404],
      });
      if (res.status === 404) throw new AppError("not_found");
      const user = parse(res.body);
      if (user.type !== "User") throw new AppError("not_user");
      return user;
    },

    async addCollaborator(repository, login) {
      const res = await transport.call("PUT", collaboratorPath(repository, login), {
        provider: asInstallation(repository),
        payload: { permission: repository.permission },
        tolerate: [201, 204],
      });
      return res.status === 201;
    },

    async isCollaborator(repository, login) {
      const res = await transport.call("GET", collaboratorPath(repository, login), {
        provider: asInstallation(repository),
        tolerate: [204, 404],
      });
      return res.status === 204;
    },

    async listInvitations(repository) {
      const base = `/repos/${enc(repository.owner)}/${enc(repository.name)}/invitations`;
      const rows = await paginate(
        base,
        asInstallation(repository),
        INVITATION_MAX_PAGES,
        (data) => data,
      );
      const invited = new Set();
      for (const row of rows) {
        if (row.invitee && row.invitee.login) invited.add(row.invitee.login.toLowerCase());
      }
      return invited;
    },

    async removeCollaborator(repository, login) {
      await transport.call("DELETE", collaboratorPath(repository, login), {
        provider: asInstallation(repository),
      });
    },

    async getInstallation(installationId) {
      const res = await transport.call("GET", `/app/installations/${enc(installationId)}`, {
        provider: appAuth.provider,
      });
      return parse(res.body);
    },

    async listInstallationRepositories(installationId) {
      const rows = await paginate(
        "/installation/repositories",
        tokens.provider(installationId),
        REPOSITORY_MAX_PAGES,
        (data) => (Array.isArray(data.repositories) ? data.repositories : []),
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        owner: row.owner.login,
        private: Boolean(row.private),
      }));
    },

    forgetInstallation: (installationId) => tokens.invalidate(installationId),
  };
}

module.exports = { createGithubClient };
