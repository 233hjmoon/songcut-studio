const test=require('node:test'),assert=require('node:assert/strict');
const arcade=require('../arcade-engine.js');
test('settings and project seed round-trip including 0',()=>{
  for(const mode of ['mix','bricks','snake','push','drop']){
    for(const seed of [0,998,4294967295]){
      const input={mode,seed};
      assert.deepEqual(arcade.normalize(JSON.parse(JSON.stringify(input))),input);
    }
  }
  assert.equal(arcade.normalize({mode:"invalid"}).mode,'mix');
  assert.ok(Number.isInteger(arcade.normalize().seed));
});
test('sort, group duplicates, split long lines, preserve original text and timing',()=>{
  const raw=[{time:3,text:'A 12 空白 🌕'},{time:1,text:'<00:01.09>原文'}, {time:1,text:'这是一段很长很长的文字'}, {time:4,text:' '},{time:6,text:'片尾之外'}];
  const before=JSON.stringify(raw);
  for(const mode of ['mix','bricks','snake','push','drop']){
    const blocks=arcade.timeline(raw,Number,5,mode),events=blocks.flatMap(b=>b.E);
    assert.equal(events.map(e=>e.s.join('')).join(''),'原文·这是一段很长很长的文字A·12·空白·🌕');
    assert.ok(events.every(e=>e.len>0&&e.s.length<=(mode==='drop'?8:11)));
    assert.equal(events[0].start,1);assert.equal(events.at(-1).end,5);
    assert.equal(JSON.stringify(raw),before);
  }
});
test('medley keeps all four games in order and leaves interludes free',()=>{
  const lines=[0,1,12,15].map(time=>({time,text:'音符入场'}));
  const a=arcade.timeline(lines,Number,20,'mix');
  assert.deepEqual(a.map(b=>b.k),[0,1,2,3]);
  assert.ok(a[1].end<12);assert.deepEqual(arcade.timeline([],Number,20,'mix'),[]);
});
test('every renderer handles arbitrary seeks, dense timestamps and partial boards deterministically',()=>{
  // Stub only font rasterization and the output surface. All game logic runs.
  const blank=new Uint8ClampedArray(96*96*4);blank.fill(255,4*40*96,4*55*96);
  let frame;
  const ctx={canvas:{width:640,height:360},save(){},restore(){},drawImage(){},
    clearRect(){},fillText(){},fillRect(){},getImageData(){return {data:blank}},
    createImageData(){return {data:new Uint8ClampedArray(640*360*4)}},putImageData(img){frame=img.data}};
  global.document={createElement:()=>({getContext:()=>ctx})};
  try{
    const lines=Array.from({length:32},(_,i)=>({time:i*.25,text:'春夏秋冬冬去春来0123456789'.slice(0,1+i%17)}));
    for(const mode of ['mix','bricks','snake','push','drop']){
      const r=arcade.create();
      for(const seed of [0,4294967295,271828]){
        r.configure({artist:'演唱者',title:'城中的风',arcade:{mode,seed}},lines,Number,8);
        r.render(ctx,.17);const first=frame.slice();
        for(let i=0;i<128;i++)r.render(ctx,i/16);
        r.render(ctx,.17);assert.deepEqual(first,frame);
      }
    }
  }finally{delete global.document}
});

