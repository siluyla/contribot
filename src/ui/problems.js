const { COLOR } = require("../constants");
const { notice } = require("./embeds");

const PROBLEMS = Object.freeze({
  not_found: ["Repository Not Found", "That repository is not configured for this server."],
  none: [
    "No Repository Available",
    "No repository is set up for contributor requests in this server yet.",
  ],
  ambiguous: [
    "Choose a Repository",
    "This server has several repositories. Pick one with the repository option.",
  ],
  outdated_panel: [
    "Outdated Panel",
    "This panel is out of date. Ask a maintainer to post a new one.",
  ],
  disabled: [
    "Applications Closed",
    "This repository is not accepting contributor requests right now.",
  ],
  inaccessible: [
    "Repository Unavailable",
    "The GitHub App can no longer reach this repository. A maintainer needs to check the installation.",
  ],
  installation_suspended: [
    "Installation Suspended",
    "The GitHub App installation for this repository is suspended.",
  ],
  installation_removed: [
    "Installation Removed",
    "The GitHub App was uninstalled from the account that owns this repository.",
  ],
  installation_not_found: [
    "Installation Not Found",
    "GitHub does not know that installation for this app. Check the ID and that the app is installed.",
  ],
  installation_required: [
    "Choose an Installation",
    "Several or no active installations exist. Pick one with the installation option.",
  ],
  installation_invalid: [
    "Installation Unreadable",
    "GitHub returned an installation without an account.",
  ],
  installation_in_use: [
    "Installation In Use",
    "Remove or move its repositories before removing the installation.",
  ],
  missing_permission: [
    "Missing Permission",
    "The installation needs Administration read and write access. Accept the permission update on GitHub and run the command again.",
  ],
  invalid_repository: ["Invalid Repository", "Use the form owner/name or just the name."],
  invalid_permission: ["Invalid Permission", "Use pull, triage, push, maintain or admin."],
  repository_not_accessible: [
    "Repository Not Accessible",
    "The installation cannot see that repository. Add it to the installation's selected repositories on GitHub.",
  ],
  already_configured: ["Already Configured", "That repository is already configured."],
  channel_invalid: ["Invalid Channel", "Choose a text or announcement channel in this server."],
  channel_permissions: [
    "Channel Not Usable",
    "The bot needs View Channel, Send Messages and Embed Links in that channel.",
  ],
  role_not_found: ["Role Not Found", "The contributor role does not exist in this server."],
  role_invalid: ["Invalid Role", "That role cannot be used as a contributor role."],
  role_not_editable: [
    "Role Not Manageable",
    "Move the bot role above the contributor role and give it Manage Roles.",
  ],
  roles_disabled: ["Roles Disabled", "Role management is turned off for this bot."],
  nothing_to_change: ["Nothing to Change", "Provide at least one option to update."],
  repository_in_use: [
    "Repository In Use",
    "It still has pending requests or active contributors. Remove or resolve them first, or disable the repository instead.",
  ],
  repository_has_history: [
    "Repository Has History",
    "It has past requests that are kept for the record. Disable it instead of removing it.",
  ],
});

const GITHUB_FAILURES = Object.freeze({
  permission:
    "GitHub refused the request. Check that the GitHub App has Administration read and write access to this repository.",
  not_found:
    "GitHub could not find the repository or the account. Check that the app is installed on the repository.",
  uninstalled: "The GitHub App was uninstalled from this account.",
  suspended: "The GitHub App installation is suspended.",
  rate_limit: "GitHub rate limit reached. Try again in a few minutes.",
  validation:
    "GitHub rejected the request, for example because the account cannot be invited to this repository.",
  transient: "GitHub could not be reached. Please try again shortly.",
  auth: "The bot could not authenticate with GitHub. A maintainer needs to check the GitHub App credentials.",
});

function problem(code) {
  const entry = PROBLEMS[code];
  if (!entry) return null;
  return notice(entry[0], entry[1], COLOR.danger);
}

function githubFailure(title, err) {
  const text = GITHUB_FAILURES[err && err.kind] || "GitHub could not complete the request.";
  return notice(title, text, COLOR.danger);
}

module.exports = { problem, githubFailure };
