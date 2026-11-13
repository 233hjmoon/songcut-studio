const test = require('node:test');
const assert = require('node:assert/strict');
const editor = require('../layout-editor.js');
const schema = require('../layout-schema.json');
test('vinyl arm is independently editable and legacy record transforms preserve placement', () => {
 const old={x:100,y:-30,scale:1.5,visible:false};
 const layouts=editor.normalizeLayouts({'vinyl-player':{cover:old}});
 const cover=schema.themes['vinyl-player'].cover,arm=schema.themes['vinyl-player'].arm;
 assert.ok(arm);
 assert.equal(layouts['vinyl-player'].arm.visible,false);
 assert.equal(layouts['vinyl-player'].arm.x,old.x+(cover.x-arm.x)*(1-old.scale));
 assert.equal(layouts['vinyl-player'].arm.y,old.y+(cover.y-arm.y)*(1-old.scale));
 const restored=editor.normalizeLayouts({'vinyl-player':{cover:old,arm:{x:7,visible:true}}});
 assert.equal(restored['vinyl-player'].arm.x,7);assert.equal(restored['vinyl-player'].arm.visible,true);
});
editor.setSchema(schema);
test('legacy projects get independent identity layouts and unknown fields are discarded', () => {
 const a=editor.normalizeLayouts(); const b=editor.normalizeLayouts({ 'flow-player':{cover:{x:80,y:-20,scale:1.3,visible:false},bad:{x:9}}});
 assert.deepEqual(a['flow-player'].cover,{x:0,y:0,scale:1,visible:true});
 assert.equal(b['flow-player'].cover.visible,false); assert.equal(b['vinyl-player'].cover.x,0); assert.equal(b['flow-player'].bad,undefined);
 b['flow-player'].cover.x=500; assert.equal(a['flow-player'].cover.x,0);
});
test('non-finite and out-of-range imported layout values are safe', () => {
 const v=editor.normalizeLayouts({'flow-player':{cover:{x:Infinity,y:NaN,scale:-4,visible:'false'}}});
 assert.deepEqual(v['flow-player'].cover,{x:0,y:0,scale:.25,visible:true});
});
test('point transforms and hit testing use the same scaled anchor', () => {
 const project={theme:'flow-player',layouts:editor.normalizeLayouts({'flow-player':{info:{x:200,y:-80,scale:1.5}}})};
 const def=editor.groups(project.theme).info; const point={x:def.x+15,y:def.y+20};
 const mapped=editor.mapPoint(project,'info',point); const back=editor.unmapPoint(project,'info',mapped);
 assert.ok(Math.abs(back.x-point.x)<1e-7 && Math.abs(back.y-point.y)<1e-7);
 assert.equal(editor.hitTest(project,mapped),'info');
 project.layouts['flow-player'].info.visible=false; assert.notEqual(editor.hitTest(project,mapped),'info');
});
test('a hidden group does not draw and group state restores after errors', () => {
 let saves=0, restores=0, calls=0; const ctx={save(){saves++},restore(){restores++},translate(){},scale(){}};
 const p={theme:'flow-player',layouts:editor.normalizeLayouts({'flow-player':{cover:{visible:false}}})};
 editor.drawGroup(ctx,p,'cover',()=>{calls++}); assert.equal(calls,0);
 assert.throws(()=>editor.drawGroup(ctx,p,'info',()=>{throw Error('draw error')}));assert.equal(saves,restores);
});
