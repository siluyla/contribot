const { loadConfig, loadEnvFile } = require("./config");
const { openDatabase } = require("./database/connection");
const { createRequestRepository } = require("./database/requests");
const { createGithubClient } = require("./services/github");
const { createRoleService } = require("./services/roles");
const { createSyncService } = require("./services/sync");
const { createThrottle } = require("./services/throttle");
const logger = require("./utils/logger");

function createContext(env = process.env) {
  const cfg = loadConfig(env);
  const db = openDatabase(cfg.dbPath);
  const repo = createRequestRepository(db);

  const recovered = repo.recoverStuck();
  if (recovered > 0) logger.info(`returned ${recovered} interrupted request(s) to pending`);
  repo.purgeDrafts();

  const ctx = {
    cfg,
    db,
    repo,
    github: createGithubClient(cfg),
    roles: createRoleService(cfg),
    throttle: createThrottle(),
    logger,
  };
  ctx.sync = createSyncService(ctx);
  return ctx;
}

module.exports = { createContext, loadEnvFile };
