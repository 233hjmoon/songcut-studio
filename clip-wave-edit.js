(function () {
  "use strict";
  const {slice, splice} = window.SongcutAudioSegments;
  window.editClipWave = async function (file, duration, apply, recording) {
    const dlg = document.createElement("dialog");
    dlg.className = "wave-edit";
    dlg.setAttribute("aria-label", "伴奏波形编辑");
    dlg.innerHTML = `<header><h2>伴奏波形编辑</h2><button data-action="close">关闭</button></header>
      <p class="wave-file"></p><canvas tabindex="0" aria-label="拖动选取音频，单击放置播放头"></canvas>
      <p class="wave-clock" aria-live="polite"></p>
      <div class="wave-actions">
      <button data-action="copy" title="Ctrl+C">复制</button><button data-action="cut" title="Ctrl+X">剪切</button>
      <button data-action="paste" title="Ctrl+V">粘贴</button><button data-action="crop" title="Ctrl+T">裁切到选区</button>
      <button data-action="delete" title="Delete">删除</button><button data-action="undo" title="Ctrl+Z">撤销</button>
      <button data-action="play" title="空格">试听</button><button data-action="apply">应用到伴奏轨</button></div>`;
    const canvas = dlg.querySelector("canvas"), clock = dlg.querySelector(".wave-clock");
    let muteGate, preview, generation = 0, previewing = false, applying = false;
    if (recording) {
      dlg.setAttribute("aria-label","录播原声与画面编辑");
      dlg.querySelector("h2").textContent="录播原声与画面编辑";
      dlg.querySelector('[data-action="apply"]').textContent="用编辑结果替换当前选段";
      dlg.querySelector('[data-action="play"]').textContent="试看";
      preview=document.createElement("video");
      preview.style.cssText="display:block;height:18vh;max-width:100%;margin:0 auto 10px";
      preview.src=recording.url;
      if(recording.mutes?.length)muteGate=window.SongcutMutes.gate(preview,()=>recording.mutes);
      canvas.before(preview);
    }
    dlg.querySelector(".wave-file").textContent = file.name;
    document.body.append(dlg);
    let ctx, buffer, parts = [], clipboard = [], history = [], from = 0, to = 0, pointer, anchor;
    let nodes = [], timer, peaks, width, dirty = false;
    const count = () => parts.reduce((n,p) => n+p.end-p.start,0);
    function stop() { generation++; previewing=false; preview?.pause(); clearTimeout(timer); for (const n of nodes) { n.onended=null; n.stop(); n.disconnect(); } nodes=[]; }
    function close() { stop(); muteGate?.dispose(); dlg.close(); dlg.remove(); if (ctx) ctx.close().catch(()=>{}); }
    dlg.oncancel = e => { e.preventDefault(); if (!applying) close(); };
    function draw() {
      const total = count(), selected = from !== to;
      for (const b of dlg.querySelectorAll("button")) {
        const k=b.dataset.action;
        b.disabled = k!=="close" && (!buffer || (["cut","copy","delete","crop"].includes(k) && !selected) ||
          (k==="paste" && !clipboard.length) || (k==="undo" && !history.length) ||
          (k==="apply" && (!dirty || !total)) || (k==="play" && !total));
      }
      if (!buffer) return;
      const w = Math.max(1,Math.round(canvas.clientWidth*devicePixelRatio));
      if (!peaks || width!==w) {
        width=w; peaks=new Float32Array(w); const data=recording ? null : buffer.getChannelData(0);
        let cursor=0;
        for (const p of parts) {
          for (let x=Math.floor(cursor*w/total); x<Math.ceil((cursor+p.end-p.start)*w/total); x++) {
            const a=Math.max(p.start,p.start+Math.floor(x*total/w)-cursor);
            const b=Math.min(p.end,p.start+Math.ceil((x+1)*total/w)-cursor);
            if (recording) { peaks[x]=Math.max(peaks[x],recording.peak((a+b)/2000,(b-a)/1000)); continue; }
            const stride=Math.max(1,Math.floor((b-a)/128));
            for(let i=a;i<b;i+=stride) peaks[x]=Math.max(peaks[x],Math.abs(data[i]));
          }
          cursor+=p.end-p.start;
        }
      }
      canvas.width=w; canvas.height=Math.round(canvas.clientHeight*devicePixelRatio);
      const g=canvas.getContext("2d"), h=canvas.height;
      g.fillStyle="#dcebe6"; g.fillRect(0,0,w,h);
      g.fillStyle="#246b5d";
      for(let x=0;x<w;x++) {const v=peaks[x]*h*.45; g.fillRect(x,h/2-v,1,Math.max(1,2*v));}
      g.fillStyle=selected?"#b76b1955":"#a03520";
      g.fillRect(from*w/(total||1),0,Math.max(2,(to-from)*w/(total||1)),h);
      const sec=n=>(n/buffer.sampleRate).toFixed(3);
      clock.textContent=(selected?"选区 "+sec(from)+" – "+sec(to):"播放头 "+sec(from))+" 秒　/　总长 "+sec(total)+" 秒";
    }
    async function action(k) {
      if (applying) { if (k==="close") recording.cancel(); return; }
      if (k==="close") return close();
      if (!buffer || dlg.querySelector('[data-action="'+k+'"]').disabled) return;
      if(k==="play" && (nodes.length || previewing)) {stop();return;}
      stop();
      if(k==="copy" || k==="cut") clipboard=slice(parts,from,to);
      if(k==="undo"){
        ({parts,from,to,dirty}=history.pop()); peaks=null;
      } else if(["crop","delete","cut","paste"].includes(k)){
        history.push({parts,from,to,dirty}); dirty=true;
        if(k==="crop"){parts=slice(parts,from,to);from=to=0;}
        else {const add=k==="paste"?clipboard:[];parts=splice(parts,from,to,add);to=from+add.reduce((n,p)=>n+p.end-p.start,0);}
        peaks=null;
      } else if(k==="play"){
        const start=from===to && from===count()?0:from;
        if (recording) {
          const seq=generation;
          previewing=true;
          try {
            for (const p of slice(parts,start,to>from?to:count())) {
              if (seq!==generation) return;
              preview.currentTime=p.start/1000;
              await preview.play();
              while (seq===generation && !preview.ended && preview.currentTime<p.end/1000)
                await new Promise(resolve=>setTimeout(resolve,12));
            }
          } catch { if(seq===generation) clock.textContent="无法试看这段录播。"; }
          if (seq===generation) stop();
          return;
        }
        let at=ctx.currentTime;
        ctx.resume();
        for(const p of slice(parts,start,to>from?to:count())){
          const n=ctx.createBufferSource();n.buffer=buffer;n.connect(ctx.destination);
          const d=(p.end-p.start)/buffer.sampleRate;n.start(at,p.start/buffer.sampleRate,d);at+=d;nodes.push(n);
        }
        timer=setTimeout(stop,(at-ctx.currentTime)*1000+100);
      } else if(k==="apply"){
        if (recording) {
          applying=true;
          dlg.querySelectorAll("button").forEach(b=>b.disabled=b.dataset.action!=="close");
          const closeButton=dlg.querySelector('[data-action="close"]');
          closeButton.textContent="取消应用";
          const report=text=>{clock.textContent=text;};
          try {
            await apply(parts.map(p=>[p.start/1000,p.end/1000]),report);
            close();
          } catch (error) { applying=false; closeButton.textContent="关闭"; draw(); report(error.message); }
          return;
        }
        const channels=buffer.numberOfChannels, rate=buffer.sampleRate, size=count()*channels*2;
        if (size>950000000) {clock.textContent="编辑结果超过伴奏轨的文件大小限制。";return;}
        const head=new DataView(new ArrayBuffer(44));
        for(const [off,s] of [[0,"RIFF"],[8,"WAVEfmt "],[36,"data"]]) for(let i=0;i<s.length;i++) head.setUint8(off+i,s.charCodeAt(i));
        for(const [off,v] of [[4,size+36],[16,16],[24,rate],[28,rate*channels*2],[40,size]]) head.setUint32(off,v,true);
        for(const [off,v] of [[20,1],[22,channels],[32,channels*2],[34,16]]) head.setUint16(off,v,true);
        const blobs=[head], data=Array.from({length:channels},(_,c)=>buffer.getChannelData(c));
        for(const p of parts) for(let i=p.start;i<p.end;i+=65536){
          const frames=Math.min(65536,p.end-i), chunk=new Int16Array(frames*channels);
          for(let f=0;f<frames;f++) for(let c=0;c<channels;c++){const v=Math.max(-1,Math.min(1,data[c][i+f]));chunk[f*channels+c]=Math.round(v*(v<0?32768:32767));}
          blobs.push(chunk);
        }
        apply(new File(blobs,file.name.replace(/(?:-精剪)?\.[^.]+$/,"")+"-精剪.wav",{type:"audio/wav"}));
        return close();
      }
      draw();
    }
    dlg.onclick=e=>{if(e.target.dataset.action) action(e.target.dataset.action);};
    dlg.onkeydown=e=>{
      if(applying) return;
      if(e.repeat || e.altKey) return;
      const key=e.key.toLowerCase();
      if((e.ctrlKey||e.metaKey) && key==="a" && buffer){e.preventDefault();from=0;to=count();draw();return;}
      const k=(e.ctrlKey||e.metaKey)?({c:"copy",x:"cut",v:"paste",t:"crop",z:"undo"})[key]:key==="delete"?"delete":key===" "?"play":null;
      if(k){e.preventDefault();e.stopPropagation();action(k);}
    };
    const frame=e=>Math.round(count()*Math.max(0,Math.min(1,(e.clientX-canvas.getBoundingClientRect().left)/canvas.clientWidth)));
    canvas.onpointerdown=e=>{if(applying||!buffer||e.button||pointer!=null)return;stop();canvas.focus();pointer=e.pointerId;canvas.setPointerCapture(pointer);from=to=anchor=frame(e);draw();};
    canvas.onpointermove=e=>{if(e.pointerId!==pointer)return;const n=frame(e);from=Math.min(n,anchor);to=Math.max(n,anchor);draw();};
    canvas.onpointerup=e=>{canvas.onpointermove(e);pointer=null;};
    canvas.onpointercancel=()=>{pointer=null;};
    dlg.showModal(); draw(); clock.textContent="正在读取音频…";
    if (recording) {
      buffer={sampleRate:1000};
      parts=recording.ranges.map(([a,b])=>({source:0,start:Math.round(a*1000),end:Math.round(b*1000)}));
      preview.currentTime=parts[0].start/1000;
      draw();canvas.focus();return;
    }
    try {
      ctx=new AudioContext();
      const data=await file.arrayBuffer();
      if (!dlg.isConnected) return;
      buffer=await ctx.decodeAudioData(data);
      if (!dlg.isConnected) return;
      parts=[{source:0,start:0,end:buffer.length}];draw();canvas.focus();
    } catch {if(dlg.isConnected)clock.textContent="无法解码这份音频，请尝试 WAV 或 MP3。";}
  };
})();
