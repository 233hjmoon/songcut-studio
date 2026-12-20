(function(){
"use strict";
const T=window.SongcutTiming;
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
function reader(api,report,draw){
  let job;
  const post=(path,data,signal)=>api(path,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
  function close(){
    if(!job)return;
    const j=job;job=null;
    clearTimeout(j.timer);clearInterval(j.heartbeat);j.ctrl.abort();
    if(j.path)fetch(j.path+"/cancel",{method:"POST",keepalive:true}).catch(()=>{});
  }
  async function load(file,duration){
    if(file&&job?.file===file&&job.duration===duration)return;
    close();if(!file)return;
    const j=job={file,duration,ctrl:new AbortController()};
    const {signal}=j.ctrl;
    try{
      report("正在读取音轨");
      const id=(await post("/api/waveforms",{kind:"source",duration})).id;
      j.path="/api/waveforms/"+id;
      if(job!==j){api(j.path+"/cancel",{method:"POST"}).catch(()=>{});return}
      await api(j.path+"/media",{method:"POST",body:file,signal});
      await post(j.path+"/finish",{},signal);
      while(job===j){
        const s=await api(j.path+"/status",{signal});
        if(job!==j)return;
        if(s.state==="done"){
          if(!s.waveform.hasAudio)throw Error("文件没有音轨");
          j.data=s.waveform;
          j.gain=Math.min(8,.97/Math.max(.01,...j.data.peaks));
          j.heartbeat=setInterval(()=>post(j.path+"/keep-alive",{},signal).catch(()=>{}),240000);
          report("原声 · 全曲");draw();return;
        }
        if(["error","cancelled"].includes(s.state))throw Error(s.error||"波形生成失败");
        report("分析波形 "+Math.round((s.progress||0)*100)+"%");
        await new Promise(r=>setTimeout(r,240));
      }
    }catch(e){if(job===j){close();report(e.message+" · 可继续打轴");draw()}}
  }
  function request(a,b,w){
    const j=job;if(!j?.data)return;
    const span=b-a;
    if(span/w>=j.data.step)return;
    if(j.detail&&j.first<=a&&j.last>=b&&j.res<=span/w*1.2)return;
    const start=Math.max(0,a-span*.4),end=Math.min(j.duration,b+span*.4),columns=clamp(Math.round((end-start)*w/span),128,8192);
    const key=[start,end,columns].join();
    if(j.key===key)return;
    // Finish a read already being served by FFmpeg. Queue only the latest viewport.
    j.key=key;clearTimeout(j.timer);
    j.timer=setTimeout(()=>{
      j.pending=(j.pending||Promise.resolve()).then(async()=>{
        if(j!==job||j.key!==key)return;
        try{
          const detail=await api(j.path+"/detail",{method:"POST",keepalive:true,
            headers:{"Content-Type":"application/json"},body:JSON.stringify({start,end,columns})});
          if(j!==job||j.key!==key)return;
          Object.assign(j,{detail,first:start,last:end,res:span/w});draw();
        }catch(e){if(job===j&&j.key===key)report("精细波形不可用 · 使用概览")}
      });
    },120);
  }
  function peak(t,step,overview){
    const track=job?.data;if(!track)return 0;
    const d=(!overview&&job.detail&&t>=job.first&&t<job.last&&job.detail.step<track.step)?job.detail:track;
    const i=Math.max(0,Math.floor((t-step/2-d.start)/d.step)),last=Math.ceil((t+step/2-d.start)/d.step);
    let p=0;
    for(let k=i;k<Math.max(i+1,last);k++)p=Math.max(p,d.peaks[k]||0);
    return Math.min(1,p*job.gain);
  }
  return {close,load,request,peak,ready:()=>!!job?.data};
}
window.attachTimingWave=function(o){
  const map=o.$("map"),canvas=o.$("wave"),needle=o.$("needle");
  const audio=reader(o.api,m=>o.$("wave-status").textContent=m,draw);
  let start=0,span=0,drag=null,boxes=[],source=null,loop=null,hover=0;
  const left=()=>start+span;
  function bounds(at,n){
    const d=o.duration();
    span=clamp(n,Math.min(d,300),d);start=clamp(at,0,d-span);
  }
  function zoom(scale,center=o.now(),ratio=(center-start)/span){
    const n=clamp(span*scale,300,o.duration());
    bounds(center-n*clamp(ratio,0,1),n);draw();
  }
  function pen(node){
    const w=node.clientWidth,h=node.clientHeight,r=Math.min(2,devicePixelRatio||1);
    node.width=Math.round(w*r);node.height=Math.round(h*r);
    const ctx=node.getContext("2d");
    ctx.scale(r,r);return [ctx,w,h];
  }
  function wave(c,w,y,h,a,b,color,mini){
    if(!audio.ready())return;
    const dt=(b-a)/w;
    c.fillStyle=color;
    for(let x=0;x<w;x++){
      const p=audio.peak((a+(x+.5)*dt)/1000,dt/1000,mini);
      const size=Math.round(p*h*.47);
      c.fillRect(x,Math.floor(y+h/2)-size,1,1+2*size);
    }
  }
  function draw(){
    if(!canvas.clientWidth||!o.visible())return;
    if(audio.ready())o.$("wave-status").textContent=span<o.duration()?"视野 "+(span/1000).toFixed(2)+" 秒":"原声 · 全曲";
    const [m,mw,mh]=pen(map),[c,w,h]=pen(canvas),d=o.duration();
    if(!span||span>d)bounds(0,d);
    const x=t=>Math.round(w*(t-start)/span);
    wave(m,mw,0,mh,0,d,"#668683",true);
    m.fillStyle="#97ded02b";m.fillRect(start*mw/d,0,span*mw/d,mh);
    m.strokeStyle="#9cccc7";m.strokeRect(start*mw/d+.5,.5,Math.max(2,span*mw/d-1),mh-1);
    audio.request(start/1000,Math.min(d,left())/1000,w);
    const lane=h-42;
    const step=[25,50,100,200,500,1000,2000,5000,10000,15000,30000,60000,120000,300000,600000,1200000,3600000].find(n=>n*w/span>=85)||3600000;
    c.font="12px Consolas,monospace";
    for(let t=Math.floor(start/step)*step;t<=left();t+=step){
      const a=x(t);
      c.fillStyle="#32454d";c.fillRect(a,22,1,lane-22);
      c.fillStyle="#abc0c7";c.fillText(T.stamp(t).slice(0,step>=1000?-4:undefined),a+5,17);
      for(let n=1;n<5;n++)c.fillRect(x(t+step*n/5),23,1,3);
    }
    c.fillStyle="#39575b";c.fillRect(0,(lane+26)>>1,w,1);
    const {rows,index,word,words}=o.state();
    const row=rows[index];
    if(row?.ms!=null){
      c.fillStyle="#60d3bf14";c.fillRect(x(row.ms),25,x(o.end(index))-x(row.ms),lane-25);
    }
    wave(c,w,26,lane-26,start,left(),"#82dac9",false);
    if(!source){c.fillStyle="#a7bcc4";c.textAlign="center";c.fillText("载入音频或视频，在这里查看波形",w/2,lane/2);c.textAlign="left"}
    if(loop){
      c.fillStyle="#f5bc6d40";c.fillRect(x(loop[0]),0,x(loop[1])-x(loop[0]),lane);
      c.fillStyle="#f5bc6d";for(const t of loop)c.fillRect(x(t),0,1,lane);
    }
    boxes=[];
    const label=(i,k,a,b,str,selected)=>{
      if(a>left()||b<start)return;
      const u=x(a),v=x(b),width=Math.max(1,v-u-2);
      const color=selected?"#e64b35":i===index?"#b5e8dc":"#38505a";
      c.fillStyle=color;c.fillRect(u,lane,width,36);
      c.fillStyle=selected?"#ff735f":i===index?"#78d6c6":"#70949b";
      c.fillRect(u,26,1,lane-26);
      c.save();c.beginPath();c.rect(u,lane,width,36);c.clip();
      c.fillStyle=i===index&&!selected?"#112c2c":"#fff";
      c.font='600 14px "Microsoft YaHei",sans-serif';
      c.fillText(str,Math.max(0,u)+9,lane+23);c.restore();
      boxes.push({i,k,u,v,ms:a});
    };
    for(let i=0;i<rows.length;i++){
      const r=rows[i];if(r.ms==null)continue;
      const end=o.end(i);
      if(r.ms>left()||end<start)continue;
      if(words&&i===index){
        const parts=T.units(r.text),points=parts.map((s,k)=>({s,k,t:k?r.wordMs?.[k]:0})).filter(p=>p.t!=null);
        points.forEach((p,j)=>label(i,p.k,r.ms+p.t,points[j+1]?r.ms+points[j+1].t:end,p.s,p.k===word));
      }else label(i,-1,r.ms,end,r.text,index===i);
    }
    if(drag?.kind==="move"){
      const u=x(hover);c.fillStyle="#fad17e";c.fillRect(u,18,2,h);
      c.fillText(T.stamp(hover),clamp(u+5,0,w-78),40);
    }
    track(o.now(),false);
  }
  function track(t,follow){
    if(!span||!o.visible())return;
    if(follow&&!drag&&(t<start||t>left()||t>=start+.92*span&&left()<o.duration()-1)){
      bounds(t-span*.18,span);draw();return;
    }
    needle.hidden=t<start||t>left();
    needle.style.left=clamp((t-start)/span*100,0,99.9)+"%";
  }
  const point=e=>{
    const b=e.currentTarget.getBoundingClientRect();
    return {x:e.clientX-b.left,y:e.clientY-b.top,t:Math.round(clamp(start+(e.clientX-b.left)/b.width*span,0,o.duration()))};
  };
  function hit(p){return boxes.find(b=>p.y>=canvas.clientHeight-42&&p.x>=b.u&&p.x<b.v)}
  canvas.onpointerdown=e=>{
    if(e.button!==0||drag)return;
    const p=point(e),box=hit(p);
    canvas.setPointerCapture(e.pointerId);
    drag={kind:box?"move":"range",p,box,old:loop};hover=box?.ms??p.t;
  };
  canvas.onpointermove=e=>{
    const p=point(e);
    if(!drag){canvas.style.cursor=hit(p)?"grab":"crosshair";return}
    if(!drag.moved&&Math.abs(p.x-drag.p.x)<3)return;
    drag.moved=true;
    if(drag.kind==="move")hover=clamp(drag.box.ms+(p.t-drag.p.t),0,o.duration()-1);
    else loop=[Math.min(p.t,drag.p.t),Math.max(p.t,drag.p.t)];
    draw();
  };
  canvas.onpointerup=e=>{
    if(!drag)return;
    const {box,p,moved}=drag;drag=null;
    if(box){
      if(moved)o.change(box.i,box.k,hover);
      else o.select(box.i,box.k,true);
    }else{
      if(!moved||loop[1]-loop[0]<40)loop=null;
      o.range(loop);o.seek(loop?loop[0]:p.t);
    }
    draw();
  };
  canvas.onpointercancel=()=>{if(drag)loop=drag.old;drag=null;draw()};
  canvas.addEventListener("wheel",e=>{
    if(!span)return;
    e.preventDefault();
    if(e.shiftKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)){
      bounds(start+(e.deltaX||e.deltaY)*span/canvas.clientWidth,span);draw();
    }else zoom(e.deltaY>0?1.28:1/1.28,point(e).t);
  },{passive:false});
  function navigate(e){
    const t=Math.round(clamp((e.clientX-map.getBoundingClientRect().left)/map.clientWidth,0,1)*o.duration());
    bounds(t-span/2,span);draw();o.seek(t);
  }
  map.onpointerdown=e=>{map.setPointerCapture(e.pointerId);navigate(e)};
  map.onpointermove=e=>{if(map.hasPointerCapture(e.pointerId))navigate(e)};
  o.$("plus").onclick=()=>zoom(.5);
  o.$("minus").onclick=()=>zoom(2);
  o.$("all").onclick=()=>{bounds(0,o.duration());draw()};
  new ResizeObserver(draw).observe(canvas);
  addEventListener("pagehide",()=>audio.close());
  return {draw,track,clear(){loop=null;draw()},release(){audio.close();source=null;loop=null;drag=null},
    load(file,seconds){
      if(file!==source){bounds(0,Math.min(o.duration(),18000));source=file;loop=null;drag=null;o.range(null)}
      if(file)audio.load(file,seconds);else o.$("wave-status").textContent="";
      draw();track(o.now(),true)
    }};
};
})();
