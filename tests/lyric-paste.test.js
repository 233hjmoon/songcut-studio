const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cleanLyricPaste,parseLyricText,matchTranslations}=require('../lyric-parser.js');

test('web spaces and trailing escapes disappear before parsing, without altering stamps',()=>{
  const input='[00:31.960]屋顶上\\&nbsp;新雨\\&nbsp;落在瓦片上\\\r\n[01:26.90]沿着小路\\&nbsp;as\\&nbsp;if\\&nbsp;we\\&nbsp;could\\&nbsp;fly\\';
  const clean=cleanLyricPaste(input);
  assert.equal(clean,'[00:31.960]屋顶上 新雨 落在瓦片上\r\n[01:26.90]沿着小路 as if we could fly');
  assert.deepEqual(parseLyricText(clean).map(l=>l.time),['00:31.960','01:26.90']);
});
test('paste preserves translation alignment, existing punctuation and literal text',()=>{
  assert.equal(cleanLyricPaste('Oh&nbsp;A&#160;B&#xA0;C\u00a0D&amp;nbsp;E'),'Oh A B C D E');
  const clean=cleanLyricPaste('上\\&nbsp;句\\\n\n下句\\');
  assert.equal(clean,'上 句\n\n下句');
  assert.deepEqual(matchTranslations([{}, {}, {}],clean).updates.map(l=>l.index),[0,2]);
  for(const line of ['A & B　C','[00:12:95]あの空','a\\b','<i>text</i>','C:\\Music\\']){
    assert.equal(cleanLyricPaste(line),line);
  }
});
