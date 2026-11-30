const { GITHUB_URL_PREFIXES } = require("../constants");

function truncate(value, max) {
  const chars = Array.from(String(value ?? ""));
  if (chars.length <= max) return chars.join("");
  return `${chars.slice(0, max).join("")}...`;
}

function orDash(value) {
  return String(value ?? "").trim() === "" ? "Not provided" : value;
}

function normalizeLogin(value) {
  let login = String(value ?? "").trim();
  for (const prefix of GITHUB_URL_PREFIXES) {
    if (login.startsWith(prefix)) {
      login = login.slice(prefix.length);
      break;
    }
  }
  return login.replace(/\/+$/, "");
}

function splitId(customId) {
  const index = customId.lastIndexOf(":");
  if (index < 0) return [customId, 0];
  const id = Number(customId.slice(index + 1));
  if (!Number.isInteger(id)) return [customId, 0];
  return [customId.slice(0, index), id];
}

module.exports = { truncate, orDash, normalizeLogin, splitId };
