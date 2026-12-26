const test=require("node:test");
const assert=require("node:assert/strict");
require("../lyric-timing.js");
require("../winter-scene.js");
const winter=require("../winter-theme.js");
const build=require("../winter-drifts.js");

test("winter works in a mixed arrangement and shares the translation font",()=>{
  const seq=require("../theme-sequence.js"), fonts=require("../studio-fonts.js");
  const arr=seq.normalize({enabled:true,shots:[
    {theme:"rain",start:0},{theme:"winter",start:3,effect:"fade",seconds:1}
  ]},"rain");
  assert.deepEqual(seq.at(arr,3.5,8),{theme:"winter",from:"rain",effect:"fade",mix:.5,i:1});
  assert.deepEqual(fonts.rolesFor("winter"),["winterLyric","translation"]);
  assert.deepEqual(fonts.normalizeSizes({winterLyric:125}),{winterLyric:125});
});

test("winter settings clamp invalid values and accept both textures",()=>{
  const defaults=winter.normalize({density:Infinity,texture:"invalid"});
  assert.equal(defaults.gather,2.5);
  assert.equal(defaults.texture,"packed");
  assert.equal(defaults.density,100);
  const chosen=winter.normalize({density:200,gather:-1,texture:"frost"});
  assert.equal(chosen.density,180);
  assert.equal(chosen.gather,.6);
  assert.equal(chosen.texture,"frost");
});

test("winter defaults to full cover and remembers the alternate height",()=>{
  const defaults=winter.normalize();
  assert.equal(defaults.fullCover,true);
  assert.equal(defaults.snowLimit,15);
  assert.equal(winter.normalize({snowLimit:0}).snowLimit,5);
  assert.equal(winter.normalize({snowLimit:50}).snowLimit,20);
  assert.equal(winter.normalize({snowLimit:NaN}).snowLimit,15);
  const saved=winter.normalize({fullCover:false,snowLimit:9,translation:false,backgroundName:"lake.mp4"});
  assert.deepEqual(winter.normalize(JSON.parse(JSON.stringify(saved))),saved);
  assert.equal(saved.fullCover,false);
  assert.equal(saved.snowLimit,9);
});

test("shallow snow slows down but keeps gaining mass under its cap",()=>{
  const field=build(1920,true);
  const mean=row=>row.reduce((sum,v)=>sum+v,0)/row.length;
  const values=field.depth.map(mean);
  for(let i=1;i<values.length;i++)assert.ok(values[i]>values[i-1]);
  assert.ok(values.at(-1)-values.at(-151)<values[150]-values[0]);
  for(const percent of [5,12,15,20]){
    const scale=field.scaleFor(percent);
    for(const row of field.depth){
      assert.ok(Math.max(...row)*scale+7<=1080*percent/100+.00001);
    }
  }
  const crest=field.depth.at(-1);
  assert.ok(Math.max(...crest)-Math.min(...crest)>22);
  for(const duration of [7,25,242,3600]){
    for(const credits of [false,true]){
      const final=winter.timing(duration,duration,[],false,credits);
      assert.equal(final.growth,22);
      assert.equal(winter.timing(duration/2,duration,[],false,credits).growth,11);
    }
  }
});

test("full snow reshapes the crest and fills the final frame",()=>{
  const field=build(1920);
  const delta=field.depth[19*30].map((h,i)=>h-field.depth[18*30][i]);
  assert.ok(Math.max(...delta)-Math.min(...delta)>125);
  for(const credits of [false,true]){
    const end=winter.timing(24.96,25,[],true,credits);
    for(let x=0;x<=1920;x+=5)assert.ok(field.read(x,end.growth)>1087);
  }
});

test("a late word stays visible before the ending even after seeking",()=>{
  const entries=winter.timeline([{time:12,text:"落雪",wordMs:[0,7000]}],Number,20,2);
  for(const cover of [false,true]){
    const atLast=winter.timing(19,20,entries,cover,true);
    assert.ok(atLast.finish>19);
    assert.ok(atLast.clock<17.9);
    assert.ok(winter.timing(19.99,20,entries,cover,true).clock>23);
    assert.deepEqual(winter.timing(19,20,entries,cover,true),atLast);
  }
  assert.equal(winter.timing(19,20,entries,false,false).finish,20);
});
