const test = require("node:test");
const assert = require("node:assert/strict");
const { createGithubClient } = require("../src/services/github");

const cfg = { githubToken: "token", owner: "own er", repo: "repo", permission: "push" };

function mockFetch(responses) {
  const calls = [];
  const original = global.fetch;
  global.fetch = async (url, options) => {
    calls.push({ url, options });
    const next = responses.shift();
    return { status: next.status, text: async () => next.body ?? "" };
  };
  return { calls, restore: () => (global.fetch = original) };
}

test("fetchUser returns a user account", async () => {
  const mock = mockFetch([
    { status: 200, body: JSON.stringify({ type: "User", login: "a", id: 1 }) },
  ]);
  try {
    const user = await createGithubClient(cfg).fetchUser("a");
    assert.equal(user.id, 1);
    assert.equal(mock.calls[0].options.headers.Authorization, "Bearer token");
  } finally {
    mock.restore();
  }
});

test("fetchUser maps missing and non-user accounts to app errors", async () => {
  const mock = mockFetch([
    { status: 404 },
    { status: 200, body: JSON.stringify({ type: "Organization" }) },
  ]);
  try {
    const client = createGithubClient(cfg);
    await assert.rejects(client.fetchUser("x"), { code: "not_found" });
    await assert.rejects(client.fetchUser("org"), { code: "not_user" });
  } finally {
    mock.restore();
  }
});

test("addCollaborator distinguishes new invitations from existing access", async () => {
  const mock = mockFetch([{ status: 201 }, { status: 204 }, { status: 403, body: "denied" }]);
  try {
    const client = createGithubClient(cfg);
    assert.equal(await client.addCollaborator("a"), true);
    assert.equal(await client.addCollaborator("a"), false);
    await assert.rejects(client.addCollaborator("a"), /status 403/);
    assert.match(mock.calls[0].url, /\/repos\/own%20er\/repo\/collaborators\/a$/);
    assert.equal(JSON.parse(mock.calls[0].options.body).permission, "push");
  } finally {
    mock.restore();
  }
});

test("removeCollaborator requires a 204 response", async () => {
  const mock = mockFetch([{ status: 204 }, { status: 404, body: "missing" }]);
  try {
    const client = createGithubClient(cfg);
    await client.removeCollaborator("a");
    await assert.rejects(client.removeCollaborator("a"), /status 404/);
  } finally {
    mock.restore();
  }
});
