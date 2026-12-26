const test=require("node:test");
const assert=require("node:assert/strict");
require("../lyric-timing.js");
require("../winter-scene.js");
const type=require("../winter-type.js");
const winter=require("../winter-theme.js");

test("existing projects keep centered snow and their cover preference",()=>{
  const before=winter.normalize({fullCover:false});
  assert.equal(before.showSnow,true);
  assert.equal(before.fullCover,false);
  assert.equal(before.area,null);
  assert.equal(before.randomPosition,false);
  assert.equal(before.useVideo,false);
  const saved=winter.normalize({...before,area:{x:.04,y:.2,w:.5,h:.35},seed:0,randomPosition:true,
    showSnow:false,useVideo:true,snowLimit:8,fullCover:true});
  const loaded=winter.normalize(JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(loaded,saved);
  assert.equal(loaded.showSnow,false);
  assert.equal(loaded.fullCover,true);
  assert.equal(loaded.seed,0);
  assert.equal(loaded.snowLimit,8);
  assert.equal(winter.normalize({area:{x:0,y:0,w:1,h:.01}}).area,null);
  assert.deepEqual(winter.normalize({area:{x:2,y:-1,w:.5,h:2}}).area,{x:.5,y:0,w:.5,h:1});
});

const lyric={widths:[1300,1212],point:116,top:202,bottom:502};
const translation={widths:[1341,986],point:48,top:530,bottom:632};
test("fixed areas center the entire text block, including translations",()=>{
  assert.equal(type.placement(null,lyric,null,0),null);
  const a={x:.15,y:.4,w:.45,h:.35};
  const f=type.placement(a,lyric,translation,null,100);
  assert.equal(f.dx+f.scale*960,(a.x+a.w/2)*1920);
  assert.ok(Math.abs(f.dy+f.scale*(202+632)/2-(a.y+a.h/2)*1080)<.0001);
  assert.deepEqual(f,type.placement(a,lyric,translation,null,0));
});
test("shuffling is repeatable at a timestamp and never spills outside the box",()=>{
  for(const a of [{x:0,y:0,w:1,h:1},{x:.9,y:.92,w:.1,h:.08},{x:.07,y:.21,w:.47,h:.24}]){
    for(let i=0;i<80;i++){
      const first=type.placement(a,lyric,translation,i,6.47);
      const second=type.placement(a,lyric,translation,i,10.11);
      assert.deepEqual(first,type.placement(a,lyric,translation,i,6.47));
      assert.notDeepEqual(first,second);
      for(const f of [first,second]){
        assert.ok(f.left<960-1341/2&&f.right>960+1341/2);
        assert.ok(f.top<202&&f.bottom>632);
        assert.ok(f.scale<=1&&f.scale>0);
      }
    }
  }
});
