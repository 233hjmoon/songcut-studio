const {test}=require('node:test');
const assert=require('node:assert/strict');
const seq=require('../theme-sequence.js');
const initial=()=>seq.normalize(null,'liubai');
test('legacy and malformed projects do not activate an unwanted sequence',()=>{
 assert.deepEqual(initial(),{enabled:false,shots:[{start:0,theme:"liubai",effect:"cut",seconds:.6}]});
 assert.equal(seq.normalize({enabled:true},'paper').enabled,false);
 const data=seq.normalize({enabled:true,shots:[
  {theme:'rain',start:5,effect:'blur',seconds:15},{theme:'__proto__',start:3},
  {theme:'arcade',start:0},{theme:'rain',start:Infinity},{theme:'rain',start:.1},
  {theme:'liubai',start:2,effect:'constructor',seconds:-1}]},'rain');
 assert.deepEqual(data.shots.map(s=>[s.start,s.theme,s.effect,s.seconds]),[[0,'arcade','cut',.6],[2,'liubai','cut',.1],[5,'rain','blur',3]]);
 assert.deepEqual(seq.normalize(JSON.parse(JSON.stringify(data)),'liubai'),data);
});
test('switches depend on absolute song time, including seeks and returning to a theme',()=>{
 const a=seq.normalize({enabled:true,shots:[{start:0,theme:'rain'},{start:10,theme:'arcade',effect:'fade',seconds:1},{start:11,theme:'rain'}]},'rain');
 assert.equal(seq.at(a,9.99,13).theme,'rain');
 assert.deepEqual(seq.at(a,10.5,13),{theme:'arcade',from:'rain',effect:'fade',mix:.5,i:1});
 assert.deepEqual(seq.at(a,11,13),{theme:'rain',i:2});
 assert.deepEqual(seq.at(a,10,13),{theme:'arcade',from:'rain',effect:'fade',mix:0,i:1});
 assert.equal(seq.at(a,10,10).theme,'rain');
 assert.equal(seq.at(a,10.25,10.5).mix,.5);
});
test('inserting and retiming preserve the first point and a gap between cuts',()=>{
 const a=initial().shots;
 assert.equal(seq.insert(a,0,20),null);
 assert.equal(seq.insert(a,19.99,20),null);
 const s=seq.insert(a,2.287,20);
 assert.equal(s[1].start,2.29);
 assert.equal(seq.insert(s,2.19,20),null);
 assert.deepEqual(seq.bounds(s,1,5.345),[.2,5.14]);
 assert.equal(a.length,1);
});
test('explicit timecodes and auto placement at lyric starts',()=>{
 assert.equal(seq.parseStamp('00:21.56'),21.56);
 assert.equal(seq.parseStamp('01:01:02.8'),3662.8);
 assert.equal(seq.parseStamp('71.12'),71.12);
 for(const t of ['-1','','00:60','1.2.3','z'])assert.ok(Number.isNaN(seq.parseStamp(t)));
 const auto=seq.suggest('rain',180,[44,89,160]);
 assert.deepEqual(auto.map(p=>p.start),[0,44,89,135]);
 assert.equal(new Set(auto.map(p=>p.theme)).size,4);
 assert.equal(seq.suggest('rain',.4,[]),null);
});
test('all effects end at the next segment without overlapping transitions',()=>{
 for(const effect of Object.keys(seq.transitions)){
   const a=seq.normalize({enabled:true,shots:[{theme:'arcade',start:1,seconds:3,effect},{theme:'rain',start:1.4}]},'liubai');
   const s=seq.at(a,1.2,5);
   if(effect==='cut')assert.equal(s.from,undefined);
   else assert.ok(Math.abs(s.mix-.5)<1e-6);
   assert.equal(seq.at(a,1.4,5).theme,'rain');
 }
});
