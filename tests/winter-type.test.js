const test=require("node:test");
const assert=require("node:assert/strict");
const timing=require("../lyric-timing.js");
const type=require("../winter-type.js");

test("choose Japanese shapes for kana and the kanji alongside them",()=>{
  assert.equal(type.context([{text:"初雪"},{text:"冬の朝"},{text:"しずかな夜"},{text:"白い雪"}]),"ja");
  assert.equal(type.context([{text:"冬日来信"},{text:"白い雪"},{text:"good night"}]),"zh");
  for(const text of ["冬の朝、空を見た。","カタカナ","ｽﾉｰﾌﾚｰｸ","しずかな夜"]){
    assert.ok(type.tokenize(timing.units(text)).every(t=>t.lang==="ja"));
  }
  assert.ok(type.tokenize(timing.units("窗上开出一小片森林")).every(t=>t.lang==="zh"));
});

test("cue indices survive language changes, combining marks, quotes and contractions",()=>{
  const orig="听，雪が降る，I’ll remember you";
  const parts=timing.units(orig),tokens=type.tokenize(parts);
  assert.deepEqual(tokens.map(t=>t.index),parts.map((_,i)=>i));
  assert.equal(tokens.map(t=>t.text+(t.space?" ":"")).join(""),orig.normalize("NFC"));
  assert.equal(tokens[0].lang,"zh");assert.equal(tokens[1].lang,"ja");
  assert.equal(tokens.at(-3).text,"I’ll");assert.equal(tokens.at(-3).lang,"en");
  const quote=type.tokenize(timing.units("窓に「雪」と書く"));
  assert.equal(quote[2].text,"「雪」");
});

test("substitute only the default fallback, preserving the custom face and size",()=>{
  const custom='151px "Songcut_custom",'+type.base;
  assert.equal(type.font(custom,"zh","lyric"),custom);
  for(const [lang,family] of [["en","WinterEN"],["ja","WinterJP"]]){
    const f=type.font(custom,lang,"lyric");
    assert.ok(f.startsWith('151px "Songcut_custom",'+family));
    assert.ok(f.includes("Wen"));
  }
});

test("do not split small kana or a hyphenated word at the line boundary",()=>{
  for(const s of ["雪はゆっくりと降る","木々の向こうに","星のカーテンと私","This frost-covered rooftop"]){
    const tokens=type.tokenize(timing.units(s));
    const k=type.breakAt(tokens,tokens.map(x=>x.text.length),tokens.map(()=>0),2);
    assert.doesNotMatch(tokens[k]?.text||"",/^[っ々ー]/);
    assert.doesNotMatch(tokens[k-1]?.text||"",/-$/);
  }
});
