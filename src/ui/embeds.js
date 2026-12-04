const { EmbedBuilder } = require("discord.js");
const { COLOR } = require("../constants");
const { truncate, orDash } = require("../utils/text");

const notice = (title, description, color) =>
  new EmbedBuilder().setTitle(title).setDescription(description).setColor(color);

const internalError = () =>
  notice(
    "Something Went Wrong",
    "The request could not be completed. Please try again later.",
    COLOR.danger,
  );

const denied = () =>
  notice("Permission Denied", "Only administrators can use this action.", COLOR.danger);

const wrongServer = () =>
  notice("Not Available", "This bot is not available in this server.", COLOR.danger);

const alreadyHandled = () =>
  notice("Already Handled", "This request has already been reviewed.", COLOR.warn);

function profileEmbed(user, title, description, color) {
  const created = Math.floor(new Date(user.created_at).getTime() / 1000);
  const fields = [
    { name: "Username", value: `[${user.login}](${user.html_url})`, inline: true },
    { name: "Display Name", value: orDash(user.name), inline: true },
    { name: "Account Created", value: `<t:${created}:D>`, inline: true },
    { name: "Public Repositories", value: String(user.public_repos), inline: true },
    { name: "Followers", value: String(user.followers), inline: true },
    { name: "Following", value: String(user.following), inline: true },
  ];
  if (user.company) {
    fields.push({ name: "Company", value: truncate(user.company, 200), inline: true });
  }
  if (user.location) {
    fields.push({ name: "Location", value: truncate(user.location, 200), inline: true });
  }
  if (user.bio) {
    fields.push({ name: "Bio", value: truncate(user.bio, 500) });
  }
  const embed = new EmbedBuilder()
    .setTitle(title)
    .setColor(color)
    .setThumbnail(user.avatar_url)
    .addFields(fields);
  if (description) embed.setDescription(description);
  return embed;
}

function reviewEmbed(request, user, repository) {
  const embed = profileEmbed(user, `Contributor Request #${request.id}`, "", COLOR.warn);
  embed.addFields(
    { name: "Repository", value: `${repository.owner}/${repository.name}` },
    { name: "Discord", value: `<@${request.discord_id}> (${request.discord_tag})` },
    { name: "Motivation", value: truncate(request.reason, 1000) },
  );
  if (request.links) {
    embed.addFields({ name: "Relevant Links", value: truncate(request.links, 500) });
  }
  return embed.setFooter({ text: `Request ID ${request.id}` }).setTimestamp();
}

function contributorsEmbed(rows, total, scope) {
  const lines = rows.map(
    (row) =>
      `<@${row.discord_id}> - [${row.github_login}](https://github.com/${row.github_login}) in ${row.repository_owner}/${row.repository_name}`,
  );
  const description =
    lines.length > 0 ? lines.join("\n") : "No contributors have been approved yet.";
  const footer = `${total} contributor${total === 1 ? "" : "s"} in ${scope}`;
  return notice("Contributors", description, COLOR.info).setFooter({ text: footer });
}

const ENABLED_LABEL = ["Disabled", "Enabled"];

function repositoryListEmbed(rows) {
  const lines = rows.map((row) => {
    const state = row.access_state === "ok" ? ENABLED_LABEL[row.enabled] : "Inaccessible";
    return `**${row.owner}/${row.name}** - ${state} - <#${row.review_channel_id}>${
      row.contributor_role_id ? ` - <@&${row.contributor_role_id}>` : ""
    }`;
  });
  const description = lines.length > 0 ? lines.join("\n") : "No repositories are configured yet.";
  return notice("Repositories", description, COLOR.info);
}

function repositoryEmbed(repository, installation, usage) {
  const pending = (usage.counts.pending || 0) + (usage.counts.processing || 0);
  const fields = [
    {
      name: "Installation",
      value: installation ? installation.account_login : "Unknown",
      inline: true,
    },
    {
      name: "Installation Status",
      value: installation ? installation.status : "unknown",
      inline: true,
    },
    { name: "Permission Granted", value: repository.permission, inline: true },
    { name: "Applications", value: ENABLED_LABEL[repository.enabled], inline: true },
    { name: "GitHub Access", value: repository.access_state, inline: true },
    { name: "Review Channel", value: `<#${repository.review_channel_id}>`, inline: true },
    {
      name: "Contributor Role",
      value: repository.contributor_role_id ? `<@&${repository.contributor_role_id}>` : "None",
      inline: true,
    },
    { name: "Contributors", value: String(usage.counts.approved || 0), inline: true },
    { name: "Pending Requests", value: String(pending), inline: true },
    { name: "Requests In History", value: String(usage.total), inline: true },
  ];
  return notice(
    `${repository.owner}/${repository.name}`,
    `Repository #${repository.id}`,
    COLOR.info,
  )
    .addFields(fields)
    .setFooter({ text: `GitHub repository ID ${repository.github_repository_id}` });
}

function installationListEmbed(rows) {
  const lines = rows.map(
    (row) =>
      `**${row.account_login}** (${row.account_type}) - installation ${row.installation_id} - ${row.status} - ${row.repository_count} configured`,
  );
  const description = lines.length > 0 ? lines.join("\n") : "No installations are registered yet.";
  return notice("GitHub Installations", description, COLOR.info);
}

module.exports = {
  notice,
  internalError,
  denied,
  wrongServer,
  alreadyHandled,
  profileEmbed,
  reviewEmbed,
  contributorsEmbed,
  repositoryListEmbed,
  repositoryEmbed,
  installationListEmbed,
};
