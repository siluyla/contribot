const test = require("node:test");
const assert = require("node:assert/strict");
const { revokeAccess } = require("../src/services/access");

function build({ removeError, roleResult = "revoked", enabled = true } = {}) {
  const calls = [];
  const ctx = {
    github: {
      removeCollaborator: async (login) => {
        calls.push(["github", login]);
        if (removeError) throw removeError;
      },
    },
    repo: { markRemoved: (login) => calls.push(["db", login]) },
    roles: {
      enabled,
      revoke: async (guild, id) => {
        calls.push(["role", id]);
        if (roleResult instanceof Error) throw roleResult;
        return roleResult;
      },
    },
    logger: { error: () => {} },
  };
  const interaction = { guild: {} };
  return { ctx, interaction, calls };
}

test("revokeAccess removes github access, database state and the role", async () => {
  const { ctx, interaction, calls } = build();
  const result = await revokeAccess(ctx, interaction, "octocat", { discord_id: "1" });
  assert.equal(result, "revoked");
  assert.deepEqual(calls, [
    ["github", "octocat"],
    ["db", "octocat"],
    ["role", "1"],
  ]);
});

test("revokeAccess stops before touching state when github fails", async () => {
  const { ctx, interaction, calls } = build({ removeError: new Error("denied") });
  await assert.rejects(revokeAccess(ctx, interaction, "octocat", { discord_id: "1" }), /denied/);
  assert.deepEqual(calls, [["github", "octocat"]]);
});

test("revokeAccess reports role failures without throwing", async () => {
  const { ctx, interaction } = build({ roleResult: new Error("missing permissions") });
  assert.equal(await revokeAccess(ctx, interaction, "octocat", { discord_id: "1" }), "failed");
});

test("revokeAccess skips roles without a record or when disabled", async () => {
  const noRecord = build();
  assert.equal(
    await revokeAccess(noRecord.ctx, noRecord.interaction, "octocat", undefined),
    "skipped",
  );
  const disabled = build({ enabled: false });
  assert.equal(
    await revokeAccess(disabled.ctx, disabled.interaction, "octocat", { discord_id: "1" }),
    "skipped",
  );
});
