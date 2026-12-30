// Area coordinates are fractions of the visible 16:9 canvas, independent of editor zoom.
(function(root){
  'use strict';
  const W=1672,H=940.5;
  const clamp=(x,min=0,max=1)=>Math.min(max,Math.max(min,x));
  const newSeed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
  function areaOf(a){
    if(!a||![a.x,a.y,a.w,a.h].every(Number.isFinite)||a.w<.099999||a.h<.079999)return null;
    const w=clamp(a.w),h=clamp(a.h);
    return {x:clamp(a.x,0,1-w),y:clamp(a.y,0,1-h),w,h};
  }
  function settings(raw){
    const v=raw||{};
    return {
      area:areaOf(v.area),
      seed:Number.isInteger(v.seed)&&v.seed>=0&&v.seed<=0xffffffff?v.seed:newSeed(),
      backgroundName:typeof v.backgroundName==='string'?v.backgroundName.slice(0,300):'',
      image:typeof v.image==='string'&&/^data:image\/(?:jpeg|webp|png);base64,/i.test(v.image)?v.image:'',
      shade:Number.isFinite(v.shade)?clamp(Math.round(v.shade),0,80):0
    };
  }
  function fromCorners(a,b){
    const l=clamp(Math.min(a.x,b.x)),t=clamp(Math.min(a.y,b.y));
    return areaOf({x:l,y:t,w:clamp(Math.max(a.x,b.x))-l,h:clamp(Math.max(a.y,b.y))-t});
  }
  function move(box,dx,dy){
    return areaOf({...box,x:box.x+dx,y:box.y+dy});
  }
  function crop(w,h,dw,dh){
    const factor=Math.min(w/dw,h/dh),sw=dw*factor,sh=dh*factor;
    return [(w-sw)/2,(h-sh)/2,sw,sh];
  }
  function cover(c,src,w,h){
    const sw=src.videoWidth||src.naturalWidth||src.width,sh=src.videoHeight||src.naturalHeight||src.height;
    if(sw&&sh)c.drawImage(src,...crop(sw,sh,w,h),0,0,w,h);
  }

  function layout(area,seed,rows){
    // The sequence depends only on the saved seed and ordered rows, never frame timing.
    let state=seed;
    const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    const w=area.w*W,h=area.h*H,placed=[];
    for(const item of rows){
      const units=1.55+(item.count-1)*item.tracking;
      const size=Math.min(item.size,w*.94/units,h*.52);
      const dx=(w-size*units)*.48,dy=(h-size*1.55)*.47;
      const prev=placed.at(-1);
      // Prefer a fresh line away from the previous line's fading ink.
      let best=null,score=-Infinity;
      for(let attempt=0;attempt<10;attempt++){
        const x=area.x*W+w/2+(2*random()-1)*dx;
        const y=area.y*H+h/2+(2*random()-1)*dy;
        const rank=prev?Math.max(Math.abs(y-prev.y),Math.abs(x-prev.x)-(prev.width+units*size)/2):0;
        if(rank>score){best={x,y,size,width:units*size};score=rank}
        if(!prev||rank>(size+prev.size)*.94)break;
      }
      placed.push(best);
    }
    return placed;
  }

  function attachArea({style,save,draw,locked,theme='rain'}){
    const winter=theme==='winter';
    const id=name=>document.getElementById(name.replace(/^rain-/,theme+'-'));
    const overlay=id('rain-overlay'),box=id('rain-box'),edit=id('rain-edit');
    const full={x:0,y:0,w:1,h:1};
    let drag=null,editing=false,old=null;
    function show(a){
      box.hidden=!a;
      if(a)Object.assign(box.style,{left:a.x*100+'%',top:a.y*100+'%',width:a.w*100+'%',height:a.h*100+'%'});
      id('rain-size').textContent=a?Math.round(a.w*1920)+' × '+Math.round(a.h*1080):(winter||theme==='mist')?'默认位置':'原版落点';
    }
    function refresh(){
      const a=style().area;
      show(a);
      edit.textContent=editing?'完成框选':a?'调整区域':'框选区域';
      edit.setAttribute('aria-pressed',String(editing));
      overlay.hidden=!editing;
      id('rain-redraw').hidden=!editing;
      id('rain-reset-area').disabled=!a&&!editing;
      if(theme==='mist'){
        id('rain-position-note').textContent=editing?
          '在预览上拖框，拉四角缩放。方向键微调，回车完成，Esc 取消。':
          a?'歌词和译文在框内居中，擦雾范围随框宽自动缩小。':'拖框指定歌词位置，避开主播和聊天栏。';
        return;
      }
      const randomized=!winter||style().randomPosition;
      id('rain-shuffle').disabled=!a||!randomized;
      id('rain-all').setAttribute('aria-pressed',String(randomized&&a?.w===1&&a?.h===1));
      if(winter){
        id('winter-randomPosition').checked=!!randomized;
        id('winter-random-row').hidden=!a;
        id('winter-position-note').textContent=editing?
          '在预览上拖框，拖动框内移动，拉四角缩放。方向键微调，回车完成，Esc 取消。':
          !a?'在预览上框选歌词和译文的位置，避开主播与聊天栏。':
          randomized?'每句在框内换位置，预览和导出使用同一组位置。':'歌词和译文在框内居中，长句自动换行或缩小。';
        return;
      }
      id('rain-position-note').textContent=editing?
        '在画面上拖出矩形。拖动框内可移动，四角可缩放。按 Esc 取消。':
        a?'每句在区域内随机出现，长句会自动缩小。位置随项目保存。':
        '沿用伞面的原版落点。框选一个区域，或选择全画布随机。';
    }
    function end(cancel=false){
      if(!editing)return;
      editing=false;drag=null;
      if(cancel){Object.assign(style(),old);save();draw()}
      refresh();
    }
    function commit(a){
      style().area=a;
      refresh();save();draw();
    }
    edit.onclick=()=>{
      if(locked())return;
      if(editing)return end();
      old={area:style().area,seed:style().seed};
      if(winter)old.randomPosition=style().randomPosition;
      editing=true;refresh();
      overlay.focus({preventScroll:true});
      overlay.scrollIntoView({block:'nearest'});
    };
    id('rain-redraw').onclick=()=>{if(editing&&!locked()){drag=null;show(null);overlay.focus()}};
    if(theme!=='mist')id('rain-all').onclick=()=>{if(!locked()){end();if(winter)style().randomPosition=true;commit({...full})}};
    id('rain-reset-area').onclick=()=>{if(!locked()){end();if(winter)style().randomPosition=false;commit(null)}};
    if(winter)id('winter-randomPosition').onchange=e=>{
      if(locked()||!style().area)return;
      style().randomPosition=e.target.checked;refresh();save();draw();
    };
    if(theme!=='mist')id('rain-shuffle').onclick=()=>{
      if(locked()||!style().area)return;
      style().seed=newSeed();save();draw();
    };
    function point(e){
      const b=overlay.getBoundingClientRect();
      return {x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)};
    }
    overlay.addEventListener('pointerdown',e=>{
      if(!editing||locked()||drag||e.button!==0)return;
      e.preventDefault();overlay.focus({preventScroll:true});
      const a=box.hidden?null:style().area,p=point(e),corner=e.target.dataset.corner;
      let anchor=p,kind='draw';
      if(a&&corner){
        kind='resize';
        anchor={x:corner.includes('w')?a.x+a.w:a.x,y:corner.includes('n')?a.y+a.h:a.y};
      }else if(a&&e.target===box)kind='move';
      drag={pointer:e.pointerId,anchor,kind,a};
      overlay.setPointerCapture(e.pointerId);
    });
    function update(e){
      const p=point(e),{a,kind,anchor}=drag;
      const next=kind==='move'?move(a,p.x-anchor.x,p.y-anchor.y):fromCorners(anchor,p);
      show(next);return next;
    }
    overlay.addEventListener('pointermove',e=>{
      if(drag?.pointer===e.pointerId)update(e);
    });
    overlay.addEventListener('pointerup',e=>{
      if(drag?.pointer!==e.pointerId||locked())return;
      const a=update(e);drag=null;
      if(a)commit(a);
      else{
        refresh();
        id('rain-position-note').textContent='请拖出更大的区域，至少为 192 × 87 像素。';
      }
    });
    overlay.addEventListener('lostpointercapture',e=>{
      if(drag?.pointer===e.pointerId){drag=null;refresh()}
    });
    document.addEventListener('keydown',e=>{
      if(!editing||locked())return;
      if(e.key==='Escape'){e.preventDefault();end(true);return}
      if(e.target!==overlay)return;
      if(e.key==='Enter'){e.preventDefault();end();return}
      const shift=e.shiftKey?10:1,delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
      if(delta&&style().area){
        e.preventDefault();commit(move(style().area,shift*delta[0]/1920,shift*delta[1]/1080));
      }
    });
    return {refresh,end};
  }
  const api={settings,layout,move,fromCorners,crop,cover,attachArea};
  if(typeof module!=='undefined')module.exports=api;
  else root.RainScene=api;
})(globalThis);
