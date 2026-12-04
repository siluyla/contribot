const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require("discord.js");
const { ID } = require("../constants");

function textRow({ id, label, style, required, minLength = 0, maxLength, placeholder }) {
  const input = new TextInputBuilder()
    .setCustomId(id)
    .setLabel(label)
    .setStyle(style)
    .setRequired(required)
    .setMaxLength(maxLength)
    .setPlaceholder(placeholder);
  if (minLength > 0) input.setMinLength(minLength);
  return new ActionRowBuilder().addComponents(input);
}

const draftRow = (id) =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ID.draftConfirm}:${id}`)
      .setLabel("Yes, this is my account")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${ID.draftCancel}:${id}`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

const leaveRow = (id) =>
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ID.leaveConfirm}:${id}`)
      .setLabel("Remove my access")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`${ID.leaveCancel}:${id}`)
      .setLabel("Cancel")
      .setStyle(ButtonStyle.Secondary),
  );

const reviewButtons = (id) => [
  new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`${ID.reviewAccept}:${id}`)
      .setLabel("Accept")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${ID.reviewReject}:${id}`)
      .setLabel("Reject")
      .setStyle(ButtonStyle.Danger),
  ),
];

const registerModal = (repositoryId) =>
  new ModalBuilder()
    .setCustomId(`${ID.registerModal}:${repositoryId}`)
    .setTitle("Contributor Registration")
    .addComponents(
      textRow({
        id: "github_username",
        label: "GitHub Username",
        style: TextInputStyle.Short,
        required: true,
        minLength: 1,
        maxLength: 100,
        placeholder: "octocat",
      }),
      textRow({
        id: "reason",
        label: "What do you want to contribute?",
        style: TextInputStyle.Paragraph,
        required: true,
        minLength: 20,
        maxLength: 500,
        placeholder: "Describe your experience and the work you plan to do.",
      }),
      textRow({
        id: "links",
        label: "Relevant Links (optional)",
        style: TextInputStyle.Paragraph,
        required: false,
        maxLength: 300,
        placeholder: "Portfolio, previous work or related repositories",
      }),
    );

const rejectModal = (id) =>
  new ModalBuilder()
    .setCustomId(`${ID.rejectModal}:${id}`)
    .setTitle("Reject Request")
    .addComponents(
      textRow({
        id: "reason",
        label: "Reason (sent to the applicant)",
        style: TextInputStyle.Paragraph,
        required: false,
        maxLength: 300,
        placeholder: "Optional",
      }),
    );

module.exports = { draftRow, leaveRow, reviewButtons, registerModal, rejectModal };
