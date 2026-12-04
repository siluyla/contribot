const { STATUS, COLOR } = require("../constants");
const { nowSeconds } = require("../utils/time");
const { notice } = require("../ui/embeds");
const { label } = require("./scope");

function blockingNotice(ctx, discordId, repository) {
  const { requests, cfg } = ctx;
  const active = requests.activeForDiscord(discordId, repository.id);
  if (active) {
    if (active.status === STATUS.approved) {
      return notice(
        "Registration Complete",
        `The GitHub account **${active.github_login}** already has contributor access to **${label(repository)}**.`,
        COLOR.success,
      );
    }
    return notice(
      "Request Under Review",
      `Your request for **${active.github_login}** to join **${label(repository)}** is waiting for review by the maintainers.`,
      COLOR.warn,
    );
  }
  if (cfg.cooldownSeconds > 0) {
    const last = requests.lastRejection(discordId, repository.id);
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
