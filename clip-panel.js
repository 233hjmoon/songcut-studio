(function (root) {
  "use strict";

  const MIN_DURATION = 0.1;
  const MAX_DURATION = 3600;
  const MAX_SIZE = 8_000_000_000;
  const MAX_ACCOMPANIMENT_SIZE = 1_000_000_000;

  function parseTime(text) {
    const parts = String(text).trim().split(":");
    if (parts.length > 3 || !/^\d+(?:\.\d{1,3})?$/.test(parts.at(-1))) return NaN;
    const seconds = Number(parts.pop());
    if (!parts.length) return seconds;
    if (seconds >= 60 || parts.some(part => !/^\d+$/.test(part))) return NaN;
    const minutes = Number(parts.pop());
    if (!parts.length) return minutes * 60 + seconds;
    if (minutes >= 60) return NaN;
    return Number(parts[0]) * 3600 + minutes * 60 + seconds;
  }

  function formatTime(seconds) {
    const ms = Math.max(0, Math.round(seconds * 1000));
    const pad = value => String(value).padStart(2, "0");
    const hours = Math.floor(ms / 3600000);
    const clock = pad(Math.floor(ms / 60000) % 60) + ":" + pad(Math.floor(ms / 1000) % 60);
    return (hours ? pad(hours) + ":" : "") + clock + "." + String(ms % 1000).padStart(3, "0");
  }

  function validateRange(start, end, duration) {
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "请输入秒数或时间码，如 02:35.250。";
    if (start < 0 || end > duration) return "选段时间须在录播范围内。";
    const length = Math.round((end - start) * 1000000) / 1000000;
    if (length < MIN_DURATION) return "终点须比起点至少晚 0.1 秒。";
    if (length > MAX_DURATION) return "单段最长 60 分钟，请缩短选段。";
    return "";
  }

  function uploadMedia(url, file, signal, progress) {
    return new Promise((resolve, reject) => {
      const request = new XMLHttpRequest();
      const abort = () => request.abort();
      request.open("POST", url);
      request.setRequestHeader("Content-Type", "application/octet-stream");
      request.upload.addEventListener("progress", event => {
        if (event.lengthComputable && event.total) progress(event.loaded / event.total);
      });
      request.addEventListener("loadend", () => signal.removeEventListener("abort", abort), { once: true });
      request.addEventListener("abort", () => reject(new DOMException("剪辑已取消", "AbortError")), { once: true });
      request.addEventListener("error", () => reject(new Error("无法把素材送到本机剪辑服务。")), { once: true });
      request.addEventListener("load", () => {
        let response;
        try { response = JSON.parse(request.responseText); } catch (_) {}
        if (request.status === 200 && response?.received === file.size) resolve();
        else reject(new Error(response?.error || "素材文件未完整接收。"));
      }, { once: true });
      if (signal.aborted) return reject(new DOMException("剪辑已取消", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      request.send(file);
    });
  }

  function attach({ api, onImport, confirmImport, isLocked, onBusyChange, concertHost }) {
    const get = name => document.getElementById("clip-" + name);
    const video = get("video"), picker = get("file");
    const startInput = get("start"), endInput = get("end"), seek = get("seek");
    const play = get("play"), send = get("send"), feedback = get("status"), meter = get("progress");
    const rail = get("rail");
    const cuts = [], cutHistory = [];
    let accompanimentFile, accompanimentUrl, originalMuted = null, previewSequence = 0;
    const cutStart = get("cut-start"), cutEnd = get("cut-end");
    const accompaniment = get("accompaniment-player"), audioPicker = get("accompaniment"), audioStart = get("accompaniment-start");
    let file, objectUrl, duration = 0, task, playingSegment = false, desk;
    let prepared = null;
    const importInfo = get("import-info"), importProgress = get("import-progress");
    const waves = root.SongcutClipWaveform.attach({ api, upload: uploadMedia, onSeek: seekTo });

    const clipPreview = rail.closest(".clip-preview");
    const T=root.SongcutClipTools,UI=root.ClipToolsUI,listen=UI.listener(api);
    const processed=new Audio();
    let preparing=false;
    const markMode = { gain:get("drag-gain"), range: get("drag-range"), cut: get("drag-cut"), mute: get("drag-mute") };
    const C=root.SongcutConcert, M=root.SongcutMutes;
    const dragHelp=clipPreview.querySelector(".clip-drag-help"), defaultHelp=dragHelp.textContent;
    let dragMode = "range", dragDraft = null;

    const ruler = get("ruler"), block = get("audio-block"), overview = get("overview-window");
    const audioPlot = get("wave-accompaniment").querySelector(".clip-wave-plot");
    const moveAudio = get("move-audio"), alignAudio = get("align-audio");
    function setAudioMoveMode(enabled) {
      if(enabled&&["mute","gain"].includes(dragMode))markMode.range.click();
      moveAudio.setAttribute("aria-pressed", String(enabled));
      audioPlot.classList.toggle("move-audio", enabled);
    }
    const movingAudio = () => moveAudio.getAttribute("aria-pressed") === "true";
    moveAudio.addEventListener("click", () => setAudioMoveMode(!movingAudio()));
    alignAudio.addEventListener("click", () => {
      const [start, end] = pickedRange();
      const position = video.currentTime;
      if (position < start || position >= end || cuts.some(([a,b]) => position >= a && position < b)) {
        return tell("请先把播放头放在选段内要保留的位置。", true);
      }
      audioStart.value = signedTime(-editedElapsed(start, position));
      updateRange();
    });
    let windowRange = null, loop = false;
    const visible = () => windowRange || [0, duration];
    const clamp = (n, low, high) => Math.max(low, Math.min(high, n));
    const signedTime = n => (n < 0 ? "-" : "") + formatTime(Math.abs(n));
    function audioOffset() {
      const text = audioStart.value.trim();
      return text.startsWith("-") ? -parseTime(text.slice(1)) : parseTime(text);
    }
    function setWindow(start, span) {
      if (!duration || task) return;
      const width = clamp(span, Math.min(duration, .2), duration);
      const first = clamp(start, 0, duration - width);
      windowRange = width >= duration ? null : [first, first + width];
      paintDesk(); showDragRange();
      waves.update({duration, range:pickedRange(), cuts, offset:audioOffset(), viewport:visible(), locked:!!task});
    }
    // The overview controls the viewport. The ruler addresses time inside that viewport.
    let navigation;
    const zoomBox = get("zoom-box");
    function zoneFor(x, bounds) {
      const [a,b]=visible();
      const left=bounds.left+bounds.width*a/duration, right=bounds.left+bounds.width*b/duration;
      const grip=Math.min(8,(right-left)/3);
      if (Math.abs(x-left)<=grip) return "left";
      if (Math.abs(x-right)<=grip) return "right";
      return x>=left && x<=right ? "pan" : "center";
    }
    function navigate(e) {
      const g = navigation;
      if (!g || g.id!==e.pointerId) return;
      const t = g.base + clamp((e.clientX-g.box.left)/g.box.width,0,1)*g.scale;
      const delta=(e.clientX-g.x)*g.scale/g.box.width;
      const min=Math.min(.2,duration);
      if (g.mode==="zoom") {
        const pct=v => 100*(v-g.base)/g.scale;
        zoomBox.style.left=pct(Math.min(t,g.time))+"%";
        zoomBox.style.width=Math.abs(pct(t)-pct(g.time))+"%";
      } else if (g.mode==="seek") seekTo(t);
      else if (g.mode==="left") {
        const left=clamp(g.start+delta,0,g.end-min);
        setWindow(left,g.end-left);
      } else if (g.mode==="right") setWindow(g.start,clamp(g.end+delta,g.start+min,duration)-g.start);
      else if (g.mode==="center") setWindow(t-(g.end-g.start)/2,g.end-g.start);
      else setWindow(g.start+(g.mode==="hand" ? -delta : delta),g.end-g.start);
      return t;
    }
    for (const surface of [rail,ruler,...clipPreview.querySelectorAll(".clip-wave-plot")]) {
      const isRail=surface===rail, isRuler=surface===ruler;
      surface.addEventListener("pointerdown",e => {
        if (!duration || task || navigation || (!isRail && !isRuler && e.button!==1)) return;
        if (e.button===0 && e.target.closest("button")) return;
        const box=surface.getBoundingClientRect(), [start,end]=visible();
        const base=isRail ? 0 : start, scale=isRail ? duration : end-start;
        const mode=e.button===2 ? "zoom" : e.button===1 ? "hand" : isRail ? zoneFor(e.clientX,box) : "seek";
        if (e.button>2 || !box.width) return;
        e.preventDefault();
        const time=base+clamp((e.clientX-box.left)/box.width,0,1)*scale;
        navigation={surface,id:e.pointerId,x:e.clientX,time,base,scale,start,end,mode,box};
        surface.setPointerCapture(e.pointerId);
        if (mode==="zoom") { surface.append(zoomBox); zoomBox.hidden=false; }
        navigate(e);
      });
      if (isRail || isRuler) surface.oncontextmenu=e=>e.preventDefault();
      surface.addEventListener("auxclick",e=>{if(e.button===1)e.preventDefault();});
    }
    rail.addEventListener("pointermove",e=>{
      if (!duration || navigation) return;
      const zone=zoneFor(e.clientX,rail.getBoundingClientRect());
      rail.style.cursor=zone==="pan" ? "grab" : zone==="center" ? "pointer" : "ew-resize";
    });
    function finishNav() {
      if (!navigation) return;
      const {surface,id}=navigation;
      navigation=null;
      zoomBox.hidden=true;
      if (surface.hasPointerCapture(id)) surface.releasePointerCapture(id);
    }
    document.addEventListener("pointermove",navigate,true);
    document.addEventListener("pointerup",e=>{
      if (navigation?.id!==e.pointerId) return;
      const {mode,time,x} = navigation;
      const t=navigate(e);
      finishNav();
      if (mode==="zoom" && Math.abs(e.clientX-x)>=3) setWindow(Math.min(time,t),Math.abs(t-time));
    },true);
    document.addEventListener("pointercancel",e=>{if(navigation?.id===e.pointerId) finishNav();},true);
    window.addEventListener("blur",finishNav);
    document.addEventListener("keydown",e=>{if(navigation && e.key==="Escape") finishNav();});

    get("zoom-range").onclick = () => {
      const [a,b] = pickedRange();
      if (b > a) {
        setWindow(a, b-a);

      }
    };
    get("zoom-full").onclick = () => setWindow(0, duration);
    get("loop").onclick = () => {
      loop = !loop;
      get("loop").setAttribute("aria-pressed", String(loop));
    };
    clipPreview.addEventListener("wheel", event => {
      if (!duration || task || !event.target.closest(".clip-waveforms,#clip-ruler,#clip-rail")) return;
      event.preventDefault();
      if(muteLayers.some(m=>m.dragging()))return;
      const [a,b] = visible(), span = b-a;
      const box = ruler.getBoundingClientRect();
      const fraction = clamp((event.clientX-box.left)/box.width, 0, 1);
      if (event.shiftKey || Math.abs(event.deltaX)>Math.abs(event.deltaY))
        return setWindow(a + Math.sign(event.deltaX || event.deltaY)*span/8, span);
      const next = clamp(span * (event.deltaY < 0 ? .8 : 1.25), Math.min(.2,duration), duration);
      const center = event.target.closest("#clip-rail") ? fraction*duration : a+fraction*span;
      setWindow(center-fraction*next, next);
    }, {passive:false});

    // Convert a position in the edited output back to the recording's clock.
    function sourceAt(start, elapsed) {
      let pos = start + elapsed;
      for (const [a,b] of cuts) {
        if (pos < a) break;
        pos += b-a;
      }
      return pos;
    }
    const rawMutes=i=>desk?.getMutes(i)??M.empty;
    const rawGains=i=>desk?.getGains(i)??T.empty;
    const muteLayers=[get("wave-source").querySelector(".clip-wave-plot"),audioPlot].flatMap((surface,i)=>{
      const common={
      count:1,view:visible,fmt:formatTime,
      active:()=>dragMode==="mute"&&!!duration,
      ready:(_,restore)=>{
        if(!desk?.canMute())return false;
        if(!restore&&i&&!accompanimentFile){tell("请先选择伴奏。",true);return false}
        return true;
      },
      pause:pausePreview,seek:seekTo,
      help:text=>{dragHelp.textContent=text},
      };
      return [M.bind(surface,{...common,list:()=>rawMutes(i),commit:(_,list)=>{
        if(desk.setMutes(i,list))tell((i?"伴奏":"录播原声")+(list.length?" · "+list.length+" 个静音区":" · 已恢复声音"));
      }}),UI.gainLayer(surface,{...common,
        active:()=>dragMode==="gain"&&!!duration,list:()=>rawGains(i),
        commit:(_,list)=>{if(desk.setGains(i,list))tell((i?"伴奏":"录播原声")+" · 已调整区间音量")}
      })];
    });
    function drawMutes(){for(const layer of muteLayers)layer.draw()}
    M.gate(video,()=>desk?.mixing()?M.empty:rawMutes(0));
    let backingMutes=[];
    M.gate(accompaniment,()=>backingMutes,()=>accompaniment.currentTime-audioOffset());
    function paintDesk() {
      drawMutes();
      const [a,b] = visible(), span = b-a || 1;
      const [first,last] = pickedRange();
      const percent = t => 100*clamp((t-a)/span,0,1);
      const tickLayer=get("ticks");
      const target=span/Math.max(1,ruler.clientWidth/100);
      const step=[.001,.002,.005,.01,.02,.05,.1,.2,.5,1,2,5,10,15,30,60,120,300,600,900,1800,3600,7200,14400,21600,43200,86400,172800,604800].find(v=>v>=target) || 604800;
      const fragment=document.createDocumentFragment();
      const minor=step/5;
      for (let i=Math.ceil(a/minor-1e-7); duration && i*minor<=b+1e-7; i++) {
        const label=document.createElement("i");
        label.style.left=percent(i*minor)+"%";
        if (i%5===0) { label.className="major"; label.textContent=formatTime(i*minor); }
        fragment.append(label);
      }
      tickLayer.replaceChildren(fragment);
      for (const [id,t] of [["left",first],["right",last]]) {
        const handle = get("edge-"+id);
        handle.hidden = !duration || !Number.isFinite(t) || t<a || t>b;
        handle.disabled = !!task;
        handle.style.left = percent(t)+"%";
      }
      overview.style.left = (duration ? 100*a/duration : 0)+"%";
      overview.style.width = (duration ? 100*span/duration : 100)+"%";
      const offset = audioOffset();
      const begins = sourceAt(first,Math.max(0,-offset));
      const ends = Math.min(last,sourceAt(first,accompaniment.duration-offset));
      block.hidden = !accompanimentFile || !Number.isFinite(ends+begins) || ends<=a || begins>=b || ends<=begins;
      block.style.left = percent(begins)+"%";
      block.style.width = Math.max(0,percent(ends)-percent(begins))+"%";
      block.disabled = !!task;
      block.textContent = (accompanimentFile?.name || "") + "　" + (offset<=0 ? "+" : "−") + Math.abs(offset).toFixed(3)+" 秒";
      get("zoom-range").disabled = !duration || !(last>first) || !!task;
      get("zoom-full").disabled = !windowRange || !!task;
    }
    new ResizeObserver(()=>{ if (ruler.clientWidth) paintDesk(); }).observe(ruler);
    // The title and move tool both adjust the same offset used by preview and export.
    for (const grip of [get("edge-left"),get("edge-right"),block,audioPlot]) {
      const isAudio = grip === block || grip === audioPlot;
      let gesture;
      const field = isAudio ? audioStart : grip===get("edge-left") ? startInput : endInput;
      const initialTime = () => isAudio ? (Number.isFinite(audioOffset()) ? audioOffset() : 0) : parseTime(field.value);
      function change(origin,delta) {
        if (isAudio) {
          const [start,end] = pickedRange();
          field.value = signedTime(clamp(origin-delta, -Math.max(0,keptDuration(start,end)-.001), accompaniment.duration-.001));
        } else {
          const [start,end] = pickedRange();
          const low = field===startInput ? 0 : Math.max(start+.1,(cuts.at(-1)?.[1] ?? start)+.1);
          const high = field===endInput ? duration : Math.min(end-.1,(cuts[0]?.[0] ?? end)-.1);
          field.value = formatTime(clamp(origin+delta,low,high));
        }
        updateRange();
      }
      grip.addEventListener("pointerdown", e => {
        if (e.button || !e.isPrimary || !duration || task || gesture) return;
        if (isAudio && (moveAudio.disabled || (grip === audioPlot && !movingAudio()))) return;
        e.preventDefault();
        grip.focus({preventScroll:true});
        pausePreview();
        const [a,b] = visible();
        gesture = {id:e.pointerId, x:e.clientX, time:initialTime(), value:field.value, unit:(b-a)/ruler.clientWidth, at:a+(e.clientX-ruler.getBoundingClientRect().left)*(b-a)/ruler.clientWidth};
        grip.setPointerCapture(e.pointerId);
      });
      function moveGrip(e) {
        if (gesture?.id!==e.pointerId) return;
        const delta=(e.clientX-gesture.x)*gesture.unit;
        if (isAudio) {
          const start=parseTime(startInput.value);
          const anchor=grip === audioPlot ? gesture.at : sourceAt(start,Math.max(0,-gesture.time));
          change(gesture.time,editedElapsed(start,anchor+delta)-editedElapsed(start,anchor));
        } else change(gesture.time,delta);
      }
      document.addEventListener("pointermove", moveGrip, true);
      function finish(cancel) {
        if (!gesture) return;
        const {value,id} = gesture;
        gesture = null;
        if (grip.hasPointerCapture(id)) grip.releasePointerCapture(id);
        if (cancel) { field.value=value; updateRange(); }
      }
      document.addEventListener("pointerup", e => {
        if (gesture?.id !== e.pointerId) return;
        moveGrip(e); finish(false);
      }, true);
      document.addEventListener("pointercancel", e => { if (gesture?.id === e.pointerId) finish(true); }, true);
      window.addEventListener("blur", () => finish(true));
      grip.onkeydown = e => {
        if (e.key==="Escape") return finish(true);
        if (isAudio && (moveAudio.disabled || (grip === audioPlot && !movingAudio()))) return;
        if (e.key!=="ArrowLeft" && e.key!=="ArrowRight") return;
        e.preventDefault();
        change(initialTime(),(e.key==="ArrowLeft" ? -1 : 1)*(e.shiftKey ? .1 : .01));
      };
    }

    function showDragRange() {
      const pendingCut = dragMode === "cut" && [parseTime(cutStart.value), parseTime(cutEnd.value)];
      const drawn = dragDraft || pendingCut;
      const hasSelection = duration > 0 && drawn && drawn.every(Number.isFinite) && drawn[1] > drawn[0];
      if (hasSelection) {
        const percent = value => 100 * Math.max(0, Math.min(duration, value)) / duration;
        const [a,b] = visible();
        const pos = t => 100*clamp((t-a)/(b-a || 1),0,1);
        clipPreview.style.setProperty("--wave-in",pos(drawn[0])+"%");
        clipPreview.style.setProperty("--wave-width",(pos(drawn[1])-pos(drawn[0]))+"%");
        clipPreview.style.setProperty("--clip-drag-in", percent(drawn[0]) + "%");
        clipPreview.style.setProperty("--clip-drag-width", (percent(drawn[1]) - percent(drawn[0])) + "%");
        clipPreview.dataset.clipDragActive = dragMode;
      } else {
        delete clipPreview.dataset.clipDragActive;
      }
    }

    function selectByDrag(values) {
      const [first, last] = values.map(value => Math.round(value * 1000) / 1000);
      if (validateRange(first, last, duration)) {
        return tell("请拖出至少 0.1 秒、最长 60 分钟的区间。", true);
      }
      const fields = dragMode === "cut" ? [cutStart, cutEnd] : [startInput, endInput];
      fields[0].value = formatTime(first);
      fields[1].value = formatTime(last);
      seekTo(first);
      updateRange();
      if (dragMode === "cut") {
        const [start, end] = pickedRange();
        const valid = Number.isFinite(keptDuration(start, end, [...cuts, [first, last]]));
        tell(valid ? "已标记删除区间，点击「删除该区间」应用。" :
          "删除区间须在选段内且互不重叠，每个保留段至少 0.1 秒。", !valid);
      }
    }

    for (const mode of Object.keys(markMode)) {
      markMode[mode].addEventListener("click", () => {
        dragMode = mode;
        for(const [key,button] of Object.entries(markMode))button.setAttribute("aria-pressed",String(mode===key));
        if(mode==="mute"||mode==="gain")setAudioMoveMode(false);
        dragHelp.textContent=mode==="mute"?M.hint:mode==="gain"?UI.gainHint:defaultHelp;
        drawMutes();
        if (mode === "cut") get("precision").open = true;
        const side = get("precision").closest(".clip-side");
        if (side.scrollHeight > side.clientHeight) {
          const bottom = get("add-cut").getBoundingClientRect().bottom;
          side.scrollTop = mode === "cut" ? side.scrollTop + bottom - side.getBoundingClientRect().bottom + 16 : 0;
        }
        showDragRange();
      });
    }
    for (const field of [cutStart, cutEnd]) field.addEventListener("input", showDragRange);
    for (const surface of clipPreview.querySelectorAll(".clip-range-track")) {
      root.SongcutClipRangeDrag.bind(surface, {
        getDuration: () => visible()[1]-visible()[0],
        getOrigin: () => visible()[0], isReady: () => !["mute","gain"].includes(dragMode) && duration > 0 && !task && !isLocked() &&
          !(surface === audioPlot && movingAudio() && !moveAudio.disabled),
        onBegin: pausePreview, onSeek: seekTo,
        onDraft: range => { dragDraft = range; showDragRange(); },
        onSelect: selectByDrag,
      });
    }


    function tell(message = "", error = false) {
      feedback.textContent = message;
      feedback.classList.toggle("clip-error", error);
    }

    function pickedRange() {
      return [parseTime(startInput.value), parseTime(endInput.value)];
    }

    function refresh() {
      desk?.refresh();
      const [start, end] = pickedRange();
      const ready = duration > 0 && !task;
      const valid = ready && !previewError(start, end);
      const setPercent = (name, value) => rail.style.setProperty(name, (duration && Number.isFinite(value) ?
        100 * Math.max(0, Math.min(value, duration)) / duration : 0) + "%");
      setPercent("--clip-in", start);
      setPercent("--clip-out", Math.max(start, end));
      const edited = keptDuration(start, end);
      get("length").textContent = valid ? formatTime(edited) : "–";
      renderPrecision(ready);
      markMode.range.disabled = markMode.cut.disabled = markMode.mute.disabled = markMode.gain.disabled = Boolean(task);
      showDragRange();
      waves.update({ duration, range: [start, end], cuts, offset: audioOffset(), viewport: visible(), locked: Boolean(task) });
      paintDesk();
      picker.disabled = Boolean(task);
      [startInput, endInput, seek, get("set-start"), get("set-end")].forEach(control => { control.disabled = !ready; });
      [play, send, get("send-timing")].forEach(control => { control.disabled = !valid; });
      play.textContent = preparing ? "取消准备" : playingSegment && !video.paused ? "暂停选段" : cuts.length || accompanimentFile ? "试听精剪" : "试听选段";
      get("close").textContent = task?.importing ? "取消导入" : task ? "取消剪辑" : "清空录播";
      get("close").disabled = (!file && !task) || Boolean(task?.controller.signal.aborted);
    }

    function resetSource() {
      listen.reset();desk?.reset();
      if(accompanimentFile)clearAccompaniment();
      windowRange = null;
      cutHistory.length = 0;
      pausePreview();
      cuts.length = 0;
      cutStart.value = cutEnd.value = "";
      duration = 0;
      file = null;
      prepared = null;
      importInfo.hidden = importProgress.hidden = true;
      importInfo.textContent = "";
      waves.reset("source");
      waves.move(0);
      video.pause();
      video.removeAttribute("src");
      video.load();
      if (objectUrl?.startsWith("blob:")) URL.revokeObjectURL(objectUrl);
      objectUrl = null;
      video.hidden = true;
      get("empty").hidden = false;
      get("filename").textContent = "尚未选择视频";
      get("clock").textContent = "00:00.000";
      get("total").textContent = "00:00.000";
      seek.max = 0;
      seek.value = 0;
      startInput.value = endInput.value = "00:00.000";
      refresh();
    }

    function leave() {
      if (task) {
        task.controller.abort();
        tell(task.importing ? "正在取消导入……" : "正在取消剪辑……");
        refresh();
        return;
      }
      resetSource();
      tell();
    }

    function importNotice(text, error=false) {
      importInfo.hidden = !text;
      importInfo.classList.toggle("clip-error", error);
      importInfo.textContent = text;
    }

    // Decode a frame before replacing the active recording or its cut history.
    function verifyPreview(url, signal) {
      signal.throwIfAborted();
      return new Promise((resolve, reject) => {
        const probe = document.createElement("video");
        const abort = () => finish(signal.reason);
        const timer = setTimeout(() => finish(Error("读取预览超时，请重试。")), 30000);
        function finish(error) {
          clearTimeout(timer);
          signal.removeEventListener("abort", abort);
          probe.onerror = probe.onloadeddata = null;
          probe.removeAttribute("src");
          probe.load();
          if (error) reject(error); else resolve();
        }
        signal.addEventListener("abort", abort, {once:true});
        probe.muted = true;
        probe.preload = "auto";
        probe.onerror = () => finish(Error("浏览器无法播放转换后的录播，请检查源文件。"));
        probe.onloadeddata = () => finish(probe.videoWidth && Number.isFinite(probe.duration) && probe.duration>0 ?
          null : Error("预览画面或时长无效。"));
        probe.src = url;
      });
    }

    async function importRecording(selected, container) {
      const controller = new AbortController(), signal = controller.signal;
      const modes = {copy:"无损转封装",audio:"音频转 AAC，画面保留原编码",video:"画面转 H.264",both:"画面转 H.264，音频转 AAC"};
      const panel = document.getElementById("workspace-clip");
      const controls = panel.querySelectorAll("#cc-bar,#cc-desk,#cc-library,.clip-editor,.clip-audio-desk");
      let path, accepted = false;
      const cancel = () => {
        if (path && !accepted) fetch(path+"/cancel",{method:"POST",keepalive:true}).catch(()=>{});
      };
      const abort = () => controller.abort();
      window.addEventListener("pagehide",abort);
      task = {controller, importing:true};
      desk?.stop(); pausePreview(); onBusyChange(true);
      controls.forEach(node => node.inert = true);
      refresh();
      importProgress.hidden = false; importProgress.value = 0;
      importNotice("正在检查本机录播服务…");
      try {
        const status = await api("/api/status",{signal});
        if (!status.recordingImport) throw Error("请先保存工程，关闭并重新启动 8772 制作台以启用录播导入。");
        if (!status.available) throw Error("找不到内置 FFmpeg，请检查制作台目录。");
        const {id} = await api("/api/waveforms", {method:"POST",headers:{"Content-Type":"application/json"},
          body:JSON.stringify({kind:"source",container})});
        path = "/api/waveforms/"+id;
        signal.throwIfAborted();
        await uploadMedia(path+"/media", selected, signal, v=>{
          importProgress.value=v*.35;
          importNotice("读取 "+container.toUpperCase()+" 到本机缓存 · "+Math.round(v*100)+"%");
        });
        await api(path+"/prepare",{method:"POST",signal});
        let state;
        for (;;) {
          state = await api(path+"/status",{signal});
          if (state.state==="ready") break;
          if (state.state!=="converting") throw Error(state.error||"录播处理已停止。");
          importProgress.value=.35+.62*(state.progress||0);
          importNotice((modes[state.conversion]||"分析音视频编码")+" · "+Math.round(state.progress*100)+"%");
          await new Promise(resolve=>setTimeout(resolve,250));
        }
        const url = new URL(path+"/preview.mp4", location.href).href;
        importNotice("正在校验预览画面…");
        await verifyPreview(url, signal);
        signal.throwIfAborted();
        resetSource();
        prepared = {id,path};
        file = selected;
        objectUrl = url;
        get("filename").textContent=file.name;
        video.src=url;
        accepted=true;
        importNotice(container.toUpperCase()+" · "+(state.conversion==="copy"?"无损转封装完成":modes[state.conversion]+" · 已就绪"));
        tell("正在读取录播……");
      } catch (e) {
        const text = (signal.aborted?"已取消导入":e.message||"录播导入失败").replace(/。$/,"")+(file?" · 已保留原录播和选段":"");
        importNotice(text,!signal.aborted);
        tell(text,!signal.aborted);
      } finally {
        window.removeEventListener("pagehide",abort);
        cancel();
        task=null;importProgress.hidden=true;
        controls.forEach(node=>node.inert=false);
        onBusyChange(false);refresh();
      }
    }
    window.addEventListener("pagehide",event=>{
      if(!event.persisted&&prepared)fetch(prepared.path+"/cancel",{method:"POST",keepalive:true}).catch(()=>{});
    });
    get("close").addEventListener("click", leave);
    picker.addEventListener("change", () => {
      const selected = picker.files?.[0];
      picker.value = "";
      if (!selected || task) return;
      if (!selected.size || selected.size > MAX_SIZE) {
        tell("请选择大小在 8 GB 以内的有效录播。", true);
        return;
      }
      const container = selected.name.match(/\.(flv|mkv|ts|mts|m2ts)$/i)?.[1].toLowerCase();
      if (container) return importRecording(selected, container);
      resetSource();
      file = selected;
      objectUrl = URL.createObjectURL(file);
      get("filename").textContent = file.name;
      video.src = objectUrl;
      tell("正在读取录播……");
    });
    video.addEventListener("loadedmetadata", () => {
      if (!file || video.src !== objectUrl) return;
      if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) {
        tell("无法读取这份录播的画面或时长。", true);
        return;
      }
      duration = Math.floor(video.duration * 1000) / 1000;
      video.hidden = false;
      get("empty").hidden = true;
      seek.max = duration;
      startInput.value = formatTime(0);
      endInput.value = formatTime(duration);
      get("total").textContent = formatTime(duration);
      tell(validateRange(0, duration, duration));
      waves.load("source", file, video.duration, prepared);
      desk?.open(file,duration);
      refresh();
    });
    video.addEventListener("error", () => {
      if (!file || video.src !== objectUrl) return;
      duration = 0;
      video.hidden = true;
      get("empty").hidden = false;
      tell("浏览器无法预览这份录播。请试用 H.264 编码的 MP4。", true);
      refresh();
    });
    video.addEventListener("timeupdate", () => {
      seek.value = video.currentTime;
      get("clock").textContent = formatTime(video.currentTime);
      waves.move(video.currentTime);
    });
    video.addEventListener("play", refresh);
    const onPause = () => {
      if (loop && playingSegment && video.ended) {
        stopPreview(); play.click(); return;
      }
      if (video.paused) { stopPreview(); refresh(); }
    };
    video.addEventListener("pause", onPause);
    video.addEventListener("ended", onPause);
    function seekTo(seconds) {
      if (!duration || task) return;
      pausePreview();
      video.currentTime = seconds;
      seek.value = seconds;
      waves.move(seconds);
      get("clock").textContent = formatTime(seconds);
    }
    seek.addEventListener("input", () => seekTo(Number(seek.value)));

    function updateRange() {
      pausePreview();
      const error = duration ? previewError(...pickedRange()) : "";
      tell(error, Boolean(error));
      refresh();
    }
    for (const input of [startInput, endInput]) {
      input.addEventListener("input", updateRange);
      input.addEventListener("change", () => {
        const time = parseTime(input.value);
        if (Number.isFinite(time)) input.value = formatTime(time);
        updateRange();
      });
    }
    const setMark = input => {
      input.value = formatTime(Math.min(video.currentTime, duration));
      updateRange();
    };
    get("set-start").addEventListener("click", () => setMark(startInput));
    get("set-end").addEventListener("click", () => setMark(endInput));
    function keptDuration(start, end, ranges = cuts) {
      const sorted = [...ranges].sort((a, b) => a[0] - b[0]);
      const millis = seconds => Math.round(seconds * 1000);
      let cursor = start;
      let removed = 0;
      for (const [first, last] of sorted) {
        if (![first, last].every(Number.isFinite) || millis(last - first) < 100 ||
            millis(first - cursor) < 100 || millis(end - last) < 100) return NaN;
        removed += last - first;
        cursor = last;
      }
      return end - start - removed;
    }

    function previewError(start, end) {
      const baseError = validateRange(start, end, duration);
      if (baseError) return baseError;
      if (!Number.isFinite(keptDuration(start, end))) {
        return "删除区间须在选段内且不重叠，每个保留段至少 0.1 秒。可调整起止点或恢复区间。";
      }
      if (!accompanimentFile) return "";
      if (accompaniment.error) return "无法读取这份伴奏，请换用 MP3、WAV 或其他浏览器可读音频。";
      if (!Number.isFinite(accompaniment.duration)) return "正在读取伴奏，请稍候。";
      const offset = audioOffset();
      if (!Number.isFinite(offset) || offset >= accompaniment.duration || -offset >= keptDuration(start,end)) return "伴奏起点须在伴奏时长内。";
      return "";
    }

    function renderPrecision(ready) {
      [cutStart, cutEnd, get("add-cut"), get("mark-cut-start"), get("mark-cut-end")].forEach(node => {
        node.disabled = !ready;
      });
      const [rangeStart, rangeEnd] = pickedRange();
      const canPlace = ready && accompanimentFile && Number.isFinite(accompaniment.duration) &&
        keptDuration(rangeStart, rangeEnd) >= .1;
      moveAudio.disabled = alignAudio.disabled = !canPlace;
      get("edit-wave").disabled = !accompanimentFile || !Number.isFinite(accompaniment.duration) || !!task;
      get("edit-source").disabled = !ready || !!validateRange(rangeStart,rangeEnd,duration) ||
        !Number.isFinite(keptDuration(rangeStart,rangeEnd));
      audioPicker.disabled = Boolean(task);
      get("remove-accompaniment").disabled = !accompanimentFile || Boolean(task);
      audioStart.disabled = !accompanimentFile || Boolean(task);
      const list = get("cut-list");
      const overlay = get("cuts-overlay");
      list.hidden = !cuts.length;
      list.replaceChildren();
      overlay.replaceChildren();
      for (const [index, [first, last]] of cuts.entries()) {
        const entry = document.createElement("li");
        const time = document.createElement("span");
        time.textContent = formatTime(first) + "–" + formatTime(last);
        const restore = document.createElement("button");
        restore.type = "button";
        restore.className = "clip-button";
        restore.textContent = "恢复";
        restore.disabled = Boolean(task);
        restore.setAttribute("aria-label", "恢复 " + time.textContent);
        restore.addEventListener("click", () => {
          const [restored] = cuts.splice(index, 1);
          const historyIndex = cutHistory.indexOf(restored);
          if (historyIndex >= 0) cutHistory.splice(historyIndex,1);
          updateRange();
          get("add-cut").focus();
        });
        entry.append(time, restore);
        list.append(entry);
        if (duration > 0) {
          const band = document.createElement("span");
          band.className = "clip-cut-band";
          band.style.left = 100 * first / duration + "%";
          band.style.width = 100 * (last - first) / duration + "%";
          overlay.append(band);
        }
      }
    }

    function stopPreview() {
      if(preparing)listen.abort();
      preparing=false;processed.pause();
      playingSegment = false;
      ++previewSequence;
      accompaniment.pause();
      if (originalMuted !== null) {
        video.muted = originalMuted;
        originalMuted = null;
      }
    }

    function pausePreview() {
      video.pause();
      stopPreview();
    }

    function clearAccompaniment() {
      pausePreview();
      setAudioMoveMode(false);
      accompanimentFile = null;
      waves.reset("accompaniment");
      accompaniment.removeAttribute("src");
      accompaniment.load();
      if (accompanimentUrl) URL.revokeObjectURL(accompanimentUrl);
      accompanimentUrl = null;
      audioStart.value = "00:00.000";
      get("accompaniment-name").textContent = "未选择伴奏";
    }

    function editedElapsed(start, position) {
      return position - start - cuts.reduce((sum, [first, last]) =>
        sum + Math.max(0, Math.min(position, last) - first), 0);
    }

    get("mark-cut-start").addEventListener("click", () => {
      cutStart.value = formatTime(Math.min(video.currentTime, duration));
      showDragRange();
    });
    get("mark-cut-end").addEventListener("click", () => {
      cutEnd.value = formatTime(Math.min(video.currentTime, duration));
      showDragRange();
    });
    get("add-cut").addEventListener("click", () => {
      const [start, end] = pickedRange();
      const candidate = [parseTime(cutStart.value), parseTime(cutEnd.value)];
      if (cuts.length >= 24) return tell("单个选段最多删除 24 个区间。", true);
      if (validateRange(start, end, duration) || !Number.isFinite(keptDuration(start, end, [...cuts, candidate]))) {
        return tell("请输入选段内不重叠的删除区间。删除段和每个保留段都至少 0.1 秒。", true);
      }
      cuts.push(candidate);
      cutHistory.push(candidate);
      cuts.sort((a, b) => a[0] - b[0]);
      cutStart.value = cutEnd.value = "";
      updateRange();
    });
    audioPicker.addEventListener("change", () => {
      const selected = audioPicker.files?.[0];
      audioPicker.value = "";
      if (!selected || task) return;
      if (!selected.size || selected.size > MAX_ACCOMPANIMENT_SIZE) {
        return tell("请选择 1 GB 以内的伴奏音频。", true);
      }
      replaceBacking(selected);
    });
    function replaceBacking(selected, offset = 0) {
      clearAccompaniment();
      audioStart.value = signedTime(offset);
      accompanimentFile = selected;
      accompanimentUrl = URL.createObjectURL(selected);
      get("accompaniment-name").textContent = selected.name;
      accompaniment.src = accompanimentUrl;
      refresh();
    }
    get("edit-wave").onclick = () => {
      pausePreview();
      const current = accompanimentFile;
      window.editClipWave(current, accompaniment.duration, edited => {
        if (current === accompanimentFile && !task) replaceBacking(edited, audioOffset() || 0);
      });
    };
    accompaniment.addEventListener("loadedmetadata", () => {
      if (accompanimentFile) {
        waves.load("accompaniment", accompanimentFile, accompaniment.duration);
        tell();
        refresh();
      }
    });
    accompaniment.addEventListener("error", () => {
      if (accompanimentFile) { tell("无法预览这份伴奏，请试用 MP3 或 WAV。", true); refresh(); }
    });
    get("remove-accompaniment").addEventListener("click", () => {
      clearAccompaniment();
      updateRange();
    });
    audioStart.addEventListener("input", updateRange);
    audioStart.addEventListener("change", () => {
      const offset = audioOffset();
      if (Number.isFinite(offset)) audioStart.value = signedTime(offset);
      updateRange();
    });


    const clipWorkspace = document.getElementById("workspace-clip");
    document.addEventListener("keydown", event => {
      if (event.defaultPrevented || desk?.mixing() || event.target.closest?.("dialog")) return;
      if (!clipWorkspace.hidden && !task && !isLocked() && !event.isComposing &&
          !event.target.closest?.("input:not([type=range]),textarea,select,[contenteditable=true]")) {
        if(["mute","gain"].includes(dragMode)&&(event.ctrlKey||event.metaKey)&&["z","y"].includes(event.key.toLowerCase())){
          event.preventDefault();
          if(!event.repeat){desk.undoMute(event.shiftKey||event.key.toLowerCase()==="y");tell()}
          return;
        }
        if (event.key==="Delete" && dragMode==="cut" && cutStart.value && cutEnd.value) {
          event.preventDefault(); get("add-cut").click(); return;
        }
        if (event.ctrlKey && !event.shiftKey && event.key.toLowerCase()==="z" && cutHistory.length) {
          event.preventDefault();
          cuts.splice(cuts.indexOf(cutHistory.pop()),1); updateRange(); return;
        }
      }
      if (event.key !== " " || event.defaultPrevented || event.isComposing ||
          event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          clipWorkspace.hidden || play.disabled || isLocked()) return;
      const target = event.target;
      const onTimeline = target instanceof Element && target.closest(".clip-range-track, #clip-audio-block, #clip-ruler");
      if (target instanceof Element && target !== play && !onTimeline &&
          (target.isContentEditable || target.closest("input, textarea, select, button, a[href], summary, [role='textbox']"))) return;
      event.preventDefault();
      if (!event.repeat) play.click();
    });

    function audioEdits(start,end,ordered,alternate){
      const i=alternate?1:0,ranges=ordered||C.keep(start,end,cuts);
      const zones=C.projectMutes(rawMutes(i),ranges);
      const gains=T.project(rawGains(i),ranges);
      return {sound:desk?.getSound()||{},mutes:[zones,[],[]],gains:[gains,[],[]]};
    }
    async function buildRaw(signal,sound){
      const [start,end]=pickedRange(),error=previewError(start,end);
      if(error)throw Error(error);
      const payload={start,end,cuts:cuts.map(p=>p.slice()),filename:file.name,
        ...audioEdits(start,end,null,accompanimentFile),sound,
        accompaniment:!!accompanimentFile,accompanimentStart:accompanimentFile?audioOffset():0};
      payload.waveformSources=await waves.sources(signal);
      return payload;
    }
    play.addEventListener("click", async () => {
      if(preparing){pausePreview();tell();refresh();return}
      if (playingSegment && !video.paused) {
        pausePreview();
        refresh();
        return;
      }
      const [start, end] = pickedRange();
      const error = previewError(start, end);
      if (error) return tell(error, true);
      const sound=desk.getSound();
      const useProcessed=T.hasSound(sound)||T.project(rawGains(accompanimentFile?1:0),C.keep(start,end,cuts)).length>0;
      if(useProcessed){
        pausePreview();
        const seq=previewSequence;
        preparing=true;refresh();
        try{
          const url=await listen.prepare(signal=>buildRaw(signal,sound),tell);
          if(seq!==previewSequence)return;
          if(processed.src!==url)processed.src=url;
          processed.currentTime=0;tell();
        }catch(e){
          if(seq===previewSequence){tell(e.message,true);preparing=false;refresh()}
          return;
        }
        preparing=false;
      }
      const activeAudio = !useProcessed&&Boolean(accompanimentFile);
      const offset = activeAudio ? audioOffset() : 0;
      backingMutes=activeAudio&&rawMutes(1).length?C.projectMutes(rawMutes(1),C.keep(start,end,cuts)):[];
      const sequence = ++previewSequence;
      video.currentTime = start;
      playingSegment = true;
      if(useProcessed){
        originalMuted=video.muted;video.muted=true;
      }
      if (activeAudio) {
        originalMuted = video.muted;
        video.muted = true;
        accompaniment.currentTime = Math.max(0, offset);
      }
      try {
        const playing = video.play();
        await Promise.all(useProcessed?[playing,processed.play()]:activeAudio && offset>=0 ? [playing, accompaniment.play()] : [playing]);
        function advance() {
          if (sequence !== previewSequence || !playingSegment || video.paused) return;
          let position = video.currentTime;
          if (position >= end && loop) {
            video.currentTime = position = start;
          } else if (position >= end) {
            pausePreview();
            video.currentTime = end;
            refresh();
            return;
          }
          const cut = cuts.find(([first, last]) => position >= first && position < last);
          if (cut) video.currentTime = position = cut[1];
          if(useProcessed){
            const t=editedElapsed(start,position);
            if(!processed.seeking&&Math.abs(processed.currentTime-t)>.09)processed.currentTime=t;
            if(processed.paused&&t<keptDuration(start,end)-.05)processed.play().catch(()=>pausePreview());
          }
          if (activeAudio) {
            const target = offset + editedElapsed(start, position);
            if (target < 0 || target >= accompaniment.duration) {
              if (!accompaniment.paused) accompaniment.pause();
            } else if (accompaniment.paused) {
              accompaniment.currentTime = target;
              accompaniment.play().catch(() => {
                if (sequence === previewSequence) { pausePreview(); tell("无法播放伴奏，请重新试听。",true); }
              });
            } else if (!accompaniment.seeking && Math.abs(accompaniment.currentTime - target) > .12) {
              accompaniment.currentTime = target;
            }
          }
          requestAnimationFrame(advance);
        }
        advance();
      } catch (_) {
        if (sequence !== previewSequence) return;
        pausePreview();
        tell("无法播放选段或伴奏，请检查素材。", true);
      }
      refresh();
    });


    get("edit-source").onclick = () => {
      if (!file || task || isLocked()) return;
      pausePreview();
      const [start,end]=pickedRange(), ranges=[];
      let at=start;
      for (const [first,last] of cuts) { ranges.push([at,first]); at=last; }
      ranges.push([at,end]);
      window.editClipWave(file,duration,renderClip,{url:objectUrl,ranges,peak:waves.sourcePeak,mutes:rawMutes(0),
        cancel:()=>task?.controller.abort()});
    };
    send.addEventListener("click", () => renderClip());
    get("send-timing").addEventListener("click", () => renderClip(null, null, true));
    async function renderClip(ordered, report, timing = false) {
      if (!file || task || isLocked()) return;
      const [start, end] = pickedRange();
      const error = ordered ? validateRange(start,end,duration) : previewError(start, end);
      if (error) return tell(error, true);
      if (!ordered && !confirmImport(timing)) return;
      const input = file, alternate = ordered ? null : accompanimentFile;
      const offset = alternate ? audioOffset() : 0;
      const precise = Boolean(cuts.length || alternate);
      const controller = new AbortController();
      const { signal } = controller;
      let job;
      task = { controller };
      onBusyChange(true);
      pausePreview();
      refresh();
      function updateProgress(message, fraction) {
        if (signal.aborted) return;
        tell(message);
        report?.(message);
        meter.hidden = false;
        meter.value = fraction;
      }
      try {
        updateProgress("正在准备本机剪辑……", 0);
        const availability = await api("/api/status", { signal });
        const edits=audioEdits(start,end,ordered,alternate);
        if((T.hasSound(edits.sound)||edits.gains[0].length)&&availability.clipTools!==1)throw Error("请重启 8772 版，以使用声音优化。");
        if(edits.mutes[0].length&&availability.muteRegions!==1)throw new Error("当前后台不支持静音区，请重新启动 8772 剪辑开发版。");
        if (ordered && !availability.orderedClipEngine) throw new Error("请重新启动 8772 剪辑开发版，启用录播音画编辑。");
        if (availability.clipEngine !== 1) throw new Error("请关闭并重新启动开发版，再使用剪辑面板。");
        if (offset < 0 && !availability.clipAudioDelay) throw new Error("请先记录切点，关闭并重启开发版以启用伴奏延后导出。");
        if (precise && availability.precisionClipEngine !== 1) throw new Error("请关闭并重新启动开发版，再使用精剪。");
        if (!availability.available) throw new Error("本机找不到 FFmpeg，请从开发版启动脚本打开制作台。");
        updateProgress("正在准备剪辑素材……", 0);
        const waveformSources = await waves.sources(signal);
        const created = await api("/api/clips", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ start, end, filename: input.name, waveformSources, ...edits, ...(ordered ? {ordered} : precise && { cuts, accompaniment: Boolean(alternate), accompanimentStart: offset }) })
        });
        job = "/api/clips/" + created.id;
        signal.throwIfAborted();
        if (!created.sourceReady) {
          await uploadMedia(job + "/media", input, signal, value => {
            updateProgress("正在读取录播 " + Math.round(value * 100) + "%", value * .5);
          });
        }
        if (alternate && !created.accompanimentReady) {
          updateProgress("正在送入伴奏……", .5);
          await uploadMedia(job + "/accompaniment", alternate, signal, value => {
            updateProgress("正在送入伴奏 " + Math.round(value * 100) + "%", .5 + value * .1);
          });
        }
        const renderStart = alternate ? .6 : .5;
        await api(job + "/finish", { method: "POST", signal });
        while (true) {
          const state = await api(job + "/status", { signal });
          if (state.state === "done") break;
          if (state.state === "error" || state.state === "cancelled") {
            throw new Error(state.error || "剪辑已停止。");
          }
          updateProgress("正在裁剪选段 " + Math.round(state.progress * 100) + "%", renderStart + state.progress * (1 - renderStart));
          await new Promise(resolve => setTimeout(resolve, 300));
        }
        updateProgress(ordered ? "正在载入已编辑的录播选段……" : "正在把片段送入制作台……", 1);
        const response = await fetch(job + "/download", { cache: "no-store", signal });
        if (!response.ok) throw new Error("无法读取裁好的片段，请重试。");
        const blob = await response.blob();
        signal.throwIfAborted();
        if (!blob.size || blob.type !== "video/mp4") throw new Error("裁好的片段为空或格式无效。");
        const name = input.name.replace(/\.[^.]+$/, "") + "-选段.mp4";
        if (ordered) {
          resetSource();
          file=new File([blob],input.name.replace(/(?:-音画精剪)?\.[^.]+$/,"")+"-音画精剪.mp4",{type:"video/mp4"});
          objectUrl=URL.createObjectURL(file);
          get("filename").textContent=file.name;
          video.src=objectUrl;
          return;
        }
        onImport(new File([blob], name, { type: "video/mp4" }),timing);
        tell(timing?"片段已送入歌词对轴。":"片段已送入制作台。");
      } catch (error) {
        if (job) api(job + "/cancel", { method: "POST" }).catch(() => {});
        if (signal.aborted) tell("剪辑已取消，可调整起止时间后再试。");
        else tell(error.message || "无法裁剪选段。", true);
        if (ordered) throw error;
      } finally {
        task = null;
        onBusyChange(false);
        meter.hidden = true;
        refresh();
      }
    }
    refresh();
    desk=window.attachConcertDesk({
      ...concertHost,api,waves,video,drawMutes,listen,buildRaw,parse:parseTime,rawPosition:()=>Math.max(0,editedElapsed(pickedRange()[0],video.currentTime)),upload:uploadMedia,fmt:formatTime,
      busy:()=>!!task||isLocked(),lock:onBusyChange,stop:pausePreview,seek:seekTo,
      get:()=>({duration,file,objectUrl,cuts:cuts.map(c=>c.slice()),range:pickedRange(),
        backing:accompanimentFile,offset:audioOffset(),backDuration:accompaniment.duration,
        error:previewError(...pickedRange())}),
      setRange(a,b,items,focus=false){
        pausePreview();cuts.splice(0,cuts.length,...items.map(x=>x.slice()));cutHistory.length=0;
        startInput.value=formatTime(a);endInput.value=formatTime(b);cutStart.value=cutEnd.value="";
        if(focus){seekTo(a);setWindow(a,Math.max(.3,b-a));}
        updateRange();
      },
      relink(file,offset){replaceBacking(file,offset)},
      clearBacking:clearAccompaniment
    });
    return { pause(){desk.stop();pausePreview()},desk };
  }

  const api = { parseTime, formatTime, validateRange, attach };
  root.SongcutClipPanel = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
