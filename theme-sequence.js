// Times are absolute seconds on the original song. A transition belongs to the incoming shot.
(function(root){
  "use strict";
  const themes = {
    "flow-player":"流光播放器","vinyl-player":"黑胶歌词","hydrogen-player":"氢音播放器",
    "center-record":"居中唱片",liubai:"留白",rain:"雨落成诗",winter:"冬日来信",mist:"雾窗",arcade:"电玩街机"
  };
  const transitions={cut:"直接切换",fade:"交叉淡化",pixel:"像素溶解",flash:"闪白",blur:"模糊过渡"};
  const minGap=.2, maxShots=256;
  const round=n=>Math.round(n*100)/100;
  const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
  const shot=(start,theme,effect="cut",seconds=.6)=>({start,theme,effect,seconds});
  function normalize(raw,fallback){
    const first=Object.hasOwn(themes,fallback)?fallback:"flow-player";
    const points=Array.isArray(raw?.shots)?raw.shots.slice(0,maxShots).filter(p=>
      p&&Number.isFinite(p.start)&&p.start>=0&&p.start<86400&&Object.hasOwn(themes,p.theme)
    ).sort((a,b)=>a.start-b.start):[];
    const shots=[shot(0,points[0]?.start===0?points[0].theme:first)];
    for(const p of points){
      const t=round(p.start);
      if(round(t-shots.at(-1).start)<minGap||shots.length===maxShots)continue;
      shots.push(shot(t,p.theme,Object.hasOwn(transitions,p.effect)?p.effect:"cut",
        Number.isFinite(p.seconds)?round(clamp(p.seconds,.1,3)):.6));
    }
    return {enabled:raw?.enabled===true&&Object.hasOwn(themes,fallback),shots};
  }
  function indexAt(shots,time){
    let lo=0,hi=shots.length;
    while(lo+1<hi){
      const i=(lo+hi)>>1;
      if(shots[i].start<=time+1e-7)lo=i;else hi=i;
    }
    return lo;
  }
  function at(arr,time,duration){
    const a=arr.shots;
    const i=indexAt(a,Math.min(time,Math.max(0,duration-.000001))),p=a[i],prev=a[i-1];
    const span=Math.min(p.seconds,Math.min(a[i+1]?.start??duration,duration)-p.start);
    const u=span>0?clamp((time-p.start)/span,0,1):1;
    if(!prev||p.effect==="cut"||u>=1)return {i,theme:p.theme};
    return {i,theme:p.theme,from:prev.theme,effect:p.effect,mix:u*u*(3-2*u)};
  }
  function parseStamp(text){
    const parts=String(text).trim().split(":");
    if(!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(String(text).trim())||
       parts.slice(1).some(x=>Number(x)>=60))return NaN;
    return round(parts.reduce((n,x)=>60*n+Number(x),0));
  }
  function insert(shots,time,duration){
    const t=round(time),i=indexAt(shots,t),p=shots[i],next=shots[i+1];
    if(shots.length>=maxShots||round(t-p.start)<minGap||(next?.start??duration)-t<minGap-1e-7)return null;
    const names=Object.keys(themes),j=names.indexOf(p.theme);
    let theme=names[(j+1)%names.length];
    if(next?.theme===theme)theme=names[(j+2)%names.length];
    const copy=shots.slice();
    copy.splice(i+1,0,shot(t,theme));
    return copy;
  }
  function bounds(shots,i,duration){
    return [round(shots[i-1].start+minGap),Math.floor((Math.min(duration,shots[i+1]?.start??duration)-minGap+1e-7)*100)/100];
  }
  function suggest(first,duration,lyrics){
    if(duration<minGap*4)return null;
    const picks=[first,...["rain","arcade","vinyl-player","liubai"].filter(x=>x!==first)];
    return picks.slice(0,4).map((theme,i)=>{
      if(!i)return shot(0,first);
      const ideal=i*duration/4;
      let t=ideal,radius=Math.min(6,Math.max(0,duration/8-minGap/2));
      for(const stamp of lyrics)if(Math.abs(stamp-ideal)<radius){t=stamp;radius=Math.abs(t-ideal)}
      return shot(round(t),theme,theme==="arcade"?"pixel":"fade",.6);
    });
  }
  // Sample both themes at the same absolute time. The outgoing layer only exists during a transition.
  function compositor(){
    let previous,next;
    function layer(){
      const c=document.createElement("canvas");c.width=1920;c.height=1080;
      return c.getContext("2d",{alpha:false});
    }
    const pattern=Array.from({length:80*45},(_,i)=>{
      let h=Math.imul(i+1037,0x9e3779b1);h=Math.imul(h^(h>>>16),0x21f0aaad);
      return ((h^(h>>>15))>>>0)/4294967296;
    });
    return function draw(ctx,state,paint){
      if(!state.from)return paint(ctx,state.theme);
      const k=state.mix;
      previous ||= layer();
      next ||= layer();
      paint(previous,state.from);paint(next,state.theme);
      ctx.save();
      try{
        ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.filter="none";
        if(state.effect==="flash"){
          ctx.drawImage((k<.5?previous:next).canvas,0,0);
          ctx.fillStyle="rgba(255,255,255,"+Math.pow(1-Math.abs(2*k-1),2)+")";
          ctx.fillRect(0,0,1920,1080);return;
        }
        ctx.drawImage(previous.canvas,0,0);
        if(state.effect==="pixel"){
          ctx.beginPath();
          for(let i=0;i<pattern.length;i++)if(pattern[i]<k)ctx.rect((i%80)*24,Math.floor(i/80)*24,24,24);
          ctx.clip();
        }else{
          if(state.effect==="blur"){
            ctx.filter="blur("+Math.round(17*Math.sin(Math.PI*k))+"px)";
            ctx.drawImage(previous.canvas,0,0);
          }
          ctx.globalAlpha=k;
        }
        ctx.drawImage(next.canvas,0,0);
      }finally{ctx.restore()}
    }
  }
  const api={themes,transitions,normalize,indexAt,at,parseStamp,insert,bounds,suggest,compositor,round,clamp,minGap};
  if(typeof module!=="undefined")module.exports=api;
  else root.SongcutSequence=api;
})(globalThis);
