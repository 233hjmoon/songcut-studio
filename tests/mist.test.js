const test = require("node:test");
const assert = require("node:assert/strict");
const mist = require("../mist-theme.js");
const seq = require("../theme-sequence.js");
const fonts = require("../studio-fonts.js");

const lines = times => times.map((time, i) => ({ time, text: "第" + i + "句" }));
test("old projects get independent fog defaults and mist is available for cuts", () => {
  const cfg = mist.normalize({ strength: 180, size: -1, direction: 6, seed: 11, speed: NaN });
  assert.equal(cfg.strength, 100);
  assert.equal(cfg.size, 40);
  assert.equal(cfg.speed, 1);
  assert.equal(cfg.direction, -1);
  assert.deepEqual(mist.normalize(cfg), cfg);
  assert.equal(mist.normalize().area, null);
  assert.deepEqual(fonts.rolesFor("mist"), ["mistLyric", "translation"]);
  const arr = seq.normalize({enabled:true, shots:[{start:0,theme:"winter"},{start:1,theme:"mist",effect:"fade",seconds:.6}]}, "winter");
  const frame = seq.at(arr,1.3,3);
  assert.equal(frame.theme, "mist");
  assert.equal(frame.from, "winter");
});
test("shuffle covers each direction, no repeats between bags, independent of seeking", () => {
  const source = lines(Array.from({length:120}, (_, i) => i*3.2));
  const groups = mist.timeline(source, Number, 400, 100);
  assert.equal(groups.length,120);
  const dirs = groups.map(g=>g.dir);
  for(let i=0;i<dirs.length;i+=6)assert.equal(new Set(dirs.slice(i,i+6)).size,6);
  assert(dirs.every((dir,i)=>!i||dir!==dirs[i-1]));
  const first = mist.sample(groups,71,1);
  mist.sample(groups,351,1);
  assert.deepEqual(first,mist.sample(mist.timeline(source,Number,400,100),71,1));
});
test("rapid lines change immediately, blanks clear, long pauses restore the glass", () => {
  const source = lines([0,.15,.65,1,1.6,18.1]);
  source[3].text="";
  const groups = mist.timeline(source, Number, 20, 123);
  assert.equal(groups.length,3);
  assert.equal(mist.sample(groups,.15,1).line,source[1]);
  assert.equal(mist.sample(groups,.16,1).rise,1);
  assert.equal(mist.sample(groups,.65,1).line,source[2]);
  for(const t of [1,1.5,13,18.09,20])assert.equal(mist.sample(groups,t,1).lit,0);
  assert.equal(mist.sample(groups,18.1,1).line,source[5]);
});
test("speed affects clearing, never the cue, and tiny or duplicate timestamps stay finite", () => {
  const source = lines([0,0,4,4.001]);
  const groups = mist.timeline(source,Number,4.002,17);
  assert(mist.sample(groups,.35,2).rise>mist.sample(groups,.35,.5).rise);
  for(const t of [0,.1,4,4.001,4.0015,4.002]) {
    const state=mist.sample(groups,t,1);
    for(const k of ["rise","fall","vapor","lit","close"])assert(Number.isFinite(state[k]));
  }
  assert.equal(mist.sample(groups,0,1).line,source[1]);
  assert.equal(mist.sample([],0,1).lit,0);
});
