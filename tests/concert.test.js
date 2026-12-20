const assert = require("node:assert/strict");
const test = require("node:test");
const C = require("../concert.js");
const {parseTime} = require("../clip-panel.js");

test("chapters support hour, millisecond, explicit and inferred endings",()=>{
 const list=C.chapters("[00:15] A\n01:22.300 - 02:00 B\n01:15:30 C",4600,parseTime);
 assert.deepEqual(list.map(r=>[r.start,r.end]),[[15,82.3],[82.3,120],[4530,4600]]);
 for(const raw of ["xx","00:60 A","00:02 - 00:04 A\n00:80 B","00:12 A\n00:09 B","00:20 A","00:02 - 00:90 A"])
  assert.throws(()=>C.chapters(raw,20,parseTime));
 assert.throws(()=>C.chapters("00:00 A\n00:03 B",12,parseTime,1));
});
test("cuts retain source time and close up song time at the join",()=>{
 const s=C.song("test",3602,3617,[[3610,3612],[3605,3608]]);
 assert.equal(s.len,10);
 assert.deepEqual([0,2.8,3,5,10].map(t=>C.sourceAt(s,t)),[3602,3604.8,3608,3612,3617]);
 assert.deepEqual(C.mix(s).map(r=>[r.at,r.offset,r.len]),[[0,0,3],[3,6,2],[5,10,5]]);
 C.check(s,3800);
 assert.throws(()=>C.song("bad",0,8,[[1,4],[2,5]]));
});
test("fades survive razor cuts and a trimmed edge can be extended",()=>{
 const s=C.song("test",100,105,[]),t=s.tracks[0],b=t.blocks[0];
 b.fi=2;b.fo=1;
 C.split(t,b.id,.5);
 const [a,z]=t.blocks;
 assert.equal(C.level(a,.5),.25);
 assert.equal(C.level(z,0),.25);
 assert.equal(C.level(z,4),.5);
 const restored=C.resize(C.slice(b,2,3),-1,3);
 assert.deepEqual([restored.at,restored.offset,restored.len],[1,1,4]);
 assert.equal(C.snap(1.007,[0,1,3],.01),1);
 assert.equal(C.snap(.96,[0,1,3],.01),.96);
});
test("mute, solo, overlap, invalid envelope and duplicate songs",()=>{
 const s=C.song("test",0,8,[]),[a,b]=s.tracks;
 b.asset={key:"k",duration:1,name:"b"};b.blocks=[C.block(1,0,1)];b.solo=true;
 assert.deepEqual(C.mix(s).map(z=>z.track),[1]);
 b.muted=true;assert.equal(C.mix(s).length,0);b.solo=false;
 assert.equal(C.mix(s).length,1);C.check(s,8);
 assert.throws(()=>C.validate({format:"songcut-concert-v1",songs:[s,s],markers:[]},8));
 a.blocks.push(C.block(7,0,.5));assert.throws(()=>C.check(s,8));
 a.blocks.pop();a.blocks[0].points=[[0,.5],[1,1.2]];assert.throws(()=>C.check(s,8));
});

test("an untrimmed backing can cross either edge and be brought back",()=>{
 const b={...C.block(0,0,15),whole:true};
 const late=C.align(b,1.625,15,18);
 assert.deepEqual([late.at,late.offset,late.len],[1.625,0,13.375]);
 const early=C.align(late,-2,15,18);
 assert.deepEqual([early.at,early.offset,early.len],[0,2,15]);
 assert.deepEqual(C.align(early,0,15,18),b);
});
