(function(){
"use strict";
const T=window.SongcutTiming,store="songcut:timing:working:v1";
const $=id=>document.getElementById("lt-"+id);
const text=(id,value)=>{if($(id).textContent!==value)$(id).textContent=value};
const finite=Number.isFinite;
window.attachTimingEditor=function(o){
  const view=document.getElementById("workspace-timing"),visible=()=>!view.hidden;
  let rows=[],index=0,word=0,words=false,ended=false,base="",dirty=false,previous=[],future=[];
  let file=null,range=null,repeat=false,active=-1,lastClock=-1,saveTimer,previewLimit=null;
  const state=()=>({rows,index,word,words,ended});
  const source=()=>o.media(), ready=()=>source()?.readyState>=1&&finite(source()?.duration)&&source().duration>0;
  const now=()=>Math.round((source()?.currentTime||0)*1000);
  const duration=()=>ready()?Math.max(1,Math.ceil(source().duration*1000)):Math.max(10000,Number(o.length())*1000||0,...rows.map(r=>(r.ms||0)+T.last(r)+3000));
  const end=i=>rows[i+1]?.ms??Math.min(duration(),rows[i].ms+Math.max(5000,T.last(rows[i])+800));
  const selected=(i=index,k=words?word:-1)=>k>0?(finite(rows[i]?.wordMs?.[k])?rows[i].ms+rows[i].wordMs[k]:null):rows[i]?.ms;
  const wave=window.attachTimingWave({$,api:o.api,visible,duration,now,state,end,select,seek,change,range:setRange});
  function notify(msg,error=false){text("notice",msg);$("notice").classList.toggle("error",error)}
  function indicate(){
    text("saved",dirty?"草稿已存本机 · 尚未应用":"与制作台同步");
    $("restore").hidden=true;
    if(!dirty)try{$("restore").hidden=!localStorage.getItem(store)}catch{}
  }
  function save(){
    clearTimeout(saveTimer);
    if(!dirty)return;
    try{
      localStorage.setItem(store,JSON.stringify({...state(),file:file?.name||""}));
      indicate();
    }catch{ text("saved","草稿保存失败，请勿刷新") }
  }
  function checkpoint(s=state()){
    previous.push(s);if(previous.length>120)previous.shift();future=[];
  }
  function changed(){
    dirty=true;text("saved","尚未应用");clearTimeout(saveTimer);saveTimer=setTimeout(save,140);
    render();
  }
  function undo(redo=false){
    const from=redo?future:previous,to=redo?previous:future;
    if(!from.length)return;
    to.push(state());({rows,index,word,words,ended}=from.pop());changed();
    notify(redo?"已重做":"已撤销，可在当前时间重新落点");
  }
  function projectRows(){
    const r=o.lines().map(T.unpack);
    rows=r;base=JSON.stringify(o.lines());dirty=false;
    index=0;word=0;ended=false;previous=[];future=[];indicate();
  }
  function seek(ms){
    if(!ready())return;
    const at=Math.max(0,Math.min(ms,duration()));
    source().currentTime=at/1000;wave.track(at,true);tick();
  }
  function select(i,k=-1,jump=false){
    index=Math.max(0,Math.min(rows.length-1,i));word=Math.max(0,k);
    ended=false;
    if(k>=0)words=true;
    if(jump&&finite(selected())){setRange(null);wave.clear();seek(selected())}
    render();
  }
  function change(i,k,ms,advance=false){
    if(!rows.length)return notify("请先导入歌词",true);
    const result=T.change(rows,i,k,ms,duration());
    if(result.error){notify(result.error,true);updateTime();return false}
    checkpoint();
    rows=result.rows;index=i;word=Math.max(0,k);ended=false;
    if(advance){
      if(words&&word+1<T.units(rows[index].text).length)word++;
      else if(index+1<rows.length){index++;word=0}
      else {ended=true;source()?.pause()}
    }
    changed();
    notify(ended?"已记录最后一个落点。试听确认后，点击「应用到制作台」。":
      "已记录 "+T.stamp(ms)+(advance?"  ·  继续按 Enter 标记下一"+(words?"个字":"句"):""));
    return true;
  }
  function mark(){
    if(!ready())return notify("请先载入音频或视频",true);
    if(ended)return notify("已到末尾。点击歌词可重新选择落点。");
    change(index,words?word:-1,now(),true);
  }
  function updateTime(){
    const ms=selected();
    $("time").value=finite(ms)?T.stamp(ms):"";
    $("time").disabled=!rows.length;
    $("back").disabled=$("more").disabled=!finite(ms);
  }
  function render(){
    const r=rows[index],parts=T.units(r?.text||"");
    const done=rows.filter(x=>finite(x.ms)).length;
    text("count",done+" / "+rows.length+" 句");
    document.querySelector(".lt-progress i").style.width=(100*done/(rows.length||1))+"%";
    $("reset-words").hidden=!(words&&r?.wordMs);
    $("undo").disabled=!previous.length;$("redo").disabled=!future.length;
    $("reset").disabled=$("lrc").disabled=$("apply").disabled=!r;
    $("mark").disabled=!ready()||!r||ended;
    text("target",r?"第 "+(index+1)+" 句"+(words?" · 第 "+(word+1)+" / "+parts.length+" 字":""):"等待歌词");
    $("lines").setAttribute("aria-pressed",String(!words));$("words").setAttribute("aria-pressed",String(words));
    const phrase=$("phrase");
    phrase.replaceChildren();
    if(!r){
      phrase.textContent="从第一句开始";text("sub","先导入歌词和音轨，听到起唱时按 Enter");
    }else{
      text("sub",r.translation||"");
      if(words){
        parts.forEach((g,k)=>{
          const button=document.createElement("button");
          button.textContent=g;button.setAttribute("aria-pressed",String(k===word));
          const at=selected(index,k);
          if(finite(at)){button.className="lt-done";button.title=T.stamp(at)}
          button.onclick=()=>select(index,k,true);phrase.append(button);
        });
        const current=phrase.children[word];
        if(current)phrase.scrollTop=current.offsetTop-phrase.offsetTop-phrase.clientHeight/3;
      }else phrase.textContent=r.text||"（空白歌词）";
    }
    text("next",rows[index+1]?"下一句　"+rows[index+1].text:"");
    const list=$("list");
    list.querySelector(".lt-empty")?.remove();
    while(list.children.length>rows.length)list.lastChild.remove();
    rows.forEach((line,i)=>{
      let item=list.children[i];
      if(!item){
        item=document.createElement("button");item.className="lt-row";
        item.innerHTML="<span></span><time></time><span><b></b><small></small></span>";
        item.children[0].textContent=String(i+1).padStart(2,"0");
        item.onclick=()=>select(i,-1,true);
        list.append(item);
      }
      if(item._line!==line){
        item._line=line;
        item.children[1].textContent=finite(line.ms)?T.stamp(line.ms):"--:--.---";
        item.children[2].firstChild.textContent=line.text||"（空白歌词）";
        item.children[2].lastChild.textContent=line.translation||"";
        item.title=line.text;
      }
      if(item.getAttribute("aria-current")!==String(i===index))item.setAttribute("aria-current",String(i===index));
    });
    if(!r){
      const empty=document.createElement("button");empty.className="lt-empty";
      empty.textContent="粘贴歌词或选择 TXT / LRC";empty.onclick=()=>$("import").click();list.append(empty);
    }
    if(active!==-1){list.children[active]?.classList.remove("playing");active=-1}
    const chosen=list.children[index];
    if(chosen){
      const y=chosen.getBoundingClientRect().top-list.getBoundingClientRect().top;
      if(y<0||y+chosen.offsetHeight>list.clientHeight)list.scrollTop+=y-list.clientHeight*.38;
    }
    updateTime();wave.draw();lastClock=-1;tick();
  }
  function setRange(value){
    range=value;repeat=false;previewLimit=null;$("clear").hidden=!range;
    $("loop").setAttribute("aria-pressed","false");text("range",range?T.stamp(range[0])+" – "+T.stamp(range[1]):"");
  }
  function region(){
    if(range)return range;
    const ms=rows[index]?.ms;
    return finite(ms)&&ms<duration()?[ms,Math.max(ms+1,end(index))]:null;
  }
  async function play(){
    if(!ready())return notify("请先载入音频或视频",true);
    const m=source();
    if(!m.paused){m.pause();return}
    const span=repeat?region():range;
    if(span&&(now()<span[0]||now()>=span[1]-10))seek(span[0]);
    previewLimit=span;
    m.playbackRate=Number($("speed").value);
    try{await m.play()}catch{notify("播放失败，请检查音轨格式",true)}
  }
  function tick(){
    if(!visible())return;
    const t=now(),m=source(),playing=m&&!m.paused;
    if(previewLimit&&ready()&&(playing||m.ended)&&t>=previewLimit[1]-1){
      const span=previewLimit;
      if(repeat){m.currentTime=span[0]/1000;if(m.paused)m.play().catch(()=>setRange(null))}
      else {previewLimit=null;m.pause();m.currentTime=span[1]/1000}
      return;
    }
    text("play",playing?"Ⅱ":"▶");text("clock",T.stamp(t));
    if(t===lastClock)return;
    lastClock=t;
    wave.track(t,playing);
    const row=rows.findLastIndex(r=>finite(r.ms)&&r.ms<=t);
    if(active!==row){
      $("list").children[active]?.classList.remove("playing");
      $("list").children[row]?.classList.add("playing");active=row;
    }
    if(words&&finite(rows[index]?.ms)){
      const r=rows[index];
      const current=t<r.ms||t>=end(index)?-1:r.wordMs?.findLastIndex(ms=>finite(ms)&&ms<=t-r.ms)??0;
      const next=$("phrase").children[current],old=$("phrase").querySelector(".lt-now");
      if(next!==old){old?.classList.remove("lt-now");next?.classList.add("lt-now")}
    }
  }
  function mediaReady(){
    if(!visible())return;
    file=o.file();text("filename",file?.name||"尚未载入音轨");$("filename").title=file?.name||"";
    if(ready()&&$("notice").textContent.includes("…"))notify("已载入音轨 · 按空格试听，按 Enter 打轴");
    text("total",ready()?"/ "+T.stamp(duration()):"");
    for(const key of ["home","play","loop","speed","all","minus","plus"])$(key).disabled=!ready();
    if(ready())source().playbackRate=Number($("speed").value);
    wave.load(ready()?file:null,source()?.duration);render();
  }
  function open(){
    if(!dirty)projectRows();
    else if(o.file()!==file)ended=false;
    notify(dirty&&JSON.stringify(o.lines())!==base?"制作台歌词已更改，应用前请仔细核对，或重新读取项目。":
      "听到起唱按 Enter，选中时间可直接输入，拖动下方字幕可微调。");
    mediaReady();
  }
  function close(){
    if(source()){source().pause();source().playbackRate=1}
    setRange(null);wave.clear();save();
    if(o.file()!==file)wave.release();
  }
  function validate(){
    const err=T.issue(rows,duration());
    if(err){notify(err,true);return false}
    return true;
  }
  $("sync").onclick=()=>{
    if(dirty&&!confirm("放弃尚未应用的对轴修改，重新读取制作台中的歌词？"))return;
    if(dirty)try{localStorage.removeItem(store)}catch{}
    projectRows();render();notify("已重新读取制作台中的歌词");
  };
  $("restore").onclick=()=>{
    try{
      const data=JSON.parse(localStorage.getItem(store));
      if(!data?.rows?.length||data.rows.length>1000||data.rows.some(r=>typeof r.text!=="string"||r.wordMs&&!T.valid(r.wordMs,T.units(r.text).length))||!data.rows[data.index])throw Error();
      if(!confirm("恢复上次尚未应用的 "+data.rows.length+" 句歌词？原素材为 "+(data.file||"未指定")+"，请核对音轨。"))return;
      checkpoint();({rows,index,word,words,ended}=data);changed();notify("已恢复对轴草稿，请确认音轨与歌词一致");
    }catch{notify("无法读取对轴草稿",true)}
  };
  $("apply").onclick=()=>{
    if(!validate())return;
    if(base!==JSON.stringify(o.lines())&&!confirm("制作台里的歌词在对轴期间已发生变化，确认用当前对轴列表替换原文和翻译？"))return;
    if(!o.apply(T.pack(rows)))return;
    if(dirty)try{localStorage.removeItem(store)}catch{}
    dirty=false;clearTimeout(saveTimer);o.studio();
  };
  $("lrc").onclick=()=>{
    if(!validate())return;
    const blob=new Blob([T.lrc(rows)],{type:"text/plain;charset=utf-8"});
    o.download(blob,".lrc");notify("已导出 LRC，逐字时间写入尖括号，翻译保留在原文之后");
  };
  $("import").onclick=()=>{text("error","");$("dialog").showModal();$("text").focus()};
  $("close").onclick=()=>$("dialog").close();
  $("file").onclick=()=>$("input").click();
  $("input").onchange=async e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    if(f.size>4*1024*1024)return text("error","歌词文件超过 4 MB");
    try{$("text").value=SongcutLyrics.decodeLyricBytes(await f.arrayBuffer())}catch{text("error","读取文件失败")}
  };
  $("confirm").onclick=()=>{
    const next=T.fromText($("text").value,SongcutLyrics);
    if(!next.length||next.length>1000)return text("error","请导入 1 至 1000 句歌词");
    if(next.some(r=>r.text.length>2000))return text("error","单句过长，请先分行");
    checkpoint();rows=next;words=false;index=word=0;ended=false;
    $("dialog").close();$("text").value="";setRange(null);wave.clear();changed();
    notify("已载入 "+rows.length+" 句，按空格播放，按 Enter 标记起唱");
  };
  $("load").onclick=()=>$("media").click();
  $("media").onchange=e=>{
    const f=e.target.files[0];e.target.value="";if(!f)return;
    if(o.file()&&!confirm("这将更换制作台和对轴页共用的音视频素材，保留现有歌词。继续？"))return;
    wave.release();o.load(f,/^video\//.test(f.type)||/\.(mp4|mov|mkv|avi|webm)$/i.test(f.name)?"video":"audio");
    text("filename",f.name);notify("正在载入音轨…");
  };
  $("words").onclick=()=>{words=true;select(index,0);notify("每次按 Enter 标记一个字或英文单词。标点和空格无需单独打轴。")};
  $("lines").onclick=()=>{words=false;select(index);notify("整句移动时，已记录的逐字间隔保持不变")};
  $("reset-words").onclick=()=>{
    if(!rows[index]?.wordMs)return;
    checkpoint();rows=rows.with(index,{...rows[index],wordMs:null});ended=false;word=0;
    changed();notify("已保留句首时间，清除了本句的逐字标记。可按 Backspace 撤销。");
  };
  $("reset").onclick=()=>{
    if(!confirm("保留歌词和翻译，清除第 "+(index+1)+" 句及之后的全部时间点？可撤销。"))return;
    checkpoint();rows=rows.map((r,i)=>i<index?r:{...r,ms:null,wordMs:null});
    word=0;ended=false;changed();notify("可以从本句开始重新打轴");
  };
  $("play").onclick=play;$("home").onclick=()=>{setRange(null);wave.clear();seek(0)};
  $("loop").onclick=()=>{
    if(repeat){repeat=false;previewLimit=null;$("loop").setAttribute("aria-pressed","false");return}
    const span=region();if(!span)return notify("拖选一段波形或选中已打轴的句子再循环",true);
    repeat=true;previewLimit=span;$("loop").setAttribute("aria-pressed","true");
    if(source().paused){source().currentTime=span[0]/1000;play()}else seek(span[0]);
  };
  $("clear").onclick=()=>{setRange(null);wave.clear()};
  $("speed").onchange=()=>{if(ready())source().playbackRate=Number($("speed").value);$("speed").blur()};
  $("mark").onclick=mark;$("undo").onclick=()=>undo();$("redo").onclick=()=>undo(true);
  $("time").onchange=()=>{
    const raw=$("time").value.trim();
    if(!/^(?:\d{1,3}:[0-5]\d|\d+)(?:\.\d{1,3})?$/.test(raw)){
      notify("请填入分:秒.毫秒或秒数，如 00:12.950",true);updateTime();return;
    }
    change(index,words?word:-1,T.msOf(raw));
  };
  $("time").onkeydown=e=>{if(e.key==="Enter")e.target.blur();if(e.key==="Escape"){updateTime();e.target.blur()}};
  $("back").onclick=()=>change(index,words?word:-1,selected()-10);
  $("more").onclick=()=>change(index,words?word:-1,selected()+10);
  document.addEventListener("keydown",e=>{
    if(!visible()||$("dialog").open||e.isComposing||e.altKey||e.defaultPrevented||e.target.closest?.("input,select,textarea,[contenteditable=true]"))return;
    const cmd=e.ctrlKey||e.metaKey;
    const fn=cmd?({z:()=>undo(e.shiftKey),y:()=>undo(true)})[e.key.toLowerCase()]:
      ({Enter:mark," ":play,Backspace:()=>undo(),ArrowUp:()=>select(index-1,-1,true),ArrowDown:()=>select(index+1,-1,true),
        ArrowLeft:()=>seek(now()-(e.shiftKey?1000:50)),ArrowRight:()=>seek(now()+(e.shiftKey?1000:50))})[e.key];
    if(!fn)return;e.preventDefault();if(!e.repeat||e.key.startsWith("Arrow"))fn();
  });
  addEventListener("pagehide",save);
  return {open,close,tick,visible,mediaReady,pending:()=>dirty,error(){if(visible())notify("素材无法播放，请检查格式并重新选择",true)},
    changedMedia(){wave.release();setRange(null)}};
};
})();
