// The song is the only clock and audio source. Preview and export use separate decoders.
window.RainBackground=(()=>{
  'use strict';
  const timing=window.SongcutBackgroundTiming;
  function onMedia(video,event,signal,change){
    return new Promise((resolve,reject)=>{
      signal?.throwIfAborted();
      const finish=err=>{
        clearTimeout(timer);
        video.removeEventListener(event,ok);
        video.removeEventListener('error',bad);
        signal?.removeEventListener('abort',abort);
        err?reject(err):resolve();
      };
      const ok=()=>finish(),bad=()=>finish(Error('浏览器无法解码背景，请换用 H.264 MP4 或 WebM。'));
      const abort=()=>finish(signal.reason);
      const timer=setTimeout(()=>finish(Error('读取背景超时，请检查文件。')),20000);
      video.addEventListener(event,ok);
      video.addEventListener('error',bad);
      signal?.addEventListener('abort',abort);
      try{change()}catch(err){finish(err)}
    });
  }
  function dispose(video){
    if(!video)return;
    video.pause();video.removeAttribute('src');video.load();video.remove();
  }
  async function openVideo(url,signal){
    const video=document.createElement('video');
    video.muted=true;video.defaultMuted=true;video.playsInline=true;video.preload='auto';
    try{
      await onMedia(video,'loadeddata',signal,()=>{video.src=url});
      if(!video.videoWidth||!Number.isFinite(video.duration)||video.duration<=0)
        throw Error('无法读取背景视频的尺寸或时长。');
      return video;
    }catch(err){dispose(video);throw err}
  }
  function readImage(file){
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(Error('背景图片读取失败。'));
      reader.readAsDataURL(file);
    });
  }
  async function videoReader(url,signal){
    const video=await openVideo(url,signal);
    return {
      async frame(time){
        const at=timing.backgroundTime(time,video.duration);
        if(Math.abs(video.currentTime-at)>.00001)
          await onMedia(video,'seeked',signal,()=>{video.currentTime=at});
        if(video.readyState<2)throw Error('视频帧未能完整解码。');
        return video;
      },
      close(){dispose(video)}
    };
  }
  function create({style,active,draw,save,locked,report,getTime,playing,theme="rain"}){
    const id=s=>document.getElementById(s.replace(/^rain-/,theme+"-"));
    const windowScene=theme==="winter"||theme==="mist",view=theme==="mist"?"夜景":"湖景";
    let asset=null,controller=null,lastSeek=-Infinity,cached=null,cachedAt=-1,priming=false;
    const input=id('rain-bg-input'),label=id('rain-bg-status'),clear=id('rain-bg-clear');
    const tint=id('rain-shade');
    function issue(){
      if(controller)return '背景正在载入，请稍候。';
      if(style().backgroundName&&!asset)return windowScene?'请在「素材」重新选择窗外视频或恢复'+view+'。':'请在「画面」重新选择背景文件或恢复伞面。';
      if(asset?.video?.error)return '背景视频解码失败，请重新选择文件。';
      return '';
    }
    function refresh(){
      const bg=style();
      label.textContent=controller?'正在载入背景…':asset?
        bg.backgroundName+(asset.video?' · 静音循环':' · 随项目保存'):
        bg.backgroundName?'请重新选择 '+bg.backgroundName:windowScene?'当前使用内置'+view:'当前使用内置伞面';
      label.classList.toggle('is-missing',!!bg.backgroundName&&!asset&&!controller);
      clear.disabled=!bg.backgroundName&&!controller;
      id('rain-bg-choose').textContent=windowScene?(asset?'更换窗景':'选择窗景'):asset?'更换背景':'选择背景';
      tint.value=bg.shade;
      id('rain-shade-value').textContent=bg.shade+'%';
      const warning=id('rain-missing');
      warning.hidden=!bg.backgroundName||!!asset||!!controller;
      warning.textContent=warning.hidden?'':(windowScene?'窗景未载入，请重新选择 ':'背景未载入。请在「画面」重新选择 ')+bg.backgroundName+'。';
    }
    function release(){
      if(asset?.video){
        asset.video.onseeked=null;
        dispose(asset.video);
      }
      if(asset?.url)URL.revokeObjectURL(asset.url);
      asset=null;cached=null;cachedAt=-1;lastSeek=-Infinity;
    }
    function reset(){
      controller?.abort();controller=null;release();
    }
    async function select(file,restore=false){
      if(locked())return;
      controller?.abort();
      const request=controller=new AbortController(),{signal}=request;
      const target=style();
      let url='',video=null,img=null,data='';
      refresh();
      try{
        if(restore||/^image\/(png|jpeg|webp)$/i.test(file.type)||/\.(png|jpe?g|webp)$/i.test(file.name)){
          data=restore?target.image:await readImage(file);
          if(!/^data:image\/(?:png|jpeg|webp);base64,/i.test(data))throw Error('请选择 PNG、JPEG 或 WebP 图片。');
          img=new Image();img.src=data;await img.decode();
        }else{
          let blob=file;
          if(file.type==='image/gif'||/\.gif$/i.test(file.name)){
            const r=await fetch('/api/gif-preview',{method:'POST',signal,headers:{'Content-Type':'application/octet-stream'},body:file});
            if(!r.ok)throw Error((await r.json().catch(()=>({}))).error||'GIF 转换失败。');
            blob=await r.blob();
          }else if(!file.type.startsWith('video/')&&!/\.(mp4|webm|mov|m4v)$/i.test(file.name)){
            throw Error('请选择图片、GIF 或视频。');
          }
          signal.throwIfAborted();
          url=URL.createObjectURL(blob);video=await openVideo(url,signal);
          video.loop=true;
          video.onseeked=()=>{if(!priming&&active()&&asset?.video===video)draw()};
        }
        if(signal.aborted||target!==style())return;
        release();
        asset={video,img,url};video=null;url='';
        if(!restore){
          target.image=data;target.backgroundName=file.name;
          if(active())report('已更换背景，'+file.name);
          save();
        }
      }catch(error){
        if(!signal.aborted)report('背景导入失败，'+error.message,true);
      }finally{
        if(url)URL.revokeObjectURL(url);
        dispose(video);
        if(controller===request){controller=null;refresh();if(active())draw()}
      }
    }
    function restore(){
      reset();
      if(style().image)select(null,true);
      else refresh();
    }
    async function rewind(signal){
      const v=asset?.video;
      if(!v)return;
      priming=true;
      try{
        v.pause();
        v.playbackRate=1;
        if(v.seeking||v.currentTime>0)
          await onMedia(v,'seeked',signal,()=>{v.currentTime=0});
        cachedAt=-1;
        lastSeek=-Infinity;
        preview();
      }finally{priming=false}
    }
    function sync(){
      const v=asset?.video;
      if(!v||priming)return;
      if(!active()){if(!v.paused)v.pause();return}
      const t=timing.backgroundTime(getTime(),v.duration),now=performance.now();
      const plan=timing.planSync({playing:playing(),ready:v.readyState,seeking:v.seeking,
        paused:v.paused,time:v.currentTime,target:t,duration:v.duration,now,lastSeek});
      if(plan.pause)v.pause();
      if(!v.seeking&&v.readyState>=2){
        const raw=t-v.currentTime;
        const delta=raw-Math.round(raw/v.duration)*v.duration;
        const running=playing();
        // A decoder can lose a few frames at each loop. Adjust the muted track
        // gently, and only seek on jumps or after sustained large drift.
        if(plan.seek!==null||(!running&&Math.abs(raw)>.001)||
           (running&&Math.abs(delta)>.12&&now-lastSeek>300)){
          lastSeek=now;v.currentTime=t;
        }
        const rate=!running||Math.abs(delta)<.018?1:delta>0?1.09:.91;
        if(v.playbackRate!==rate)v.playbackRate=rate;
      }
      if(plan.play)v.play().catch(()=>{});
    }
    function preview(){
      if(!asset?.video)return asset?.img;
      const v=asset.video;
      // Keep the previous decoded frame during a seek or loop transition.
      if(!v.seeking&&v.readyState>=2&&v.currentTime!==cachedAt){
        if(!cached){
          cached=document.createElement('canvas');cached.width=1920;cached.height=1080;
        }
        RainScene.cover(cached.getContext('2d'),v,cached.width,cached.height);
        cachedAt=v.currentTime;
      }
      return cached;
    }
    async function reader(signal){
      if(issue())throw Error(issue());
      const picture=asset?.img;
      if(!asset?.video)return {frame:()=>picture,close(){}};
      return videoReader(asset.url,signal);
    }
    id('rain-bg-choose').onclick=()=>input.click();
    input.onchange=()=>{
      const file=input.files[0];input.value='';
      if(file)select(file);
    };
    clear.onclick=()=>{
      if(locked())return;
      reset();Object.assign(style(),{backgroundName:'',image:'',shade:0});
      report(windowScene?'已恢复内置'+view+'。':'已恢复内置伞面。');
      refresh();save();draw();
    };
    tint.oninput=()=>{
      style().shade=Number(tint.value);
      id('rain-shade-value').textContent=tint.value+'%';draw();save();
    };
    return {refresh,restore,reset,issue,sync,preview,reader,rewind};
  }
  return {create,videoReader};
})();
