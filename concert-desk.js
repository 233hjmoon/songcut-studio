(function(){
"use strict";
const C=window.SongcutConcert,{q,clip}=C;
const $=id=>document.getElementById("cc-"+id),el=id=>document.getElementById("clip-"+id);
const btn=(name,fn)=>{const b=document.createElement("button");b.textContent=name;b.onclick=fn;return b};
const set=(id,value)=>{$(id).textContent=value};
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const hash=async file=>{
 const bytes=await new Blob([file.slice(0,65536),file.slice(-65536)]).arrayBuffer();
 return file.size+"-"+Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
};
function db(action,key,value){
 return new Promise((resolve,reject)=>{
   const req=indexedDB.open("songcut-concert",1);
   req.onupgradeneeded=()=>req.result.createObjectStore("concerts");
   req.onerror=()=>reject(req.error);
   req.onsuccess=()=>{
     const conn=req.result,tx=conn.transaction("concerts",action==="get"?"readonly":"readwrite");
     const list=tx.objectStore("concerts"),r=action==="get"?list.get(key):list.put(value,key);
     tx.oncomplete=()=>{resolve(r.result);conn.close()};tx.onabort=()=>{reject(tx.error);conn.close()};
   };
 });
}
function mount(o){
 const container=document.getElementById("workspace-clip"),side=container.querySelector(".clip-side"),sheet=container.querySelector(".clip-sheet");
 side.append($("library"));sheet.append($("desk"));
 const fmt=o.fmt,video=o.video;
 let doc=null,active=null,selected=null,lane=0,mixing=false,running=null,loading=false;
 let past=[],future=[],seq=0,clipboard=null,directory="",busyFile=0,results=new Map(),attachment=1;
 let position=0,playing=false,loop=false,frame=0,clock=0,oldMute=false,lastRange="",timer;
 const assets=new Map(),voices=[new Audio(),new Audio(),new Audio()];
 const song=()=>doc?.songs.find(s=>s.id===active);
 const M=window.SongcutMutes,T=window.SongcutClipTools,UI=window.ClipToolsUI;
 const processed=new Audio();
 let preparing=false,rendered=false,serial=0;
 const gates=voices.map((v,i)=>M.gate(v,()=>song()?.tracks[i].mutes??M.empty,()=>v.currentTime+(v._shift||0)));
 const block=()=>song()?.tracks[lane]?.blocks.find(b=>b.id===selected);
 const busy=()=>!!running||loading||o.busy()||busyFile>0;
 const post=(path,obj,signal)=>o.api(path,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(obj)});
 const msg=(value="",error=false)=>{
   $("message").hidden=!value;$("message").classList.toggle("cc-error",error);set("message",value);
 };
 const log=err=>msg(err.message||String(err),true);
 const asset=t=>assets.get(t?.asset?.key);
 // Request fine peaks in media time, so edits on one track never rescale another.
 const details=new Map(),waiting=new Map();
 let refreshTimer,fetchCount=0,previousSource;
 function pump(){
   while(fetchCount<2&&waiting.size){
     const [key,entry]=waiting.entries().next().value;waiting.delete(key);
     if(!mixing||!details.has(key)||entry.song!==active){details.delete(key);continue}
     const {start,end,columns,path}=entry;
     fetchCount++;
     post(path+"/detail",{start,end,columns},entry.ctrl.signal).then(data=>{
       if(details.get(key)!==entry)return;
       entry.data=data;
       if(mixing&&active===entry.song&&!container.hidden)wave.draw();
     }).catch(()=>{entry.failed=true}).finally(()=>{fetchCount--;pump()});
   }
 }
 function clearDetails(){
   clearTimeout(refreshTimer);waiting.clear();
   for(const entry of details.values())entry.ctrl.abort();
   details.clear();
 }
 function peak(i,first,last,step){
   const item=i?asset(song().tracks[i]):o.waves.sourceView(),overview=item?.wave;
   const use=data=>(t,dt)=>o.waves.audioPeak(data,t,dt);
   if(!item?.path||!overview?.hasAudio||overview.step<=step||last<=first)return use(overview);
   const duration=i?item.meta.duration:item.duration;
   const margin=(last-first)*.24,start=Math.max(0,first-margin),end=Math.min(duration,last+margin);
   if(end<=start)return use(overview);
   const columns=Math.max(64,Math.min(8192,Math.ceil((end-start)/step)));
   const key=[item.path,start.toFixed(5),end.toFixed(5),columns].join("|");
   let cached=overview;
   for(const entry of details.values()){
     if(entry.path!==item.path||!entry.data||entry.start>first+.00001||entry.end<Math.min(last,duration)-.00001)continue;
     if(entry.data.step<cached.step)cached=entry.data;
   }
   if(!details.has(key)&&cached.step>step*1.02){
     const entry={path:item.path,start,end,columns,ctrl:new AbortController(),song:active};
     details.set(key,entry);waiting.set(key,entry);
     while(details.size>160){
       const old=details.keys().next().value;details.get(old).ctrl.abort();details.delete(old);waiting.delete(old);
     }
     clearTimeout(refreshTimer);refreshTimer=setTimeout(pump,150);
   }
   return use(cached);
 }
 const wave=window.concertWave({$,fmt,stop,draw,edit,fields,song,peak,select,split,busy,seek,time:()=>position,selected:()=>selected});
 function store(){
   clearTimeout(timer);if(!doc)return;
   const key=doc.source.key,version=++seq;
   db("put",key,doc).then(()=>{if(version===seq)set("autosave","已存本机")}).catch(()=>{if(version===seq)set("autosave","请另存工程")});
 }
 function save(){
   if(!doc)return;set("autosave","保存中");clearTimeout(timer);
   timer=setTimeout(store,180);
 }
 function muteSnapshot(){
   return {rawMute:true,doc:structuredClone({mutes:doc.mutes,gains:doc.gains,sound:doc.sound})};
 }
 function snapshot(){
   const {songs,...state}=doc;
   return {active,selected,lane,doc:{...structuredClone(state),songs:songs.map(({studio,...s})=>({...structuredClone(s),studio}))}};
 }
 function restore(v){
   if(v.rawMute){
     Object.assign(doc,v.doc);
     save();draw();return;
   }
   ({doc,active,selected,lane}=v);
   const z=doc.selection;
   if(z&&JSON.stringify(z)!==lastRange){
     lastRange=JSON.stringify(z);o.setRange(z.a,z.b,z.cuts);
   }
   position=Math.min(song()?.len||0,position);results.clear();save();draw();
 }
 function edit(fn,options={}){
   if(!doc||busy())return;
   if(!options.live||preparing||rendered)stop();
   const old=options.rawMute?muteSnapshot():snapshot();
   try{
     fn();C.validate(doc,doc.source.duration);
     past.push(old);if(past.length>160)past.shift();
     future=[];if(!options.keep)results.delete(active);save();draw();return true;
   }catch(err){restore(old);log(err)}
 }
 function undo(redo=false,rawOnly=false){
   const from=redo?future:past,to=redo?past:future;
   if(!from.length||busy())return;
   if(rawOnly&&!from.at(-1).rawMute)return;
   if(rawOnly)o.stop();
   stop();to.push(from.at(-1).rawMute?muteSnapshot():snapshot());restore(from.pop());msg(redo?"已重做":"已撤销");
 }
 function release(item){
   clearInterval(item.heartbeat);item.ctrl.abort();
   if(item.path)fetch(item.path+"/cancel",{method:"POST",keepalive:true}).catch(()=>{});
   URL.revokeObjectURL(item.url);
 }
 function reset(){
   if(doc)store();
   stop();seq++;doc=null;active=selected=null;lastRange="";position=0;past=[];future=[];clipboard=null;loading=false;
   for(const voice of voices){voice.pause();voice.removeAttribute("src");voice.load()}
   clearDetails();assets.forEach(release);assets.clear();results.clear();o.unlink();set("autosave","");directory="";
   $("lines").value="";toggle(false);draw();
 }
 function refresh(){
   if(!doc||loading||busyFile||running||!o.get().duration)return;
   const {cuts,range:[a,b]}=o.get();
   if(!Number.isFinite(a)||!Number.isFinite(b)||a<0||a>=b||b>doc.source.duration)return;
   const selection={a,b,cuts},next=JSON.stringify(selection);
   if(lastRange===next)return;
   doc.selection=selection;lastRange=next;save();
 }
 function adopt(next){
   C.validate(next,doc.source.duration);
   if(next.source.key!==doc.source.key||Math.abs(next.source.duration-doc.source.duration)>.03)throw Error("工程与当前录播不匹配，请先选择原录播");
   const z=next.selection;
   if(z){
     if(!Number.isFinite(z.a)||!Number.isFinite(z.b)||z.a<0||z.a>=z.b||z.b>doc.source.duration+.001||!Array.isArray(z.cuts))throw Error("工程选段范围无效");
     if(z.cuts.length)C.keep(z.a,z.b,z.cuts);
   }
   stop();doc=next;past=[];future=[];active=doc.songs[0]?.id;selected=null;position=0;lane=0;results.clear();
   if(z){lastRange=JSON.stringify(z);o.setRange(z.a,z.b,z.cuts)}
   draw();
 }
 async function open(file,duration){
   const keyId=++seq;
   loading=true;set("autosave","读取工程…");
   try{
     const key=await hash(file);if(seq!==keyId)return;
     doc={format:"songcut-concert-v1",source:{name:file.name,key,duration},songs:[],markers:[],selection:null};
     const saved=await db("get",key);
     if(seq!==keyId)return;
     if(saved){adopt(saved);msg("已恢复本机剪辑工程 · "+doc.songs.length+" 首。外部音轨请按原文件重新关联。")}
     else msg("点「智能分段」查找歌曲，或拖选波形后点「加入歌单」。I、O 定起止，M 加标记。");
   }catch(err){if(seq===keyId)log(err)}
   finally{if(seq===keyId){loading=false;refresh();draw();set("autosave",doc?"本机工程":"加载失败")}}
 }
 function toggle(v){
   if(running)return;
   stop();o.stop();mixing=v;
   $("library").hidden=$("desk").hidden=!v;
   container.querySelector(".clip-editor").hidden=container.querySelector(".clip-audio-desk").hidden=v;
   container.classList.toggle("cc-mixing",v);
   $("cut").setAttribute("aria-pressed",String(!v));$("mix").setAttribute("aria-pressed",String(v));
   $("create").hidden=v;video.controls=!v;draw();
   if(v&&song())seek(position);
 }
 function syncTime(){
   set("clock",fmt(position));wave.focus(position);
 }
 function stop(){
   ++serial;
   if(preparing){o.listen.abort();preparing=false;set("play","▶ 试听");msg("")}
   processed.pause();rendered=false;
   if(!playing)return;
   playing=false;cancelAnimationFrame(frame);voices.forEach(v=>v.pause());video.pause();video.muted=oldMute;set("play","▶ 试听");
 }
 function seek(time){
   const s=song();if(!s)return;
   position=clip(time,0,s.len);clock=performance.now()-position*1000;
   if(rendered)processed.currentTime=position;
   video.currentTime=C.sourceAt(s,position);syncTime();
 }
 function missing(s){
   return s.tracks.slice(1).find(t=>t.blocks.length&&C.audible(s,t)&&!asset(t))?.asset?.name;
 }
 async function play(){
   if(playing||preparing)return stop();
   const s=song();if(!s||busy())return;
   if(missing(s))return msg("请重新选择「"+missing(s)+"」，或将该轨静音",true);
   if(position>=s.len-.02)position=0;
   if(T.hasSound(s.sound)||s.tracks.some(t=>t.gains?.length)){
     const id=++serial;
     preparing=true;set("play","取消准备");
     try{
       const url=await o.listen.prepare(signal=>mixRequest(s,signal),msg);
       if(id!==serial)return;
       preparing=false;rendered=true;msg("");
       if(processed.src!==url)processed.src=url;
     }catch(e){if(id===serial){stop();log(e)}return}
   }
   oldMute=video.muted;video.muted=true;playing=true;
   set("play","Ⅱ 暂停");seek(position);
   const url=o.get().objectUrl;
   voices.forEach((v,i)=>{v._id=null;const u=i?asset(s.tracks[i])?.url:url;if(u&&u!==v.src)v.src=u});
   const run=()=>{
     if(!playing)return;
     position=rendered?q(processed.currentTime):q((performance.now()-clock)/1000);
     if(position>=s.len||(rendered&&processed.ended)){
       if(!loop){stop();seek(0);return}
       seek(0);
       if(rendered)processed.play().catch(()=>stop());
     }
     const at=C.sourceAt(s,position);
     if(!video.seeking&&Math.abs(video.currentTime-at)>.085)video.currentTime=at;
     if(video.paused)video.play().catch(()=>{});
     if(!rendered)voices.forEach((v,i)=>{
       const t=s.tracks[i],b=C.audible(s,t)&&t.blocks.find(c=>position>=c.at&&position<c.at+c.len);
       if(!b){v.pause();v._id=null;return}
       const local=position-b.at,want=local+b.offset+(i?0:s.start);
       v.volume=Math.min(1,Math.max(0,C.level(b,local)*(v._gain??t.gain)));
       if(b.id!==v._id||!v.seeking&&Math.abs(v.currentTime-want)>.07){
         v._id=b.id;v._shift=position-want;v.currentTime=want;gates[i].schedule();
       }
       if(v.paused&&!v.error)v.play().catch(()=>{});
     });
     syncTime();frame=requestAnimationFrame(run);
   };
   if(rendered){
     const id=serial;
     try{await processed.play()}catch(e){if(serial===id){stop();log(e)}return}
     if(id!==serial)return;
   }
   run();
 }
 async function connect(file){
   const key=await hash(file),cached=assets.get(key);
   if(cached)return cached;
   if(!file.size||file.size>1e9)throw Error("音轨文件需小于 1 GB");
   const url=URL.createObjectURL(file),ctrl=new AbortController(),signal=ctrl.signal;
   const item={file,ctrl,url};
   try{
     const probe=new Audio();
     await new Promise((resolve,reject)=>{probe.onloadedmetadata=resolve;probe.onerror=()=>reject(Error("无法读取音轨"));probe.src=url});
     const duration=q(probe.duration);
     if(!Number.isFinite(duration)||duration<.05)throw Error("无效音频");
     item.meta={key,name:file.name,duration};
     const r=await post("/api/waveforms",{kind:"accompaniment",duration},signal);
     item.token=r.id;item.path="/api/waveforms/"+r.id;
     await o.upload(item.path+"/media",file,signal,n=>msg("读取音轨 "+Math.round(n*100)+"%"));
     await post(item.path+"/finish",{},signal);
     for(;;){
       const state=await o.api(item.path+"/status",{signal});
       if(state.state==="done"){item.wave=state.waveform;break}
       if(state.state==="error"||state.state==="cancelled")throw Error(state.error||"读取音轨失败");
       await wait(180);
     }
     if(!item.wave.hasAudio)throw Error("素材没有声音");
     item.heartbeat=setInterval(()=>post(item.path+"/keep-alive",{},signal).catch(()=>{}),210000);
     assets.set(key,item);return item;
   }catch(e){release(item);throw e}
 }
 function lock(on){
   o.lock(on);
   for(const node of [container.querySelector(".clip-sheet"),$("bar")])node.inert=on;
   if(on){$("stop").hidden=false;container.append($("stop"))}
   else{$("stop").hidden=true;$("batch").append($("stop"))}
   $("stop").disabled=!!busyFile;
 }
 async function load(file){
   busyFile++;lock(true);msg("分析音轨…");
   try{return await connect(file)}
   finally{busyFile--;lock(false);msg("")}
 }
 function placeTrack(s,i,item,offset=0){
   const t=C.lane(),at=Math.max(0,-offset),inside=Math.max(0,offset);
   const len=q(Math.min(item.meta.duration-inside,s.len-at));
   if(len<.01)throw Error("音频与选段没有重叠");
   t.mutes=s.tracks[i].mutes??[];t.gains=s.tracks[i].gains??[];
   t.asset=item.meta;t.blocks=[{...C.block(at,inside,len),whole:true}];s.tracks[i]=t;
 }
 async function add(){
   if(!doc||busy())return msg("请先选择录播，等待读取完成");
   try{
     const {range:[start,end],cuts,backing,offset,error}=o.get();
     if(error)throw Error(error);
     const title=$("name").value.trim()||"歌曲 "+String(doc.songs.length+1).padStart(2,"0");
     const s=T.inherit(C.song(title,start,end,cuts,backing?doc.mutes:[doc.mutes?.[0]]),doc,!!backing);
     if(backing){
       const item=await load(backing);placeTrack(s,1,item,offset);s.tracks[0].muted=true;
     }
     if(doc.songs.length>=200)throw Error("一个工程最多 200 首");
     if(!edit(()=>{doc.songs.push(s);active=s.id;selected=null;position=0;lane=0}))return;
     $("name").value="";msg("已加入「"+title+"」。可继续拖选下一首，或打开「歌单与混音」。");
   }catch(err){log(err)}
 }
 function select(i,id){
   lane=i;selected=id;fields();wave.draw();
 }
 function plan(){
   const box=$("plan");box.replaceChildren();$("append").disabled=true;set("summary","");
   try{
     const rows=C.chapters($("lines").value,doc.source.duration,window.SongcutClipPanel.parseTime,200-doc.songs.length);
     for(const row of rows){
       const line=document.createElement("div");
       for(const part of [row.title,fmt(row.start)+" – "+fmt(row.end),fmt(row.end-row.start)]){
         const cell=document.createElement("span");cell.textContent=part;line.append(cell);
       }
       box.append(line);
     }
     set("summary",rows.length+" 首 · 共 "+fmt(rows.reduce((t,r)=>t+r.end-r.start,0)));
     $("append").disabled=false;return rows;
   }catch(e){box.textContent=e.message}
 }
 $("import").onclick=()=>{
   if(!doc||busy())return;
   stop();o.stop();$("frommarks").disabled=!doc.markers.length;
   plan();$("chapters").showModal();$("lines").focus();
 };
 $("lines").oninput=plan;
 $("frommarks").onclick=()=>{
   if($("lines").value.trim()&&!confirm("用录播标记替换输入框中的时间表？"))return;
   $("lines").value=doc.markers.map((t,i)=>fmt(t)+"  歌曲 "+String(i+1).padStart(2,"0")).join("\n");
   plan();
 };
 $("cancel").onclick=()=>$("chapters").close();
 $("append").onclick=()=>{
   const rows=plan();if(!rows)return;
   const songs=rows.map(fromRow);
   if(!edit(()=>{doc.songs.push(...songs);active=songs[0].id;lane=0;position=0;selected=null}))return;
   $("chapters").close();$("lines").value="";toggle(true);
   msg("已加入 "+rows.length+" 首歌曲。按 Ctrl + Z 可撤销这次批量分段。");
 };
 function fromRow(r){
   return T.inherit(C.song(r.title,r.start,r.end,[],[doc.mutes?.[0]]),doc);
 }
 const scan=UI.scanner({
   ...o,post,songCount:()=>doc.songs.length,exists:(a,b)=>doc.songs.some(s=>s.start===a&&s.end===b),
   locate(a,b){
     if(o.get().cuts.length&&!confirm("定位会替换当前选段和删除标记，继续吗？"))return;
     o.setRange(a,b,[],true);
     msg("已定位候选片段，可微调后加入歌单。");return true;
   },
   add(rows){
     const items=rows.map(fromRow);
     if(!edit(()=>{doc.songs.push(...items);active=items[0].id;lane=0;position=0;selected=null}))return false;
     toggle(true);msg("已加入 "+items.length+" 首，可按 Ctrl + Z 撤销本次分段。");return true;
   }
 });
 $("smart").onclick=()=>{if(doc&&!busy())scan()};
 $("sound").onclick=()=>{
   const local=mixing,s=song(),target=local?s:doc;
   if(!target||busy())return;
   stop();o.stop();
   UI.soundDialog({target,listen:o.listen,start:local?position:o.rawPosition(),
     multiple:local?doc.songs.filter(x=>x.checked&&x!==s).length:null,
     build:local?(signal,sound)=>mixRequest(s,signal,sound):o.buildRaw,
     apply(sound,all){
       const done=edit(()=>{
         target.sound={...sound};
         if(local&&all)for(const item of doc.songs)if(item.checked){item.sound={...sound};results.delete(item.id)}
       },local?{}:{rawMute:true,keep:true});
       if(done)msg(local?all?"已应用到当前及勾选的歌曲。":"已更新当前歌曲。":"已更新录播选段。新加入的歌曲将沿用这些设置。");
     }
   });
 };
 function choose(id){
   stop();active=id;selected=null;position=0;lane=0;
   if(!mixing)toggle(true);
   draw();seek(0);msg("");
 }
 function rangeMark(start){
   if(!doc||busy())return;
   let [a,b]=o.get().range,t=q(video.currentTime);
   if(start){a=t;if(b<=t)b=doc.source.duration}else{b=t;if(a>=t)a=0}
   if(b-a<.1)return msg("起止点至少相距 0.1 秒",true);
   const old=o.get().cuts;
   if(old.some(([x,y])=>x<a+.1||y>b-.1)&&!confirm("新范围将移除范围外的删除标记，继续吗？"))return;
   o.setRange(a,b,old.filter(([x,y])=>x>=a+.1&&y<=b-.1));
 }
 function mark(){
   if(!doc||busy()||mixing&&!song())return;
   const list=mixing?song().markers:doc.markers,t=mixing?position:q(video.currentTime);
   edit(()=>{const j=list.findIndex(x=>Math.abs(x-t)<.015);if(j>=0)list.splice(j,1);else list.push(t);list.sort((a,b)=>a-b)});
 }
 function locate(){
   const s=song();if(!s)return;
   toggle(false);o.clearBacking();o.setRange(s.start,s.end,s.cuts,true);
   msg("已定位原录播。这里调整选段不会改动歌单内的混音，点「加入歌单」可另存一版。");
 }
 function split(t=position){
   const s=song();if(!s)return;
   const b=s.tracks[lane].blocks.find(z=>t>=z.at&&t<z.at+z.len);
   if(!b)return msg("先选中声音轨，在块内切割",true);
   edit(()=>{selected=C.split(s.tracks[lane],b.id,q(t))});
 }
 function copy(){
   if(!block())return;
   clipboard={b:structuredClone(block()),track:lane,source:song().id};fields();
   msg("已复制。点击刻度或空白处移动播放头，再粘贴到同一轨。");
 }
 function paste(){
   if(!song()||!clipboard||clipboard.source!==active)return;
   const b=clipboard.b;
   if(position+b.len>song().len+.0001)return msg("剩余空间不足，请把播放头前移",true);
   edit(()=>{
     lane=clipboard.track;selected=C.uid();
     song().tracks[lane].blocks.push({...structuredClone(b),id:selected,at:position});
   });
 }
 function remove(){
   if(!block())return;
   edit(()=>{const t=song().tracks[lane];t.blocks=t.blocks.filter(b=>b.id!==selected);selected=null});
 }
 function fields(){
   const b=block();
   set("which",b?C.names[lane]:"选择色块");
   for(const name of ["at","fi","fo"]){$(name).disabled=!b;$(name).value=b?b[name]:""}
   const align=b?.whole&&lane&&song().tracks[lane].blocks.length===1;
   $("at").min=align?-.001-song().tracks[lane].asset.duration:0;
   set("position-label",align?"偏移":"位置");
   if(align)$("at").value=q(b.at-b.offset);
   for(const name of ["delete","copy","clearpoints"])$(name).disabled=!b;
   $("paste").disabled=!clipboard||clipboard.source!==active;
 }
 function markerList(target,list,local){
   for(const t of list){
     const b=btn("⚑ "+fmt(t),()=>local?seek(t):o.seek(t));b.title="点击定位，右键删除";
     b.oncontextmenu=e=>{e.preventDefault();edit(()=>list.splice(list.indexOf(t),1))};
     target.append(b);
   }
 }
 function trackLabels(){
   const box=$("labels");while(box.children.length>1)box.lastChild.remove();
   song()?.tracks.forEach((track,i)=>{
     const cell=document.createElement("div");cell.className="cc-track";
     const head=document.createElement("strong");head.textContent=C.names[i];cell.append(head);
     if(i){
       const pick=btn(track.asset&&!asset(track)?"重连":track.asset?"更换":"＋ 载入",()=>{attachment=i;$("asset").click()});
       pick.title=track.asset?.name||"选择音频";cell.append(pick);
     }
     const sub=document.createElement("div");cell.append(sub);
     for(const [flag,label,title] of [["muted","M","静音"],["solo","S","独听"]]){
       const ctrl=btn(label,()=>edit(()=>{track[flag]=!track[flag]},{live:true}));
       ctrl.title=title;ctrl.setAttribute("aria-pressed",String(track[flag]));sub.append(ctrl);
     }
     const value=document.createElement("small");value.textContent=Math.round(track.gain*100)+"%";sub.append(value);
     const slider=document.createElement("input");slider.type="range";slider.min=0;slider.max=100;slider.value=Math.round(track.gain*100);
     slider.setAttribute("aria-label",C.names[i]+"音量");
     voices[i]._gain=null;
     slider.oninput=()=>{value.textContent=slider.value+"%";voices[i]._gain=Number(slider.value)/100};
     slider.onchange=()=>edit(()=>track.gain=Number(slider.value)/100,{live:true});cell.append(slider);box.append(cell);
   });
 }
 function draw(){
   o.drawMutes?.();
   const s=song(),songs=doc?.songs||[],idx=songs.indexOf(s);
   set("count",songs.length);
   const fx=(mixing?s:doc)?.sound;
   $("sound").disabled=!(mixing?s:doc);
   const selectedFx=T.effects.filter(k=>fx?.[k]);
   $("sound").querySelector("b").textContent=selectedFx.length||"";
   $("sound").title=selectedFx.map(k=>document.getElementById("ct-"+k).nextElementSibling.textContent).join(" · ")||"全部关闭，点击设置或对比试听";
   $("smart").disabled=!doc;
   for(const name of ["add","in","out","mark","save","import"])$(name).disabled=!doc;
   $("undo").disabled=!past.length;$("redo").disabled=!future.length;
   $("strip").replaceChildren();$("strip").hidden=!songs.length&&!doc?.markers.length;
   if(doc)markerList($("strip"),doc.markers,false);
   $("overview").replaceChildren();
   for(const t of doc?.markers||[]){
     const pin=document.createElement("i");pin.style.left=100*t/doc.source.duration+"%";$("overview").append(pin);
   }
   $("songs").replaceChildren();
   const count=songs.filter(t=>t.checked).length;
   set("stats",count+" / "+songs.length+" 首");set("all",songs.length&&count===songs.length?"全不选":"全选");
   songs.forEach((item,i)=>{
     const region=document.createElement("span");
     region.style.left=100*item.start/doc.source.duration+"%";region.style.width=100*(item.end-item.start)/doc.source.duration+"%";
     $("overview").append(region);
     const n=String(i+1).padStart(2,"0");
     const chip=btn(n+"  "+item.title,()=>choose(item.id));chip.title=fmt(item.start)+" — "+fmt(item.end);
     $("strip").append(chip);
     const line=document.createElement("div");line.className="cc-song";
     const checkbox=document.createElement("input");checkbox.type="checkbox";checkbox.checked=item.checked;checkbox.setAttribute("aria-label","勾选 "+item.title);
     checkbox.onchange=()=>edit(()=>item.checked=checkbox.checked,{keep:true});
     const open=btn("",()=>choose(item.id));
     const title=document.createElement("b");title.textContent=n+"　"+item.title;
     const info=document.createElement("small");info.textContent=fmt(item.start)+" – "+fmt(item.end);
     const state=document.createElement("span");state.className="cc-result";
     const result=results.get(item.id);
     state.textContent=result?.label||(missing(item)?"待关联音轨":item.studio?"已存制作设置":"混音选段");state.title=result?.detail||missing(item)||"";
     if(result?.failed)state.classList.add("cc-error");
     open.append(title,info,state);line.setAttribute("aria-current",String(item.id===active));
     line.append(checkbox,open);$("songs").append(line);
   });
   if(!songs.length)$("songs").textContent="还没有歌曲。先在录播上选段。";
   $("up").disabled=idx<=0;$("down").disabled=idx<0||idx===songs.length-1;
   for(const id of ["studio","timing","play","title","remove","locate","marker","loop","split","mute","gain"])$(id).disabled=!s;
   $("export").disabled=!count;$("retry").hidden=!songs.some(t=>results.get(t.id)?.failed);
   $("title").value=s?.title||"";set("source",s?"原片 "+fmt(s.start)+" — "+fmt(s.end):"");
   set("end",s?"/ "+fmt(s.len):"");set("clock",fmt(position));
   $("marks").replaceChildren();if(s)markerList($("marks"),s.markers,true);
   fields();trackLabels();wave.draw();
 }

 async function mixRequest(s,signal,sound=s.sound||{}){
   const problem=missing(s);if(problem)throw Error("需重新关联 "+problem);
   const tracks={};
   for(const [i,t] of s.tracks.entries())if(i&&asset(t))tracks[i]=asset(t).token;
   const waveformSources=await o.waves.sources(signal);
   const mutes=s.tracks.map(t=>t.mutes||[]),gains=s.tracks.map(t=>t.gains||[]);
   return {start:s.start,end:s.end,cuts:s.cuts,filename:s.title,waveformSources,tracks,mutes,gains,sound,mix:C.mix(s)};
 }
 async function cut(s,signal,notify,output){
   const {file}=o.get();
   notify(.01,"准备录播");
   const data=await mixRequest(s,signal);
   if(T.hasSound(data.sound)||data.gains.some(r=>r.length)||data.mutes.some(r=>r.length)){
     const status=await o.api("/api/status",{signal});
     if(!status.clipTools||!status.muteRegions)throw Error("请重启 8772 剪辑开发版，启用声音编辑。");
   }
   const created=await post("/api/clips",data,signal);
   const job="/api/clips/"+created.id;
   try{
     if(!created.sourceReady)await o.upload(job+"/media",file,signal,v=>notify(v*.12,"送入录播"));
     await post(job+"/finish",{},signal);
     while(true){
       const st=await o.api(job+"/status",{signal});
       if(st.state==="done")break;
       if(["cancelled","error"].includes(st.state))throw Error(st.error||"已取消");
       notify(.12+.86*(st.progress||0),"裁切混音");await wait(250);
     }
     if(output)return await post(job+"/store",output,signal);
     const res=await fetch(job+"/download",{signal,cache:"no-store"});
     if(!res.ok)throw Error("无法读取混音片段");
     const blob=await res.blob();signal.throwIfAborted();
     if(!blob.size||blob.type!=="video/mp4")throw Error("混音片段无效");
     return new File([blob],s.title+".mp4",{type:"video/mp4"});
   }catch(e){post(job+"/cancel",{}).catch(()=>{});throw e}
 }
 function begin(){
   stop();o.stop();running=new AbortController();lock(true);$("progress").hidden=false;$("progress").value=0;
   return running;
 }
 function done(){
   running=null;lock(false);$("progress").hidden=true;draw();
 }
 async function send(timing){
   const s=song();if(!s||busy())return;
   if(o.pending())return msg("请先应用或放弃当前对轴草稿，避免与另一首歌混用",true);
   if(!o.confirm())return;
   const task=begin();
   try{
     const mp4=await cut(s,task.signal,(p,label)=>{msg(s.title+" · "+label+" "+Math.round(100*p)+"%");$("progress").value=p});
     task.signal.throwIfAborted();msg("");
     await o.send(mp4,s,timing);
   }catch(e){if(task.signal.aborted)msg("已停止");else log(e)}
   finally{done()}
 }
 function capture(link,project){
   const found=doc?.songs.find(s=>s.id===link.id);if(!found)return;
   const snapshot=JSON.stringify(project);
   if(link.previous===snapshot)return;
   const title=project.title.trim().slice(0,100);
   if(!edit(()=>{
     if(title&&title!==link.title)found.title=title;
     found.studio={...structuredClone(project),title:found.title};
     if(active!==link.id){active=link.id;selected=null;lane=0;position=0}
   }))return;
   link.previous=snapshot;link.title=title;
   store();msg("已保存「"+found.title+"」的歌词、主题和排版。");
 }
 async function render(mp4,s,task){
   const frame=document.createElement("iframe");frame.hidden=true;frame.src="/?concert-render";
   document.body.append(frame);
   try{
     for(let i=0;i<300;i++){
       task.controller.signal.throwIfAborted();
       if(frame.contentWindow?.renderConcertSong)return await frame.contentWindow.renderConcertSong(mp4,s,task);
       await wait(75);
     }
     throw Error("无法启动本地主题渲染器");
   }finally{frame.remove()}
 }
 async function batch(retry=false){
   if(!doc||busy())return;
   const playlist=doc.songs.filter(s=>s.checked&&(!retry||results.get(s.id)?.failed));
   if(!playlist.length)return msg("请勾选需要导出的歌曲",true);
   const mode=$("output").value,themed=mode!=="raw";
   if(themed&&playlist.every(s=>!s.studio))return msg("先将歌曲送入对轴或制作台并存回歌单，才能批量导出主题成片。",true);
   if(!confirm("导出 "+playlist.length+" 首"+(themed?"主题成片":"混音选段")+"到下载文件夹？同名会自动编号。"))return;
   const id=new Date().toISOString().replace(/[-:]/g,"").slice(0,15).replace("T","-")+"-"+C.uid().slice(0,8);
   const controller=begin(),signal=controller.signal;
   let success=0,failed=0;directory="";
   for(const s of playlist)results.set(s.id,{label:"排队中"});
   draw();
   try{
     for(const [index,s] of playlist.entries()){
       if(signal.aborted)break;
       const name=String(doc.songs.indexOf(s)+1).padStart(2,"0")+"-"+s.title;
       function notify(p,label){
         const pct=Math.round(100*p);
         const line=index+1+" / "+playlist.length+"　"+s.title+" · "+label+" "+pct+"%";
         msg(line);$("progress").value=(index+p)/playlist.length;
         const node=$("songs").children[doc.songs.indexOf(s)]?.querySelector(".cc-result");
         if(node)node.textContent=label+" "+pct+"%";
       }
       try{
         if(themed&&!s.studio)throw Error("此曲还没有制作设置，请先送入制作台并存回歌单");
         const output=await cut(s,signal,(p,label)=>notify(p*(themed?.24:1),label),themed?null:{batch:id,filename:name});
         const saved=themed?await render(output,s,{controller,id,name,fps:mode==="60"?60:30,progress:p=>notify(.24+.75*p,"主题合成")}):output;
         directory=saved.folder;set("path",directory);$("path").title=directory;
         results.set(s.id,{label:"已完成",detail:saved.file});success++;
       }catch(e){
         if(signal.aborted)break;
         results.set(s.id,{label:"失败 · "+e.message,detail:e.message,failed:true});failed++;
       }
       draw();
     }
   }finally{
     if(signal.aborted)for(const s of playlist)if(results.get(s.id)?.label==="排队中")results.set(s.id,{label:"已取消",failed:true});
     done();msg((signal.aborted?"已停止 · ":"")+"成功 "+success+" 首，失败 "+failed+" 首"+(directory?"　"+directory:""),!!failed);
   }
 }
 $("cut").onclick=()=>toggle(false);$("mix").onclick=()=>toggle(true);
 $("in").onclick=()=>rangeMark(true);$("out").onclick=()=>rangeMark(false);
 $("mark").onclick=$("marker").onclick=mark;
 $("add").onclick=add;$("name").onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){add();e.target.blur()}};
 $("title").onchange=()=>edit(()=>{const s=song();s.title=$("title").value.trim()||s.title;if(s.studio)s.studio={...s.studio,title:s.title}});
 $("undo").onclick=()=>undo();$("redo").onclick=()=>undo(true);$("locate").onclick=locate;
 $("remove").onclick=()=>{
   if(!song()||!confirm("从歌单移除「"+song().title+"」及其混音设置？可以撤销。"))return;
   edit(()=>{doc.songs=doc.songs.filter(t=>t.id!==active);active=doc.songs[0]?.id;position=0;selected=null;lane=0});
 };
 for(const [id,n] of [["up",-1],["down",1]])$(id).onclick=()=>edit(()=>{
   const i=doc.songs.indexOf(song()),j=i+n;
   if(j>=0&&j<doc.songs.length)[doc.songs[i],doc.songs[j]]=[doc.songs[j],doc.songs[i]];
 },{keep:true});
 $("all").onclick=()=>edit(()=>{const b=doc.songs.some(s=>!s.checked);doc.songs.forEach(s=>s.checked=b)},{keep:true});
 $("play").onclick=play;$("loop").onclick=()=>$("loop").setAttribute("aria-pressed",String(loop=!loop));
 $("split").onclick=()=>split();$("copy").onclick=copy;$("paste").onclick=paste;$("delete").onclick=remove;
 $("clearpoints").onclick=()=>edit(()=>block().points=[]);
 for(const k of ["at","fi","fo"])$(k).onchange=()=>edit(()=>{
   const v=$(k).valueAsNumber;
   if(!Number.isFinite(v))throw Error("请输入时间");
   const b=block(),t=song().tracks[lane];
   if(k==="at"&&lane&&b.whole&&t.blocks.length===1)Object.assign(b,C.align(b,v,song().len,t.asset.duration));
   else b[k]=q(v);
 });
 $("asset").onchange=async e=>{
   const f=e.target.files[0];e.target.value="";if(!f||busy())return;
   stop();const i=attachment,s=song();
   try{
     const item=await load(f);
     if(s.tracks[i].asset?.key===item.meta.key){draw();return msg("已关联 "+f.name)}
     if(s.tracks[i].blocks.length&&!confirm("这份文件与原音轨不同。要替换该轨所有片段和音量点吗？"))return;
     edit(()=>{placeTrack(s,i,item);lane=i;selected=s.tracks[i].blocks[0].id});
   }catch(err){log(err)}
 };
 $("studio").onclick=()=>send(false);$("timing").onclick=()=>send(true);
 $("stop").onclick=()=>{running?.abort();msg("正在停止…")};
 $("export").onclick=()=>batch();$("retry").onclick=()=>batch(true);
 $("save").onclick=()=>{
   if(!doc)return;refresh();store();
   const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(doc)],{type:"application/json"}));
   a.download=doc.source.name.replace(/\.[^.]+$/,"")+"-歌回工程.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
   msg("保存了歌曲、混音、标记和制作设置。换设备时请一同保留原录播、音频和字体。");
 };
 $("open").onclick=()=>doc?$("json").click():msg("请先载入对应录播，再打开剪辑工程",true);
 $("json").onchange=async e=>{
   const f=e.target.files[0];e.target.value="";if(!f||!doc)return;
   try{
     const next=JSON.parse(await f.text());
     if(!confirm("用所选剪辑工程替换本机当前歌单和标记？"))return;
     adopt(next);o.unlink();store();toggle(true);msg("剪辑工程已打开。若提示待关联，请在相应轨道选择原音频文件。");
   }catch(e){log(e)}
 };
 document.addEventListener("keydown",e=>{
   if(container.hidden||e.defaultPrevented||e.isComposing||busy()||e.altKey||document.querySelector("dialog[open]")||e.target.closest?.("input:not([type=range]),select,textarea,dialog,[contenteditable=true]"))return;
   const code=e.key.toLowerCase();
   const fn=e.ctrlKey||e.metaKey?(mixing?{z:()=>undo(e.shiftKey),y:()=>undo(true),c:copy,v:paste}[code]:null):
     mixing?{" ":play,b:()=>$("blade").click(),s:()=>split(),m:mark,delete:remove,arrowleft:()=>seek(position-.05),arrowright:()=>seek(position+.05)}[code]:
     {m:mark,i:()=>rangeMark(true),o:()=>rangeMark(false)}[code];
   if(fn){e.preventDefault();if(!e.repeat)fn()}
 },true);
 addEventListener("pagehide",()=>{if(doc)store();assets.forEach(release)});
 setInterval(()=>{
   if(!mixing||!song()||container.hidden)return;
   const data=o.waves.sourceView().wave;
   if(data!==previousSource){previousSource=data;wave.draw()}
 },600);
 draw();
 return {refresh,open,stop,reset,capture,mixing:()=>mixing,
   getSound:()=>doc?.sound||{},getGains:i=>doc?.gains?.[i]??T.empty,
   setGains:(i,list)=>edit(()=>{doc.gains??=[[],[]];doc.gains[i]=list},{keep:true,rawMute:true}),
   canMute:()=>!!doc&&!busy(),getMutes:i=>doc?.mutes?.[i]??M.empty,
   setMutes:(i,list)=>edit(()=>{doc.mutes??=[[],[]];doc.mutes[i]=list},{keep:true,rawMute:true}),
   undoMute:redo=>undo(redo,true)
 };
}
window.attachConcertDesk=mount;
})();
