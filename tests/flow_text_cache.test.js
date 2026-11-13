const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createFlowTextCache}=require('../flow-text-cache.js');
function fixture() {
 let count=0;
 const make=()=>{count++; return {width:0,height:0,getContext:()=>({fillText(){},set filter(v){},set font(v){},set fillStyle(v){},set textBaseline(v){}})};};
 const ctx={font:'33px sans-serif',fillStyle:'#fff',drawImage(){}};
 return {make,ctx,count:()=>count};
}
test('same text and blur reuse the rendered layer',()=>{const f=fixture(),cache=createFlowTextCache(f.make,4);cache.draw(f.ctx,'测试',810,520,3);cache.draw(f.ctx,'测试',810,550,3);assert.equal(f.count(),1);});
test('changes in font color text or blur rebuild the layer and limit size',()=>{const f=fixture(),cache=createFlowTextCache(f.make,2);cache.draw(f.ctx,'a',0,0,1);cache.draw(f.ctx,'b',0,0,1);f.ctx.fillStyle='#abc';cache.draw(f.ctx,'a',0,0,1);assert.equal(cache.size(),2);assert.equal(f.count(),3);});

test('baseline and long lines produce independent correctly sized cached layers',()=>{let layers=[];const make=()=>{const l={width:0,height:0,getContext:()=>({fillText(){},set filter(v){},set font(v){},set fillStyle(v){},set textBaseline(v){}})};layers.push(l);return l;};const ctx={font:'28px sans',fillStyle:'#fff',textBaseline:'top',drawImage(){}};const cache=createFlowTextCache(make);cache.draw(ctx,'x',0,0,2);ctx.textBaseline='alphabetic';cache.draw(ctx,'x',0,0,2);assert.equal(layers.length,2);assert.ok(layers[0].width>=1286);});
