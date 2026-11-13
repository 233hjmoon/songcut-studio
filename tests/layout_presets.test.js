const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createPresetStore}=require('../layout-presets.js');
function fixture(){const data=new Map();return createPresetStore({getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}, (theme,x)=>x, ['flow-player','vinyl-player','hydrogen-player']);}
test('save named layouts per theme, apply via independent copy, delete',()=>{
 const s=fixture(),layout={cover:{x:20,y:0,scale:1,visible:true}};
 s.save('vinyl-player',' my preset ',layout);layout.cover.x=50;
 let p=s.list('vinyl-player');assert.equal(p[0].name,'my preset');assert.equal(p[0].layout.cover.x,20);
 p[0].layout.cover.x=99;assert.equal(s.list('vinyl-player')[0].layout.cover.x,20);
 s.save('flow-player','my preset',layout);assert.equal(s.list('flow-player').length,1);
 assert.throws(()=>s.save('vinyl-player','my preset',layout));s.remove('vinyl-player','my preset');assert.equal(s.list('vinyl-player').length,0);
});
test('export and import validated presets without replacing conflicts',()=>{
 let a=fixture(),b=fixture();a.save('vinyl-player','A',{cover:{x:12}});b.save('vinyl-player','A',{cover:{x:5}});
 a.save('flow-player','B',{cover:{x:40}});const out=b.importJSON(a.exportJSON());assert.deepEqual(out,{added:1,skipped:1});
 assert.equal(b.list('vinyl-player')[0].layout.cover.x,5);assert.throws(()=>b.importJSON('{bad'));
});
