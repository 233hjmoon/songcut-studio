const test = require('node:test');
const assert = require('node:assert/strict');
const { chooseTone, blendTone } = require('../lyric-contrast.js');
test('hysteresis keeps lyric color steady around the threshold', () => {
 assert.equal(chooseTone(.8,'light'),'dark');
 assert.equal(chooseTone(.5,'light'),'light');
 assert.equal(chooseTone(.5,'dark'),'dark');
 assert.equal(chooseTone(.2,'dark'),'light');
});
test('color transition moves smoothly without overshooting', () => {
 assert.equal(blendTone(0,1,0),0);
 assert.ok(blendTone(0,1,.1)>0 && blendTone(0,1,.1)<1);
 assert.equal(blendTone(1,1,.1),1);
});
