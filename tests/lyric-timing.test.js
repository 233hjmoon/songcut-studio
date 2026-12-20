const test=require("node:test");
const assert=require("node:assert/strict");
const T=require("../lyric-timing.js");
const parser=require("../lyric-parser.js");
const parse=t=>T.fromText(t,parser);
test("TXT keeps blank timing, translation, Latin contractions and punctuation",()=>{
  const rows=parse("一\\&nbsp;二 | two\nDon't you，回来！\n[by:source]");
  assert.deepEqual(rows.map(r=>r.ms),[null,null]);
  assert.equal(rows[0].translation,"two");
  assert.deepEqual(T.units(rows[1].text),["Don't ","you，","回","来！"]);
  assert.match(T.issue(rows,2000),/未打轴/);
});
test("timestamp forms, nested tags and LRC round trip",()=>{
  const rows=parse("[00:12:95]空白\n[00:15.521]<00:15.521>雨<00:15.990>中 | Rain");
  assert.deepEqual(rows.map(x=>x.ms),[12950,15521]);
  assert.equal(rows[1].text,"雨中");
  assert.deepEqual(rows[1].wordMs,[0,469]);
  assert.deepEqual(T.pack(parse(T.lrc(rows))),T.pack(rows));
});
test("line changes preserve relative word marks and immutable undo snapshots",()=>{
  const raw=parse("早安\n晚安");
  const one=T.change(raw,0,0,120,6000).rows;
  const two=T.change(one,0,1,600,6000).rows;
  const moved=T.change(two,0,-1,3000,6000).rows;
  assert.deepEqual(moved[0].wordMs,[0,480]);
  assert.equal(two[0].ms,120);
  assert.equal(one[0].wordMs[1],null);
  assert.equal(raw[0].ms,null);
  assert.match(T.lrc([moved[0]]),/<00:03.480>安/);
  assert.ok(T.change(moved,1,0,3400,6000).error);
  assert.ok(T.change(moved,0,-1,5700,6000).error);
  assert.ok(T.change(moved,0,1,2900,6000).error);
});
test("incomplete lyrics interpolate only on screen",()=>{
  const r=T.change(parse("春风吹过"),0,0,1000,5000).rows;
  const line=T.change(r,0,2,2000,5000).rows[0];
  assert.deepEqual(T.characters(line,1,3).slice(0,3),[1,1.5,2]);
  assert.deepEqual(line.wordMs,[0,null,1000,null]);
  assert.equal(T.characters(line,1,1.9),null);
  assert.equal(T.fraction(line,1,3,1.5,s=>s.length),.25);
});
test("invalid markers fail closed and legacy lyrics remain intact",()=>{
  assert.equal(T.normalize({text:"谢谢",time:"00:02.000",wordMs:[0,-3]}).wordMs,undefined);
  const old={text:"第一句",time:"00:00.18",translation:"first"};
  assert.deepEqual(T.normalize(old),old);
  assert.equal(T.msOf("01:22:01.999"),4921999);
});
test("word collisions, duplicate lines, end boundary are rejected",()=>{
  const r=parse("[00:01.00]一二三\n[00:02.00]四五六");
  assert.ok(T.change(r,0,2,2100,5000).error);
  assert.ok(T.change(r,1,-1,1000,5000).error);
  assert.ok(T.issue(r,2000));
  assert.equal(T.issue(r,2001),"");
  assert.ok(T.change(r,0,-1,900,5000).rows);
});
