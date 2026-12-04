const { MessageFlags } = require("discord.js");

const STATUS = Object.freeze({
  draft: "draft",
  pending: "pending",
  processing: "processing",
  approved: "approved",
  rejected: "rejected",
  removed: "removed",
});

const INSTALLATION_STATUS = Object.freeze({
  active: "active",
  suspended: "suspended",
  removed: "removed",
});

const ACCESS_STATE = Object.freeze({
  ok: "ok",
  inaccessible: "inaccessible",
});

const ACTIVE_STATUSES = Object.freeze([STATUS.pending, STATUS.processing, STATUS.approved]);
const ACTIVE_SQL = `(${ACTIVE_STATUSES.map((status) => `'${status}'`).join(",")})`;

const COLOR = Object.freeze({
  info: 0x5865f2,
  success: 0x2ecc71,
  danger: 0xe74c3c,
  warn: 0xf1c40f,
});

const DRAFT_TTL_SECONDS = 15 * 60;
const DRAFT_PURGE_INTERVAL_MS = 10 * 60 * 1000;
const SUBMIT_GAP_MS = 10 * 1000;
const GITHUB_TIMEOUT_MS = 15 * 1000;
const GITHUB_MAX_BODY = 1 << 20;
const VALID_PERMISSIONS = Object.freeze(["pull", "triage", "push", "maintain", "admin"]);
const LOGIN_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-[A-Za-z0-9]){0,38}$/;
const GITHUB_URL_PREFIXES = Object.freeze([
  "@",
  "https://github.com/",
  "http://github.com/",
  "github.com/",
]);
const EPHEMERAL = MessageFlags.Ephemeral;
const COMPONENTS_V2 = MessageFlags.IsComponentsV2;
const PANEL_THUMBNAIL =
  "https://raw.githubusercontent.com/siluyla/.github/refs/heads/main/profile/lula.webp";
const PERMISSION_LABEL = Object.freeze({
  pull: "Read",
  triage: "Triage",
  push: "Write",
  maintain: "Maintain",
  admin: "Admin",
});
const INVITATION_DAYS = 7;

const ID = Object.freeze({
  register: "register",
  registerModal: "register_modal",
  draftConfirm: "draft_confirm",
  draftCancel: "draft_cancel",
  reviewAccept: "review_accept",
  reviewReject: "review_reject",
  rejectModal: "reject_modal",
  leaveConfirm: "leave_confirm",
  leaveCancel: "leave_cancel",
});

module.exports = {
  STATUS,
  INSTALLATION_STATUS,
  ACCESS_STATE,
  ACTIVE_STATUSES,
  ACTIVE_SQL,
  COLOR,
  DRAFT_TTL_SECONDS,
  DRAFT_PURGE_INTERVAL_MS,
  SUBMIT_GAP_MS,
  GITHUB_TIMEOUT_MS,
  GITHUB_MAX_BODY,
  VALID_PERMISSIONS,
  LOGIN_PATTERN,
  GITHUB_URL_PREFIXES,
  EPHEMERAL,
  COMPONENTS_V2,
  PANEL_THUMBNAIL,
  PERMISSION_LABEL,
  INVITATION_DAYS,
  ID,
};
