const {test}=require('node:test');
const assert=require('node:assert/strict');
const {parseLyricText,matchTranslations}=require('../lyric-parser.js');
test('screenshot colon hundredths work for pasted and imported originals and translations',()=>{
 const raw='[00:12:95]原文甲\n[00:15:52]原文乙\n[00:19:07]原文丙\n[01:03:25]原文丁';
 for(const allowUntimed of [true,false]) {
  const lyrics=parseLyricText(raw,{allowUntimed});
  assert.deepEqual(lyrics.map(x=>x.time),['00:12.95','00:15.52','00:19.07','01:03.25']);
  const before=JSON.stringify(lyrics);
  const result=matchTranslations(lyrics,'[00:19:07]翻译丙\n[00:12:95]翻译甲');
  assert.deepEqual(result.updates,[{index:2,text:'翻译丙'},{index:0,text:'翻译甲'}]);
  assert.equal(JSON.stringify(lyrics),before);
 }
});
test('standard formats, multiple stamps, true hours with fraction and invalid stamps',()=>{
 const lyrics=parseLyricText('[00:12.50][00:15.52]歌词\n[01:02:03.000]长音频\n[00:75:40]无效',{allowUntimed:true});
 assert.deepEqual(lyrics.map(x=>x.time),['00:12.50','00:15.52','01:02:03.000']);
});
