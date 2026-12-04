const { loadConfig, loadEnvFile } = require("./config");
const { openDatabase } = require("./database/connection");
const { createRequestRepository } = require("./database/requests");
const { createRegistry } = require("./database/registry");
const { createGithubClient } = require("./services/github");
const { createRoleService } = require("./services/roles");
const { createSyncService } = require("./services/sync");
const { createInstallationService } = require("./services/installations");
const { createThrottle } = require("./services/throttle");
const logger = require("./utils/logger");

function createContext(env = process.env) {
  const cfg = loadConfig(env);
  const db = openDatabase(cfg.dbPath, { legacyRepository: cfg.legacyRepository });
  const requests = createRequestRepository(db);
  const registry = createRegistry(db);

  const recovered = requests.recoverStuck();
  if (recovered > 0) logger.info(`returned ${recovered} interrupted request(s) to pending`);
  requests.purgeDrafts();

  const unassigned = registry.unassignedCount();
  if (unassigned > 0) {
    logger.warn(
      `${unassigned} request(s) from before the multi-repository upgrade are not linked to a repository yet. Run /repository add for ${registry.legacyRepository() || "their repository"} (use adopt_legacy if it was not detected automatically)`,
    );
  }

  const ctx = {
    cfg,
    db,
    requests,
    registry,
    github: createGithubClient({ appId: cfg.githubAppId, privateKey: cfg.githubPrivateKey }),
    roles: createRoleService(cfg),
    throttle: createThrottle(),
    logger,
  };
  ctx.installations = createInstallationService(ctx);
  ctx.sync = createSyncService(ctx);
  return ctx;
}

module.exports = { createContext, loadEnvFile };
