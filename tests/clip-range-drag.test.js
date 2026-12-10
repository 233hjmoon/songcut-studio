const test = require("node:test");
const assert = require("node:assert/strict");
const { timeAt, sortRange, isDrag } = require("../clip-range-drag.js");

test("viewport coordinates clamp to source time", () => {
  const bounds = { left: 80, width: 400 };
  assert.equal(timeAt(20, bounds, 60), 0);
  assert.equal(timeAt(180, bounds, 60), 15);
  assert.equal(timeAt(512, bounds, 60), 60);
});

test("selecting right to left returns ascending bounds", () => {
  assert.deepEqual(sortRange(15.28, 4.57), [4.57, 15.28]);
});

test("tiny movements remain a playhead click", () => {
  assert.equal(isDrag(150, 153), false);
  assert.equal(isDrag(150, 145), true);
});
