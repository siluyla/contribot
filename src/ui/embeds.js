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

const alreadyHandled = () =>
  notice("Already Handled", "This request has already been reviewed.", COLOR.warn);

function panelEmbed() {
  return notice(
    "Contributor Registration",
    "Apply for contributor access to the private repository.\n\n" +
      "1. Select **Register** and enter your GitHub username.\n" +
      "2. Review the GitHub profile shown and confirm it belongs to you.\n" +
      "3. Your request is sent to the maintainers for review.\n" +
      "4. After approval you receive a repository invitation, the contributor role and a direct message.",
    COLOR.info,
  );
}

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

function reviewEmbed(request, user) {
  const embed = profileEmbed(user, `Contributor Request #${request.id}`, "", COLOR.warn);
  embed.addFields(
    { name: "Discord", value: `<@${request.discord_id}> (${request.discord_tag})` },
    { name: "Motivation", value: truncate(request.reason, 1000) },
  );
  if (request.links) {
    embed.addFields({ name: "Relevant Links", value: truncate(request.links, 500) });
  }
  return embed.setFooter({ text: `Request ID ${request.id}` }).setTimestamp();
}

function contributorsEmbed(rows, total, cfg) {
  const lines = rows.map(
    (row) => `<@${row.discord_id}> - [${row.github_login}](https://github.com/${row.github_login})`,
  );
  const description = lines.length > 0 ? lines.join("\n") : "No contributors have been approved yet.";
  const footer = `${total} contributor${total === 1 ? "" : "s"} in ${cfg.owner}/${cfg.repo}`;
  return notice("Contributors", description, COLOR.info).setFooter({ text: footer });
}

module.exports = {
  notice,
  internalError,
  denied,
  alreadyHandled,
  panelEmbed,
  profileEmbed,
  reviewEmbed,
  contributorsEmbed,
};
