const crypto = require("node:crypto");

let sharedKeys;
function testKeys() {
  if (!sharedKeys) {
    sharedKeys = crypto.generateKeyPairSync("rsa", {
      modulusLength: 2048,
      privateKeyEncoding: { type: "pkcs8", format: "pem" },
      publicKeyEncoding: { type: "spki", format: "pem" },
    });
  }
  return sharedKeys;
}

const slugOf = (owner, name) => `${owner}/${name}`.toLowerCase();

function createFakeGithub({ publicKey = testKeys().publicKey } = {}) {
  let clock = 1_800_000_000;
  let counter = 0;
  const installations = new Map();
  const tokens = new Map();
  const users = new Map();
  const injected = [];
  const log = [];

  const reply = (status, body = "", headers = {}) => ({
    status,
    headers: new Headers(headers),
    text: async () => (typeof body === "string" ? body : JSON.stringify(body)),
  });

  function verifyJwt(jwt) {
    const [head, claims, signature] = jwt.split(".");
    const valid = crypto.verify(
      "RSA-SHA256",
      Buffer.from(`${head}.${claims}`),
      publicKey,
      Buffer.from(signature, "base64url"),
    );
    if (!valid) return null;
    const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
    if (payload.exp <= clock || payload.iat > clock) return null;
    return payload;
  }

  function identify(header) {
    const token = String(header || "").replace(/^Bearer /, "");
    if (!token) return { kind: "anonymous" };
    if (token.split(".").length === 3) {
      const payload = verifyJwt(token);
      return payload ? { kind: "app", payload } : { kind: "invalid" };
    }
    const entry = tokens.get(token);
    if (!entry || entry.expiresAt <= clock) return { kind: "invalid" };
    return { kind: "installation", installationId: entry.installationId, token };
  }

  const find = (installation, owner, name) =>
    installation.repos.find((repo) => slugOf(repo.owner, repo.name) === slugOf(owner, name));

  const page = (rows, query) => {
    const per = Number(query.get("per_page") || 30);
    const number = Number(query.get("page") || 1);
    return rows.slice((number - 1) * per, number * per);
  };

  function route(method, path, query, who, body) {
    let match;

    if ((match = path.match(/^\/app\/installations\/(\d+)\/access_tokens$/)) && method === "POST") {
      if (who.kind !== "app") return reply(401, { message: "Bad credentials" });
      const installation = installations.get(Number(match[1]));
      if (!installation || installation.uninstalled) return reply(404, { message: "Not Found" });
      if (installation.suspended_at) {
        return reply(403, { message: "This installation has been suspended" });
      }
      counter += 1;
      const token = `ghs_faketoken${String(counter).padStart(20, "0")}`;
      const expiresAt = clock + (installation.tokenLifetime || 3600);
      tokens.set(token, { installationId: installation.id, expiresAt });
      log.push({ type: "mint", installationId: installation.id, token });
      return reply(201, {
        token,
        expires_at: new Date(expiresAt * 1000).toISOString(),
        permissions: installation.permissions,
      });
    }

    if ((match = path.match(/^\/app\/installations\/(\d+)$/)) && method === "GET") {
      if (who.kind !== "app") return reply(401, { message: "Bad credentials" });
      const installation = installations.get(Number(match[1]));
      if (!installation || installation.uninstalled) return reply(404, { message: "Not Found" });
      return reply(200, {
        id: installation.id,
        account: installation.account,
        suspended_at: installation.suspended_at || null,
        permissions: installation.permissions,
      });
    }

    if (who.kind === "invalid") return reply(401, { message: "Bad credentials" });

    if ((match = path.match(/^\/users\/([^/]+)$/)) && method === "GET") {
      const user = users.get(decodeURIComponent(match[1]).toLowerCase());
      if (!user) return reply(404, { message: "Not Found" });
      return reply(200, user);
    }

    if (who.kind !== "installation") return reply(401, { message: "Requires authentication" });
    const installation = installations.get(who.installationId);

    if (path === "/installation/repositories" && method === "GET") {
      const rows = page(installation.repos, query).map((repo) => ({
        id: repo.id,
        name: repo.name,
        full_name: `${repo.owner}/${repo.name}`,
        private: true,
        owner: { login: repo.owner },
      }));
      return reply(200, { total_count: installation.repos.length, repositories: rows });
    }

    match = path.match(/^\/repos\/([^/]+)\/([^/]+)\/(collaborators\/([^/]+)|invitations)$/);
    if (!match) return reply(404, { message: "Not Found" });
    const repo = find(installation, decodeURIComponent(match[1]), decodeURIComponent(match[2]));
    if (!repo) return reply(404, { message: "Not Found" });

    if (match[3] === "invitations" && method === "GET") {
      const rows = [...repo.invitations].map((login) => ({ invitee: { login } }));
      return reply(200, page(rows, query));
    }

    const login = decodeURIComponent(match[4]).toLowerCase();
    if (method === "GET") return reply(repo.collaborators.has(login) ? 204 : 404);
    if (method === "DELETE") {
      const had = repo.collaborators.delete(login) || repo.invitations.delete(login);
      log.push({ type: "delete", repo: slugOf(repo.owner, repo.name), login });
      return reply(had ? 204 : 404, had ? "" : { message: "Not Found" });
    }
    if (method === "PUT") {
      if (installation.permissions.administration !== "write") {
        return reply(403, { message: "Resource not accessible by integration" });
      }
      if (!users.has(login)) return reply(404, { message: "Not Found" });
      log.push({
        type: "invite",
        repo: slugOf(repo.owner, repo.name),
        login,
        permission: body && body.permission,
        installationId: installation.id,
      });
      if (repo.collaborators.has(login)) return reply(204);
      repo.invitations.add(login);
      return reply(201, { invitee: { login } });
    }
    return reply(404, { message: "Not Found" });
  }

  async function fetch(url, options = {}) {
    const parsed = new URL(url);
    const method = options.method || "GET";
    const path = parsed.pathname;
    const key = `${method} ${path}`;
    const queued = injected.find((entry) => entry.match.test(key) && entry.responses.length > 0);
    if (queued) {
      const next = queued.responses.shift();
      if (next instanceof Error) throw next;
      return reply(next.status, next.body, next.headers);
    }
    const who = identify(options.headers && options.headers.Authorization);
    const body = options.body ? JSON.parse(options.body) : undefined;
    log.push({ type: "request", method, path, auth: who.kind, installationId: who.installationId });
    return route(method, path, parsed.searchParams, who, body);
  }

  return {
    fetch,
    log,
    now: () => clock,
    advance: (seconds) => {
      clock += seconds;
    },
    addInstallation({ id, account, repos = [], permissions, tokenLifetime }) {
      installations.set(id, {
        id,
        account,
        tokenLifetime,
        permissions: permissions || { administration: "write", metadata: "read" },
        repos: repos.map((repo) => ({
          ...repo,
          collaborators: new Set(),
          invitations: new Set(),
        })),
      });
    },
    installation: (id) => installations.get(id),
    addUser(login, id) {
      users.set(login.toLowerCase(), { login, id, type: "User" });
    },
    addRepo(installationId, repo) {
      installations.get(installationId).repos.push({
        ...repo,
        collaborators: new Set(),
        invitations: new Set(),
      });
    },
    removeRepo(installationId, id) {
      const installation = installations.get(installationId);
      installation.repos = installation.repos.filter((repo) => repo.id !== id);
    },
    repo: (installationId, owner, name) => find(installations.get(installationId), owner, name),
    suspend: (id) => {
      installations.get(id).suspended_at = "2026-01-01T00:00:00Z";
    },
    unsuspend: (id) => {
      installations.get(id).suspended_at = null;
    },
    uninstall: (id) => {
      installations.get(id).uninstalled = true;
    },
    revokeTokens: () => tokens.clear(),
    inject(match, responses) {
      injected.push({ match, responses: [...responses] });
    },
    mints: (id) =>
      log.filter((entry) => entry.type === "mint" && (!id || entry.installationId === id)),
    invites: () => log.filter((entry) => entry.type === "invite"),
    deletes: () => log.filter((entry) => entry.type === "delete"),
  };
}

module.exports = { createFakeGithub, testKeys };
