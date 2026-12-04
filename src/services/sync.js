const { COLOR, INVITATION_DAYS } = require("../constants");
const { nowSeconds, sleep } = require("../utils/time");
const { resolveGuild } = require("../utils/guild");
const { notice } = require("../ui/embeds");
const { sendDirectMessage } = require("./review");
const { grantContributorRole } = require("./approval");
const { label } = require("./scope");

const GRACE_SECONDS = 300;
const STEP_DELAY_MS = 300;
const FIRST_RUN_DELAY_MS = 60 * 1000;
const UNKNOWN_MEMBER_CODES = new Set([10007, 10013]);

function createSyncService(ctx, stepDelayMs = STEP_DELAY_MS) {
  const { cfg, requests, registry, github, roles, installations, logger } = ctx;
  let running = false;
  let firstRun;
  let interval;

  async function hasLeft(guild, discordId) {
    try {
      await guild.members.fetch(discordId);
      return false;
    } catch (err) {
      if (UNKNOWN_MEMBER_CODES.has(err.code)) return true;
      throw err;
    }
  }

  async function announce(client, repository, embed) {
    try {
      const channel = await client.channels.fetch(repository.review_channel_id);
      await channel.send({ embeds: [embed] });
    } catch (err) {
      logger.error("sync notice:", err);
    }
  }

  async function handleLeftServer(client, repository, record) {
    try {
      await github.removeCollaborator(repository, record.github_login);
    } catch (err) {
      logger.error("sync remove collaborator:", err);
      installations.noteFailure(repository, err);
      return false;
    }
    requests.markRemoved(repository.id, record.github_login);
    await announce(
      client,
      repository,
      notice(
        "Contributor Left the Server",
        `<@${record.discord_id}> left the server, so access to **${label(repository)}** for **${record.github_login}** was removed.`,
        COLOR.warn,
      ),
    );
    return true;
  }

  async function handleLostAccess(client, repository, guild, record) {
    requests.markRemoved(repository.id, record.github_login);
    if (guild && roles.enabled) {
      try {
        await roles.revoke(guild, record.discord_id, repository.contributor_role_id);
      } catch (err) {
        logger.error("sync revoke role:", err);
      }
    }
    await announce(
      client,
      repository,
      notice(
        "Access Lapsed",
        `**${record.github_login}** (<@${record.discord_id}>) no longer has access to **${label(repository)}** and no invitation is pending. The request was marked as removed and the user can apply again.`,
        COLOR.warn,
      ),
    );
    await sendDirectMessage(
      ctx,
      client,
      record.discord_id,
      notice(
        "Contributor Access Ended",
        `The GitHub account **${record.github_login}** does not have access to ${label(repository)} and has no pending invitation. Invitations expire after ${INVITATION_DAYS} days. You can submit a new request at any time.`,
        COLOR.warn,
      ),
    );
  }

  async function retryRole(client, repository, record, summary) {
    const role = await grantContributorRole(ctx, client, repository, record.discord_id);
    if (role.status === "failed") return;
    requests.setRolePending(record.id, false);
    summary.roles++;
  }

  async function reconcileInstallations(summary) {
    for (const installation of registry.listInstallations()) {
      try {
        await installations.reconcile(installation.installation_id);
        summary.installations++;
      } catch (err) {
        logger.error(`sync installation ${installation.installation_id}:`, err);
      }
    }
  }

  async function syncRepository(client, repository, summary) {
    if (installations.unavailableReason(repository)) return;
    const approved = requests.allApproved(repository.id);
    if (approved.length === 0) return;

    let guild = null;
    try {
      guild = await resolveGuild(client, repository.guild_id);
    } catch (err) {
      logger.error("sync guild:", err);
    }

    let invited = null;
    try {
      invited = await github.listInvitations(repository);
    } catch (err) {
      logger.error("sync invitations:", err);
      installations.noteFailure(repository, err);
    }

    for (const record of approved) {
      if (nowSeconds() - record.updated_at < GRACE_SECONDS) continue;
      summary.checked++;
      try {
        if (guild && (await hasLeft(guild, record.discord_id))) {
          if (await handleLeftServer(client, repository, record)) summary.left++;
        } else if (invited !== null) {
          const login = record.github_login;
          const present =
            (await github.isCollaborator(repository, login)) || invited.has(login.toLowerCase());
          if (!present) {
            await handleLostAccess(client, repository, guild, record);
            summary.lapsed++;
          } else if (record.role_pending && guild) {
            await retryRole(client, repository, record, summary);
          }
        }
      } catch (err) {
        logger.error("sync member:", err);
      }
      await sleep(stepDelayMs);
    }
  }

  async function runOnce(client) {
    if (running) return null;
    running = true;
    const summary = { checked: 0, left: 0, lapsed: 0, roles: 0, installations: 0 };
    try {
      await reconcileInstallations(summary);

      for (const repository of registry.listEnabled()) {
        const current = registry.getRepository(repository.id);
        if (!current || !current.enabled) continue;
        try {
          await syncRepository(client, current, summary);
        } catch (err) {
          logger.error(`sync repository ${repository.id}:`, err);
        }
      }

      if (summary.left > 0 || summary.lapsed > 0 || summary.roles > 0) {
        logger.info(
          `sync checked ${summary.checked}, removed ${summary.left} who left and ${summary.lapsed} lapsed, recovered ${summary.roles} role(s)`,
        );
      }
      return summary;
    } finally {
      running = false;
    }
  }

  function start(client) {
    if (cfg.syncIntervalMinutes <= 0) return;
    const run = () => runOnce(client).catch((err) => logger.error("sync run:", err));
    firstRun = setTimeout(run, FIRST_RUN_DELAY_MS);
    interval = setInterval(run, cfg.syncIntervalMinutes * 60 * 1000);
    firstRun.unref();
    interval.unref();
  }

  function stop() {
    clearTimeout(firstRun);
    clearInterval(interval);
  }

  return { runOnce, start, stop };
}

module.exports = { createSyncService };
