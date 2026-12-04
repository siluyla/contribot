const { INSTALLATION_STATUS, ACCESS_STATE } = require("../constants");
const { AppError } = require("../utils/errors");
const { KIND } = require("../github/errors");

function createInstallationService({ github, registry, logger }) {
  function normalize(data) {
    if (!data || !data.account || !data.id) throw new AppError("installation_invalid");
    return {
      installationId: data.id,
      accountId: data.account.id,
      accountLogin: data.account.login,
      accountType: data.account.type,
      suspended: Boolean(data.suspended_at),
      administration: (data.permissions && data.permissions.administration) || "",
    };
  }

  async function inspect(installationId) {
    try {
      return normalize(await github.getInstallation(installationId));
    } catch (err) {
      if (err.kind === KIND.notFound || err.kind === KIND.uninstalled) {
        throw new AppError("installation_not_found");
      }
      throw err;
    }
  }

  function store(info, status) {
    registry.upsertInstallation({
      installationId: info.installationId,
      accountId: info.accountId,
      accountLogin: info.accountLogin,
      accountType: info.accountType,
      status,
    });
    return registry.getInstallation(info.installationId);
  }

  async function register(installationId) {
    const info = await inspect(installationId);
    if (info.suspended) throw new AppError("installation_suspended");
    if (info.administration !== "write") throw new AppError("missing_permission");
    return { installation: store(info, INSTALLATION_STATUS.active), info };
  }

  async function refresh(installationId) {
    const known = registry.getInstallation(installationId);
    if (!known) throw new AppError("installation_not_found");
    let info;
    try {
      info = await inspect(installationId);
    } catch (err) {
      if (err.code === "installation_not_found") {
        registry.setInstallationStatus(installationId, INSTALLATION_STATUS.removed);
        github.forgetInstallation(installationId);
        return { installation: registry.getInstallation(installationId), info: null };
      }
      throw err;
    }
    const status = info.suspended ? INSTALLATION_STATUS.suspended : INSTALLATION_STATUS.active;
    if (status !== INSTALLATION_STATUS.active) github.forgetInstallation(installationId);
    return { installation: store(info, status), info };
  }

  async function reconcile(installationId) {
    const { installation, info } = await refresh(installationId);
    const result = { installation, info, total: 0, renamed: 0, inaccessible: 0, recovered: 0 };
    if (installation.status !== INSTALLATION_STATUS.active) return result;

    const accessible = await github.listInstallationRepositories(installationId);
    const byId = new Map(accessible.map((row) => [row.id, row]));
    result.total = accessible.length;

    for (const repository of registry.listForInstallation(installationId)) {
      const live = byId.get(repository.github_repository_id);
      if (!live) {
        if (repository.access_state !== ACCESS_STATE.inaccessible) {
          registry.updateRepository(repository.id, { access_state: ACCESS_STATE.inaccessible });
          logger.warn(`repository ${repository.id} is no longer accessible to its installation`);
        }
        result.inaccessible++;
        continue;
      }
      if (repository.access_state !== ACCESS_STATE.ok) {
        registry.updateRepository(repository.id, { access_state: ACCESS_STATE.ok });
        result.recovered++;
      }
      if (live.owner !== repository.owner || live.name !== repository.name) {
        registry.setIdentity(repository.id, live.owner, live.name);
        result.renamed++;
      }
    }
    return result;
  }

  async function findRepository(installationId, owner, name) {
    const accessible = await github.listInstallationRepositories(installationId);
    return accessible.find(
      (row) =>
        row.owner.toLowerCase() === owner.toLowerCase() &&
        row.name.toLowerCase() === name.toLowerCase(),
    );
  }

  function unavailableReason(repository) {
    if (!repository.enabled) return "disabled";
    const installation = registry.getInstallation(repository.installation_id);
    if (!installation || installation.status === INSTALLATION_STATUS.removed) {
      return "installation_removed";
    }
    if (installation.status === INSTALLATION_STATUS.suspended) return "installation_suspended";
    if (repository.access_state !== ACCESS_STATE.ok) return "inaccessible";
    return null;
  }

  function noteFailure(repository, err) {
    if (!err || !repository) return;
    if (err.kind === KIND.uninstalled) {
      registry.setInstallationStatus(repository.installation_id, INSTALLATION_STATUS.removed);
      github.forgetInstallation(repository.installation_id);
      logger.warn(`installation ${repository.installation_id} was uninstalled`);
    } else if (err.kind === KIND.suspended) {
      registry.setInstallationStatus(repository.installation_id, INSTALLATION_STATUS.suspended);
      github.forgetInstallation(repository.installation_id);
      logger.warn(`installation ${repository.installation_id} is suspended`);
    }
  }

  return {
    inspect,
    register,
    refresh,
    reconcile,
    findRepository,
    unavailableReason,
    noteFailure,
  };
}

module.exports = { createInstallationService };
