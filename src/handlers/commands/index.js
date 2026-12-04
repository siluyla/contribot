const { contribution } = require("./contribution");
const { panel } = require("./panel");
const { remove } = require("./remove");
const { leave } = require("./leave");
const { contributors } = require("./contributors");
const { repository } = require("./repository");
const { installation } = require("./installation");
const { commandDefinitions } = require("./definitions");

const commandHandlers = {
  contribution,
  panel,
  remove,
  leave,
  contributors,
  repository,
  installation,
};

module.exports = { commandHandlers, commandDefinitions };
