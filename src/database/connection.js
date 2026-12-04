const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const { migrate, pendingMigrations, currentVersion, TARGET_VERSION } = require("./migrations");

function hasUserData(connection) {
  const table = connection
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'requests'")
    .get();
  if (!table) return false;
  return connection.prepare("SELECT COUNT(*) AS count FROM requests").get().count > 0;
}

function backupBeforeMigration(connection, file) {
  if (file === ":memory:") return null;
  if (pendingMigrations(connection).length === 0 || !hasUserData(connection)) return null;
  const target = `${file}.v${currentVersion(connection)}-to-v${TARGET_VERSION}.bak`;
  if (fs.existsSync(target)) return target;
  connection.pragma("wal_checkpoint(TRUNCATE)");
  fs.copyFileSync(file, target);
  return target;
}

function openDatabase(file, options = {}) {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const connection = new Database(file);
  connection.pragma("journal_mode = WAL");
  connection.pragma("busy_timeout = 5000");
  connection.pragma("foreign_keys = ON");
  backupBeforeMigration(connection, file);
  migrate(connection, options);
  return connection;
}

module.exports = { openDatabase };
