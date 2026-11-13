const test = require('node:test');
const assert = require('node:assert/strict');
const { backgroundTime } = require('../background-timing.js');
test('short backgrounds loop to match song time and seek safely', () => {
  assert.equal(backgroundTime(7.5, 3), 1.5);
  assert.equal(backgroundTime(6, 3), 0);
  assert.equal(backgroundTime(-1, 3), 0);
  assert.equal(backgroundTime(2, 0), 0);
  assert.equal(backgroundTime(NaN, 2), 0);
});
