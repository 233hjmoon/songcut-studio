const test=require("node:test"),a=require("node:assert/strict"),C=require("../concert.js");
const T=require("../clip-tools.js");
test("local gain trims older overlapping intervals, supports a reset and never mutates input",()=>{
 const in1=[[1,3,-6],[3,5,4]];
 const x=T.paint(in1,2,4,-12);
 a.deepEqual(x,[[1,2,-6],[2,4,-12],[4,5,4]]);
 a.deepEqual(T.paint(x,1,3,0),[[3,4,-12],[4,5,4]]);
 a.deepEqual(T.paint(x,2,4,4),[[1,2,-6],[2,5,4]]);
 a.deepEqual(in1,[[1,3,-6],[3,5,4]]);
});
test("copy recording defaults only when adding, project through cuts and repeats",()=>{
 const d={gains:[[[2,6,-8]],[[4,8,3]]],sound:{smooth:true,limit:true}};
 const s=C.song("A",1,8,[[3,5]]);
 T.inherit(s,d,true);d.sound.limit=false;
 a.deepEqual(s.tracks.map(t=>t.gains),[[[1,3,-8]],[[2,5,3]],[]]);
 a.equal(s.sound.limit,true);
 a.deepEqual(T.project(d.gains[0],[[1,4],[1,4]]),[[1,3,-8],[4,6,-8]]);
 C.check(s,10);
 s.tracks[2].gains=[[0,6,-2]];a.throws(()=>C.check(s,10));
});
test("reject invalid gain values / profiles, validate old projects",()=>{
 const doc={format:"songcut-concert-v1",songs:[],markers:[]};C.validate(doc,10);
 for(const m of [[[0,1,-40]],[[0,1,13]],[[0,4,-3],[1,2,1]],[[0,5,NaN]],[[1,2]],"xx"]){
   a.throws(()=>C.validate({...doc,gains:[m,[]]},10));
 }
 a.throws(()=>C.validate({...doc,sound:{voice:"on"}},10));
 a.throws(()=>C.validate({...doc,sound:{weird:true}},10));
});
