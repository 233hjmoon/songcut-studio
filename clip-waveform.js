(function (root) {
  "use strict";

  function backingTime(sourceTime, range, cuts, offset) {
    const [start, end] = range;
    if (![start, end, offset].every(Number.isFinite) || sourceTime < start || sourceTime >= end) return null;
    let edited = sourceTime - start;
    for (const [first, last] of cuts) {
      if (sourceTime >= first && sourceTime < last) return null;
      if (sourceTime >= last) edited -= last - first;
    }
    return edited < 0 ? null : offset + edited;
  }

  function audioPeak(track, time, secondsPerPixel = 0) {
    if (!track?.hasAudio || time == null || time < 0) return 0;
    const origin = track.start || 0;
    const first = Math.max(0, Math.floor((time - secondsPerPixel / 2 - origin) / track.step));
    const end = Math.min(track.peaks.length, Math.max(first + 1, Math.ceil((time + secondsPerPixel / 2 - origin) / track.step)));
    let peak = 0;
    for (let i = first; i < end; i++) peak = Math.max(peak, track.peaks[i]);
    return peak;
  }

  function attach({ api, upload, onSeek }) {
    const trackIds = ["source", "accompaniment"];
    const tracks = Object.fromEntries(trackIds.map(id => {
      const row = document.getElementById("clip-wave-" + id);
      const canvas = row.querySelector("canvas");
      return [id, { id, row, canvas, seek: row.querySelector("input[type=range]"), status: row.querySelector("small"),
        playhead: row.querySelector(".clip-wave-head"), slot: null, data: null }];
    }));
    let view = { duration: 0, range: [0, 0], cuts: [], offset: 0, locked: false };
    let position = 0;
    const setStatus = (track, text) => { track.status.textContent = text; };

    function requestDetail(track, first, last, width) {
      const slot = track.slot;
      if (!slot || !track.data?.hasAudio) return;
      const secondsPerPixel = (last-first)/width;
      if (track.id==="accompaniment") {
        const [start,end] = view.range;
        const at = time => {
          const t = Math.min(end, Math.max(start,time));
          let result = t-start+view.offset;
          for (const [a,b] of view.cuts) result -= Math.max(0,Math.min(b,t)-a);
          return result;
        };
        first = at(first); last = at(last);
      }
      first = Math.max(0,first); last = Math.min(last,slot.duration);
      if (!(last>first) || track.data.step <= secondsPerPixel) return;
      const cached = track.detail;
      if (cached && cached.first<=first && cached.last>=last && cached.resolution<=secondsPerPixel*1.05) return;
      const margin = (last-first)*.18;
      const begin = Math.max(0, first-margin), end=Math.min(slot.duration,last+margin);
      const columns = Math.max(64,Math.min(8192,Math.ceil((end-begin)/secondsPerPixel)));
      const key = [begin,end,columns].join("/");
      if (key===slot.detailKey) return;
      slot.detailKey=key;
      clearTimeout(slot.timer);
      slot.detailAbort?.abort();
      const controller = new AbortController();
      slot.detailAbort=controller;
      slot.timer=setTimeout(async () => {
        try {
          const data=await api(slot.job+"/detail",{method:"POST",signal:controller.signal,
            headers:{"Content-Type":"application/json"},body:JSON.stringify({start:begin,end,columns})});
          if (track.slot!==slot || slot.detailKey!==key || controller.signal.aborted) return;
          track.detail={...data,first:begin,last:end,resolution:secondsPerPixel};
          setStatus(track,track.id==="source" ? "随录播时间定位" : "随保留段对齐");
          draw(track);
        } catch (error) {
          if (!controller.signal.aborted && track.slot===slot) {
            if (error.message?.includes("合成任务不存在")) {
              if (slot.prepared) {
                setStatus(track,"录播缓存已过期，请重新选择原录播");
                return;
              }
              reset(track.id);
              load(track.id, slot.file, slot.duration);
              return;
            }
            slot.detailKey=null;
            setStatus(track,error.message || "细节波形读取失败");
          }
        }
      },85);
    }

    function draw(track) {
      const canvas = track.canvas;
      const box = canvas.getBoundingClientRect();
      if (!box.width || !box.height) return;
      const pixelRatio = root.devicePixelRatio || 1;
      canvas.width = Math.round(box.width * pixelRatio);
      canvas.height = Math.round(box.height * pixelRatio);
      const ctx = canvas.getContext("2d");
      const width = canvas.width, height = canvas.height, mid = Math.floor(height / 2);
      const { duration, range, cuts, offset } = view;
      if (!duration) return;
      const [firstVisible,lastVisible] = view.viewport || [0,duration];
      const span = lastVisible-firstVisible || 1;
      const ratio = time => Math.min(1, Math.max(0, (time-firstVisible)/span)) * width;
      if (track.id === "source") {
        const mini = document.getElementById("clip-overview");
        mini.width = canvas.width; mini.height = 32;
        const pen = mini.getContext("2d");
        pen.fillStyle = "#28756a";
        for (let x=0; x<mini.width; x++) {
          const h = audioPeak(track.data,(x+.5)*duration/mini.width,duration/mini.width)*15;
          pen.fillRect(x,16-h,1,Math.max(1,h*2));
        }
      }
      if (range.every(Number.isFinite) && range[1] > range[0]) {
        ctx.fillStyle = "#dcece5";
        ctx.fillRect(ratio(range[0]), 0, ratio(range[1]) - ratio(range[0]), height);
      }
      for (const [first, last] of cuts) {
        ctx.fillStyle = "#eed3cb";
        ctx.fillRect(ratio(first), 0, ratio(last) - ratio(first), height);
      }
      ctx.fillStyle = "#c6c4bc";
      ctx.fillRect(0, mid, width, 1);
      if (!track.data?.hasAudio) return;
      const backing = track.id === "accompaniment";
      ctx.fillStyle = backing ? "#ac7620" : "#22695e";
      const columns = canvas.width;
      requestDetail(track,firstVisible,lastVisible,columns);
      for (let x = 0; x < columns; x++) {
        const t = firstVisible + (x + .5) * span / columns;
        const sample = backing ? backingTime(t, range, cuts, offset) : t;
        const detail=track.detail;
        const data=detail && sample!=null && sample>=detail.first && sample<detail.last && detail.step<track.data.step ? detail : track.data;
        const peak = audioPeak(data, sample, span / columns);
        if (peak > 0) {
          const halfHeight = Math.max(1, peak * (mid - 3));
          ctx.fillRect(x, mid - halfHeight, 1, 2 * halfHeight);
        }
      }
    }

    function move(time) {
      position = time;
      for (const track of Object.values(tracks)) {
        track.seek.value = time;
        const [a,b] = view.viewport || [0,view.duration];
        track.playhead.hidden = !view.duration || time<a || time>b;
        track.playhead.style.left = (b>a ? 100*(time-a)/(b-a) : 0)+"%";
      }
    }

    function update(settings) {
      view = settings;
      for (const track of Object.values(tracks)) {
        track.seek.min = settings.viewport?.[0] || 0;
        track.seek.max = settings.viewport?.[1] ?? settings.duration;
        track.seek.disabled = !settings.duration || settings.locked;
        draw(track);
      }
      move(position);
    }

    const observer = new ResizeObserver(entries => {
      for (const entry of entries) draw(tracks[entry.target.dataset.track]);
    });
    for (const track of Object.values(tracks)) {
      observer.observe(track.canvas.parentElement);
      track.seek.addEventListener("input", event => {
        const time = Number(event.target.value);
        onSeek(time);
        move(time);
      });
    }

    function release(slot) {
      if (slot?.job) api(slot.job + "/cancel", { method: "POST" }).catch(() => {});
    }

    function reset(id) {
      const track = tracks[id];
      clearInterval(track.slot?.keepAlive);
      clearTimeout(track.slot?.timer);
      track.slot?.detailAbort?.abort();
      track.detail=null;
      track.slot?.controller.abort();
      release(track.slot);
      track.slot = track.data = null;
      if (id==="source") {
        const mini=document.getElementById("clip-overview");
        mini.getContext("2d").clearRect(0,0,mini.width,mini.height);
      }
      setStatus(track, id === "source" ? "等待读取录播" : "未选择伴奏");
      draw(track);
    }

    function load(id, file, duration, prepared = null) {
      const track = tracks[id];
      if (!file || !Number.isFinite(duration) || duration <= 0 || track.slot?.file === file) return;
      reset(id);
      const controller = new AbortController();
      const { signal } = controller;
      const slot = { file, duration, controller, job: null, id: null, prepared };
      track.slot = slot;
      const report = message => { slot.notice=message; if (track.slot === slot) setStatus(track, message); };
      slot.uploaded = (async () => {
        if (prepared) {
          slot.id = prepared.id;
          slot.job = prepared.path;
          return slot.id;
        }
        report("正在准备波形");
        const status = await api("/api/status", { signal });
        if (!status.waveformDetail) {
          throw new Error("旧后台仍在运行。请关闭制作台后重新启动。");
        }
        const created = await api("/api/waveforms", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ kind: id, duration })
        });
        slot.job = "/api/waveforms/" + created.id;
        signal.throwIfAborted();
        await upload(slot.job + "/media", file, signal, progress => {
          report("读取素材 " + Math.round(progress * 100) + "%");
        });
        signal.throwIfAborted();
        slot.id = created.id;
        return created.id;
      })().catch(error => {
        release(slot);
        if (!signal.aborted) report(slot.failed=error.message || "无法读取波形素材");
        return null;
      });
      (async () => {
        try {
          if (!await slot.uploaded) return;
          signal.throwIfAborted();
          report("正在生成波形");
          await api(slot.job + "/finish", { method: "POST", signal });
          while (true) {
            const state = await api(slot.job + "/status", { signal });
            if (state.state === "done") {
              signal.throwIfAborted();
              track.data = state.waveform;
              slot.keepAlive = setInterval(() => {
                api(slot.job + "/keep-alive", {method:"POST", signal}).catch(() => {});
              }, 240000);
              report(track.data.hasAudio ? (id === "source" ? "随录播时间定位" : "随保留段对齐") : "素材没有音轨");
              draw(track);
              return;
            }
            if (state.state === "error" || state.state === "cancelled") throw new Error(state.error || "波形生成已停止");
            report("正在生成波形 " + Math.round((state.progress || 0) * 100) + "%");
            await new Promise(resolve => setTimeout(resolve, 250));
          }
        } catch (error) {
          if (!signal.aborted) report(slot.failed=error.message || "无法生成波形");
        }
      })();
    }

    async function sources(signal) {
      let rejectAbort;
      const cancelled = new Promise((_, reject) => { rejectAbort = reject; });
      const abort = () => rejectAbort(signal.reason);
      signal.throwIfAborted();
      signal.addEventListener("abort", abort, { once: true });
      try {
        const imports = Object.values(tracks).map(track => track.slot?.uploaded ?? null);
        const [source, accompaniment] = await Promise.race([Promise.all(imports), cancelled]);
        return { source, accompaniment, prepared: !!tracks.source.slot?.prepared };
      } finally {
        signal.removeEventListener("abort", abort);
      }
    }
    return { update, move, load, reset, sources,
      sourcePeak:(time,span)=>audioPeak(tracks.source.data,time,span),
      audioPeak,sourceView:()=>({notice:tracks.source.slot?.notice,failed:tracks.source.slot?.failed,path:tracks.source.slot?.job, duration:tracks.source.slot?.duration, wave:tracks.source.data}) };
  }

  const api = { backingTime, attach };
  root.SongcutClipWaveform = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
