const { GithubError, KIND, redact } = require("./errors");
const { sleep: defaultSleep, nowSeconds } = require("../utils/time");
const { truncate } = require("../utils/text");
const { GITHUB_TIMEOUT_MS, GITHUB_MAX_BODY } = require("../constants");

const API_ROOT = "https://api.github.com";
const MAX_ATTEMPTS = 4;
const BACKOFF_MS = 500;
const MAX_RATE_WAIT_SECONDS = 30;
const SECONDARY_LIMIT_WAIT_SECONDS = 60;

function header(headers, name) {
  if (!headers || typeof headers.get !== "function") return null;
  return headers.get(name);
}

function rateLimitWait(status, headers, body, now) {
  if (status !== 403 && status !== 429) return null;
  const retryAfter = Number.parseInt(header(headers, "retry-after"), 10);
  if (Number.isFinite(retryAfter) && retryAfter >= 0) return retryAfter;
  if (header(headers, "x-ratelimit-remaining") === "0") {
    const reset = Number.parseInt(header(headers, "x-ratelimit-reset"), 10);
    if (Number.isFinite(reset)) return Math.max(0, reset - now) + 1;
    return SECONDARY_LIMIT_WAIT_SECONDS;
  }
  if (status === 429 || /rate limit/i.test(body)) return SECONDARY_LIMIT_WAIT_SECONDS;
  return null;
}

function classify(status, body) {
  const detail = `github returned status ${status}: ${truncate(redact(body), 200)}`;
  const options = { status };
  if (status === 401) return new GithubError(KIND.auth, detail, options);
  if (status === 403) {
    const kind = /suspended/i.test(body) ? KIND.suspended : KIND.permission;
    return new GithubError(kind, detail, options);
  }
  if (status === 404) return new GithubError(KIND.notFound, detail, options);
  if (status === 422) return new GithubError(KIND.validation, detail, options);
  return new GithubError(KIND.request, detail, options);
}

function createHttp({
  fetchImpl,
  sleep = defaultSleep,
  now = nowSeconds,
  jitter = Math.random,
} = {}) {
  async function attempt(method, path, token, payload) {
    const headers = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "contribot",
    };
    if (token) headers.Authorization = `Bearer ${token}`;
    let body;
    if (payload !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(payload);
    }
    const send = fetchImpl || globalThis.fetch;
    const res = await send(`${API_ROOT}${path}`, {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(GITHUB_TIMEOUT_MS),
    });
    const text = await res.text();
    return { status: res.status, body: text.slice(0, GITHUB_MAX_BODY), headers: res.headers };
  }

  const backoff = (n) => BACKOFF_MS * 2 ** (n - 1) + Math.floor(jitter() * 100);

  async function call(method, path, { provider, payload, tolerate = [] } = {}) {
    let refreshed = false;
    for (let n = 1; ; n++) {
      let res;
      try {
        const token = provider ? await provider.get() : null;
        res = await attempt(method, path, token, payload);
      } catch (err) {
        if (err instanceof GithubError) throw err;
        if (n >= MAX_ATTEMPTS) {
          throw new GithubError(KIND.transient, `github request failed: ${err.message}`);
        }
        await sleep(backoff(n));
        continue;
      }

      if ((res.status >= 200 && res.status < 300) || tolerate.includes(res.status)) return res;

      if (res.status === 401 && provider && provider.invalidate && !refreshed) {
        refreshed = true;
        provider.invalidate();
        n--;
        continue;
      }

      const wait = rateLimitWait(res.status, res.headers, res.body, now());
      if (wait !== null) {
        if (wait > MAX_RATE_WAIT_SECONDS || n >= MAX_ATTEMPTS) {
          throw new GithubError(KIND.rateLimit, `github rate limit reached, retry after ${wait}s`, {
            status: res.status,
            retryAfter: wait,
          });
        }
        await sleep(wait * 1000);
        continue;
      }

      if (res.status >= 500 || res.status === 408) {
        if (n >= MAX_ATTEMPTS) {
          throw new GithubError(
            KIND.transient,
            `github returned status ${res.status}: ${truncate(redact(res.body), 200)}`,
            { status: res.status },
          );
        }
        await sleep(backoff(n));
        continue;
      }

      throw classify(res.status, res.body);
    }
  }

  return { call };
}

module.exports = { createHttp, MAX_ATTEMPTS };
