const { STATUS } = require("../constants");
const { nowSeconds } = require("../utils/time");

const UPDATABLE = Object.freeze([
  "permission",
  "review_channel_id",
  "contributor_role_id",
  "enabled",
  "access_state",
]);

function createRegistry(db) {
  const statements = {
    upsertInstallation: db.prepare(
      `INSERT INTO github_installations (installation_id, account_id, account_login, account_type, status, created_at, updated_at)
       VALUES (@installationId, @accountId, @accountLogin, @accountType, @status, @now, @now)
       ON CONFLICT(installation_id) DO UPDATE SET
         account_id = excluded.account_id,
         account_login = excluded.account_login,
         account_type = excluded.account_type,
         status = excluded.status,
         updated_at = excluded.updated_at`,
    ),
    getInstallation: db.prepare("SELECT * FROM github_installations WHERE installation_id = ?"),
    listInstallations: db.prepare(
      `SELECT i.*, (SELECT COUNT(*) FROM repositories r WHERE r.installation_id = i.installation_id) AS repository_count
       FROM github_installations i ORDER BY i.account_login COLLATE NOCASE`,
    ),
    setInstallationStatus: db.prepare(
      "UPDATE github_installations SET status = ?, updated_at = ? WHERE installation_id = ?",
    ),
    deleteInstallation: db.prepare("DELETE FROM github_installations WHERE installation_id = ?"),
    insertRepository: db.prepare(
      `INSERT INTO repositories (installation_id, github_repository_id, owner, name, permission, guild_id, review_channel_id, contributor_role_id, enabled, created_at, updated_at)
       VALUES (@installationId, @githubRepositoryId, @owner, @name, @permission, @guildId, @reviewChannelId, @contributorRoleId, 1, @now, @now)`,
    ),
    getRepository: db.prepare("SELECT * FROM repositories WHERE id = ?"),
    findByGithubId: db.prepare("SELECT * FROM repositories WHERE github_repository_id = ?"),
    findBySlug: db.prepare(
      "SELECT * FROM repositories WHERE LOWER(owner) = LOWER(?) AND LOWER(name) = LOWER(?)",
    ),
    listForGuild: db.prepare(
      "SELECT * FROM repositories WHERE guild_id = ? ORDER BY LOWER(owner), LOWER(name)",
    ),
    listForInstallation: db.prepare(
      "SELECT * FROM repositories WHERE installation_id = ? ORDER BY id",
    ),
    listEnabled: db.prepare("SELECT * FROM repositories WHERE enabled = 1 ORDER BY id"),
    setIdentity: db.prepare(
      "UPDATE repositories SET owner = ?, name = ?, updated_at = ? WHERE id = ?",
    ),
    usage: db.prepare(
      "SELECT status, COUNT(*) AS count FROM requests WHERE repository_id = ? GROUP BY status",
    ),
    deleteDrafts: db.prepare("DELETE FROM requests WHERE repository_id = ? AND status = ?"),
    deleteRepository: db.prepare("DELETE FROM repositories WHERE id = ?"),
    unassigned: db.prepare(
      "SELECT COUNT(*) AS count FROM requests WHERE repository_id IS NULL AND status <> ?",
    ),
    adopt: db.prepare(
      "UPDATE requests SET repository_id = ? WHERE repository_id IS NULL AND status <> ?",
    ),
    getMeta: db.prepare("SELECT value FROM meta WHERE key = ?"),
    deleteMeta: db.prepare("DELETE FROM meta WHERE key = ?"),
  };

  const adoptLegacy = (repositoryId) => statements.adopt.run(repositoryId, STATUS.draft).changes;

  const addRepository = db.transaction((data, adopt) => {
    const id = Number(
      statements.insertRepository.run({ ...data, now: nowSeconds() }).lastInsertRowid,
    );
    let adopted = 0;
    if (adopt) {
      adopted = adoptLegacy(id);
      statements.deleteMeta.run("legacy_repository");
    }
    return { id, adopted };
  });

  const removeRepository = db.transaction((id) => {
    statements.deleteDrafts.run(id, STATUS.draft);
    return statements.deleteRepository.run(id).changes === 1;
  });

  function updateRepository(id, fields) {
    const keys = Object.keys(fields).filter((key) => UPDATABLE.includes(key));
    if (keys.length === 0) return false;
    const assignments = keys.map((key) => `${key} = @${key}`).join(", ");
    const sql = `UPDATE repositories SET ${assignments}, updated_at = @now WHERE id = @id`;
    return db.prepare(sql).run({ ...fields, id, now: nowSeconds() }).changes === 1;
  }

  return {
    upsertInstallation: (data) =>
      statements.upsertInstallation.run({ status: "active", ...data, now: nowSeconds() }),
    getInstallation: (installationId) => statements.getInstallation.get(installationId),
    listInstallations: () => statements.listInstallations.all(),
    setInstallationStatus: (installationId, status) =>
      statements.setInstallationStatus.run(status, nowSeconds(), installationId).changes === 1,
    deleteInstallation: (installationId) =>
      statements.deleteInstallation.run(installationId).changes === 1,

    addRepository: (data, { adoptLegacyRequests = false } = {}) =>
      addRepository(data, adoptLegacyRequests),
    getRepository: (id) => statements.getRepository.get(id),
    findByGithubId: (githubRepositoryId) => statements.findByGithubId.get(githubRepositoryId),
    findBySlug: (owner, name) => statements.findBySlug.get(owner, name),
    listForGuild: (guildId) => statements.listForGuild.all(guildId),
    listForInstallation: (installationId) => statements.listForInstallation.all(installationId),
    listEnabled: () => statements.listEnabled.all(),
    updateRepository,
    setIdentity: (id, owner, name) =>
      statements.setIdentity.run(owner, name, nowSeconds(), id).changes === 1,
    removeRepository,

    usage(repositoryId) {
      const counts = {};
      for (const row of statements.usage.all(repositoryId)) counts[row.status] = row.count;
      return {
        counts,
        active:
          (counts[STATUS.pending] || 0) +
          (counts[STATUS.processing] || 0) +
          (counts[STATUS.approved] || 0),
        total: Object.values(counts).reduce((sum, value) => sum + value, 0),
      };
    },

    unassignedCount: () => statements.unassigned.get(STATUS.draft).count,
    legacyRepository: () => (statements.getMeta.get("legacy_repository") || {}).value || "",
    adoptLegacyRequests: adoptLegacy,
  };
}

module.exports = { createRegistry };
