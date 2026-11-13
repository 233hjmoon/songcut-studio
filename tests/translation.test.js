const {test}=require('node:test');
const assert=require('node:assert/strict');
const {matchTranslations}=require('../lyric-parser.js');
const rows=[{time:'00:12.95',translation:''},{time:'00:15.52',translation:'已有'},{time:'00:19.07',translation:''}];
test('timestamps match by time instead of shifted line order, metadata ignored',()=>{
 const r=matchTranslations(rows,'[by:author]\n[00:19:07]第三句\n[00:12:95]第一句\n[00:99.00]无效\n[00:20.00]未匹配');
 assert.deepEqual(r.updates,[{index:2,text:'第三句'},{index:0,text:'第一句'}]);assert.equal(r.unmatched,1);
});
test('plain text respects blank lines and existing translation',()=>{
 const r=matchTranslations(rows,'第一句\n新翻译\n第三句');
 assert.deepEqual(r.updates,[{index:0,text:'第一句'},{index:2,text:'第三句'}]);assert.equal(r.skipped,1);
 const b=matchTranslations(rows,'第一句\n\n第三句');assert.equal(b.updates[1].index,2);
});
test('duplicate timestamps are matched in original order',()=>{
 const r=matchTranslations([{time:'00:01.00'},{time:'00:01.00'}],'[00:01.00]甲\n[00:01.00]乙');
 assert.deepEqual(r.updates,[{index:0,text:'甲'},{index:1,text:'乙'}]);
});
