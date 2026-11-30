const test = require("node:test");
const assert = require("node:assert/strict");
const { truncate, orDash, normalizeLogin, splitId } = require("../src/utils/text");

test("truncate keeps short values and shortens long ones", () => {
  assert.equal(truncate("abc", 5), "abc");
  assert.equal(truncate("abcdef", 3), "abc...");
  assert.equal(truncate(null, 3), "");
});

test("orDash replaces blank values", () => {
  assert.equal(orDash(""), "Not provided");
  assert.equal(orDash("  "), "Not provided");
  assert.equal(orDash("Ada"), "Ada");
});

test("normalizeLogin strips prefixes and trailing slashes", () => {
  assert.equal(normalizeLogin("@tyowk"), "tyowk");
  assert.equal(normalizeLogin("https://github.com/tyowk/"), "tyowk");
  assert.equal(normalizeLogin("github.com/tyowk"), "tyowk");
  assert.equal(normalizeLogin("  tyowk  "), "tyowk");
});

test("splitId separates action and numeric id", () => {
  assert.deepEqual(splitId("review_accept:42"), ["review_accept", 42]);
  assert.deepEqual(splitId("register"), ["register", 0]);
  assert.deepEqual(splitId("bad:value"), ["bad:value", 0]);
});
