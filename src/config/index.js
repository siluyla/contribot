const crypto = require("node:crypto");
const fs = require("node:fs");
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

function envList(env, key) {
  return envOr(env, key, "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function loadEnvFile(env = process.env) {
  try {
    process.loadEnvFile(envOr(env, "ENV_FILE", ".env"));
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
}

function readPrivateKey(env) {
  const file = envOr(env, "GITHUB_APP_PRIVATE_KEY_PATH", "");
  let value = envOr(env, "GITHUB_APP_PRIVATE_KEY", "");
  if (!value && file) {
    try {
      value = fs.readFileSync(file, "utf8").trim();
    } catch {
      throw new Error("GITHUB_APP_PRIVATE_KEY_PATH could not be read");
    }
  }
  if (!value) return "";
  if (!value.includes("BEGIN")) {
    const decoded = Buffer.from(value, "base64").toString("utf8");
    if (decoded.includes("BEGIN")) value = decoded;
  }
  const pem = value.replace(/\\n/g, "\n");
  try {
    crypto.createPrivateKey(pem);
  } catch {
    throw new Error("GITHUB_APP_PRIVATE_KEY is not a valid PEM private key");
  }
  return pem;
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

  const legacyOwner = envOr(env, "GITHUB_OWNER", "");
  const legacyRepo = envOr(env, "GITHUB_REPO", "");

  const config = {
    discordToken: required("DISCORD_TOKEN"),
    githubAppId: required("GITHUB_APP_ID"),
    githubAppSlug: envOr(env, "GITHUB_APP_SLUG", ""),
    defaultPermission: envOr(
      env,
      "GITHUB_DEFAULT_PERMISSION",
      envOr(env, "GITHUB_PERMISSION", "push"),
    ).toLowerCase(),
    adminRole: envOr(env, "ADMIN_ROLE_ID", ""),
    ownerIds: Object.freeze(envList(env, "OWNER_USER_IDS")),
    guildId: envOr(env, "GUILD_ID", ""),
    dbPath: envOr(env, "DB_PATH", "data/contributors.db"),
    cooldownSeconds: hours * 3600,
    syncIntervalMinutes: syncMinutes,
    manageRole: envBool(env, "MANAGE_CONTRIBUTOR_ROLE", true),
    contributorRoleName: envOr(env, "CONTRIBUTOR_ROLE_NAME", "Contributor"),
    legacyRepository: legacyOwner && legacyRepo ? `${legacyOwner}/${legacyRepo}` : "",
  };

  if (missing.length > 0) {
    throw new Error(`missing required environment variables: ${missing.join(", ")}`);
  }

  const privateKey = readPrivateKey(env);
  if (!privateKey) {
    throw new Error(
      "missing required environment variables: GITHUB_APP_PRIVATE_KEY or GITHUB_APP_PRIVATE_KEY_PATH",
    );
  }
  Object.defineProperty(config, "githubPrivateKey", {
    value: privateKey,
    enumerable: false,
  });

  if (!VALID_PERMISSIONS.includes(config.defaultPermission)) {
    throw new Error(
      `GITHUB_DEFAULT_PERMISSION must be one of ${VALID_PERMISSIONS.join(", ")} (got "${config.defaultPermission}")`,
    );
  }
  if (envOr(env, "GITHUB_TOKEN", "")) {
    logger.warn(
      "GITHUB_TOKEN is no longer used, authentication is done with the GitHub App; remove it from the environment",
    );
  }
  return Object.freeze(config);
}

module.exports = { loadConfig, loadEnvFile };
