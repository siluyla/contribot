const { VALID_PERMISSIONS } = require("../constants");
const logger = require("../utils/logger");

function envOr(env, key, fallback) {
  const value = String(env[key] ?? "").trim();
  return value || fallback;
}

function envBool(env, key, fallback) {
  const value = envOr(env, key, "").toLowerCase();
  if (!value) return fallback;
  return ["1", "true", "yes", "on"].includes(value);
}

function loadEnvFile(env = process.env) {
  try {
    process.loadEnvFile(envOr(env, "ENV_FILE", ".env"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

function loadConfig(env = process.env) {
  const missing = [];
  const required = (key) => {
    const value = envOr(env, key, "");
    if (!value) missing.push(key);
    return value;
  };

  let hours = Number.parseInt(envOr(env, "REAPPLY_COOLDOWN_HOURS", "24"), 10);
  if (!Number.isInteger(hours) || hours < 0) {
    logger.warn("invalid REAPPLY_COOLDOWN_HOURS, using 24");
    hours = 24;
  }

  let syncMinutes = Number.parseInt(envOr(env, "SYNC_INTERVAL_MINUTES", "60"), 10);
  if (!Number.isInteger(syncMinutes) || syncMinutes < 0) {
    logger.warn("invalid SYNC_INTERVAL_MINUTES, using 60");
    syncMinutes = 60;
  }

  const config = {
    discordToken: required("DISCORD_TOKEN"),
    githubToken: required("GITHUB_TOKEN"),
    owner: required("GITHUB_OWNER"),
    repo: required("GITHUB_REPO"),
    reviewChannel: required("REVIEW_CHANNEL_ID"),
    adminRole: envOr(env, "ADMIN_ROLE_ID", ""),
    guildId: envOr(env, "GUILD_ID", ""),
    permission: envOr(env, "GITHUB_PERMISSION", "push").toLowerCase(),
    dbPath: envOr(env, "DB_PATH", "data/contributors.db"),
    cooldownSeconds: hours * 3600,
    syncIntervalMinutes: syncMinutes,
    manageRole: envBool(env, "MANAGE_CONTRIBUTOR_ROLE", true),
    contributorRoleId: envOr(env, "CONTRIBUTOR_ROLE_ID", ""),
    contributorRoleName: envOr(env, "CONTRIBUTOR_ROLE_NAME", "Contributor"),
  };

  if (missing.length > 0) {
    throw new Error(`missing required environment variables: ${missing.join(", ")}`);
  }
  if (!VALID_PERMISSIONS.includes(config.permission)) {
    throw new Error(
      `GITHUB_PERMISSION must be one of ${VALID_PERMISSIONS.join(", ")} (got "${config.permission}")`,
    );
  }
  return Object.freeze(config);
}

module.exports = { loadConfig, loadEnvFile };
