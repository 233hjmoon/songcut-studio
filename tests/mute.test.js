const test=require("node:test"),assert=require("node:assert/strict"),C=require("../concert.js");
test("muting is per track, joins overlap and follows kept ranges in a new song",()=>{
  const a=C.mergeMutes([[12,14],[11,13],[14,15],[17,18]]);
  assert.deepEqual(a,[[11,15],[17,18]]);
  const s=C.song("a",10,20,[[12,14]],[a,[[10,11]]]);
  assert.deepEqual(s.tracks.map(t=>t.mutes),[[[1,3],[5,6]],[[0,1]],[]]);
  assert.deepEqual(C.projectMutes(a,[[16,18],[10,12],[16,18]]),[[1,2],[3,4],[5,6]]);
  C.split(s.tracks[0],s.tracks[0].blocks[0].id,1.5);
  assert.deepEqual(s.tracks[0].mutes,[[1,3],[5,6]]);
  C.check(s,20);
});
test("six millisecond ramps around silence, including short gaps",()=>{
  const m=[[1,2],[2.004,3]];
  for(const [t,g] of [[0,1],[.997,.5],[1,0],[1.9,0],[2.002,1/3],[3.006,1]])
    assert.ok(Math.abs(C.muteGain(m,t)-g)<1e-5);
});
test("validate mutes from projects without breaking old songs",()=>{
  const s=C.song("a",0,5,[]),doc={format:"songcut-concert-v1",songs:[s],markers:[]};
  delete s.tracks[0].mutes;
  C.validate(doc,5);
  for(const m of [[[-1,1]],[[2,2]],[[1,4],[3,5]],[[2,6]],[[0,NaN]],"bad"]){
    doc.mutes=[m,[]];assert.throws(()=>C.validate(doc,5));
    delete doc.mutes;s.tracks[0].mutes=m;assert.throws(()=>C.validate(doc,5));
  }
});
