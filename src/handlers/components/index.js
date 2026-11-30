const { ID } = require("../../constants");
const { registerButton, registerSubmit } = require("./register");
const { draftCancel, draftConfirm } = require("./draft");
const { leaveCancel, leaveConfirm } = require("./leave");
const { reviewAccept, reviewRejectButton, rejectSubmit } = require("./review");

const buttonHandlers = {
  [ID.register]: registerButton,
  [ID.draftConfirm]: draftConfirm,
  [ID.draftCancel]: draftCancel,
  [ID.leaveConfirm]: leaveConfirm,
  [ID.leaveCancel]: leaveCancel,
  [ID.reviewAccept]: reviewAccept,
  [ID.reviewReject]: reviewRejectButton,
};

const modalHandlers = {
  [ID.registerModal]: registerSubmit,
  [ID.rejectModal]: rejectSubmit,
};

module.exports = { buttonHandlers, modalHandlers };
