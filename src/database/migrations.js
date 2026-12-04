const BASELINE = `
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

const MULTI_REPOSITORY = `
  CREATE TABLE meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE github_installations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installation_id INTEGER NOT NULL UNIQUE,
    account_id INTEGER NOT NULL,
    account_login TEXT NOT NULL,
    account_type TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','removed')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE repositories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    installation_id INTEGER NOT NULL REFERENCES github_installations(installation_id) ON DELETE RESTRICT,
    github_repository_id INTEGER NOT NULL UNIQUE,
    owner TEXT NOT NULL,
    name TEXT NOT NULL,
    permission TEXT NOT NULL DEFAULT 'push' CHECK (permission IN ('pull','triage','push','maintain','admin')),
    guild_id TEXT NOT NULL,
    review_channel_id TEXT NOT NULL,
    contributor_role_id TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0,1)),
    access_state TEXT NOT NULL DEFAULT 'ok' CHECK (access_state IN ('ok','inaccessible')),
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX idx_repositories_installation ON repositories(installation_id);
  CREATE INDEX idx_repositories_guild ON repositories(guild_id, enabled);
  CREATE UNIQUE INDEX uniq_repositories_slug ON repositories(LOWER(owner), LOWER(name));

  ALTER TABLE requests ADD COLUMN repository_id INTEGER REFERENCES repositories(id) ON DELETE RESTRICT;
  ALTER TABLE requests ADD COLUMN role_pending INTEGER NOT NULL DEFAULT 0;

  DROP INDEX IF EXISTS uniq_active_discord;
  DROP INDEX IF EXISTS uniq_active_github;
  CREATE UNIQUE INDEX uniq_active_discord ON requests(COALESCE(repository_id, 0), discord_id) WHERE status IN ('pending','processing','approved');
  CREATE UNIQUE INDEX uniq_active_github ON requests(COALESCE(repository_id, 0), github_id) WHERE status IN ('pending','processing','approved');
  CREATE INDEX idx_requests_repository ON requests(repository_id, status);
  CREATE INDEX idx_requests_role_pending ON requests(role_pending) WHERE role_pending = 1;
`;

const MIGRATIONS = [
  {
    version: 1,
    up: (db) => db.exec(BASELINE),
  },
  {
    version: 2,
    up: (db, options) => {
      db.exec(MULTI_REPOSITORY);
      const existing = db.prepare("SELECT COUNT(*) AS count FROM requests").get().count;
      if (existing > 0 && options.legacyRepository) {
        db.prepare("INSERT INTO meta (key, value) VALUES ('legacy_repository', ?)").run(
          options.legacyRepository,
        );
      }
    },
  },
];

const TARGET_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

function currentVersion(db) {
  return db.pragma("user_version", { simple: true });
}

function pendingMigrations(db) {
  const version = currentVersion(db);
  return MIGRATIONS.filter((migration) => migration.version > version);
}

function migrate(db, options = {}) {
  for (const migration of pendingMigrations(db)) {
    const apply = db.transaction(() => {
      migration.up(db, options);
      db.pragma(`user_version = ${migration.version}`);
    });
    apply();
  }
  return currentVersion(db);
}

module.exports = { migrate, pendingMigrations, currentVersion, TARGET_VERSION };
