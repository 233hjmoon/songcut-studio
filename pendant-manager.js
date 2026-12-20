(function (root) {
  'use strict';
  const model = root.SongcutPendants;
  const $ = id => document.getElementById(id);
  const labels = {cover:'封面 / 唱片', arm:'唱臂', header:'顶部文字', info:'歌曲信息', lyrics:'歌词', progress:'进度', controls:'播放装饰', volume:'音量装饰', footer:'页脚'};
  const groups = {
    'liubai':['cover','lyrics'],
    'flow-player':['cover','info','lyrics','progress','controls','footer'],
    'vinyl-player':['cover','arm','info','lyrics','progress','controls','footer'],
    'hydrogen-player':['cover','header','info','progress','controls','volume','lyrics','footer'],
    'center-record':['cover','arm','info','lyrics','progress']
  };
  function create({canvas, getProject, getTime, getMedia, onChange, onStatus, isLocked}) {
    const cache = new Map();
    const overlay = $('pendant-overlay'), panel = $('pendant-fields'), select = $('pendant-select');
    let selected = '', editing = false, drag = null, suspend = false, audioContext = null;
    const list = () => getProject().pendants?.[getProject().theme] || [];
    const item = () => list().find(p => p.id === selected);
    const changed = () => { refresh(); onChange(); };
    const report = message => { $('pendant-status').textContent = message; };
    function release(entry) {
      if(entry?.gain) {try{entry.gain.disconnect();entry.audioSource.disconnect();}catch(_) {}}
      if (entry?.media instanceof HTMLVideoElement) { entry.media.pause(); entry.media.removeAttribute('src'); entry.media.load(); }
    }
    function attachAudio(entry) {
      if(!audioContext || entry.audioSource || !(entry.media instanceof HTMLVideoElement))return;
      entry.audioSource=audioContext.createMediaElementSource(entry.media);entry.gain=audioContext.createGain();
      entry.gain.gain.value=0;entry.audioSource.connect(entry.gain);entry.gain.connect(audioContext.destination);
    }
    async function prepareAudio(items=list()) {
      if(!items.some(p=>p.data.startsWith('data:video/') && p.muted===false))return;
      const AudioContextClass=root.AudioContext || root.webkitAudioContext;
      if(!AudioContextClass)throw new Error('当前浏览器不支持挂件声音混合');
      audioContext ||= new AudioContextClass();
      for(const entry of cache.values())attachAudio(entry);
      if(audioContext.state==='suspended')await audioContext.resume();
    }
    function mixRecording(sourceStream) {
      if(!audioContext)return {stream:sourceStream,close(){}};
      const destination=audioContext.createMediaStreamDestination(), connections=[];
      if(sourceStream.getAudioTracks().length){const main=audioContext.createMediaStreamSource(sourceStream);main.connect(destination);connections.push(main);}
      for(const entry of cache.values())if(entry.gain){entry.gain.connect(destination);connections.push(entry.gain);}
      return {stream:destination.stream,close(){for(const node of connections)try{node.disconnect(destination);}catch(_) {}destination.stream.getTracks().forEach(track=>track.stop());}};
    }
    function clearCache() { for (const entry of cache.values()) release(entry); cache.clear(); }
    async function loadAsset(p) {
      const old=cache.get(p.id);
      if (old && old.data === p.data) return old;
      if (old) release(old);
      const entry={data:p.data, media:null, loading:true, lastSeek:0}; cache.set(p.id,entry);
      try {
        if (p.data.startsWith('data:image/gif;')) {
          const blob=await (await fetch(p.data)).blob();
          const response=await fetch('/api/pendant-gif',{method:'POST',body:blob,headers:{'Content-Type':'application/octet-stream'}});
          if(!response.ok) throw new Error((await response.json()).error || 'GIF 解码失败');
          const data=await response.json();
          entry.frames=await Promise.all(data.frames.map(frame=>new Promise((resolve,reject)=>{const image=new Image(); image.onload=()=>resolve(image);image.onerror=reject;image.src=frame;})));
          entry.delays=data.delays;entry.duration=data.delays.reduce((a,b)=>a+b,0);entry.media=entry.frames[0];
        } else if (p.data.startsWith('data:video/')) {
          const video=document.createElement('video');video.preload='auto';video.playsInline=true;video.loop=true;video.muted=true;
          entry.media=video;
          attachAudio(entry);
          await new Promise((resolve,reject)=>{video.onloadeddata=resolve;video.onerror=()=>reject(new Error('视频格式无法播放'));video.src=p.data;video.load();});
        } else {
          const image=new Image();entry.media=image;
          await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(new Error('图片无法读取'));image.src=p.data;});
        }
        entry.loading=false; changed(); return entry;
      } catch(error) {entry.loading=false;entry.error=error.message || '读取失败';report(`${p.name}：${entry.error}`);return entry;}
    }
    function sync(frame) {
      const project=getProject(), now=getTime(), playing=getMedia() && !getMedia().paused;
      const activeTheme=frame?.theme||project.theme;
      const foreground=project.pendants?.[activeTheme]||[];
      const outgoing=project.pendants?.[frame?.from]||[];
      for (const [id,entry] of cache) {
        const current=foreground.find(p=>p.id===id);
        const p=current||outgoing.find(p=>p.id===id), v=entry.media;
        if (!(v instanceof HTMLVideoElement)) continue;
        const active=!!p && model.active(p,now);
        v.muted=!active || !current || p.muted;
        if(entry.gain)entry.gain.gain.value=active && current && !p.muted ? 1 : 0;
        if (!active || !playing) {if(!v.paused)v.pause();}
        else if(v.paused && v.readyState>=2) v.play().catch(()=>{});
        if(p && Number.isFinite(v.duration) && v.duration>0 && !v.seeking) {
          const target=model.mediaTime(now,v.duration), delta=Math.abs(v.currentTime-target);
          if ((!playing && delta>.04) || (playing && Math.min(delta,v.duration-delta)>.45 && performance.now()-entry.lastSeek>1000)) {
            entry.lastSeek=performance.now();try {v.currentTime=target;}catch(_) {}
          }
        }
      }
      updateOutline();
    }
    function paint(p,context,now,frames) {
      const entry=cache.get(p.id); if(!entry){loadAsset(p);return;}
      if(entry.loading||entry.error||!entry.media)return;
      let media=frames?.get(p.id)||entry.media;
      if(entry.frames?.length) {
        let t=model.mediaTime(now,entry.duration), index=0;
        while(index<entry.delays.length-1 && t>=entry.delays[index]) {t-=entry.delays[index++];}
        media=entry.frames[index];
      }
      if(media instanceof HTMLVideoElement) {
        if(media.readyState>=2 && !media.seeking && media.videoWidth && media.videoHeight) {
          if(!entry.frame || performance.now()-(entry.frameAt||0)>=120) {
            entry.frame ||= document.createElement('canvas');
            const k=Math.min(1,960/media.videoWidth,540/media.videoHeight);
            entry.frame.width=Math.max(1,Math.round(media.videoWidth*k));entry.frame.height=Math.max(1,Math.round(media.videoHeight*k));
            entry.frame.getContext('2d').drawImage(media,0,0,entry.frame.width,entry.frame.height);entry.frameAt=performance.now();
          }
        } else if(entry.frame) media=entry.frame;
        else return;
      }
      context.save();context.setTransform(1,0,0,1,0,0);context.globalAlpha=1;context.filter='none';context.shadowBlur=0;context.shadowOffsetX=0;context.shadowOffsetY=0;context.translate(p.x,p.y);context.rotate(p.angle*Math.PI/180);
      const pose=model.motionPose(p,now);context.translate(0,pose.offsetY);context.scale(pose.scaleX,pose.scaleY);
      context.drawImage(media,-p.width/2,-p.height/2,p.width,p.height);context.restore();
    }
    function drawLayer(layer,context=canvas.getContext('2d'),theme=getProject().theme,now=getTime(),frames) {
      if(suspend)return;
      for(const p of getProject().pendants?.[theme]||[])
        if(p.layer===layer && model.active(p,now))paint(p,context,now,frames);
    }
    async function preload(items){
      await Promise.all(items.map(loadAsset));
      if(items.some(p=>{const e=cache.get(p.id);return !e||e.loading||e.error}))
        throw Error("有挂件尚未就绪，请检查素材后再试。");
    }
    function refresh() {
      const items=list();if(!items.some(p=>p.id===selected))selected=items[0]?.id||'';
      const supported=!!groups[getProject().theme];
      $('pendant-file').disabled=!supported;$('pendant-edit').disabled=!supported;
      if(!supported)report('旧项目主题暂不支持挂件，请切换到当前主题。');
      for(const p of items) if(!cache.has(p.id)) loadAsset(p);
      select.replaceChildren(...items.map(p=>{const o=document.createElement('option');o.value=p.id;o.textContent=p.name;return o;}));select.value=selected;
      const p=item();panel.hidden=!p;
      $('pendant-edit').setAttribute('aria-pressed',String(editing));$('pendant-edit').textContent=editing?'完成挂件编辑':'编辑挂件位置';
      overlay.classList.toggle('hidden',!editing || !!isLocked());
      if(!p){overlay.replaceChildren();return;}
      const layer=$('pendant-layer'), choices=[...(groups[getProject().theme]||[]).map(k=>[k,(labels[k]||k)+'后面']),['top','所有元素之上']];
      layer.replaceChildren(...choices.map(([value,text])=>{const o=document.createElement('option');o.value=value;o.textContent=text;return o;}));
      if(!choices.some(([value])=>value===p.layer)) p.layer='top'; layer.value=p.layer;
      for(const key of ['x','y','width','height','angle','start','end','visible','squash','muted']) {
        const field=$('pendant-'+key);if(document.activeElement===field)continue;
        if(field.type==='checkbox')field.checked=p[key];else field.value=p[key] == null?'':String(Math.round(p[key]*100)/100);
      }
      $('pendant-muted').parentElement.hidden=!p.data.startsWith('data:video/');
      const ns='http://www.w3.org/2000/svg';overlay.replaceChildren();
      if(editing){
        const rect=document.createElementNS(ns,'rect');rect.setAttribute('x',-p.width/2);rect.setAttribute('y',-p.height/2);rect.setAttribute('width',p.width);rect.setAttribute('height',p.height);
        rect.setAttribute('transform',`translate(${p.x} ${p.y}) rotate(${p.angle})`);rect.setAttribute('class','pendant-box');overlay.append(rect);updateOutline();
      }
    }
    function updateOutline() {
      const p=item(), rect=overlay.querySelector('.pendant-box');if(!editing || !p || !rect)return;
      const pose=model.motionPose(p,getTime());
      rect.setAttribute('x',-p.width*pose.scaleX/2);rect.setAttribute('y',pose.offsetY-p.height*pose.scaleY/2);
      rect.setAttribute('width',p.width*pose.scaleX);rect.setAttribute('height',p.height*pose.scaleY);
    }
    async function importFile(file) {
      const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('文件读取失败'));r.readAsDataURL(file);});
      if(!model.validData(data))throw new Error('暂不支持这种素材格式');
      const project=getProject();project.pendants ||= {};project.pendants[project.theme] ||= [];
      const p={id:crypto.randomUUID(),name:file.name,data,x:960,y:540,width:300,height:300,angle:0,layer:'top',start:0,end:null,muted:true,visible:true,squash:false};
      project.pendants[project.theme].push(p);selected=p.id;
      const pending=loadAsset(p);changed();
      const entry=await pending;if(entry.error)throw new Error(entry.error);
      const media=entry.media,w=media.videoWidth||media.naturalWidth,h=media.videoHeight||media.naturalHeight;
      if(w&&h){p.height=Math.max(1,Math.min(1080,300*h/w));changed();}
    }
    $('pendant-file').addEventListener('change',async event=>{
      for(const file of event.target.files || [])try{await importFile(file);}catch(error){onStatus('挂件导入失败：'+error.message,true);}
      event.target.value='';
    });
    select.addEventListener('change',()=>{selected=select.value;refresh();});
    $('pendant-edit').addEventListener('click',()=>{if(isLocked())return;editing=!editing;if(editing && $('layout-edit').getAttribute('aria-pressed')==='true')$('layout-edit').click();refresh();});
    $('layout-edit').addEventListener('click',()=>{if(editing){editing=false;refresh();}});
    for(const key of ['x','y','width','height','angle','start','end','visible','squash','muted','layer']) $("pendant-"+key).addEventListener('change',event=>{
      const p=item();if(!p||isLocked())return;const field=event.target;
      if ((key==='end' && field.value!=='' && Number(field.value)<=p.start) ||
          (key==='start' && p.end!==null && Number(field.value)>=p.end)) {
        report('结束时间需要晚于开始时间。');field.value=p[key]==null?'':String(p[key]);return;
      }
      p[key]=field.type==='checkbox'?field.checked:key==='layer'?field.value:key==='end'&&field.value===''?null:Number(field.value);
      report('');
      const normalized=model.normalizeCollections({[getProject().theme]:list()})[getProject().theme];getProject().pendants[getProject().theme]=normalized;changed();
      if(key==='muted' && !field.checked)prepareAudio().catch(error=>onStatus(error.message,true));
    });
    $('pendant-remove').addEventListener('click',()=>{const p=item();if(!p)return;release(cache.get(p.id));cache.delete(p.id);getProject().pendants[getProject().theme]=list().filter(x=>x.id!==p.id);selected='';changed();});
    for(const [id,offset] of [['pendant-up',1],['pendant-down',-1]]) $(id).addEventListener('click',()=>{
      const items=list(),i=items.findIndex(p=>p.id===selected);if(i<0)return;
      let j=i+offset;while(j>=0 && j<items.length && items[j].layer!==items[i].layer)j+=offset;
      if(j<0 || j>=items.length){report('当前层级已到边界；调整“显示层级”可更改与其他元素的前后关系。');return;}
      [items[i],items[j]]=[items[j],items[i]];report('');changed();
    });
    const position=e=>{const r=canvas.getBoundingClientRect();return {x:(e.clientX-r.left)*1920/r.width,y:(e.clientY-r.top)*1080/r.height};};
    overlay.addEventListener('pointerdown',event=>{if(!editing||isLocked())return;const pos=position(event),hit=model.topmost(list(),groups[getProject().theme]||[],pos.x,pos.y,getTime());if(!hit)return;selected=hit.id;drag={id:hit.id,x:pos.x,y:pos.y,originX:hit.x,originY:hit.y};overlay.setPointerCapture(event.pointerId);refresh();event.preventDefault();});
    overlay.addEventListener('pointermove',event=>{if(!drag)return;const p=list().find(p=>p.id===drag.id),pos=position(event);if(!p)return;p.x=drag.originX+pos.x-drag.x;p.y=drag.originY+pos.y-drag.y;changed();});
    overlay.addEventListener('pointerup',()=>{drag=null;});overlay.addEventListener('pointercancel',()=>{drag=null;});
    overlay.addEventListener('wheel',event=>{const p=item();if(!editing||!p||isLocked())return;const ratio=event.deltaY<0?1.05:1/1.05;p.width=Math.max(1,Math.min(3840,p.width*ratio));p.height=Math.max(1,Math.min(2160,p.height*ratio));changed();event.preventDefault();},{passive:false});
    function assetsReady(){return list().filter(p=>p.visible!==false).every(p=>{const e=cache.get(p.id);return !!e&&!e.loading&&!e.error;});}
    $('play-toggle').addEventListener('click',()=>prepareAudio().catch(error=>onStatus(error.message,true)));
    return {refresh,sync,drawLayer,clearCache,assetsReady,preload,prepareAudio,mixRecording,setSuspend(value){suspend=!!value;}};
  }
  root.SongcutPendantManager={create};
})(window);
