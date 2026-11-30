const test = require("node:test");
const assert = require("node:assert/strict");
const { createThrottle } = require("../src/services/throttle");

test("throttle blocks repeated calls within the gap", () => {
  const throttled = createThrottle();
  assert.equal(throttled("a", 1000), false);
  assert.equal(throttled("a", 1000), true);
  assert.equal(throttled("b", 1000), false);
});

test("throttle allows calls once the gap has passed", async () => {
  const throttled = createThrottle();
  assert.equal(throttled("a", 5), false);
  await new Promise((resolve) => setTimeout(resolve, 15));
  assert.equal(throttled("a", 5), false);
});
