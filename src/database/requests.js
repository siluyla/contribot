const { STATUS, ACTIVE_SQL, DRAFT_TTL_SECONDS } = require("../constants");
const { nowSeconds } = require("../utils/time");

const WITH_REPOSITORY = `SELECT q.*, r.owner AS repository_owner, r.name AS repository_name
  FROM requests q JOIN repositories r ON r.id = q.repository_id`;

function createRequestRepository(db) {
  const statements = {
    get: db.prepare("SELECT * FROM requests WHERE id = ?"),
    activeForDiscord: db.prepare(
      `SELECT * FROM requests WHERE discord_id = ? AND repository_id = ? AND status IN ${ACTIVE_SQL} ORDER BY id DESC LIMIT 1`,
    ),
    githubTaken: db.prepare(
      `SELECT COUNT(*) AS count FROM requests WHERE github_id = ? AND discord_id <> ? AND status IN ${ACTIVE_SQL}`,
    ),
    lastRejection: db.prepare(
      "SELECT COALESCE(MAX(updated_at), 0) AS ts FROM requests WHERE discord_id = ? AND repository_id = ? AND status = ?",
    ),
    deleteDrafts: db.prepare("DELETE FROM requests WHERE discord_id = ? AND status = ?"),
    insertDraft: db.prepare(
      "INSERT INTO requests (repository_id, discord_id, discord_tag, github_login, github_id, reason, links, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    ),
    transition: db.prepare(
      "UPDATE requests SET status = ?, reviewer_id = ?, reject_reason = ?, updated_at = ? WHERE id = ? AND status = ?",
    ),
    approve: db.prepare(
      "UPDATE requests SET status = ?, reviewer_id = ?, role_pending = ?, updated_at = ? WHERE id = ? AND status = ?",
    ),
    setRolePending: db.prepare("UPDATE requests SET role_pending = ? WHERE id = ?"),
    setReviewMessage: db.prepare("UPDATE requests SET review_message_id = ? WHERE id = ?"),
    approvedForDiscordInGuild: db.prepare(
      `${WITH_REPOSITORY} WHERE q.discord_id = ? AND q.status = ? AND r.guild_id = ? ORDER BY q.id DESC`,
    ),
    approvedByLogin: db.prepare(
      "SELECT * FROM requests WHERE repository_id = ? AND LOWER(github_login) = LOWER(?) AND status = ? ORDER BY id DESC LIMIT 1",
    ),
    markRemoved: db.prepare(
      "UPDATE requests SET status = ?, role_pending = 0, updated_at = ? WHERE repository_id = ? AND LOWER(github_login) = LOWER(?) AND status = ?",
    ),
    listApproved: db.prepare(
      `${WITH_REPOSITORY} WHERE q.repository_id = ? AND q.status = ? ORDER BY q.updated_at DESC LIMIT ?`,
    ),
    listApprovedForGuild: db.prepare(
      `${WITH_REPOSITORY} WHERE r.guild_id = ? AND q.status = ? ORDER BY q.updated_at DESC LIMIT ?`,
    ),
    allApproved: db.prepare(
      "SELECT * FROM requests WHERE repository_id = ? AND status = ? ORDER BY id ASC",
    ),
    countApproved: db.prepare(
      "SELECT COUNT(*) AS count FROM requests WHERE repository_id = ? AND status = ?",
    ),
    countApprovedForGuild: db.prepare(
      "SELECT COUNT(*) AS count FROM requests q JOIN repositories r ON r.id = q.repository_id WHERE r.guild_id = ? AND q.status = ?",
    ),
    deleteDraftById: db.prepare(
      "DELETE FROM requests WHERE id = ? AND discord_id = ? AND status = ?",
    ),
    purgeDrafts: db.prepare("DELETE FROM requests WHERE status = ? AND created_at < ?"),
    recoverStuck: db.prepare("UPDATE requests SET status = ?, updated_at = ? WHERE status = ?"),
  };

  const replaceDraft = db.transaction((repositoryId, discordId, tag, user, reason, links) => {
    statements.deleteDrafts.run(discordId, STATUS.draft);
    const now = nowSeconds();
    return statements.insertDraft.run(
      repositoryId,
      discordId,
      tag,
      user.login,
      user.id,
      reason,
      links,
      STATUS.draft,
      now,
      now,
    ).lastInsertRowid;
  });

  return {
    get: (id) => statements.get.get(id),

    activeForDiscord: (discordId, repositoryId) =>
      statements.activeForDiscord.get(discordId, repositoryId),

    githubTaken: (githubId, discordId) => statements.githubTaken.get(githubId, discordId).count > 0,

    lastRejection: (discordId, repositoryId) =>
      statements.lastRejection.get(discordId, repositoryId, STATUS.rejected).ts,

    createDraft: (repositoryId, discordId, tag, user, reason, links) =>
      Number(replaceDraft(repositoryId, discordId, tag, user, reason, links)),

    transition: (id, from, to, reviewer = "", reason = "") =>
      statements.transition.run(to, reviewer, reason, nowSeconds(), id, from).changes === 1,

    markApproved: (id, reviewer, rolePending) =>
      statements.approve.run(
        STATUS.approved,
        reviewer,
        rolePending ? 1 : 0,
        nowSeconds(),
        id,
        STATUS.processing,
      ).changes === 1,

    setRolePending: (id, pending) => statements.setRolePending.run(pending ? 1 : 0, id),

    setReviewMessage: (id, messageId) => statements.setReviewMessage.run(messageId, id),

    approvedForDiscordInGuild: (discordId, guildId) =>
      statements.approvedForDiscordInGuild.all(discordId, STATUS.approved, guildId),

    approvedByLogin: (repositoryId, login) =>
      statements.approvedByLogin.get(repositoryId, login, STATUS.approved),

    markRemoved: (repositoryId, login) =>
      statements.markRemoved.run(STATUS.removed, nowSeconds(), repositoryId, login, STATUS.approved)
        .changes,

    listApproved: (repositoryId, limit) =>
      statements.listApproved.all(repositoryId, STATUS.approved, limit),

    listApprovedForGuild: (guildId, limit) =>
      statements.listApprovedForGuild.all(guildId, STATUS.approved, limit),

    allApproved: (repositoryId) => statements.allApproved.all(repositoryId, STATUS.approved),

    countApproved: (repositoryId) =>
      statements.countApproved.get(repositoryId, STATUS.approved).count,

    countApprovedForGuild: (guildId) =>
      statements.countApprovedForGuild.get(guildId, STATUS.approved).count,

    deleteDraft: (id, discordId) =>
      statements.deleteDraftById.run(id, discordId, STATUS.draft).changes === 1,

    purgeDrafts: () =>
      statements.purgeDrafts.run(STATUS.draft, nowSeconds() - DRAFT_TTL_SECONDS).changes,

    recoverStuck: () =>
      statements.recoverStuck.run(STATUS.pending, nowSeconds(), STATUS.processing).changes,
  };
}

module.exports = { createRequestRepository };
