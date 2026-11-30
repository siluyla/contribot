const { AppError } = require("../utils/errors");
const { sleep } = require("../utils/time");
const { truncate } = require("../utils/text");
const { GITHUB_TIMEOUT_MS, GITHUB_MAX_BODY } = require("../constants");

const API_ROOT = "https://api.github.com";
const INVITATION_MAX_PAGES = 20;

function createGithubClient(cfg) {
  async function once(method, path, payload) {
    const headers = {
      Authorization: `Bearer ${cfg.githubToken}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "contribot",
    };
    let body;
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(payload);
    }
    const res = await fetch(`${API_ROOT}${path}`, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    const text = await res.text();
    return { status: res.status, body: text.slice(0, GITHUB_MAX_BODY) };
  }

  async function request(method, path, payload) {
    const attempts = method === "GET" ? 3 : 1;
    let lastError;
    let last;
    for (let attempt = 0; attempt < attempts; attempt++) {
      if (attempt > 0) await sleep(attempt * 500);
      try {
        last = await once(method, path, payload);
        lastError = undefined;
        if (last.status < 500) return last;
      } catch (err) {
        lastError = err;
      }
    }
    if (lastError) throw lastError;
    return last;
  }

  const collaboratorPath = (login) =>
    `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/collaborators/${encodeURIComponent(login)}`;

  const failure = (status, body) =>
    new Error(`github returned status ${status}: ${truncate(body, 200)}`);

  return {
    async fetchUser(login) {
      const { status, body } = await request("GET", `/users/${encodeURIComponent(login)}`);
      if (status === 404) throw new AppError("not_found");
      if (status !== 200) throw failure(status, body);
      const user = JSON.parse(body);
      if (user.type !== "User") throw new AppError("not_user");
      return user;
    },

    async addCollaborator(login) {
      const { status, body } = await request("PUT", collaboratorPath(login), {
        permission: cfg.permission,
      });
      if (status === 201) return true;
      if (status === 204) return false;
      throw failure(status, body);
    },

    async isCollaborator(login) {
      const { status, body } = await request("GET", collaboratorPath(login));
      if (status === 204) return true;
      if (status === 404) return false;
      throw failure(status, body);
    },

    async listInvitations() {
      const base = `/repos/${encodeURIComponent(cfg.owner)}/${encodeURIComponent(cfg.repo)}/invitations`;
      const invited = new Set();
      for (let page = 1; page <= INVITATION_MAX_PAGES; page++) {
        const { status, body } = await request("GET", `${base}?per_page=100&page=${page}`);
        if (status !== 200) throw failure(status, body);
        const rows = JSON.parse(body);
        for (const row of rows) {
          if (row.invitee && row.invitee.login) invited.add(row.invitee.login.toLowerCase());
        }
        if (rows.length < 100) break;
      }
      return invited;
    },

    async removeCollaborator(login) {
      const { status, body } = await request("DELETE", collaboratorPath(login));
      if (status !== 204) throw failure(status, body);
    },
  };
}

module.exports = { createGithubClient };
