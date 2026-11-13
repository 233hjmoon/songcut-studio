const test = require('node:test');
const assert = require('node:assert/strict');
const pendants = require('../pendants.js');

test('normalizes older projects and keeps independent themed items', () => {
  assert.deepEqual(pendants.normalizeCollections(), {});
  const result = pendants.normalizeCollections({
    'flow-player': [{id:'one',name:'star.png',data:'data:image/png;base64,YQ==',x:42,y:100,width:300,height:200,angle:30,layer:'lyrics',start:4,end:9,muted:false}],
    'vinyl-player': [{id:'two',name:'other.png',data:'data:image/png;base64,Yg=='}]
  });
  assert.equal(result['flow-player'][0].x,42);
  assert.equal(result['flow-player'][0].end,9);
  assert.equal(result['vinyl-player'][0].id,'two');
  assert.equal(result['vinyl-player'][0].muted,true);
  assert.equal(result['vinyl-player'][0].squash,false);
});

test('squash moves smoothly, repeats with song time, and keeps the bottom edge fixed', () => {
  const item={height:200,squash:true};
  const close=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-9,`${actual} != ${expected}`);
  const normal=pendants.motionPose(item,0), middle=pendants.motionPose(item,.125), flat=pendants.motionPose(item,.25), back=pendants.motionPose(item,.375), restored=pendants.motionPose(item,.5);
  close(normal.scaleY,1);close(middle.scaleX,1.1);close(middle.scaleY,.8);close(middle.offsetY,20);
  close(flat.scaleX,1.2);close(flat.scaleY,.6);close(flat.offsetY,40);
  close(back.scaleX,middle.scaleX);close(back.scaleY,middle.scaleY);close(restored.scaleY,1);
  close(pendants.motionPose(item,Infinity).scaleY,1);
  for (const pose of [normal,middle,flat,back,restored]) close(pose.offsetY+item.height*pose.scaleY/2,item.height/2);
  assert.deepEqual(pendants.motionPose({...item,squash:false},.3),{scaleX:1,scaleY:1,offsetY:0});
  const saved=pendants.normalizeCollections({'flow-player':[{id:'x',data:'data:image/png;base64,YQ==',squash:true}]});
  assert.equal(saved['flow-player'][0].squash,true);
});

test('hit testing follows the squashed shape', () => {
  const item={x:100,y:100,width:100,height:100,angle:0,squash:true,start:0,end:null,visible:true,layer:'top'};
  assert.equal(pendants.topmost([item],[],100,60,0),item);
  assert.equal(pendants.topmost([item],[],100,60,.25),null);
  assert.equal(pendants.topmost([item],[],155,130,.25),item);
});

test('high-rate redraw is needed only while a visible animated pendant is active', () => {
  const item={start:2,end:4,visible:true,squash:true};
  const project={theme:'flow-player',pendants:{'flow-player':[item]}};
  assert.equal(pendants.hasActiveMotion(project,1),false);
  assert.equal(pendants.hasActiveMotion(project,2.5),true);
  item.visible=false;assert.equal(pendants.hasActiveMotion(project,2.5),false);
  item.visible=true;item.squash=false;assert.equal(pendants.hasActiveMotion(project,2.5),false);
  item.squash=true;assert.equal(pendants.hasActiveMotion(project,4),false);
});

test('rejects unsafe data and clamps invalid timing and transforms', () => {
  const result=pendants.normalizeCollections({'flow-player':[
    {id:'bad',data:'https://example.com/evil.png'},
    {id:'ok',data:'data:image/gif;base64,YQ==',x:Infinity,width:-2,angle:720,start:-5,end:-1}
  ]});
  assert.equal(result['flow-player'].length,1);
  assert.equal(result['flow-player'][0].x,960);
  assert.ok(result['flow-player'][0].width>0);
  assert.equal(result['flow-player'][0].start,0);
  assert.equal(result['flow-player'][0].end,null);
});

test('visibility uses start inclusive and end exclusive; looping follows song time', () => {
  const p={start:2,end:5};
  assert.equal(pendants.active(p,1.99),false);
  assert.equal(pendants.active(p,2),true);
  assert.equal(pendants.active(p,5),false);
  assert.equal(pendants.mediaTime(7.2,3),1.2);
});

test('hit test accounts for rotation and transparent canvas coordinates', () => {
  const item={x:100,y:100,width:200,height:50,angle:90};
  assert.equal(pendants.contains(item,100,190),true);
  assert.equal(pendants.contains(item,190,100),false);
});

test('hit testing selects the highest visible, active layer rather than the last imported item', () => {
  const base={x:100,y:100,width:50,height:50,angle:0,start:0,end:null,visible:true};
  const list=[{...base,id:'top',layer:'top'},{...base,id:'below',layer:'lyrics'},
              {...base,id:'future',layer:'top',start:10}];
  assert.equal(pendants.topmost(list,['cover','lyrics','progress'],100,100,2).id,'top');
  assert.equal(pendants.topmost(list,['cover','lyrics','progress'],100,100,11).id,'future');
  list[2].visible=false;list[0].visible=false;
  assert.equal(pendants.topmost(list,['cover','lyrics','progress'],100,100,11).id,'below');
});

test('detects a legacy draft changed after the newer draft was saved', () => {
  const old=JSON.stringify({title:'旧标题'}), newer=JSON.stringify({title:'新标题'});
  const saved={format:'songcut-pendant-draft-v1',project:{title:'带挂件'},legacySnapshot:old};
  assert.equal(pendants.draftDecision(saved,old).conflict,false);
  const decision=pendants.draftDecision(saved,newer);
  assert.equal(decision.conflict,true);
  assert.equal(decision.legacy.title,'新标题');
  assert.equal(decision.project.title,'带挂件');
  assert.equal(pendants.draftDecision(saved,'bad json').conflict,false);
});
