(function(){
"use strict";
const C=window.SongcutConcert;
const hint="拖动静音 · 拖两端调整 · 右键恢复";
function bind(surface,o){
  const layer=document.createElement("div");
  layer.className="mute-layer"+(o.gain?" gain-layer":"");
  layer.setAttribute("aria-hidden","true");
  surface.append(layer);
  let drag;
  const indexAt=e=>Math.min(o.count-1,Math.max(0,Math.floor((e.clientY-layer.getBoundingClientRect().top)*o.count/layer.clientHeight)));
  const timeAt=e=>{
    const r=layer.getBoundingClientRect(),[a,b]=o.view();
    return C.clip(a+(e.clientX-r.left)*(b-a)/r.width,a,b);
  };
  function draw(){
    const [a,b]=o.view(),active=o.active()&&b>a;
    layer.classList.toggle("editing",active);
    const fragment=document.createDocumentFragment();
    function zone(i,j,l,r,draft=false){
      if(l>=b||r<=a||l>=r)return;
      const el=document.createElement("div");
      el.className="mute-zone"+(draft?" pending":"");
      el.dataset.index=j;
      el.style.top=(100*i/o.count)+"%";el.style.height=100/o.count+"%";
      el.style.left=100*(Math.max(a,l)-a)/(b-a)+"%";
      el.style.width=100*(Math.min(b,r)-Math.max(a,l))/(b-a)+"%";
      const amount=o.gain&&o.list(i)[j]?.[2];
      const text=o.gain?(Number.isFinite(amount)?(amount>0?"+":"")+amount+" dB":"音量"):"静音";
      el.title=text+" "+o.fmt(l)+" – "+o.fmt(r)+" · 右键恢复";
      if(l<a)el.classList.add("left-open");
      if(r>b)el.classList.add("right-open");
      const label=document.createElement("span");label.textContent=text;
      el.append(label);
      if(active){
        for(const edge of ["left","right"]){
          if((edge==="left"?l<a:r>b))continue;
          const handle=document.createElement("i");
          handle.dataset.edge=edge;el.append(handle);
        }
      }
      fragment.append(el);
    }
    if(b>a)for(let i=0;i<o.count;i++){
      o.list(i).forEach(([l,r],j)=>{
        if(!drag?.range||drag.i!==i||drag.index!==j)zone(i,j,l,r);
      });
    }
    if(drag?.range)zone(drag.i,-1,...drag.range,true);
    layer.replaceChildren(fragment);
  }
  function cancel(){
    if(!drag)return;
    const id=drag.id;drag=null;
    if(layer.hasPointerCapture(id))layer.releasePointerCapture(id);
    o.help(o.hint||hint);draw();
  }
  layer.onpointerdown=e=>{
    if(e.button!==0||drag||!o.active())return;
    e.preventDefault();e.stopPropagation();
    const i=indexAt(e);
    if(!o.ready(i))return;
    o.pause();
    const list=o.list(i),edge=e.target.dataset.edge;
    const index=edge?Number(e.target.parentNode.dataset.index):-1;
    const anchor=index<0?timeAt(e):list[index][edge==="left"?1:0];
    drag={i,index,anchor,x:e.clientX,id:e.pointerId,list,hit:Number(e.target.closest(".mute-zone")?.dataset.index)};
    layer.setPointerCapture(e.pointerId);
  };
  function update(e){
    if(!drag||drag.id!==e.pointerId)return;
    if(!drag.range&&Math.abs(e.clientX-drag.x)<(drag.index<0?3:1))return;
    const t=timeAt(e),a=drag.anchor;
    drag.range=[Math.min(t,a),Math.max(t,a)];
    o.help(drag.range.map(o.fmt).join(" – ")+"  ·  "+C.q(Math.abs(t-a)).toFixed(3)+" s");
    draw();
  }
  layer.onpointermove=update;
  layer.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return;
    update(e);
    const {i,index,list,range,hit}=drag;
    cancel();
    if(!o.active()||!o.ready(i)||list!==o.list(i))return;
    if(o.gain){
      if(!range&&list[hit])return o.gain(i,list,hit,list[hit],false);
      if(range&&range[0]!==range[1])return o.gain(i,list,index,range,index>=0);
      return o.seek(timeAt(e));
    }
    if(!range)return o.seek(timeAt(e));
    if(range[0]===range[1])return;
    o.commit(i,C.mergeMutes([...list.filter((_,j)=>j!==index),range]));
  };
  layer.oncontextmenu=e=>{
    e.preventDefault();e.stopPropagation();
    if(drag||!o.active())return;
    const i=indexAt(e),j=Number(e.target.closest(".mute-zone")?.dataset.index);
    if(!Number.isInteger(j)||!o.ready(i,true))return;
    o.pause();o.commit(i,o.list(i).filter((_,k)=>k!==j));
  };
  layer.onpointercancel=layer.onlostpointercapture=cancel;
  window.addEventListener("blur",cancel);
  document.addEventListener("keydown",e=>{if(e.key==="Escape")cancel()});
  return {draw,dragging:()=>!!drag};
}

// Keep the element's own volume, mute switch and block envelope independent.
let context;
function gate(media,ranges,clock=()=>media.currentTime){
  let source,node,fallback,frame;
  function fallbackTick(){
    if(fallback===undefined)return;
    media.volume=fallback*C.muteGain(ranges(),clock());
    if(!media.paused)frame=requestAnimationFrame(fallbackTick);
  }
  function schedule(){
    const list=ranges();
    if(!node&&!list.length&&fallback===undefined)return;
    if(!node&&fallback===undefined){
      try{
        context??=new AudioContext();
        node=context.createGain();
        source=context.createMediaElementSource(media);
        source.connect(node).connect(context.destination);
      }catch{
        node=null;fallback=media.volume;
      }
    }
    if(!node){
      cancelAnimationFrame(frame);
      if(!list.length){media.volume=fallback;fallback=undefined}
      else fallbackTick();
      return;
    }
    if(!media.paused&&context.state==="suspended")context.resume().catch(()=>{});
    const gain=node.gain,now=context.currentTime,t=clock(),rate=media.playbackRate;
    gain.cancelScheduledValues(now);
    gain.setValueAtTime(C.muteGain(list,t),now);
    if(media.paused||media.seeking||rate<=0||!list.length)return;
    // Schedule in audio time. The midpoint is the peak for gaps shorter than two ramps.
    const d=C.muteFade;
    const ramp=(at,value)=>{if(at>t)gain.linearRampToValueAtTime(value,now+(at-t)/rate)};
    for(let j=0;j<list.length;j++){
      const [a,b]=list[j];
      if(b+d<=t)continue;
      if(a>t+rate*4+d)break;
      if(!j||a-list[j-1][1]>=2*d)ramp(a-d,1);
      ramp(a,0);ramp(b,0);
      const gap=(list[j+1]?.[0]??Infinity)-b;
      if(gap<2*d)ramp(b+gap/2,gap/(2*d));else ramp(b+d,1);
    }
  }
  const events=["play","playing","timeupdate","seeked","seeking","pause","ratechange"];
  for(const e of events)media.addEventListener(e,schedule);
  return {schedule,dispose(){
    cancelAnimationFrame(frame);
    for(const e of events)media.removeEventListener(e,schedule);
    source?.disconnect();node?.disconnect();
  }};
}
window.SongcutMutes={bind,gate,hint,empty:Object.freeze([])};
})();
