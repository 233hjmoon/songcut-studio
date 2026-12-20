(function(){
"use strict";
const T=window.SongcutClipTools,C=window.SongcutConcert;
const $=key=>document.getElementById("ct-"+key);
const gainHint="拖选调整音量 · 点击修改 · 右键恢复";
function gainLayer(surface,opts){
  return window.SongcutMutes.bind(surface,{...opts,hint:gainHint,gain(i,list,index,[a,b],resize){
    const original=list[index]?.[2]??-6;
    const apply=db=>{
      if(opts.list(i)!==list||!opts.ready(i,true))return;
      opts.commit(i,T.paint(list.filter((_,j)=>j!==index),a,b,db));
    };
    if(resize)return apply(original);
    const input=$("db"),slider=$("fader");
    $("span").textContent=opts.fmt(a)+" – "+opts.fmt(b);
    input.value=slider.value=original;
    input.oninput=()=>{slider.value=input.value};
    slider.oninput=()=>{input.value=slider.value};
    input.onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("set").click()}};
    $("flat").onclick=()=>{apply(0);$("gain").close()};
    $("back").onclick=()=>$("gain").close();
    $("set").onclick=()=>{
      if(!input.reportValidity())return;
      apply(input.valueAsNumber);$("gain").close();
    };
    input.required=true;
    $("gain").showModal();input.select();
  }});
}

// Use the clip engine itself to render just the audio. Cache A/B within the
// current recording, keyed by every edit and waveform token, never by title.
function listener(api){
  const cache=new Map();
  let ctrl;
  function abort(){ctrl?.abort();ctrl=null}
  function reset(){
    abort();
    for(const url of cache.values())URL.revokeObjectURL(url);
    cache.clear();
  }
  async function prepare(build,report){
    abort();
    const ticket=ctrl=new AbortController(),{signal}=ticket;
    let job,finished=false;
    const post=(path,obj)=>api(path,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(obj)});
    try{
      report("准备试听…");
      const options=await build(signal);
      signal.throwIfAborted();
      const key=JSON.stringify(options);
      if(cache.has(key))return cache.get(key);
      if((await api("/api/status",{signal})).clipTools!==1)throw Error("请重启 8772 版再试听。");
      const item=await post("/api/clips",{...options,listen:true});
      job="/api/clips/"+item.id;
      if(!item.sourceReady||options.accompaniment&&!item.accompanimentReady)throw Error("请等待音轨载入，或重新选择录播。");
      await post(job+"/finish",{});
      while(true){
        const state=await api(job+"/status",{signal});
        if(state.state==="done")break;
        if(state.state!=="converting")throw Error(state.error||"试听已停止");
        report("准备试听 "+Math.round((state.progress||0)*100)+"%");
        await new Promise(r=>setTimeout(r,150));
      }
      const response=await fetch(job+"/download",{cache:"no-store",signal});
      if(!response.ok)throw Error("无法读取试听声音");
      const blob=await response.blob();
      signal.throwIfAborted();
      if(!blob.size||blob.type!=="audio/mp4")throw Error("试听文件无效");
      finished=true;
      const url=URL.createObjectURL(blob);
      cache.set(key,url);
      if(cache.size>3){
        const first=cache.keys().next().value;
        URL.revokeObjectURL(cache.get(first));cache.delete(first);
      }
      return url;
    }finally{
      if(!finished&&job)api(job+"/cancel",{method:"POST"}).catch(()=>{});
      if(ctrl===ticket)ctrl=null;
    }
  }
  return {prepare,reset,abort};
}

function soundDialog({target,multiple,build,listen,apply,start}){
  const panel=$("panel"),audio=$("audio");
  const read=()=>Object.fromEntries(T.effects.filter(k=>$(k).checked).map(k=>[k,true]));
  const note=t=>{$("note").textContent=t};
  let session=0,at=start;
  function clear(){
    ++session;listen.abort();
    if(audio.getAttribute("src")&&Number.isFinite(audio.duration))at=audio.ended?start:audio.currentTime;
    audio.pause();audio.removeAttribute("src");audio.load();audio.hidden=true;
    for(const key of ["dry","wet"])$(key).setAttribute("aria-pressed","false");
    note("A 保留剪辑和音量调整");
  }
  function fill(settings){
    for(const k of T.effects)$(k).checked=!!settings?.[k];
    clear();
  }
  $("scope").textContent=multiple===null?"录播选段 · 新加入的歌曲沿用设置":"当前歌曲 · "+target.title;
  $("batch").hidden=!multiple;
  $("multiple").checked=false;
  $("recommend").onclick=()=>fill({normalize:true,limit:true,smooth:true});
  $("reset").onclick=()=>fill({});
  $("switches").onchange=clear;
  $("apply").onclick=()=>{apply(read(),$("multiple").checked);panel.close()};
  $("discard").onclick=()=>panel.close();
  panel.onclose=clear;
  for(const key of ["dry","wet"])$(key).onclick=async()=>{
    clear();
    const id=session;
    const wet=key==="wet";
    $(key).setAttribute("aria-pressed","true");
    try{
      const url=await listen.prepare(signal=>build(signal,wet?read():{}),note);
      if(id!==session)return;
      audio.src=url;audio.hidden=false;
      audio.onloadedmetadata=()=>{if(id===session)audio.currentTime=at>=0&&at<audio.duration-.2?at:0};
      await audio.play();
      if(id===session)note(wet?"B · 优化后":"A · 优化前");
    }catch(e){if(id===session){clear();note(e.message)}}
  };
  fill(target.sound);panel.showModal();
}

function scanner(o){
  const dialog=$("scan"),audio=new Audio(),map=$("map"),view=o.waves.sourceView;
  let token,rows=[],live,stopAt,firstTimer;
  const say=s=>{$("info").textContent=s};
  function stop(){
    audio.pause();clearTimeout(firstTimer);
    if(live){
      live.node.classList.remove("playing");live.band.classList.remove("playing");
      live.button.textContent=live.label;live=null;
    }
  }
  function preview(row,button,label){
    const again=live?.button===button;
    stop();
    if(again||!valid(row))return;
    const {a,b}=row;
    stopAt=label==="开头"?Math.min(b,a+7):b;
    audio.currentTime=label==="开头"?a:Math.max(a,b-7);
    button.textContent="停止";row.node.classList.add("playing");row.band.classList.add("playing");
    const ref=live={...row,button,label};
    audio.play().catch(()=>{if(live===ref){stop();say("无法试听，请检查录播音轨。")}});
  }
  audio.onplaying=()=>{clearTimeout(firstTimer);if(live)firstTimer=setTimeout(stop,Math.max(0,stopAt-audio.currentTime)*1000)};
  audio.onwaiting=()=>clearTimeout(firstTimer);
  audio.ontimeupdate=()=>{if(live&&!audio.seeking&&audio.currentTime>=stopAt)stop()};
  audio.onended=stop;
  function valid(r){
    return Number.isFinite(r.a+r.b)&&r.a>=0&&r.b<=o.get().duration+.001&&r.b-r.a>=.1&&r.b-r.a<=3600;
  }
  function update(){
    const d=o.get().duration,chosen=rows.filter(r=>r.pick.checked);
    let error="";
    for(const row of rows){
      row.a=o.parse(row.left.value);row.b=o.parse(row.right.value);
      const ok=valid(row);
      row.node.toggleAttribute("data-error",!ok);
      row.len.textContent=ok?o.fmt(row.b-row.a).split(".")[0]:"检查时间";
      for(const button of row.node.querySelectorAll("button"))button.disabled=!ok;
      row.band.hidden=!ok||!row.pick.checked;
      if(ok){row.band.style.left=100*row.a/d+"%";row.band.style.width=100*(row.b-row.a)/d+"%"}
      else if(row.pick.checked)error="请检查起止时间，每段最长 60 分钟";
    }
    if(chosen.length+o.songCount()>200)error="超过 200 首，请减少勾选";
    $("all").checked=!!rows.length&&chosen.length===rows.length;
    $("all").indeterminate=!!chosen.length&&chosen.length<rows.length;
    $("all").disabled=!rows.length;
    $("count").textContent=error||"已选 "+chosen.length+" / "+rows.length+" 段";
    $("accept").disabled=!chosen.length||!!error;
    return chosen;
  }
  function render(data){
    const frag=document.createDocumentFragment(),total=o.songCount();
    rows=data.rows.map(([a,b],i)=>{
      const node=document.createElement("div"),band=document.createElement("i");
      b=Math.min(b,o.get().duration);
      const n=String(i+1).padStart(2,"0");
      node.className="ct-row";node.innerHTML='<input type="checkbox"><input type="text" maxlength="100"><input type="text" class="ct-stamp"><input type="text" class="ct-stamp"><time></time><div><button>开头</button><button>结尾</button><button>定位</button></div>';
      const [pick,title,left,right,len,buttons]=node.children;
      pick.checked=total+i<200&&!o.exists(a,b);
      title.value="歌曲 "+String(total+i+1).padStart(2,"0");
      left.value=o.fmt(a);right.value=o.fmt(b);
      [pick,title,left,right].forEach((input,k)=>input.setAttribute("aria-label",["选择","歌名","起点","终点"][k]+n));
      const row={node,band,pick,title,left,right,len};
      for(const btn of buttons.children){
        const label=btn.textContent;
        btn.onclick=()=>{if(label==="定位"){stop();if(o.locate(row.a,row.b))dialog.close()}else preview(row,btn,label)};
      }
      node.oninput=()=>{stop();update()};
      frag.append(node);map.append(band);return row;
    });
    $("rows").append(frag);update();
    let hint=rows.length?"按持续音量和停顿估算，背景音乐和聊天可能误判。可改时间或试听首尾 7 秒。":"未找到符合条件的片段。可缩短最短时长或改用手动选段。";
    if(data.long)hint+=" 已略过 "+data.long+" 段超过一小时的连续声音。";
    if(data.more)hint+=" 仅列出前 200 段。";
    say(hint);
  }
  async function scan(){
    if(rows.length&&rows.some(r=>r.node.dataset.changed)&&!confirm("重新分析会替换当前候选列表，继续吗？"))return;
    stop();token?.abort();token=new AbortController();
    const signal=token.signal;
    rows=[];$("rows").replaceChildren();map.replaceChildren();update();
    $("rescan").disabled=true;
    try{
      const slot=view();
      if(!slot.wave){
        say("等待原声波形生成，完成后会自动分析。");
        await new Promise((ok,fail)=>{
          const onReady=()=>{clearInterval(timer);ok()};
          const timer=setInterval(()=>{
            const v=view();
            if(v.wave||v.failed||!v.duration)return onReady();
            say((v.notice||"正在准备波形")+" · 完成后自动分析，可关闭窗口继续剪辑。");
          },250);
          signal.addEventListener("abort",()=>{clearInterval(timer);fail(signal.reason)},{once:true});
        });
      }
      signal.throwIfAborted();
      const {path,wave,failed}=view();
      if(failed)throw Error(failed);
      if(!wave?.hasAudio)throw Error("原声波形还未就绪或录播没有声音，请检查素材。");
      const canvas=document.createElement("canvas");
      canvas.width=1100;canvas.height=48;map.append(canvas);
      const ctx=canvas.getContext("2d");ctx.fillStyle="#7a8d96";
      wave.peaks.forEach((v,j)=>ctx.fillRect(j*1100/wave.peaks.length,24-22*v,Math.ceil(1100/wave.peaks.length),Math.max(1,44*v)));
      say("正在分析原声…");
      if((await o.api("/api/status",{signal})).clipTools!==1)throw Error("请重启 8772 剪辑开发版，启用智能分段。");
      const data=await o.post(path+"/segments",{minimum:+$("length").value,gap:+$("gap").value},signal);
      signal.throwIfAborted();
      render(data);
    }catch(e){if(!signal.aborted)say(e.message)}
    finally{if(!signal.aborted)$("rescan").disabled=false}
  }
  $("rows").addEventListener("input",e=>{e.target.closest(".ct-row").dataset.changed="1"});
  $("rescan").onclick=scan;
  for(const id of ["length","gap"])$(id).onchange=()=>say("参数已更改。点「重新分析」更新候选列表。");
  $("all").onchange=()=>{for(const r of rows){r.pick.checked=$("all").checked;r.node.dataset.changed="1"}update()};
  $("close").onclick=()=>dialog.close();
  dialog.onclose=()=>{stop();token?.abort();audio.removeAttribute("src");audio.load();rows=[]};
  $("accept").onclick=()=>{
    const chosen=update();
    if($("accept").disabled)return;
    if(o.add(chosen.map(r=>({title:r.title.value.trim()||"未命名歌曲",start:r.a,end:r.b}))))dialog.close();
  };
  return ()=>{
    o.stop();$("source").textContent=o.get().file.name;
    audio.src=o.get().objectUrl;
    dialog.showModal();scan();
  };
}
window.ClipToolsUI={gainLayer,gainHint,listener,soundDialog,scanner};
})();
