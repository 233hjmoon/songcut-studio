const {test}=require('node:test');
const assert=require('node:assert/strict');
const {cleanLyricPaste,parseLyricText,matchTranslations}=require('../lyric-parser.js');

test('web spaces and trailing escapes disappear before parsing, without altering stamps',()=>{
  const input='[00:31.960]有的时候\\&nbsp;没有新闻\\&nbsp;就是好新闻\\\r\n[01:26.90]疯狂世界\\&nbsp;but\\&nbsp;do\\&nbsp;we\\&nbsp;really\\&nbsp;care\\';
  const clean=cleanLyricPaste(input);
  assert.equal(clean,'[00:31.960]有的时候 没有新闻 就是好新闻\r\n[01:26.90]疯狂世界 but do we really care');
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
