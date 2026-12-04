const crypto = require("node:crypto");
const { GithubError, KIND } = require("./errors");
const { nowSeconds } = require("../utils/time");

const CLOCK_SKEW_SECONDS = 60;
const JWT_LIFETIME_SECONDS = 540;
const REFRESH_MARGIN_SECONDS = 300;

const encode = (value) => Buffer.from(value).toString("base64url");

function createAppAuth({ appId, privateKey, now = nowSeconds }) {
  const key = crypto.createPrivateKey(privateKey);

  function jwt() {
    const issuedAt = now() - CLOCK_SKEW_SECONDS;
    const head = encode(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = encode(
      JSON.stringify({ iat: issuedAt, exp: now() + JWT_LIFETIME_SECONDS, iss: String(appId) }),
    );
    const signature = crypto.sign("RSA-SHA256", Buffer.from(`${head}.${claims}`), key);
    return `${head}.${claims}.${encode(signature)}`;
  }

  return { jwt, provider: { get: async () => jwt(), invalidate() {} } };
}

function createInstallationTokens({
  appAuth,
  http,
  now = nowSeconds,
  marginSeconds = REFRESH_MARGIN_SECONDS,
}) {
  const cache = new Map();
  const pending = new Map();

  async function mint(installationId) {
    let res;
    try {
      res = await http.call("POST", `/app/installations/${installationId}/access_tokens`, {
        provider: appAuth.provider,
        payload: {},
      });
    } catch (err) {
      if (err instanceof GithubError && err.status === 404) {
        throw new GithubError(KIND.uninstalled, err.message, { status: 404 });
      }
      throw err;
    }
    let data;
    try {
      data = JSON.parse(res.body);
    } catch {
      throw new GithubError(KIND.request, "github returned an unreadable token response");
    }
    const expiresAt = Math.floor(new Date(data.expires_at).getTime() / 1000);
    if (!data.token || !Number.isFinite(expiresAt)) {
      throw new GithubError(KIND.request, "github returned an incomplete token response");
    }
    cache.set(installationId, { token: data.token, expiresAt });
    return data.token;
  }

  async function get(installationId) {
    const cached = cache.get(installationId);
    if (cached && cached.expiresAt - now() > marginSeconds) return cached.token;
    if (pending.has(installationId)) return pending.get(installationId);
    const inflight = mint(installationId).finally(() => pending.delete(installationId));
    pending.set(installationId, inflight);
    return inflight;
  }

  function invalidate(installationId) {
    cache.delete(installationId);
  }

  return {
    get,
    invalidate,
    provider: (installationId) => ({
      get: () => get(installationId),
      invalidate: () => invalidate(installationId),
    }),
  };
}

module.exports = { createAppAuth, createInstallationTokens, REFRESH_MARGIN_SECONDS };
