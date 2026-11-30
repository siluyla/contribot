const { STATUS, ACTIVE_SQL, DRAFT_TTL_SECONDS } = require("../constants");
const { nowSeconds } = require("../utils/time");

function createRequestRepository(db) {
  const statements = {
    get: db.prepare("SELECT * FROM requests WHERE id = ?"),
    activeForDiscord: db.prepare(
      `SELECT * FROM requests WHERE discord_id = ? AND status IN ${ACTIVE_SQL} ORDER BY id DESC LIMIT 1`,
    ),
    githubTaken: db.prepare(
      `SELECT COUNT(*) AS count FROM requests WHERE github_id = ? AND discord_id <> ? AND status IN ${ACTIVE_SQL}`,
    ),
    lastRejection: db.prepare(
      "SELECT COALESCE(MAX(updated_at), 0) AS ts FROM requests WHERE discord_id = ? AND status = ?",
    ),
    deleteDrafts: db.prepare("DELETE FROM requests WHERE discord_id = ? AND status = ?"),
    insertDraft: db.prepare(
      "INSERT INTO requests (discord_id, discord_tag, github_login, github_id, reason, links, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    ),
    transition: db.prepare(
      "UPDATE requests SET status = ?, reviewer_id = ?, reject_reason = ?, updated_at = ? WHERE id = ? AND status = ?",
    ),
    setReviewMessage: db.prepare("UPDATE requests SET review_message_id = ? WHERE id = ?"),
    approvedForDiscord: db.prepare(
      "SELECT * FROM requests WHERE discord_id = ? AND status = ? ORDER BY id DESC LIMIT 1",
    ),
    approvedByLogin: db.prepare(
      "SELECT * FROM requests WHERE LOWER(github_login) = LOWER(?) AND status = ? ORDER BY id DESC LIMIT 1",
    ),
    markRemoved: db.prepare(
      "UPDATE requests SET status = ?, updated_at = ? WHERE LOWER(github_login) = LOWER(?) AND status = ?",
    ),
    listApproved: db.prepare(
      "SELECT * FROM requests WHERE status = ? ORDER BY updated_at DESC LIMIT ?",
    ),
    allApproved: db.prepare("SELECT * FROM requests WHERE status = ? ORDER BY id ASC"),
    countApproved: db.prepare("SELECT COUNT(*) AS count FROM requests WHERE status = ?"),
    deleteDraftById: db.prepare(
      "DELETE FROM requests WHERE id = ? AND discord_id = ? AND status = ?",
    ),
    purgeDrafts: db.prepare("DELETE FROM requests WHERE status = ? AND created_at < ?"),
    recoverStuck: db.prepare("UPDATE requests SET status = ?, updated_at = ? WHERE status = ?"),
  };

  const replaceDraft = db.transaction((discordId, tag, user, reason, links) => {
    statements.deleteDrafts.run(discordId, STATUS.draft);
    const now = nowSeconds();
    return statements.insertDraft.run(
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

    activeForDiscord: (discordId) => statements.activeForDiscord.get(discordId),

    githubTaken: (githubId, discordId) => statements.githubTaken.get(githubId, discordId).count > 0,

    lastRejection: (discordId) => statements.lastRejection.get(discordId, STATUS.rejected).ts,

    createDraft: (discordId, tag, user, reason, links) =>
      Number(replaceDraft(discordId, tag, user, reason, links)),

    transition: (id, from, to, reviewer = "", reason = "") =>
      statements.transition.run(to, reviewer, reason, nowSeconds(), id, from).changes === 1,

    setReviewMessage: (id, messageId) => statements.setReviewMessage.run(messageId, id),

    approvedForDiscord: (discordId) =>
      statements.approvedForDiscord.get(discordId, STATUS.approved),

    approvedByLogin: (login) => statements.approvedByLogin.get(login, STATUS.approved),

    markRemoved: (login) =>
      statements.markRemoved.run(STATUS.removed, nowSeconds(), login, STATUS.approved).changes,

    listApproved: (limit) => statements.listApproved.all(STATUS.approved, limit),

    allApproved: () => statements.allApproved.all(STATUS.approved),

    countApproved: () => statements.countApproved.get(STATUS.approved).count,

    deleteDraft: (id, discordId) =>
      statements.deleteDraftById.run(id, discordId, STATUS.draft).changes === 1,

    purgeDrafts: () =>
      statements.purgeDrafts.run(STATUS.draft, nowSeconds() - DRAFT_TTL_SECONDS).changes,

    recoverStuck: () =>
      statements.recoverStuck.run(STATUS.pending, nowSeconds(), STATUS.processing).changes,
  };
}

module.exports = { createRequestRepository };
