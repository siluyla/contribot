const { contribution } = require("./contribution");
const { panel } = require("./panel");
const { remove } = require("./remove");
const { leave } = require("./leave");
const { contributors } = require("./contributors");
const { commandDefinitions } = require("./definitions");

const commandHandlers = {
  contribution,
  panel,
  remove,
  leave,
  contributors,
};

module.exports = { commandHandlers, commandDefinitions };
