(function(){
"use strict";
const C=window.SongcutConcert,{q,clip}=C;
window.concertWave=o=>{
 const {$,fmt}=o,canvas=$("wave"),plot=$("plot"),pen=canvas.getContext("2d");
 const colors=[["#214f51","#83d5c4"],["#603f20","#f0bd68"],["#354a71","#a5bcf4"]];
 let a=0,width=1,drag,boxes=[],snap=true,tool="move",oldId;
 const M=window.SongcutMutes;
 const masks=M.bind(plot,{
   count:3,view:()=>[a,a+width],fmt,
   active:()=>tool==="mute"&&!!o.song(),
   ready:(i,restore)=>!o.busy()&&(restore||!!o.song()?.tracks[i].blocks.length),
   hint:M.hint+" · Ctrl+Z 撤销 · 再点退出",
   list:i=>o.song()?.tracks[i].mutes??M.empty,
   pause:o.stop,seek:o.seek,help:text=>$("guide").textContent=text,
   commit:(i,list)=>o.edit(()=>{o.song().tracks[i].mutes=list})
 });
 const UI=window.ClipToolsUI;
 const gainMasks=UI.gainLayer(plot,{
   count:3,view:()=>[a,a+width],fmt,active:()=>tool==="gain"&&!!o.song(),
   ready:(i,restore)=>!o.busy()&&(restore||!!o.song()?.tracks[i].blocks.length),
   list:i=>o.song()?.tracks[i].gains??M.empty,
   pause:o.stop,seek:o.seek,help:text=>$("guide").textContent=text,
   commit:(i,list)=>o.edit(()=>{o.song().tracks[i].gains=list})
 });
 const x=t=>(t-a)*canvas.clientWidth/width;
 function bound(l,w){
  const d=o.song()?.len||1;width=clip(w,Math.min(.25,d),d);a=clip(l,0,d-width);
 }
 function focus(t){
  if(t<a||t>a+width||t>a+width*.97&&a+width<o.song()?.len-.01){
    bound(t-width*.18,width);draw();
  }
  $("head").style.left=clip((t-a)/width*100,0,99.96)+"%";
 }
 function draw(){
  const song=o.song(),w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(oldId!==song?.id){oldId=song?.id;bound(0,song?.len||1)}
  masks.draw();gainMasks.draw();
  const r=Math.min(2,devicePixelRatio||1);
  canvas.width=Math.round(w*r);canvas.height=Math.round(h*r);pen.scale(r,r);
  const rect=(x,y,w,h,c)=>{pen.fillStyle=c;pen.fillRect(x,y,w,h)};
  const label=(s,u,y,c)=>{pen.fillStyle=c;pen.fillText(s,u,y)};
  rect(0,0,w,h,"#142329");boxes=[];
  $("empty").hidden=!!song;$("head").hidden=!song;
  if(!song)return;
  const dy=(h-32)/3;
  const step=[.05,.1,.2,.5,1,2,5,10,15,30,60,120,300,600,1200,3600].find(v=>v*w/width>84)||3600;
  pen.font="12px Consolas,monospace";
  for(let t=Math.floor(a/step)*step;t<a+width;t+=step){
    const l=Math.round(x(t));label(fmt(t).slice(0,step>=1?-4:undefined),l+4,17,"#b5c8d0");rect(l,23,1,h,"#385059");
    for(let i=1;i<5;i++)rect(l+i*step*w/width/5,27,1,5,"#87a0ae");
  }
  for(const [i,track] of song.tracks.entries()){
    const top=32+dy*i;
    rect(0,top,w,1,"#3f5358");rect(0,top+dy*.52,w,1,"#34454e");
    if(!track.blocks.length)label(i?"←　载入本地音频":"此轨为空",18,top+dy*.55,"#82959f");

    for(const block of track.blocks){
      const u=x(block.at),v=x(block.at+block.len),bw=v-u;
      if(v<0||u>w)continue;
      const y=top+4,bh=dy-8,amp=bh-21,sel=o.selected()===block.id;
      const base=y+bh-4,yp=value=>base-(amp-4)*value;
      const bx={i,b:block,u,v,y,bh,yp,base,amp,fi:x(block.at+block.fi),fo:x(block.at+block.len-block.fo)};boxes.push(bx);
      pen.save();pen.globalAlpha=C.audible(song,track)?1:.43;
      pen.beginPath();pen.rect(u,y,bw,bh);pen.clip();
      const [back,fg]=colors[i];rect(u,y,bw,bh,back);
      rect(u,y,bw,17,"#0b161d66");
      const title=(track.asset?.name||"原声")+"    "+fmt(block.len)+(i&&block.offset?"    素材起点 "+fmt(block.offset):"");
      label(title,Math.max(u,0)+11,y+13,fg);
      const at=block.offset+(i===0?song.start:0), spp=width/w;
      const peak=o.peak(i,at+Math.max(0,-u*spp),at+Math.min(block.len,(w-u)*spp),spp);
      pen.fillStyle=fg;
      for(let j=Math.max(0,Math.floor(u));j<Math.min(w,v);j++){
        const time=(j+.5-u)*spp;
        const sample=peak(at+time,spp);
        const size=Math.min(1,sample*1.21)*amp*.46;
        pen.fillRect(j,base-amp/2-size,1,Math.max(1,2*size));
      }
      const times=[0,...block.points.map(p=>p[0]),block.fi,block.len-block.fo,block.len].sort((a,b)=>a-b);
      pen.beginPath();
      for(const t of times)pen.lineTo(x(block.at+t),yp(C.level(block,t)));
      pen.strokeStyle="#ffe79d";pen.lineWidth=1.6;pen.stroke();
      for(const [t,g] of block.points){
        const xx=x(block.at+t);pen.beginPath();pen.arc(xx,yp(g),4,0,7);pen.fillStyle="#ffe69d";pen.fill();
      }
      for(const [px,sign] of [[bx.fi,1],[bx.fo,-1]]){
        pen.beginPath();pen.moveTo(px,y);pen.lineTo(px+sign*10,y);pen.lineTo(px,y+12);pen.fillStyle="#faf5e9";pen.fill();
      }
      pen.restore();
      pen.lineWidth=sel?2:1;pen.strokeStyle=sel?"#ff7658":"#52666a";
      pen.strokeRect(u+1,y+1,Math.max(0,bw-2),bh-2);
    }
  }
  for(const t of song.markers){
    const u=x(t);rect(u,2,1,h,"#ffd06b99");rect(u,1,9,8,"#ffc751");
  }
  $("head").style.left=clip((o.time()-a)*100/width,0,100)+"%";
 }
 const point=e=>{
   const b=canvas.getBoundingClientRect(),u=e.clientX-b.left,y=e.clientY-b.top;
   const hit=boxes.find(m=>u>=m.u&&u<m.v&&y>=m.y&&y<m.y+m.bh);
   return {u,y,t:clip(a+u*width/b.width,0,o.song()?.len||0),hit};
 };
 function mode(p){
   const h=p.hit;if(!h)return "seek";
   if(tool==="blade")return tool;
   if(p.y<h.y+15){
     if(Math.abs(p.u-h.fi-4)<9)return "fi";
     if(Math.abs(p.u-h.fo+4)<9)return "fo";
   }
   if(tool==="volume")return tool;
   if(Math.abs(p.u-h.u)<7)return "left";
   if(Math.abs(p.u-h.v)<7)return "right";
   return "move";
 }
 const position=(t,keys,e)=>snap&&!e.altKey?C.snap(t,keys,width*8/canvas.clientWidth):q(t);
 canvas.onpointerdown=e=>{
   if(!o.song()||o.busy()||e.button!==0)return;
   const p=point(e),h=p.hit,kind=mode(p);
   o.stop();
   if(h)o.select(h.i,h.b.id);
   if(kind==="blade"){o.split(p.t);return}
   if(!h){o.seek(p.t);canvas.setPointerCapture(e.pointerId);drag={kind};return}
   const b=h.b,keys=[0,o.song().len,o.time(),...o.song().markers];
   for(const lane of o.song().tracks)for(const other of lane.blocks)if(other.id!==b.id)keys.push(other.at,other.at+other.len);
   const ix=b.points.findIndex(([t,g])=>Math.hypot(x(t+b.at)-p.u,h.yp(g)-p.y)<10);
   drag={kind,p,h,keys,b:structuredClone(b),ix};canvas.setPointerCapture(e.pointerId);
   if(kind==="volume")change(e);
 };
 function change(e){
   if(!drag)return;
   const p=point(e),{kind,h,b,keys,ix}=drag;
   if(!h){o.seek(p.t);return}
   const d=p.t-drag.p.t,track=o.song().tracks[h.i],end=b.at+b.len;
   const other=track.blocks.filter(z=>z.id!==b.id);
   const lo=Math.max(0,...other.filter(z=>z.at<b.at).map(z=>z.at+z.len));
   const hi=Math.min(o.song().len,...other.filter(z=>z.at>b.at).map(z=>z.at));
   const target=x=>position(x,keys,e);
   const next=structuredClone(b);
   if(kind==="move"&&b.whole&&h.i&&!other.length&&!b.points.length){
     Object.assign(next,C.align(b,target(b.at-b.offset+d),o.song().len,track.asset.duration));
   }else if(kind==="move"){
     let at=target(b.at+d);
     if(at===q(b.at+d))at=target(end+d)-b.len;
     next.at=clip(at,lo,hi-b.len);
   }else if(kind==="left"||kind==="right"){
     const limit=h.i?track.asset.duration:o.song().end-o.song().start;
     const left=kind==="left"?clip(target(b.at+d)-b.at,Math.max(lo-b.at,-b.offset),b.len-.01):0;
     const stop=kind==="right"?clip(target(end+d)-b.at,.01,Math.min(hi-b.at,limit-b.offset)):b.len;
     Object.assign(next,C.resize(b,left,stop),{id:b.id,whole:false});
   }else if(kind==="fi"||kind==="fo"){
     next[kind]=clip(b[kind]+(kind==="fi"?d:-d),0,b.len);
   }else{
     const pair=[clip(p.t-b.at,0,b.len),clip((h.base-p.y)/(h.amp-4),0,1)];
     next.whole=false;
     if(ix>=0)next.points.splice(ix,1);
     next.points=next.points.filter(([t])=>t!==pair[0]);next.points.push(pair);next.points.sort((a,b)=>a[0]-b[0]);
   }
   drag.next=next;Object.assign(h.b,next);draw();o.fields();
 }
 canvas.onpointermove=e=>{
   if(drag)return change(e);
   const kind=mode(point(e));
   canvas.style.cursor=({left:"ew-resize",right:"ew-resize",move:"grab",fi:"ew-resize",fo:"ew-resize"})[kind]||"crosshair";
 };
 function finish(commit){
   if(!drag)return;
   const {h,b,next}=drag;drag=null;
   if(next){
     Object.assign(h.b,b);
     if(commit)o.edit(()=>Object.assign(h.b,next));else draw();
   }
 }
 canvas.onpointerup=()=>finish(true);
 canvas.onpointercancel=()=>finish(false);
 canvas.oncontextmenu=e=>{
   if(o.busy()||tool!=="volume")return;
   e.preventDefault();const p=point(e);if(!p.hit)return;
   const b=p.hit.b,i=b.points.findIndex(([t])=>Math.abs(x(t+b.at)-p.u)<12);
   if(i>=0)o.edit(()=>b.points.splice(i,1));
 };
 function zoom(f,t=o.time()){
   const n=clip(width*f,.25,o.song().len);
   bound(t-n*clip((t-a)/width,0,1),n);draw();
 }
 plot.addEventListener("wheel",e=>{
   if(masks.dragging()||gainMasks.dragging()){e.preventDefault();return}
   if(!o.song()||drag)return;
   e.preventDefault();
   if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){
     bound(a+width*(e.deltaX||e.deltaY)/canvas.clientWidth,width);draw();
   }else zoom(e.deltaY>0?1.25:.8,point(e).t);
 },{passive:false});
 $("zoomout").onclick=()=>o.song()&&zoom(2);
 $("zoomin").onclick=()=>o.song()&&zoom(.5);
 $("fit").onclick=()=>{bound(0,o.song()?.len||1);draw()};
 $("snap").onclick=()=>{$("snap").setAttribute("aria-pressed",String(snap=!snap))};
 function choose(v){
   tool=tool===v?"move":v;
   $("blade").setAttribute("aria-pressed",String(tool==="blade"));
   $("envelope").setAttribute("aria-pressed",String(tool==="volume"));
   $("gain").setAttribute("aria-pressed",String(tool==="gain"));
   $("mute").setAttribute("aria-pressed",String(tool==="mute"));
   masks.draw();gainMasks.draw();
   $("guide").textContent=tool==="gain"?UI.gainHint:tool==="mute"?M.hint+" · Ctrl+Z 撤销 · 再点退出":tool==="volume"?"点击或拖动波形添加和移动音量点，右键删除。每块最多 32 点。":tool==="blade"?"点击声音片段切开。再次按 B 退出剃刀，画面不变。":"拖色块移位 · 拖两侧裁短 · 顶部三角控制淡入淡出 · Alt 暂停吸附 · 滚轮缩放";
 }
 $("gain").onclick=()=>choose("gain");
 $("mute").onclick=()=>choose("mute");
 $("blade").onclick=()=>choose("blade");$("envelope").onclick=()=>choose("volume");
 new ResizeObserver(draw).observe(plot);
 return {draw,focus};
};
})();
