const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const { openDatabase } = require("../src/database/connection");
const { createRegistry } = require("../src/database/registry");
const { createRequestRepository } = require("../src/database/requests");
const { TARGET_VERSION } = require("../src/database/migrations");

const OLD_SCHEMA = `
  CREATE TABLE IF NOT EXISTS requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    discord_id TEXT NOT NULL,
    discord_tag TEXT NOT NULL,
    github_login TEXT NOT NULL,
    github_id INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    links TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL,
    review_message_id TEXT NOT NULL DEFAULT '',
    reviewer_id TEXT NOT NULL DEFAULT '',
    reject_reason TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_requests_discord ON requests(discord_id, status);
  CREATE INDEX IF NOT EXISTS idx_requests_github ON requests(github_id, status);
  CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_discord ON requests(discord_id) WHERE status IN ('pending','processing','approved');
  CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_github ON requests(github_id) WHERE status IN ('pending','processing','approved');
`;

function legacyDatabase() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "contribot-"));
  const file = path.join(dir, "contributors.db");
  const old = new Database(file);
  old.pragma("journal_mode = WAL");
  old.exec(OLD_SCHEMA);
  const insert = old.prepare(
    "INSERT INTO requests (discord_id, discord_tag, github_login, github_id, reason, links, status, review_message_id, reviewer_id, reject_reason, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  insert.run("1", "ada", "alice", 1001, "build", "", "approved", "m1", "9", "", 100, 200);
  insert.run("2", "bo", "bob", 1002, "fix", "https://x", "pending", "m2", "", "", 110, 110);
  insert.run("3", "cy", "carol", 1003, "ui", "", "rejected", "m3", "9", "no", 120, 220);
  insert.run("4", "di", "dan", 1004, "docs", "", "removed", "m4", "9", "", 130, 230);
  insert.run("5", "ed", "eve", 1005, "tmp", "", "draft", "", "", "", 140, 140);
  old.close();
  return { dir, file };
}

test("an existing database migrates without losing any record", () => {
  const { file } = legacyDatabase();
  const db = openDatabase(file, { legacyRepository: "siluyla/lula" });
  assert.equal(db.pragma("user_version", { simple: true }), TARGET_VERSION);

  const rows = db.prepare("SELECT * FROM requests ORDER BY id").all();
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((row) => [row.github_login, row.status, row.reviewer_id, row.reject_reason]),
    [
      ["alice", "approved", "9", ""],
      ["bob", "pending", "", ""],
      ["carol", "rejected", "9", "no"],
      ["dan", "removed", "9", ""],
      ["eve", "draft", "", ""],
    ],
  );
  assert.ok(rows.every((row) => row.repository_id === null && row.role_pending === 0));
  assert.equal(rows[0].review_message_id, "m1");
  assert.equal(rows[2].updated_at, 220);
  db.close();
});

test("the migration keeps a backup of the previous file", () => {
  const { dir, file } = legacyDatabase();
  const before = fs.readFileSync(file);
  openDatabase(file).close();
  const backups = fs.readdirSync(dir).filter((name) => name.endsWith(".bak"));
  assert.equal(backups.length, 1);
  const copy = new Database(path.join(dir, backups[0]), { readonly: true });
  assert.equal(copy.prepare("SELECT COUNT(*) AS n FROM requests").get().n, 5);
  assert.equal(copy.pragma("user_version", { simple: true }), 0);
  copy.close();
  assert.ok(before.length > 0);
});

test("opening a migrated database again changes nothing", () => {
  const { dir, file } = legacyDatabase();
  openDatabase(file, { legacyRepository: "siluyla/lula" }).close();
  const again = openDatabase(file);
  assert.equal(again.prepare("SELECT COUNT(*) AS n FROM requests").get().n, 5);
  assert.equal(fs.readdirSync(dir).filter((name) => name.endsWith(".bak")).length, 1);
  again.close();
});

test("a fresh database is created at the current version without a backup", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "contribot-"));
  const file = path.join(dir, "fresh.db");
  const db = openDatabase(file);
  assert.equal(db.pragma("user_version", { simple: true }), TARGET_VERSION);
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
    .all()
    .map((row) => row.name);
  for (const name of ["requests", "repositories", "github_installations", "meta"]) {
    assert.ok(tables.includes(name), name);
  }
  assert.equal(fs.readdirSync(dir).filter((entry) => entry.endsWith(".bak")).length, 0);
  db.close();
});

test("legacy requests are adopted by the matching repository", () => {
  const { file } = legacyDatabase();
  const db = openDatabase(file, { legacyRepository: "SiLuyla/Lula" });
  const registry = createRegistry(db);
  const requests = createRequestRepository(db);
  assert.equal(registry.unassignedCount(), 4);
  assert.equal(registry.legacyRepository(), "SiLuyla/Lula");

  registry.upsertInstallation({
    installationId: 100,
    accountId: 1,
    accountLogin: "siluyla",
    accountType: "Organization",
  });
  const other = registry.addRepository({
    installationId: 100,
    githubRepositoryId: 12,
    owner: "siluyla",
    name: "contribot",
    permission: "push",
    guildId: "g1",
    reviewChannelId: "c1",
    contributorRoleId: "",
  });
  assert.equal(registry.unassignedCount(), 4);
  assert.equal(requests.countApproved(other.id), 0);

  const lula = registry.addRepository(
    {
      installationId: 100,
      githubRepositoryId: 11,
      owner: "siluyla",
      name: "lula",
      permission: "push",
      guildId: "g1",
      reviewChannelId: "c1",
      contributorRoleId: "",
    },
    { adoptLegacyRequests: true },
  );
  assert.equal(lula.adopted, 4);
  assert.equal(registry.unassignedCount(), 0);
  assert.equal(registry.legacyRepository(), "");
  assert.equal(requests.countApproved(lula.id), 1);
  assert.equal(requests.approvedByLogin(lula.id, "ALICE").discord_id, "1");
  assert.equal(
    db.prepare("SELECT repository_id FROM requests WHERE status = 'draft'").get().repository_id,
    null,
  );
  db.close();
});

test("no legacy marker is stored when the old repository is unknown", () => {
  const { file } = legacyDatabase();
  const db = openDatabase(file);
  assert.equal(createRegistry(db).legacyRepository(), "");
  db.close();
});

test("a legacy marker is not stored for an empty database", () => {
  const db = openDatabase(":memory:", { legacyRepository: "a/b" });
  assert.equal(createRegistry(db).legacyRepository(), "");
});

test("unassigned legacy requests still enforce one active request each", () => {
  const { file } = legacyDatabase();
  const db = openDatabase(file);
  assert.throws(() =>
    db
      .prepare(
        "INSERT INTO requests (discord_id, discord_tag, github_login, github_id, status, created_at, updated_at) VALUES ('1','x','other',9,'pending',1,1)",
      )
      .run(),
  );
  db.close();
});
