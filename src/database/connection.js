const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { ACTIVE_SQL } = require("../constants");

const SCHEMA = `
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
  CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_discord ON requests(discord_id) WHERE status IN ${ACTIVE_SQL};
  CREATE UNIQUE INDEX IF NOT EXISTS uniq_active_github ON requests(github_id) WHERE status IN ${ACTIVE_SQL};
`;

function openDatabase(file) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const connection = new Database(file);
  connection.pragma("journal_mode = WAL");
  connection.pragma("busy_timeout = 5000");
  connection.pragma("foreign_keys = ON");
  connection.exec(SCHEMA);
  return connection;
}

module.exports = { openDatabase };
