(function(){
  "use strict";
  const seq=SongcutSequence, el=id=>document.getElementById("seq-"+id);
  window.attachSequenceEditor=function({project,time,duration,media,stamps,format,locked,seek,change,follow,save}){
    const panel=el("panel"),toggle=el("toggle"),track=el("track"),rail=el("rail");
    const arr=()=>project().arrangement;
    let expanded=arr().enabled,last="",drag=null,stopAt=null;
    const undo=[],redo=[];
    const index=()=>seq.indexAt(arr().shots,Math.min(time(),Math.max(0,duration()-.000001)));
    const stamp=v=>format(v,true);
    function note(s){el("hint").textContent=s}
    function choices(node,items){
      for(const [v,s] of Object.entries(items))node.append(new Option(s,v));
    }
    choices(el("theme"),seq.themes);choices(el("effect"),seq.transitions);
    function renderTrack(shots,d,i){
      rail.replaceChildren();
      for(let j=0;j<shots.length;j++){
        let p=shots[j];if(p.start>=d)break;
        const part=document.createElement("button"),end=Math.min(shots[j+1]?.start??d,d);
        part.type="button";part.className="seq-part";part.dataset.theme=p.theme;
        part.setAttribute("aria-pressed",String(i===j));
        part.style.left=100*p.start/d+"%";part.style.width=100*(end-p.start)/d+"%";
        part.title=(j+1)+" · "+seq.themes[p.theme]+"  "+stamp(p.start)+" – "+stamp(end);
        part.setAttribute("aria-label",part.title);
        const num=document.createElement("b");num.textContent=String(j+1).padStart(2,"0");
        const name=document.createElement("span");name.textContent=seq.themes[p.theme];
        part.append(num,name);
        part.onclick=e=>{
          if(locked())return;
          stopAt=null;
          const x=e.detail?point(e):p.start;
          seek(seq.clamp(x,p.start,Math.max(p.start,end-.001)));
        };
        rail.append(part);
        if(!j)continue;
        const pin=document.createElement("button");
        pin.type="button";pin.className="seq-pin";pin.dataset.index=j;
        pin.style.left=part.style.left;pin.title=stamp(p.start)+" · 拖动调整，方向键微调";
        pin.setAttribute("aria-label","第 "+(j+1)+" 段起点 "+stamp(p.start));
        pin.onpointerdown=e=>begin(e,j);
        pin.onkeydown=e=>{
          if(!["ArrowLeft","ArrowRight"].includes(e.key)||locked())return;
          e.preventDefault();
          const [lo,hi]=seq.bounds(shots,j,d);
          if(hi<lo)return;
          const t=seq.round(seq.clamp(p.start+(e.key==="ArrowLeft"?-1:1)*(e.shiftKey?.5:.01),lo,hi));
          move(j,t);
          rail.querySelector('[data-index="'+j+'"]')?.focus();
        };
        rail.append(pin);
      }
    }
    function point(e){
      const r=track.getBoundingClientRect();
      return seq.clamp((e.clientX-r.left)/r.width,0,1)*duration();
    }
    function tick(force=false){
      if(stopAt!==null&&media()&&!media().paused&&time()>=stopAt){
        const end=stopAt;
        stopAt=null;
        media().pause();
        if(time()>end+.001){seek(end);return}
      }
      const a=arr(),shots=a.shots,d=duration(),i=index(),p=shots[i];
      if(!locked()&&a.enabled&&project().theme!==p.theme){
        project().theme=p.theme;
        follow();
      }
      if(!expanded&&!force)return;
      el("head").style.left=100*seq.clamp(time()/d,0,1)+"%";
      if(drag||locked())return;
      const key=[i,d,a.enabled,expanded,!!media(),!!undo.length,!!redo.length].join(",");
      if(!force&&key===last)return;
      last=key;
      panel.hidden=!expanded;toggle.setAttribute("aria-expanded",String(expanded));
      toggle.dataset.enabled=String(a.enabled);
      toggle.querySelector("span").textContent=a.enabled?"主题编排 · "+shots.length:"主题编排";
      el("enabled").checked=a.enabled;
      el("body").hidden=!a.enabled;
      el("undo").disabled=!undo.length;el("redo").disabled=!redo.length;
      if(!a.enabled){note("已暂停编排，切换点仍保留。启用后按时间轴切换主题。");return}
      renderTrack(shots,d,i);
      el("number").textContent=(i+1)+" / "+shots.length;
      el("before").disabled=!i;el("after").disabled=!shots[i+1]||shots[i+1].start>=d;
      el("start").value=stamp(p.start);el("start").disabled=!i;
      el("theme").value=p.theme;el("effect").value=p.effect;el("effect").disabled=!i;
      el("length").value=p.seconds;el("length").disabled=!i||p.effect==="cut";
      el("remove").disabled=!i;el("try").disabled=!i||!media();
      el("suggest").hidden=shots.length!==1;
      const count=shots.filter(x=>x.start>=d).length;
      el("trim").hidden=!count;
      note(count?count+" 个切换点在素材时长以外，已保留，导出时跳过。":shots.length===1?
        "把播放头移到想换画面的位置，点「在此切换」。也可按乐句试排四段。":
        "点击色带定位，拖动分界线调时间。转场从本段起点开始，同主题共用设置。");
    }
    function remember(record){
      undo.push(structuredClone(record));if(undo.length>60)undo.shift();redo.length=0;
    }
    function apply(next,at,record=true){
      if(locked()||drag)return;
      stopAt=null;
      if(record)remember(arr());
      project().arrangement=next;last="";
      if(at!=null){media()?.pause();seek(at)}
      tick(true);change();save();
    }
    function replace(shots,t){apply({...arr(),shots},t)}
    function edit(delta){
      if(!arr().enabled||locked())return;
      const i=index(),p=arr().shots[i];
      if(Object.entries(delta).every(([k,v])=>p[k]===v))return;
      replace(arr().shots.map((s,j)=>j===i?{...s,...delta}:s));
    }
    function move(i,t){replace(arr().shots.map((p,j)=>j===i?{...p,start:t}:p),t)}
    function begin(e,i){
      if(locked()||drag||e.button!==0)return;
      const [lo,hi]=seq.bounds(arr().shots,i,duration());if(hi<lo)return;
      e.preventDefault();stopAt=null;media()?.pause();
      drag={id:e.pointerId,i,lo,hi,t:arr().shots[i].start};
      track.setPointerCapture(e.pointerId);
      track.classList.add("dragging");
    }
    track.onpointermove=e=>{
      if(!drag||drag.id!==e.pointerId||locked())return;
      const t=seq.round(seq.clamp(point(e),drag.lo,drag.hi));
      drag.t=t;
      const pc=100*t/duration(),parts=rail.querySelectorAll(".seq-part"),i=drag.i;
      rail.querySelector('[data-index="'+i+'"]').style.left=pc+"%";
      parts[i-1].style.width=(pc-100*arr().shots[i-1].start/duration())+"%";
      parts[i].style.left=pc+"%";
      parts[i].style.width=100*(Math.min(arr().shots[i+1]?.start??duration(),duration())-t)/duration()+"%";
      note("第 "+(i+1)+" 段起点  "+stamp(t)+"　松开确认");
    };
    function finish(e){
      if(!drag||e.pointerId!==drag.id)return;
      const {i,t}=drag;drag=null;track.classList.remove("dragging");
      if(!locked()&&e.type==="pointerup"&&arr().shots[i]?.start!==t)move(i,t);
      else tick(true);
    }
    track.onpointerup=track.onpointercancel=track.onlostpointercapture=finish;
    toggle.onclick=()=>{
      if(locked())return;
      expanded=!expanded;
      if(expanded&&!arr().enabled&&arr().shots.length===1){
        if(!Object.hasOwn(seq.themes,project().theme)){tick(true);note("请先在主题菜单中选择支持编排的主题。");return}
        apply(seq.normalize({enabled:true},project().theme));
      }else tick(true);
    };
    el("enabled").onchange=e=>{
      if(e.target.checked&&!Object.hasOwn(seq.themes,project().theme)){tick(true);note("请先选用当前主题。");return}
      apply({...arr(),enabled:e.target.checked});
    };
    el("add").onclick=()=>{
      const next=seq.insert(arr().shots,time(),duration());
      if(!next)return note("请在段内添加，距两端至少 0.2 秒，最多 256 段。");
      replace(next,seq.round(time()));el("theme").focus();
    };
    el("suggest").onclick=()=>{
      const shots=seq.suggest(project().theme,duration(),stamps());
      if(shots)replace(shots,0);else note("素材时长不足，无法试排四段。");
    };
    el("remove").onclick=()=>{const i=index();if(i)replace(arr().shots.filter((p,j)=>j!==i))};
    el("trim").onclick=()=>replace(arr().shots.filter(p=>p.start<duration()));
    el("theme").onchange=e=>edit({theme:e.target.value});
    el("effect").onchange=e=>edit({effect:e.target.value});
    el("length").onchange=e=>{
      const v=e.target.valueAsNumber;
      if(!(v>=.1&&v<=3)){tick(true);note("转场时长可设为 0.1 至 3 秒。");return}
      edit({seconds:seq.round(v)});
    };
    el("start").onchange=e=>{
      const i=index(),t=seq.parseStamp(e.target.value);
      if(!i)return;
      const [lo,hi]=seq.bounds(arr().shots,i,duration());
      if(!Number.isFinite(t)||t<lo||t>hi){tick(true);note("起点范围 "+stamp(lo)+" – "+stamp(hi));return}
      move(i,t);
    };
    for(const id of ["start","length"]){
      el(id).onkeydown=e=>{if(e.key==="Enter")e.target.blur()};
      el(id).onfocus=()=>{stopAt=null;media()?.pause()};
    }
    for(const id of ["theme","effect"])el(id).onpointerdown=()=>{stopAt=null;media()?.pause()};
    for(const [id,diff] of [["before",-1],["after",1]])el(id).onclick=()=>{
      stopAt=null;media()?.pause();const p=arr().shots[index()+diff];if(p)seek(p.start);
    };
    el("try").onclick=async()=>{
      const i=index(),p=arr().shots[i],m=media();
      if(!m||!i)return;
      m.pause();seek(Math.max(0,p.start-1.2));
      stopAt=Math.min(duration(),(arr().shots[i+1]?.start??Infinity)-.03,p.start+(p.effect==="cut"?0:p.seconds)+1.5);
      try{await m.play()}catch{stopAt=null;note("无法试听，请重新选择媒体文件。")}
    };
    for(const [id,from,to] of [["undo",undo,redo],["redo",redo,undo]])el(id).onclick=()=>{
      if(!from.length||locked()||drag)return;
      to.push(structuredClone(arr()));apply(from.pop(),null,false);
    };
    function reset(){
      stopAt=null;last="";drag=null;undo.length=redo.length=0;
      expanded=arr().enabled;tick(true);
    }
    return {tick,reset,choose:theme=>edit({theme}),endTest:()=>{stopAt=null}};
  };
})();
