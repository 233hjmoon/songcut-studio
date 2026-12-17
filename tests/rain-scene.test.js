const {test}=require('node:test');
const assert=require('node:assert/strict');
const scene=require('../rain-scene.js');
const box={x:.2,y:.4,w:.63,h:.38};
test('legacy projects retain original positions and unknown URLs are not loaded',()=>{
  assert.equal(scene.settings({}).area,null);
  assert.equal(scene.settings({area:{...box,x:NaN}}).area,null);
  assert.equal(scene.settings({image:'https://example.org/unknown'}).image,'');
  assert.equal(scene.settings({image:'data:image/svg+xml;base64,AAAA'}).image,'');
  assert.equal(scene.settings({seed:0}).seed,0);
  assert.deepEqual(scene.settings({area:box}).area,box);
});
test('box can be drawn backwards, moved, and resized within the frame',()=>{
  const b=scene.fromCorners({x:.8,y:.7},{x:.1,y:.1});
  assert.ok(Math.abs(b.x-.1)<.00001&&Math.abs(b.h-.6)<.00001);
  const moved=scene.move(box,2,-1);
  assert.equal(moved.x,1-box.w);assert.equal(moved.y,0);
  assert.equal(scene.fromCorners({x:.5,y:.6},{x:.501,y:.602}),null);
});
test('seeded positions are repeatable on seek and always contain the full glyph bounds',()=>{
  for(const region of [box,{x:0,y:.91,w:.11,h:.09},{x:0,y:0,w:1,h:1}]){
    const rows=Array.from({length:45},(_,i)=>({count:i%27+1,size:i%2?190:42,tracking:1+(i%7)*.1}));
    const places=scene.layout(region,123,rows);
    assert.deepEqual(places,scene.layout(region,123,rows));
    assert.notDeepEqual(places,scene.layout(region,124,rows));
    for(const [i,{x,y,size}] of places.entries()){
      const dx=size*(1.5+(rows[i].count-1)*rows[i].tracking)/2;
      assert.ok(size>0&&x-dx>=region.x*1672&&x+dx<=(region.x+region.w)*1672);
      assert.ok(y-size*.75>=region.y*940.5&&y+size*.75<=(region.y+region.h)*940.5);
    }
  }
});
test('background uses a centered cover crop, regardless of input aspect',()=>{
  assert.deepEqual(scene.crop(1000,1000,160,90),[0,218.75,1000,562.5]);
  assert.deepEqual(scene.crop(2000,900,160,90),[200,0,1600,900]);
});
