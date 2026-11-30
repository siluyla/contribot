const { ID } = require("../../constants");
const { registerButton, registerSubmit } = require("./register");
const { draftCancel, draftConfirm } = require("./draft");
const { reviewAccept, reviewRejectButton, rejectSubmit } = require("./review");

const buttonHandlers = {
  [ID.register]: registerButton,
  [ID.draftConfirm]: draftConfirm,
  [ID.draftCancel]: draftCancel,
  [ID.reviewAccept]: reviewAccept,
  [ID.reviewReject]: reviewRejectButton,
};

const modalHandlers = {
  [ID.registerModal]: registerSubmit,
  [ID.rejectModal]: rejectSubmit,
};

module.exports = { buttonHandlers, modalHandlers };
