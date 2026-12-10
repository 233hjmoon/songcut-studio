const assert = require('node:assert/strict');
const { test } = require('node:test');
let theme;
try { theme = require('../hydrogen-theme.js'); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
test('150% 双行歌词和翻译各自预留行高', () => {
  const rows = theme.prepareLyrics([{time:0,text:'第一句\n第二句',translation:'翻译'}],
    Number, s=>s.length*42, s=>s.length*27, {lyric:150,translation:150});
  assert.equal(rows[0].mainStep,51);
  assert.equal(rows[0].height,24+Math.ceil((2*51+36)*1.08));
});
const available = () => assert.ok(theme, '氢音主题尚未实现');
const pixels = rgb => new Uint8ClampedArray([...rgb, 255, ...rgb, 255]);

test('封面取色随封面改变，白色和透明图仍返回暗色渐变', () => {
  available();
  assert.notDeepEqual(theme.gradientColorsFromPixels(pixels([220, 90, 30])), theme.gradientColorsFromPixels(pixels([20, 70, 220])));
  for (const input of [pixels([255,255,255]), new Uint8ClampedArray(8), pixels([240,220,200])]) {
    const colors = theme.gradientColorsFromPixels(input);
    assert.equal(colors.length, 3);
    for (const color of colors) {
      assert.match(color, /^#[0-9a-f]{6}$/);
      assert.ok(Math.max(...color.slice(1).match(/../g).map(c => parseInt(c,16))) < 150);
    }
  }
});

test('JSON 设置校验兼容旧项目并过滤非法亮度与颜色', () => {
  available();
  assert.equal(theme.normalizeSettings({}).hydrogenBrightness, 1);
  assert.equal(theme.normalizeSettings({hydrogenBrightness: Infinity}).hydrogenBrightness, 1);
  assert.equal(theme.normalizeSettings({hydrogenGradientStrength: -9}).hydrogenGradientStrength, 0);
  assert.deepEqual(theme.normalizeSettings({hydrogenBackgroundColors:['bad']}).hydrogenBackgroundColors, [...theme.DEFAULT_GRADIENT]);
});

test('首句前无高亮，重复时间戳选择最后一句，过渡连续且暂停可复现', () => {
  available();
  const lines = [{time:1,text:'第一句'},{time:2,text:'第二句'},{time:2,text:'第三句'},{time:2.1,text:'第四句'}];
  const layout = t => theme.lyricLayout(lines,t,Number,true,s => s.length * 28);
  assert.equal(layout(.5).selected, -1);
  assert.equal(layout(2).selected, 2);
  assert.ok(layout(2.11).anchor >= layout(2.0999).anchor);
  assert.deepEqual(layout(2.2), layout(2.2));
  assert.ok(Math.abs(layout(2.4001).anchor - layout(2.4).anchor) < .1);
});

test('长歌词换行后不会超过两行或列宽', () => {
  available();
  const lines = theme.wrapText('很长的歌词'.repeat(40), s => [...s].length * 28, 1220, 2);
  assert.equal(lines.length, 2);
  assert.ok(lines.every(s => [...s].length * 28 <= 1220));
  assert.ok(lines[1].endsWith('…'));
});

test('白底在换句后0.3秒内从左向右铺满，下一句重新开始', () => {
  const lines = [{time:1,text:'第一句'},{time:2,text:'第二句'}];
  const active = t => theme.lyricLayout(lines,t,Number,false,s => s.length * 28).rows.find(r => r.active);
  assert.equal(active(1).fill, 0);
  assert.ok(active(1.075).fill > 0 && active(1.075).fill < 1);
  assert.ok(active(1.15).fill > active(1.075).fill);
  assert.equal(active(1.4).fill, 1);
  assert.equal(active(2).fill, 0);
  assert.deepEqual(active(2.1),active(2.1));
});

test('换句时上一句白条连续回退，只有当前句没有模糊', () => {
  const lines = [{time:0,text:'上一句'},{time:1,text:'当前句'},{time:2,text:'下一句'}];
  const rows = t => theme.lyricLayout(lines,t,Number,true,s => s.length * 28).rows;
  const previous = t => rows(t).find(r => r.index === 0);
  assert.equal(previous(1).fill,1);
  assert.ok(previous(1.075).fill > 0 && previous(1.075).fill < 1);
  assert.ok(previous(1.15).fill < previous(1.075).fill);
  assert.equal(previous(1.4).fill,0);
  assert.equal(rows(1.1).find(r => r.active).blur,0);
  assert.ok(rows(1.1).filter(r => !r.active).every(r => r.blur > 0));
});

test('重复时间戳不会闪现白条，快速换句从已有宽度收回', () => {
  const lines = [{time:0,text:'A'},{time:1,text:'跳过'},{time:1,text:'B'},{time:1.1,text:'C'},{time:1.2,text:'D'}];
  const rows = t => theme.lyricLayout(lines,t,Number,true,s => s.length * 28).rows;
  assert.equal(rows(1.1).find(r => r.index === 1).fill,0);
  const before = rows(1.09999).find(r => r.index === 2).fill;
  const after = rows(1.10001).find(r => r.index === 2).fill;
  assert.ok(before > 0 && before < 1);
  assert.ok(Math.abs(before-after)<.001);
  assert.ok(rows(1.2).find(r => r.index === 0).fill > 0);
});

test('当前句向前放大抬升，退出时连续退回且长句仍在列宽内', () => {
  const lines = [{time:0,text:'当前歌词'.repeat(25)},{time:1,text:'下一句'}];
  const rows = t => theme.lyricLayout(lines,t,Number,false,s => s.length * 28).rows;
  const raised = rows(.5).find(r => r.active);
  assert.ok(raised.scale > 1.05 && raised.scale <= 1.1);
  assert.ok(raised.lift > 0);
  assert.ok(raised.main.every(s => s.length * 28 * raised.scale <= theme.LYRICS.textWidth));
  assert.equal(rows(.5).find(r => !r.active).scale,1);
  assert.ok(rows(1.15).find(r => r.index === 0).scale < raised.scale);
  assert.equal(rows(1.4).find(r => r.index === 0).scale,1);
});

test('双行正文加翻译为放大后的字形保留底部空间', () => {
  const row = theme.lyricLayout([{time:0,text:'长歌词'.repeat(30),translation:'ÁÅÉŷg'}],
    .5,Number,false,s => s.length * 28).rows[0];
  assert.equal(row.main.length,2);
  const inkBottom = 10 + (2 + row.main.length * 34 + 22) * row.scale;
  assert.ok(inkBottom + 2 <= row.height - 10);
});

test('浅色取色保持封面色差，亮度范围内始终适合深色文字', () => {
  assert.equal(theme.normalizeSettings({hydrogenAppearance:'light'}).hydrogenAppearance,'light');
  assert.equal(theme.normalizeSettings({hydrogenAppearance:'invalid'}).hydrogenAppearance,'dark');
  const colors = c => theme.displayColors({hydrogenAppearance:'light',hydrogenBackgroundColors:c});
  assert.notDeepEqual(colors(['#14283b','#293d4c','#594636']),colors(['#581d20','#452d31','#3a3541']));
  for (const brightness of [.6,1,1.4]) {
    for (const color of theme.displayColors({hydrogenAppearance:'light',hydrogenBrightness:brightness})) {
      assert.ok(Math.min(...color.slice(1).match(/../g).map(c => parseInt(c,16))) >= 170);
    }
  }
});
