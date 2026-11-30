const { STATUS, COLOR } = require("../constants");
const { nowSeconds } = require("../utils/time");
const { notice } = require("../ui/embeds");

function blockingNotice(ctx, discordId) {
  const { repo, cfg } = ctx;
  const active = repo.activeForDiscord(discordId);
  if (active) {
    if (active.status === STATUS.approved) {
      return notice(
        "Registration Complete",
        `The GitHub account **${active.github_login}** already has contributor access.`,
        COLOR.success,
      );
    }
    return notice(
      "Request Under Review",
      `Your request for **${active.github_login}** is waiting for review by the maintainers.`,
      COLOR.warn,
    );
  }
  if (cfg.cooldownSeconds > 0) {
    const last = repo.lastRejection(discordId);
    if (last > 0) {
      const next = last + cfg.cooldownSeconds;
      if (nowSeconds() < next) {
        return notice("Please Wait", `You can submit a new request <t:${next}:R>.`, COLOR.warn);
      }
    }
  }
  return null;
}

module.exports = { blockingNotice };
