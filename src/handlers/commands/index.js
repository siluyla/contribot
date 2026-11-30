const { contribution } = require("./contribution");
const { panel } = require("./panel");
const { remove } = require("./remove");
const { contributors } = require("./contributors");
const { commandDefinitions } = require("./definitions");

const commandHandlers = {
  contribution,
  panel,
  remove,
  contributors,
};

module.exports = { commandHandlers, commandDefinitions };
