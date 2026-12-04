const test = require("node:test");
const assert = require("node:assert/strict");
const { createHttp, MAX_ATTEMPTS } = require("../src/github/http");
const { redact, GithubError } = require("../src/github/errors");

function scripted(responses) {
  const calls = [];
  const sleeps = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return {
      status: next.status,
      headers: new Headers(next.headers || {}),
      text: async () => next.body ?? "",
    };
  };
  const http = createHttp({
    fetchImpl,
    sleep: async (ms) => sleeps.push(ms),
    now: () => 1000,
    jitter: () => 0,
  });
  return { http, calls, sleeps };
}

test("server errors are retried with exponential backoff", async () => {
  const { http, calls, sleeps } = scripted([{ status: 502 }, { status: 503 }, { status: 200 }]);
  const res = await http.call("GET", "/x");
  assert.equal(res.status, 200);
  assert.equal(calls.length, 3);
  assert.deepEqual(sleeps, [500, 1000]);
});

test("persistent server errors stop after the attempt limit", async () => {
  const { http, calls } = scripted(
    Array.from({ length: 10 }, () => ({ status: 500, body: "boom" })),
  );
  await assert.rejects(http.call("GET", "/x"), { kind: "transient", status: 500 });
  assert.equal(calls.length, MAX_ATTEMPTS);
});

test("network failures are retried and then reported as transient", async () => {
  const flaky = scripted([new Error("socket hang up"), { status: 200 }]);
  assert.equal((await flaky.http.call("GET", "/x")).status, 200);

  const down = scripted(Array.from({ length: 10 }, () => new Error("ECONNRESET")));
  await assert.rejects(down.http.call("GET", "/x"), { kind: "transient" });
  assert.equal(down.calls.length, MAX_ATTEMPTS);
});

test("permanent errors are never retried", async () => {
  for (const [status, kind] of [
    [403, "permission"],
    [404, "not_found"],
    [422, "validation"],
    [400, "request"],
    [401, "auth"],
  ]) {
    const { http, calls } = scripted([{ status, body: "no" }, { status: 200 }]);
    await assert.rejects(http.call("PUT", "/x", { payload: {} }), { kind, status });
    assert.equal(calls.length, 1, `status ${status}`);
  }
});

test("tolerated statuses are returned instead of thrown", async () => {
  const { http } = scripted([{ status: 404 }]);
  assert.equal((await http.call("GET", "/x", { tolerate: [404] })).status, 404);
});

test("a short rate limit window is waited out", async () => {
  const { http, calls, sleeps } = scripted([
    {
      status: 403,
      headers: { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1005" },
      body: "API rate limit exceeded",
    },
    { status: 200 },
  ]);
  assert.equal((await http.call("GET", "/x")).status, 200);
  assert.equal(calls.length, 2);
  assert.deepEqual(sleeps, [6000]);
});

test("a long rate limit window fails fast with the wait time", async () => {
  const { http, calls } = scripted([
    { status: 429, headers: { "retry-after": "120" } },
    { status: 200 },
  ]);
  await assert.rejects(http.call("GET", "/x"), { kind: "rate_limit", retryAfter: 120 });
  assert.equal(calls.length, 1);
});

test("a forbidden response without rate limit hints is a permission error", async () => {
  const { http } = scripted([{ status: 403, body: "Resource not accessible by integration" }]);
  await assert.rejects(http.call("GET", "/x"), { kind: "permission" });
});

test("a suspended installation response is recognised", async () => {
  const { http } = scripted([{ status: 403, body: "This installation has been suspended" }]);
  await assert.rejects(http.call("GET", "/x"), { kind: "suspended" });
});

test("tokens and keys never appear in error messages", async () => {
  const secret = "ghs_abcdefghijklmnopqrstuvwxyz0123456789";
  const { http } = scripted([
    {
      status: 500,
      body: `token ${secret} -----BEGIN PRIVATE KEY-----\nabc\n-----END PRIVATE KEY-----`,
    },
    { status: 500, body: "x" },
    { status: 500, body: "x" },
    { status: 500, body: "x" },
  ]);
  try {
    await http.call("GET", "/x");
    assert.fail("should have thrown");
  } catch (err) {
    assert.ok(err instanceof GithubError);
    assert.doesNotMatch(err.message, /ghs_|BEGIN/);
  }
  assert.doesNotMatch(redact(`Bearer ${secret}`), /ghs_/);
  assert.doesNotMatch(redact("eyJhbGciOiJSUzI1NiJ9.eyJpc3MiOiI0MiJ9.c2lnbmF0dXJl"), /eyJ/);
});

test("the authorization header carries the provider token", async () => {
  const { http, calls } = scripted([{ status: 200 }]);
  await http.call("GET", "/x", { provider: { get: async () => "abc" } });
  assert.equal(calls[0].options.headers.Authorization, "Bearer abc");
  assert.equal(calls[0].url, "https://api.github.com/x");
});
