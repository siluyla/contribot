const { AppError } = require("../utils/errors");
const { GithubError } = require("../github/errors");
const { problem, githubFailure } = require("../ui/problems");

function failureNotice(err, githubTitle = "GitHub Request Failed") {
  if (err instanceof AppError) return problem(err.code);
  if (err instanceof GithubError) return githubFailure(githubTitle, err);
  return null;
}

module.exports = { failureNotice };
