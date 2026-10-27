const assert = require('node:assert/strict');
const { test } = require('node:test');
const theme = require('../center-record.js');

test('歌词切换时旧句淡出上移，新句淡入归位', () => {
  const lines = [{time:0,text:'第一句'},{time:2,text:'第二句'}];
  const rows = t => theme.lyricMotion(lines,t,Number);
  assert.equal(rows(1).length,1);
  assert.equal(rows(2)[0].alpha,1);
  const mid=rows(2.1);
  assert.equal(mid.length,2);
  assert.ok(mid[0].alpha>0 && mid[0].alpha<1 && mid[0].offset<0);
  assert.ok(mid[1].alpha>0 && mid[1].alpha<1 && mid[1].offset>0);
  assert.ok(mid[1].offset-mid[0].offset >= 72);
  assert.equal(rows(2.4).length,1);
  assert.equal(rows(2.4)[0].offset,0);
});

test('重复时间点跳过未显示的句子，快速切句保持退出透明度连续', () => {
  const lines=[{time:0,text:'A'},{time:1,text:'B'},{time:1,text:'C'},{time:1.1,text:'D'}];
  const rows=t=>theme.lyricMotion(lines,t,Number);
  assert.ok(!rows(1.05).some(row=>row.line.text==='B'));
  const before=rows(1.09999).find(row=>row.line.text==='C').alpha;
  const after=rows(1.10001).find(row=>row.line.text==='C').alpha;
  assert.ok(Math.abs(before-after)<.001);
  const fast=[{time:0,text:'A'},{time:.1,text:'B'},{time:.2,text:'C'}];
  const beforeSwitch=theme.lyricMotion(fast,.099999,Number).find(row=>row.line.text==='A');
  const afterSwitch=theme.lyricMotion(fast,.100001,Number).find(row=>row.line.text==='A');
  assert.ok(Math.abs(beforeSwitch.offset-afterSwitch.offset)<.01);
  assert.ok(theme.lyricMotion(fast,.200001,Number).some(row=>row.line.text==='A'));
});
