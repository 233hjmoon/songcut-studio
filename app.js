(async () => {
  "use strict";

  const STORAGE_KEY = "songcut-studio-project-v1";
  const layout = window.SongcutLayout;
  layout.setSchema(await (await fetch("layout-schema.json?v=liubai1")).json());
  const sequence=window.SongcutSequence;
  let sequenceUi=null,timingUi=null;
  const timing=window.SongcutTiming;
  const hasWordCues=()=>project.lyrics.some(row=>row.wordMs?.length);
  let layoutUi = null;
  let pendantUi = null;
  const canvas = document.getElementById("preview");
  const ctx = canvas.getContext("2d", { alpha: false });
  const audio = document.getElementById("audio-source");
  const video = document.getElementById("video-source");
  const backdropCanvas = document.createElement("canvas");
  backdropCanvas.width = 480;
  backdropCanvas.height = 270;
  const flowTextCache = window.SongcutFlowTextCache.createFlowTextCache(() => document.createElement("canvas"));
  let cachedBackdropImage = null;
  const backdropCtx = backdropCanvas.getContext("2d");
  const { parseLyricText, decodeLyricBytes, matchTranslations } = window.SongcutLyrics;
  const { getVideoPlacement } = window.SongcutVideoFrame;
  const { frameTimes } = window.SongcutExportTimeline;
  const vinylTheme = window.SongcutVinylTheme;
  const hydrogenTheme = window.SongcutHydrogenTheme;
  const centerRecord = window.SongcutCenterRecord;
  const coverFrame = { x: 92, y: 145, size: 643 };
  const THEMES = {
    paper: {
      canvas: "#e8e6df", grid: "rgba(47,59,59,.09)", panel: "rgba(248,247,241,.72)", panelLine: "rgba(39,47,47,.18)",
      heading: "#263334", album: "#34434b", title: "#222828", artist: "#687475", tags: "#51626a", transport: "#283333",
      progressBase: "#c0c4bd", progress: "#283333", eyebrow: "#566b73", secondary: "#202626", muted: "#6b7575", line: "#afb3ae",
      empty: "#86908b", activeBackground: "rgba(189,119,60,.14)", activeAccent: "#b86e37", activeTime: "#9d5b2a", idleTime: "#7b8682",
      activeText: "#202626", idleText: "#626e6d", activeTranslation: "#696a61", idleTranslation: "#9ba39f", lyricLine: "rgba(70,84,81,.18)",
      coverStart: "#0d1e2d", coverMiddle: "#315d75", coverEnd: "#bd804c", coverRing: "rgba(248,234,203,.55)", coverText: "#fff6df", coverBorder: "#b4b5af"
    },
    "rainy-night": {
      canvas: "#193654", grid: "rgba(168,210,255,.085)", panel: "rgba(24,48,76,.84)", panelLine: "rgba(154,205,246,.34)",
      heading: "#edf7ff", album: "#c0e4f5", title: "#f6faff", artist: "#c3d7eb", tags: "#b3cee8", transport: "#91eaff",
      progressBase: "#42658b", progress: "#71e0f4", eyebrow: "#acd3ec", secondary: "#f0f8ff", muted: "#bfd1e4", line: "rgba(165,204,235,.44)",
      empty: "#b3c9df", activeBackground: "rgba(73,174,220,.24)", activeAccent: "#78e4f5", activeTime: "#91ecff", idleTime: "#aec3dd",
      activeText: "#f7fcff", idleText: "#d4e2ef", activeTranslation: "#dfedf7", idleTranslation: "#adc2d8", lyricLine: "rgba(168,205,239,.22)",
      coverStart: "#102a47", coverMiddle: "#28669b", coverEnd: "#a3b7dc", coverRing: "rgba(174,235,255,.72)", coverText: "#f5fbff", coverBorder: "#8ad6f1"
    },
    "flow-player": {
      canvas: "#281e27", grid: "rgba(255,238,231,.03)", panel: "rgba(27,22,30,.22)", panelLine: "rgba(255,255,255,.10)",
      heading: "#f6eee9", album: "#e7d9d4", title: "#fff8f4", artist: "#e0d2d1", tags: "#d8c8c9", transport: "#fff5ef",
      progressBase: "rgba(255,255,255,.40)", progress: "#fff8f3", eyebrow: "#e6cbd5", secondary: "#fff8f5", muted: "#e0d3d4", line: "rgba(255,255,255,.34)",
      empty: "#e1d6d6", activeBackground: "rgba(255,255,255,.14)", activeAccent: "#fff5ef", activeTime: "#fff9f5", idleTime: "rgba(255,248,245,.67)",
      activeText: "#fffaf7", idleText: "rgba(255,248,245,.72)", activeTranslation: "rgba(255,248,245,.82)", idleTranslation: "rgba(255,248,245,.5)", lyricLine: "rgba(255,255,255,.14)",
      coverStart: "#553a50", coverMiddle: "#98677d", coverEnd: "#d0a19b", coverRing: "rgba(255,245,238,.5)", coverText: "#fff6f0", coverBorder: "rgba(255,255,255,.75)"
    },
    "vinyl-player": {
      canvas: "#102553", grid: "rgba(255,255,255,.02)", panel: "rgba(10,25,54,.2)", panelLine: "rgba(255,255,255,.12)",
      heading: "#f5f7ff", album: "#c7d7f2", title: "#fffaf4", artist: "#d7e2f4", tags: "#c1d2ed", transport: "#fffaf4",
      progressBase: "rgba(242,248,255,.45)", progress: "#f2d99f", eyebrow: "#d2e1f6", secondary: "#fffaf4", muted: "#c7d5ed", line: "rgba(255,255,255,.22)",
      empty: "#d7e4f2", activeBackground: "rgba(255,255,255,.04)", activeAccent: "#f2d99f", activeTime: "#f2d99f", idleTime: "#b6c7e1",
      activeText: "#fffaf4", idleText: "#c9d5e7", activeTranslation: "#eef3fc", idleTranslation: "#aabbd5", lyricLine: "rgba(255,255,255,.12)",
      coverStart: "#1e3765", coverMiddle: "#9c554b", coverEnd: "#e4c49c", coverRing: "rgba(255,244,224,.65)", coverText: "#fff7e9", coverBorder: "rgba(255,244,224,.70)"
    }
  };
  THEMES["hydrogen-player"] = { ...THEMES["vinyl-player"],
    coverStart: "#14283b", coverMiddle: "#293d4c", coverEnd: "#594636",
    coverBorder: "rgba(239,241,243,.3)", coverText: "#eff1f3" };
  THEMES["center-record"] = { ...THEMES["vinyl-player"] };
  const ids = [
    "project-import", "project-save", "export-png", "export-mode", "export-video", "shutdown-studio", "theme-select", "center-record-controls", "center-record-speed", "center-record-speed-value", "media-input",
    "hydrogen-background-controls", "hydrogen-appearance", "hydrogen-brightness", "hydrogen-brightness-value",
    "hydrogen-gradient-strength", "hydrogen-gradient-strength-value",
    "video-input", "video-name", "cover-input", "media-name", "cover-name", "song-title", "song-artist",
    "song-album", "song-duration", "song-tags", "song-footer", "song-description",
    "lyric-list", "line-count", "add-line", "clear-lyrics", "lyric-offset", "apply-lyric-offset", "lrc-text", "lrc-import",
    "lyric-style-timeline", "lyric-style-scroll",
    "lyrics-file-input", "lyrics-file-name", "prev-line",
    "play-toggle", "next-line", "time-readout", "seek", "save-state",
    "export-status", "cancel-export", "visual-source-video", "visual-source-cover",
    "video-zoom", "video-zoom-value", "video-reset", "visual-help", "remove-cover",
    "vinyl-background-controls", "vinyl-bg-video", "vinyl-bg-image", "vinyl-bg-input", "vinyl-bg-remove", "vinyl-bg-status", "vinyl-speed", "vinyl-speed-value"
  ];
  const el = Object.fromEntries(ids.map(id => [id, document.getElementById(id)]));

  const studioFonts = window.SongcutStudioFonts;
  let fontUi;
  const pickFont = (role, css) => studioFonts.select(project, role, css);

  function blankProject() {
    return {
      version: 1,
      arrangement: sequence.normalize(null,"flow-player"),
      layouts: layout.normalizeLayouts(),
      rain: RainStudio.normalize(),
      winter: WinterStudio.normalize(),
      mist: MistStudio.normalize(),
      arcade: ArcadeStudio.normalize(),
      liubai: Liubai.normalize(),
      pendants: {},
      fonts: {},
      fontSizes: {},
      title: "",
      artist: "",
      album: "歌回切片 / SIDE A",
      duration: 228,
      tags: "歌回 切片",
      footer: "CREATED LOCALLY",
      description: "",
      coverData: "",
      visualSource: "video",
      videoTransform: { x: 0, y: 0, scale: 1 },
      coverTransform: { x: 0, y: 0, scale: 1 },
      lyrics: [],
      flowBackgroundName: "",
      flowBackgroundBlur: 0,
      lyricDisplay: "timeline",
      vinylBackgroundMode: "video-color",
      vinylMotionName: "", vinylBackgroundBlur: 0,
      vinylBackgroundColors: [...vinylTheme.DEFAULT_GRADIENT],
      vinylBackgroundData: "",
      vinylSecondsPerTurn: 40,
      ...hydrogenTheme.normalizeSettings(),
      theme: "flow-player"
    };
  }

  function normalizeProject(input) {
    const base = blankProject();
    const value = input && typeof input === "object" ? input : {};
    // Old saved projects without a theme were created with the paper theme.
    if (value.theme == null) base.theme = "paper";
    base.rain=RainStudio.normalize(value.rain);
    base.winter=WinterStudio.normalize(value.winter);
    base.mist=MistStudio.normalize(value.mist);
    base.arcade=ArcadeStudio.normalize(value.arcade);
    base.rain.estimated=value.rain?.estimated===true;
    base.rain.pending=typeof value.rain?.pending==="string"?value.rain.pending.slice(0,18000):"";
    base.liubai = Liubai.normalize(value.liubai);
    base.fonts = studioFonts.normalize(value.fonts);
    base.fontSizes = studioFonts.normalizeSizes(value.fontSizes);
    base.layouts = layout.normalizeLayouts(value.layouts);
    base.pendants = window.SongcutPendants.normalizeCollections(value.pendants);
    for (const key of ["title", "artist", "album", "tags", "footer", "description", "coverData", "flowBackgroundName", "vinylMotionName"]) {
      if (typeof value[key] === "string") base[key] = value[key];
    }
    const blur = Number(value.flowBackgroundBlur);
    if (Number.isFinite(blur)) base.flowBackgroundBlur = Math.max(0, Math.min(30, blur));
    const vinylBlur = Number(value.vinylBackgroundBlur);
    if (Number.isFinite(vinylBlur)) base.vinylBackgroundBlur = Math.max(0, Math.min(30, vinylBlur));
    if (value.visualSource === "cover") base.visualSource = "cover";
    if (value.lyricDisplay === "scroll") base.lyricDisplay = "scroll";
    if (["paper", "rainy-night"].includes(value.theme)||Object.hasOwn(sequence.themes,value.theme)) base.theme = value.theme;
    Object.assign(base, hydrogenTheme.normalizeSettings(value));
    if (value.vinylBackgroundMode === "custom-image") base.vinylBackgroundMode = "custom-image";
    base.vinylBackgroundColors = vinylTheme.normalizeGradientColors(value.vinylBackgroundColors);
    base.vinylSecondsPerTurn = vinylTheme.normalizeSecondsPerTurn(value.vinylSecondsPerTurn);
    if (typeof value.vinylBackgroundData === "string" && /^data:image\/(?:png|jpeg|webp);base64,/.test(value.vinylBackgroundData)) {
      base.vinylBackgroundData = value.vinylBackgroundData;
    }
    for (const transformKey of ["videoTransform", "coverTransform"]) {
      if (value[transformKey] && typeof value[transformKey] === "object") {
        for (const key of ["x", "y", "scale"]) {
          const number = Number(value[transformKey][key]);
          if (Number.isFinite(number)) base[transformKey][key] = number;
        }
        base[transformKey].scale = Math.min(3, Math.max(1, base[transformKey].scale));
      }
    }
    const duration = Number(value.duration);
    if (Number.isFinite(duration) && duration > 0) base.duration = duration;
    if (Array.isArray(value.lyrics)) {
      base.lyrics = value.lyrics.slice(0, 1000).map((line, index) => ({
        id: Number.isFinite(Number(line.id)) ? Number(line.id) : Date.now() + index,
        time: typeof line.time === "string" ? line.time : formatTime(Number(line.time) || 0),
        text: String(line.text || ""),
        translation: String(line.translation || ""),
        ...(Array.isArray(line.wordMs)?{wordMs:line.wordMs}:{})
      })).map(timing.normalize);
    }
    base.arrangement=sequence.normalize(value.arrangement,base.theme);
    if(base.arrangement.enabled)base.theme=base.arrangement.shots[0].theme;
    return base;
  }

  let legacyDraftBaseline = null;
  let draftStorageReadable = true, draftBackupAvailable = false;
  async function loadDraft() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      legacyDraftBaseline = saved;
      const stored = await window.SongcutPendantStorage.read();
      try { draftBackupAvailable = await window.SongcutPendantStorage.hasBackup(); } catch (_) { /* main draft remains usable */ }
      const decision = window.SongcutPendants.draftDecision(stored, saved);
      if (decision.conflict && window.confirm('检测到旧版页面另有草稿修改。点击“确定”会用旧版的歌词、布局等替换新版内容，并保留新版挂件；替换前会备份完整新版草稿。点击“取消”继续使用新版草稿。')) {
        try {
          await window.SongcutPendantStorage.backup(decision.project);draftBackupAvailable=true;
          return normalizeProject({...decision.legacy,pendants:decision.project.pendants});
        } catch (_) {
          legacyDraftBaseline=stored.legacySnapshot;
          window.alert('无法备份新版草稿，因此没有载入旧版修改。请先保存当前项目 JSON，再检查浏览器存储空间。');
          return normalizeProject(decision.project);
        }
      }
      return decision.project ? normalizeProject(decision.project) : blankProject();
    } catch (_) {
      draftStorageReadable = false;
      try { const saved=localStorage.getItem(STORAGE_KEY); return saved?normalizeProject(JSON.parse(saved)):blankProject(); }
      catch (_) { return blankProject(); }
    }
  }

  const concertWorker=window.parent!==window && location.search==="?concert-render";
  let project = concertWorker?blankProject():await loadDraft();
  const fontStorageError = await studioFonts.load().then(() => false, () => true);
  const flowBackgroundVideo = document.createElement("video");
  flowBackgroundVideo.muted = true; flowBackgroundVideo.loop = true; flowBackgroundVideo.playsInline = true; flowBackgroundVideo.id = "flow-background-preview-video"; flowBackgroundVideo.hidden = true; document.body.appendChild(flowBackgroundVideo);
  let flowBackgroundFile = null, flowBackgroundURL = "", flowBackgroundLoading = false, flowBackgroundToken = 0, flowBackgroundPriming = false;
  let flowLastSeekAt = 0, flowCachedAt = 0, flowCachedValid = false;
  const flowCachedFrame = document.createElement("canvas"); flowCachedFrame.width=960; flowCachedFrame.height=540;
  const flowCachedCtx = flowCachedFrame.getContext("2d");
  function syncFlowBackground() {
    if (!flowBackgroundFile || !visibleTheme("flow-player")) {
      if (!flowBackgroundVideo.paused) flowBackgroundVideo.pause(); return;
    }
    const playing = !!mediaEl && !mediaEl.paused;
    const target = window.SongcutBackgroundTiming.backgroundTime(mediaEl ? mediaEl.currentTime : currentTime, flowBackgroundVideo.duration);
    const now = performance.now();
    const plan = window.SongcutBackgroundTiming.planSync({playing:playing || flowBackgroundPriming, ready:flowBackgroundVideo.readyState,
      seeking:flowBackgroundVideo.seeking, paused:flowBackgroundVideo.paused, time:flowBackgroundVideo.currentTime,
      target, duration:flowBackgroundVideo.duration, now, lastSeek:flowLastSeekAt});
    if (plan.seek !== null) {flowLastSeekAt = now; flowBackgroundVideo.currentTime = plan.seek;}
    if (plan.play) flowBackgroundVideo.play().catch(() => {});
    if (plan.pause && !flowBackgroundPriming) flowBackgroundVideo.pause();
  }
  function flowBackgroundStatus() {
    const info = document.getElementById("flow-bg-status");
    info.textContent = flowBackgroundFile ? "当前背景：" + flowBackgroundFile.name + "（静音循环）" : project.flowBackgroundName ? "请重新导入背景：" + project.flowBackgroundName : "背景静音播放，时长不足会循环；重新打开项目后需要重新选择素材。";
  }
  function clearFlowBackground() {
    flowBackgroundToken++; flowBackgroundLoading = false;
    flowBackgroundVideo.pause(); flowBackgroundVideo.removeAttribute("src"); flowBackgroundVideo.load();
    if (flowBackgroundURL) URL.revokeObjectURL(flowBackgroundURL);
    flowBackgroundURL = ""; flowBackgroundFile = null; flowCachedValid = false; flowCachedAt = 0; flowLastSeekAt = 0;
  }

  const vinylMotionVideo = document.createElement("video");
  vinylMotionVideo.muted = true; vinylMotionVideo.loop = true; vinylMotionVideo.playsInline = true; vinylMotionVideo.id = "vinyl-motion-preview-video"; vinylMotionVideo.hidden = true; document.body.appendChild(vinylMotionVideo);
  let vinylMotionFile = null, vinylMotionURL = "", vinylMotionLoading = false, vinylMotionToken = 0, vinylMotionPriming = false;
  let vinylLastSeekAt = 0, vinylCachedAt = 0, vinylCachedValid = false;
  const vinylCachedFrame = document.createElement("canvas"); vinylCachedFrame.width=960; vinylCachedFrame.height=540;
  const vinylCachedCtx = vinylCachedFrame.getContext("2d");
  function syncVinylMotion() {
    if (!vinylMotionFile || !visibleTheme("vinyl-player")) {
      if (!vinylMotionVideo.paused) vinylMotionVideo.pause(); return;
    }
    const playing = !!mediaEl && !mediaEl.paused;
    const target = window.SongcutBackgroundTiming.backgroundTime(mediaEl ? mediaEl.currentTime : currentTime, vinylMotionVideo.duration);
    const now = performance.now();
    const plan = window.SongcutBackgroundTiming.planSync({playing:playing || vinylMotionPriming, ready:vinylMotionVideo.readyState,
      seeking:vinylMotionVideo.seeking, paused:vinylMotionVideo.paused, time:vinylMotionVideo.currentTime,
      target, duration:vinylMotionVideo.duration, now, lastSeek:vinylLastSeekAt});
    if (plan.seek !== null) {vinylLastSeekAt = now; vinylMotionVideo.currentTime = plan.seek;}
    if (plan.play) vinylMotionVideo.play().catch(() => {});
    if (plan.pause && !vinylMotionPriming) vinylMotionVideo.pause();
  }
  function vinylMotionStatus() {
    const info = document.getElementById("vinyl-motion-status");
    info.textContent = vinylMotionFile ? "当前背景：" + vinylMotionFile.name + "（静音循环）" : project.vinylMotionName ? "请重新导入背景：" + project.vinylMotionName : "背景静音播放，时长不足会循环；重新打开项目后需要重新选择素材。";
    updateVinylBackgroundControls();
  }
  function clearVinylMotion() {
    vinylMotionToken++; vinylMotionLoading = false;
    vinylMotionVideo.pause(); vinylMotionVideo.removeAttribute("src"); vinylMotionVideo.load();
    if (vinylMotionURL) URL.revokeObjectURL(vinylMotionURL);
    vinylMotionURL = ""; vinylMotionFile = null; vinylCachedValid = false; vinylCachedAt = 0; vinylLastSeekAt = 0;
  }

  let mediaEl = null;
  let mediaKind = "";
  let mediaFile = null;
  let mediaURL = "";
  let coverImage = null;
  let vinylBackgroundImage = null;
  let vinylPaletteStatus = "未导入视频时使用内置深蓝渐变。";
  let vinylSampleToken = 0;
  let currentTime = 0;
  let exportState = null;
  let lastActiveId = null;
  let saveTimer = 0;
  let videoDrag = null;
  let videoFrameRequest = 0;

  const arranged=()=>project.arrangement.enabled;
  const songLength=()=>Number.isFinite(mediaEl?.duration)&&mediaEl.duration>0?mediaEl.duration:project.duration;
  const sequenceState=t=>arranged()?sequence.at(project.arrangement,t,songLength()):{theme:project.theme};
  const visibleTheme=theme=>{
    const frame=sequenceState(currentTime);
    return frame.theme===theme||frame.from===theme;
  };
  const usedThemes=()=>new Set(arranged()?project.arrangement.shots.filter(p=>p.start<songLength()).map(p=>p.theme):[project.theme]);
  const sequencePendants=()=>[...usedThemes()].flatMap(theme=>
    (project.pendants?.[theme]||[]).filter(p=>p.visible!==false));
  const composite=sequence.compositor();
  const rainPreview=RainStudio.create();
  const byId=id=>document.getElementById(id);
  const rainOn=()=>project.theme==="rain";
  const rainHooks={
    style:()=>project.rain,save:saveDraft,draw:drawPreview,locked:()=>!!exportState,
    active:rainOn,report:status,getTime:()=>currentTime,playing:()=>!!mediaEl&&!mediaEl.paused
  };
  const rainArea=RainScene.attachArea(rainHooks);
  const rainBackground=RainBackground.create({...rainHooks,active:()=>visibleTheme("rain")});
  const arcadeOn=()=>project.theme==="arcade";
  const mistOn=()=>project.theme==="mist";
  const mistDemo=()=>mistOn()&&!arranged()&&!project.lyrics.length&&!mediaFile&&!exportState;
  const mistLines=[{time:.55,text:"晚风有回音"},{time:4.5,text:"起风了"},{time:5.52,text:"云开了"},
    {time:6.47,text:"你回头"},{time:7.54,text:"我挥手"},{time:10.93,text:"街灯亮了"}];
  const mistDuration=15.2;
  let mistEpoch=0,mistLast=0;
  const mistClock=()=>mistDemo()?((performance.now()-mistEpoch)/1000)%mistDuration:currentTime;
  const mistHooks={...rainHooks,theme:"mist",style:()=>project.mist};
  const mistArea=RainScene.attachArea(mistHooks);
  const mistBackground=RainBackground.create({...mistHooks,
    active:()=>!project.mist.useVideo&&visibleTheme("mist")&&!byId("workspace-studio").hidden,
    getTime:mistClock,playing:()=>mistDemo()||rainHooks.playing()});
  function warmMist(){
    if(!MistStudio.ready())MistStudio.load().then(()=>{
      if(mistOn())mistEpoch=performance.now();
      if(visibleTheme("mist"))drawPreview();
    }).catch(err=>status("雾窗载入失败，"+err.message,true));
  }
  const mistSliders={strength:"strength",speed:"speed",size:"zoom"};
  const mistChecks=["useVideo","whole","translation"];
  function mistVideoState(){
    const active=project.mist.useVideo,hasVideo=mediaKind==="video";
    const note=byId("mist-video-note");
    byId("mist-external").hidden=active;
    note.classList.toggle("is-missing",active&&!hasVideo);
    note.textContent=active?(hasVideo?"使用这段视频的画面和声音。":"请在上方导入视频，画面和声音将同步使用。"):
      "导入的视频只取声音。窗景可另选图片或视频。";
  }
  function mistEditor(){
    const style=project.mist;
    for(const key of mistChecks)byId("mist-"+key).checked=style[key];
    for(const [key,id] of Object.entries(mistSliders)){
      byId("mist-"+id).value=style[key];
      byId("mist-"+id+"-value").textContent=key==="speed"?style[key].toFixed(2)+"×":style[key]+"%";
    }
    byId("mist-direction").value=String(style.direction);
    byId("mist-reshuffle").disabled=style.direction!==-1;
    mistVideoState();mistArea.refresh();mistBackground.refresh();
  }
  function changeMist(key,value){
    if(exportState||!mistOn())return;
    project.mist[key]=value;
    if(mistDemo()&&["direction","seed"].includes(key))mistEpoch=performance.now()-550;
    mistEditor();saveDraft();drawPreview();
  }
  for(const key of mistChecks)byId("mist-"+key).onchange=e=>changeMist(key,e.target.checked);
  for(const [key,id] of Object.entries(mistSliders))byId("mist-"+id).oninput=e=>changeMist(key,e.target.valueAsNumber);
  byId("mist-direction").onchange=e=>changeMist("direction",Number(e.target.value));
  byId("mist-reshuffle").onclick=()=>changeMist("seed",crypto.getRandomValues(new Uint32Array(1))[0]);
  byId("mist-save-layer").onclick=async()=>{
    if(!mistOn()||exportState||!MistStudio.ready())return;
    const t=mistClock(),demo=mistDemo();
    const picture=document.createElement("canvas");
    picture.width=1920;picture.height=1080;
    try{
      MistStudio.render(picture.getContext("2d"),t,project,demo?mistLines:sortedLyrics(),parseTime,
        demo?mistDuration:songLength(),null,true);
      const blob=await new Promise(resolve=>picture.toBlob(resolve,"image/png"));
      if(!blob)throw Error("未能读取雾层。");
      downloadBlob(blob,fileStem()+"-雾窗-"+formatTime(t,true).replace(/:/g,"-")+".png");
      status("已保存透明雾层。");
    }catch(e){status("雾层导出失败，"+e.message,true)}
  };

  const winterDemoLines=[
    {time:1.69,text:"雪落在你的名字里"},
    {time:8.62,text:"窗上开出一小片森林"},
    {time:15.63,text:"我把冬天寄给你"}
  ];
  const winterDuration=25;
  let winterPreview=null;
  const winterOn=()=>project.theme==="winter";
  const canvasTheme=theme=>theme==="rain"||theme==="arcade"||theme==="winter"||theme==="mist";
  const canvasOnly=()=>canvasTheme(project.theme);
  const winterDemo=()=>winterOn()&&!arranged()&&!project.lyrics.length&&!mediaFile&&!exportState;
  let winterEpoch=0,winterLast=0;
  const winterArea=RainScene.attachArea({...rainHooks,theme:"winter",style:()=>project.winter});
  const winterBackground=RainBackground.create({...rainHooks,theme:"winter",
    style:()=>project.winter,active:()=>!project.winter.useVideo&&visibleTheme("winter")&&!byId("workspace-studio").hidden,
    getTime:()=>winterDemo()?((performance.now()-winterEpoch)/1000)%winterDuration:currentTime,
    playing:()=>winterDemo()||rainHooks.playing()});
  function warmWinter(){
    if(!WinterStudio.ready())WinterStudio.load().then(()=>{
      if(winterOn())winterEpoch=performance.now();
      if(visibleTheme("winter"))drawPreview();
    }).catch(err=>status("冬日来信背景或字体载入失败，"+err.message,true));
  }
  const snowButtons=document.querySelectorAll("[data-snow-texture]");
  const snowSliders={density:"snow-density",gather:"snow-gather",frost:"winter-frost",snowLimit:"winter-snowLimit"};
  const winterChecks=["postman","translation","fullCover","showSnow","useVideo"];
  function winterVideoState(){
    const active=project.winter.useVideo,hasVideo=mediaKind==="video";
    const note=byId("winter-video-note");
    byId("winter-external").hidden=active;
    note.classList.toggle("is-missing",active&&!hasVideo);
    note.textContent=active?(hasVideo?"使用这段视频的画面和声音。":"请在上方导入直播视频，画面和声音将同步使用。"):
      "导入的视频只取声音。也可在下方单独选择窗景。";
  }
  function winterEditor(){
    const settings=project[project.theme];
    byId("snow-heading").textContent=sequence.themes[project.theme];
    for(const button of snowButtons)
      button.setAttribute("aria-pressed",String(button.dataset.snowTexture===settings.texture));
    for(const [key,id] of Object.entries(snowSliders)){
      byId(id).value=settings[key];
      byId(id+"-value").value=byId(id).value+(key==="gather"?" 秒":"%");
    }
    for(const key of winterChecks)byId("winter-"+key).checked=settings[key];
    winterArea.refresh();winterVideoState();
    byId("winter-cover-options").hidden=!settings.showSnow;
    byId("winter-postman-row").hidden=!settings.showSnow;
    byId("winter-limit-panel").hidden=!settings.showSnow||settings.fullCover;
    byId("winter-cover-note").textContent=!settings.showSnow?
      "保留飘雪和歌词动画，底部不积雪，片尾保留背景。":settings.fullCover?
      "雪会在片尾盖住窗景，歌名和翻唱者显示在雪面上。":
      "保留窗景，雪只在底部慢慢积厚。上限按画面高度计算。";
    winterBackground.refresh();
  }
  function changeWinter(key,value){
    if(exportState||!winterOn())return;
    const settings=project[project.theme];
    if(!Object.hasOwn(settings,key)||settings[key]===value)return;
    settings[key]=value;
    if(winterDemo()&&["showSnow","fullCover","snowLimit"].includes(key))
      winterEpoch=performance.now()-(key==="snowLimit"?22100:16600);
    winterEditor();saveDraft();drawPreview();
  }
  for(const button of snowButtons)button.onclick=()=>changeWinter("texture",button.dataset.snowTexture);
  for(const [key,id] of Object.entries(snowSliders))byId(id).oninput=e=>changeWinter(key,e.target.valueAsNumber);
  for(const key of winterChecks)byId("winter-"+key).onchange=e=>changeWinter(key,e.target.checked);
  let arcadePreview;
  const arcadeTips={
    mix:"按整句轮换四种玩法，长句自动分屏。少于四句时按顺序播放已有段落。",
    bricks:"小球撞开砖墙露出歌词。遇到密集的歌词，小球会分裂，同时打出多个字。",
    snake:"方块在右上和左下交替排成歌词，再从不同方向穿过传送门。",
    push:"音符从不同方向推字入位。根据句长和节奏，在 33 张地图中自动选择。",
    drop:"带字的方块旋转、横移、落位。每三行清屏一次，尾句也会收场。"
  };
  function arcadeEditor(){
    for(const button of document.querySelectorAll("[data-arcade]")){
      button.setAttribute("aria-pressed",String(button.dataset.arcade===project.arcade.mode));
    }
    byId("arcade-caption").textContent=arcadeTips[project.arcade.mode];
    byId("arcade-seed").textContent="No. "+project.arcade.seed.toString(16).toUpperCase().padStart(8,"0");
  }
  function changeArcade(update){
    if(exportState||!arcadeOn())return;
    Object.assign(project.arcade,update);
    arcadeEditor();saveDraft();drawPreview();
  }
  for(const b of document.querySelectorAll("[data-arcade]")){
    b.onclick=()=>changeArcade({mode:b.dataset.arcade});
  }
  byId("arcade-shuffle").onclick=()=>changeArcade({seed:ArcadeStudio.seed()});
  const hasRainWords=()=>project.lyrics.some(line=>line.text.trim());
  const rainSignature=()=>project.lyrics.map(line=>line.time).join(';');
  function rainEditor(){
    const on=rainOn(),has=hasRainWords();
    if(!on)return;
    const pending=project.rain.pending===rainSignature()&&!!project.rain.pending;
    const hint=!has?"当前为示意画面。先导入歌词，或载入示例试听。":
      pending?"纯文本将在载入片段时按时长暂排，之后可逐句对轴。":
      project.rain.estimated?"纯文本已按时长暂排，请试听并逐句对轴。":
      mediaFile?"已载入片段，可直接播放并核对时间。":"歌词已就绪，下一步选择片段。";
    const late=Number.isFinite(mediaEl?.duration)?project.lyrics.filter(l=>l.text.trim()&&parseTime(l.time)>=mediaEl.duration).length:0;
    byId("rain-hint").textContent=late?late+" 句超出片段时长，请检查时间或整体对轴。":hint;
    byId("rain-source").textContent=has?"此处的视频只取声音。背景请在「画面」中选择。":"请先到「歌词」导入或填写原文。";
    byId("rain-sample").hidden=has||!!mediaFile;
    byId("rain-media").disabled=!has;
    byId("rain-media").setAttribute("aria-disabled",String(!has));
    for(const node of document.querySelectorAll("#rain-font-list button")){
      node.setAttribute("aria-pressed",String(!project.fonts.rainLyric&&node.dataset.face===project.rain.face));
    }
    byId("rain-gap").value=project.rain.spacing;
    byId("rain-gap-out").value=project.rain.spacing+"%";
  }
  function rainThemeChanged(following){
    rainArea.end();
    winterArea.end();mistArea.end();
    if(!rainOn()&&byId("tool-rain-scene").getAttribute("aria-pressed")==="true")byId("tool-media").click();
    if(rainOn()){rainArea.refresh();rainBackground.refresh()}
    if(!arranged()&&!canvasOnly()&&!hasWordCues()&&el["export-mode"].value==="video-direct"&&!videoIsSelected())
      el["export-mode"].value="direct";
    if(!rainOn())return;
    if(!following)byId("tool-lyrics").click();
    if(!project.lyrics.length)el["lrc-text"].closest("details").open=true;
    rainEditor();
    RainStudio.load().then(()=>{if(rainOn())drawPreview()}).catch(err=>status("雨落成诗载入失败，请检查字体及伞面文件。"+err.message,true));
  }
  function rainImport(raw){
    const timed=/^\s*\[\d+:/m.test(raw);
    const rows=parseLyricText(raw,{allowUntimed:!timed,startAt:0});
    if(!rows.length)return 0;
    const first=project.lyrics.length===0;
    if(first){
      const d=mediaEl?.duration;
      if(!timed&&Number.isFinite(d)&&d>0)rows.forEach((l,i)=>l.time=formatTime(i*d/rows.length,true));
      project.rain.pending=!timed&&!(Number.isFinite(d)&&d>0)?rows.map(l=>l.time).join(";"):"";
      project.rain.estimated=!timed;
      if(!mediaEl)project.duration=Math.max(project.duration,parseTime(rows.at(-1).time)+5);
    }else if(!timed){
      const start=parseTime(sortedLyrics().at(-1).time)+5;
      rows.forEach((l,i)=>l.time=formatTime(start+5*i,true));
    }
    appendLyrics(rows);
    if(first&&!mediaEl)setCurrentTime(parseTime(rows[0].time)+Math.min(2.5,rows.length>1?(parseTime(rows[1].time)-parseTime(rows[0].time))*.84:2.5));
    return rows.length;
  }
  function bindRain(importFile){
    for(const input of [el["media-input"],el["video-input"]]){
      input.addEventListener("click",event=>{
        if(rainOn()&&!hasRainWords()){
          event.preventDefault();byId("tool-lyrics").click();
          status("先导入歌词，确认后再选择片段。",true);
        }
      });
    }
    for(const item of document.querySelectorAll("[data-rain-go]"))item.onclick=()=>byId("tool-"+item.dataset.rainGo).click();
    for(const key of ["Wen","Long","Ma"]){
      const b=document.createElement("button"),s=document.createElement("span");
      b.type="button";b.dataset.face=key;b.textContent=RainStudio.faces[key];
      s.textContent="在雨落下的瞬间";s.style.fontFamily=key+",Wen,serif";b.append(s);
      b.onclick=()=>{delete project.fonts.rainLyric;project.rain.face=key;fontUi.refresh();rainEditor();saveDraft();drawPreview()};
      byId("rain-font-list").append(b);
    }
    byId("rain-gap").oninput=e=>{project.rain.spacing=Number(e.target.value);byId("rain-gap-out").value=project.rain.spacing+"%";saveDraft();drawPreview()};
    byId("rain-sample").onclick=async()=>{
      try{
        const r=await fetch("rain-sample.wav");
        if(!r.ok)throw Error("缺少示例音频");
        const blob=await r.blob();
        if(!rainOn()||mediaFile||project.lyrics.length||exportState)return;
        rainImport("[00:00.18]我又想起了你\n[00:03.00]在雨落下的瞬间\n[00:06.00]风从街角吹过\n[00:09.00]只剩雨声");
        importFile(new File([blob],"雨落成诗 · 示例.wav",{type:"audio/wav"}),"audio");
        mediaEl.play().catch(()=>status("示例已就绪，请点击播放。"));
      }catch(err){status("示例载入失败："+err.message,true)}
    };
  }
  async function canvasDirect(fps,duration,batch=null) {
    const name=arranged()?"主题编排":(winterOn()||mistOn())?sequence.themes[project.theme]:hasWordCues()?"逐字歌词":arcadeOn()?"电玩街机":"雨落成诗";
    const state={mode:"record",offline:true,controller:new AbortController(),jobId:"",cancelled:false};
    if(batch)state.controller=batch.controller;
    const signal=state.controller.signal,api="/api/recordings";
    const post=(p,body)=>exportApi(p,{method:"POST",signal,body});
    const json=(p,data)=>exportApi(p,{method:"POST",signal,headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
    exportState=state;
    const unlock=lockExportControls();
    el["cancel-export"].classList.remove("hidden");
    el["cancel-export"].textContent="停止合成";
    mediaEl.pause();
    try{
      const support=await exportApi("/api/status",{signal});
      if(!support.rainEngine)throw Error("请保存项目并重启 8772 网页版，载入画布合成服务。");
      const created=await json(api,{duration,filename:fileStem(),rainFps:fps});
      state.jobId=created.id;
      const path=api+"/"+state.jobId;
      status("正在送入原始音轨……");await post(path+"/media",mediaFile);
      const pipeline=batch||arranged()||hasWordCues()||winterOn()||mistOn()?sequenceReader(signal):null;
      let total;
      try{
        total=await window.encodeRain({project,background:!pipeline&&rainOn()?rainBackground:null,
          renderFrame:pipeline?.draw,lines:sortedLyrics(),parseTime,duration,fps,signal,
          send:blob=>post(path+"/chunk",blob),progress:p=>batch?batch.progress(p):status(name+" · "+fps+" 帧合成 "+Math.round(95*p)+"%")});
      }finally{pipeline?.close()}
      await json(path+"/finish",total);
      status("正在合并歌曲音轨……");
      while(true){
        const r=await exportApi(path+"/status",{signal});
        if(r.state==="done")break;
        if(r.state==="cancelled"||r.state==="error")throw Error(r.error||"已停止合成");
        await new Promise(resolve=>setTimeout(resolve,350));
      }
      signal.throwIfAborted();
      if(batch)return await json(path+"/store",{batch:batch.id,filename:batch.name});
      downloadExport(path+"/download",state,fileStem()+"-"+name+".mp4");
      status(name+" · "+fps+" 帧 MP4 已生成，正在下载。")
    }catch(e){
      if(state.jobId&&!state.cancelled)exportApi(api+"/"+state.jobId+"/cancel",{method:"POST"}).catch(()=>{});
      if(batch)throw e;
      status(state.cancelled?"合成已停止。":name+"合成失败："+e.message,!state.cancelled)
    }finally{
      exportState=null;unlock();el["cancel-export"].classList.add("hidden");updateTransport();drawPreview()
    }
  }


  function videoIsSelected() {
    if(canvasOnly())return false;
    return mediaKind === "video" && project.visualSource === "video";
  }

  function themeColors() {
    return THEMES[project.theme] || THEMES.paper;
  }

  function updateThemeControls(following=false) {
    Liubai.refresh(project);
    fontUi?.refresh();
    if (!Object.keys(layout.groups(project.theme)).length && document.getElementById("layout-edit").getAttribute("aria-pressed") === "true") {
      document.getElementById("layout-edit").click();
    }
    const rainy = project.theme === "rainy-night";
    const player = project.theme === "flow-player";
    document.getElementById("flow-background-controls").classList.toggle("hidden", !player);
    document.getElementById("flow-bg-blur").value = String(project.flowBackgroundBlur);
    document.getElementById("flow-bg-blur-value").textContent = String(project.flowBackgroundBlur);
    const vinyl = ["vinyl-player", "center-record"].includes(project.theme);
    const hydrogen = project.theme === "hydrogen-player";
    document.body.dataset.theme = project.theme;
    const tab=document.querySelector(".tool-tabs [aria-pressed=true]");
    if(tab && getComputedStyle(tab).display==="none")byId("tool-media").click();
    if(arcadeOn()){
      if(!following)byId("tool-media").click();
      arcadeEditor();
    }else if(!arranged())arcadePreview=null;
    if(winterOn()){
      if(!following)byId("tool-media").click();
      winterEpoch=performance.now();
      winterEditor();warmWinter();
    }else if(!arranged())winterPreview=null;
    if(mistOn()){
      if(!following)byId("tool-media").click();
      mistEpoch=performance.now();
      mistEditor();warmMist();
    }
    rainThemeChanged(following);
    const picker = el["theme-select"];
    picker.querySelectorAll('[data-legacy-theme]').forEach(option => option.remove());
    if (["paper", "rainy-night"].includes(project.theme)) {
      const legacy = document.createElement("option");
      legacy.value = project.theme; legacy.hidden = true; legacy.dataset.legacyTheme = "true";
      legacy.textContent = project.theme === "paper" ? "旧项目：暖纸唱片" : "旧项目：雨后便利店";
      picker.appendChild(legacy);
    }
    picker.value = project.theme;
    el["center-record-controls"].classList.toggle("hidden", project.theme !== "center-record");
    el["center-record-speed"].value = String(project.vinylSecondsPerTurn);
    el["center-record-speed-value"].textContent = `${project.vinylSecondsPerTurn} 秒/圈`;
    document.querySelector('meta[name="theme-color"]').content = hydrogen ? "#202c38" : player ? "#281e27" : rainy || vinyl ? "#193654" : "#e9e6dd";
    updateHydrogenControls();
    updateVinylBackgroundControls();
    updateVisualControls();
  }

  function updateHydrogenControls() {
    el["hydrogen-background-controls"].classList.toggle("hidden", project.theme !== "hydrogen-player");
    el["hydrogen-appearance"].value = project.hydrogenAppearance;
    for (const [id, key] of [["hydrogen-brightness", "hydrogenBrightness"], ["hydrogen-gradient-strength", "hydrogenGradientStrength"]]) {
      el[id].value = String(project[key]);
      el[id + "-value"].textContent = Math.round(project[key] * 100) + "%";
    }
  }

  function refreshHydrogenPalette(reset = false) {
    const source = videoIsSelected() ? (video.readyState >= 2 ? video : null) : coverImage;
    if (source) {
      try { project.hydrogenBackgroundColors = hydrogenTheme.sampleSource(source); }
      catch (_) { return; }
    } else if (reset) {
      project.hydrogenBackgroundColors = [...hydrogenTheme.DEFAULT_GRADIENT];
    } else return;
    saveDraft();
  }

  function applyVisualTransform(next) {
    const useVideo = videoIsSelected();
    const key = useVideo ? "videoTransform" : "coverTransform";
    const width = useVideo ? video.videoWidth : coverImage?.naturalWidth;
    const height = useVideo ? video.videoHeight : coverImage?.naturalHeight;
    if (width && height) {
      const placement = getVideoPlacement(width, height, coverFrame.size, next);
      project[key] = { x: placement.x, y: placement.y, scale: placement.scale };
    } else {
      project[key] = {
        x: Number.isFinite(Number(next.x)) ? Number(next.x) : 0,
        y: Number.isFinite(Number(next.y)) ? Number(next.y) : 0,
        scale: Math.min(3, Math.max(1, Number(next.scale) || 1))
      };
    }
    el["video-zoom"].value = String(project[key].scale);
    el["video-zoom-value"].textContent = Math.round(project[key].scale * 100) + "%";
    drawPreview();
  }

  function updateVisualControls() {
    const hasVideo = mediaKind === "video";
    const hasCover = !!project.coverData;
    const coverSelected = project.visualSource === "cover" && hasCover;
    const adjustable = videoIsSelected() || coverSelected;
    document.querySelector(".visual-controls").hidden = !hasVideo && !hasCover;
    const transform = videoIsSelected() ? project.videoTransform : project.coverTransform;
    el["visual-source-video"].disabled = !hasVideo;
    el["visual-source-cover"].disabled = !hasCover;
    el["remove-cover"].disabled = !hasCover;
    el["visual-source-video"].setAttribute("aria-pressed", String(videoIsSelected()));
    el["visual-source-cover"].setAttribute("aria-pressed", String(coverSelected));
    el["video-zoom"].disabled = !adjustable;
    el["video-reset"].disabled = !adjustable;
    el["video-zoom"].value = String(transform.scale);
    el["video-zoom-value"].textContent = Math.round(transform.scale * 100) + "%";
    const frameName = project.theme==="liubai" ? "封面区域" : ["vinyl-player", "center-record"].includes(project.theme) ? "唱片中央的圆形画面" : "预览中的方形画面";
    el["visual-help"].textContent = adjustable
      ? `在${frameName}按住拖动；图片刚好铺满时，先放大到 100% 以上再拖动。用滑杆或鼠标滚轮缩放。`
      : `导入视频或封面后，可在${frameName}上拖动，并用滑杆或鼠标滚轮缩放。`;
    canvas.classList.toggle("can-pan", adjustable);
  }

  function updateVinylBackgroundControls() {
    document.getElementById("vinyl-motion-blur").value = String(project.vinylBackgroundBlur);
    document.getElementById("vinyl-motion-blur-value").textContent = String(project.vinylBackgroundBlur);
    const custom = project.vinylBackgroundMode === "custom-image";
    el["vinyl-background-controls"].classList.toggle("hidden", project.theme !== "vinyl-player");
    const motion = !!vinylMotionFile;
    el["vinyl-bg-video"].setAttribute("aria-pressed", String(!custom && !motion));
    el["vinyl-bg-image"].setAttribute("aria-pressed", String(custom && !motion));
    el["vinyl-bg-remove"].disabled = !project.vinylBackgroundData;
    el["vinyl-speed"].value = String(project.vinylSecondsPerTurn);
    el["vinyl-speed-value"].textContent = `${project.vinylSecondsPerTurn} 秒/圈`;
    el["vinyl-bg-status"].textContent = motion ? "正在使用动态背景；可切换回取色渐变或背景图片。" : custom
      ? project.vinylBackgroundData ? "正在使用自定义背景图片。" : "请导入背景图片；当前暂用视频渐变。"
      : mediaKind === "video" ? vinylPaletteStatus : "未导入视频时使用内置深蓝渐变。";
  }

  function loadVinylBackgroundData(data) {
    if (!data) {
      vinylBackgroundImage = null;
      updateVinylBackgroundControls();
      drawPreview();
      return;
    }
    const image = new Image();
    image.onload = () => {
      if (project.vinylBackgroundData !== data) return;
      vinylBackgroundImage = image;
      updateVinylBackgroundControls();
      drawPreview();
    };
    image.onerror = () => {
      if (project.vinylBackgroundData !== data) return;
      vinylBackgroundImage = null;
      status("背景图片无法打开，已使用渐变背景。", true);
      drawPreview();
    };
    image.src = data;
  }

  async function sampleVinylBackground(sourceURL) {
    const token = ++vinylSampleToken;
    vinylPaletteStatus = "正在从视频画面提取颜色……";
    updateVinylBackgroundControls();
    try {
      const colors = await vinylTheme.sampleGradientFromVideo(sourceURL);
      if (token !== vinylSampleToken || mediaURL !== sourceURL || mediaKind !== "video") return;
      project.vinylBackgroundColors = colors;
      vinylPaletteStatus = "已根据导入视频生成纯色渐变。";
      updateVinylBackgroundControls();
      saveDraft();
      drawPreview();
    } catch (_) {
      if (token !== vinylSampleToken) return;
      vinylPaletteStatus = "无法从视频取色，当前使用上次色调或内置渐变。";
      updateVinylBackgroundControls();
    }
  }

  function parseTime(raw) {
    if (typeof raw === "number") return Number.isFinite(raw) ? Math.max(0, raw) : 0;
    const parts = String(raw || "").trim().split(":").map(Number);
    if (!parts.length || parts.some(part => !Number.isFinite(part) || part < 0)) return 0;
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  function formatTime(seconds, precise = false) {
    const safe = Math.max(0, Number(seconds) || 0);
    const hours = Math.floor(safe / 3600);
    const minutes = Math.floor((safe % 3600) / 60);
    const sec = Math.floor(safe % 60);
    const stamp = (hours ? String(hours).padStart(2, "0") + ":" : "") +
      String(minutes).padStart(2, "0") + ":" + String(sec).padStart(2, "0");
    return precise ? stamp + "." + String(Math.floor((safe % 1) * 100 + 1e-7)).padStart(2, "0") : stamp;
  }

  function timeFont(size) {
    return "700 " + size + "px Consolas, 'Microsoft YaHei', monospace";
  }

  function sortedLyrics() {
    return [...project.lyrics].sort((a, b) => parseTime(a.time) - parseTime(b.time));
  }

  function activeIndex(lines, seconds) {
    let index = -1;
    for (let i = 0; i < lines.length; i++) {
      if (parseTime(lines[i].time) <= seconds + 0.02) index = i;
      else break;
    }
    return index;
  }

  function scrollCenterIndex(lines, seconds) {
    if (!lines.length) return 0;
    const times = lines.map(line => parseTime(line.time));
    if (seconds <= times[0]) return 0;
    let target = 0;
    for (let index = 1; index < times.length; index++) {
      if (times[index] <= seconds) target = index;
      else break;
    }
    if (target === 0) return 0;
    const transitionStart = times[target];
    if (transitionStart <= times[target - 1]) return target;
    const progress = Math.max(0, Math.min(1, (seconds - transitionStart) / 0.3));
    const eased = 1 - Math.pow(1 - progress, 3);
    return target - 1 + eased;
  }

  function drawScrollingLyrics(lines) {
    const top = 212;
    const bottom = 990;
    const centerY = 600;
    const spacing = 88;
    const fadeDistance = 150;
    const centerIndex = scrollCenterIndex(lines, currentTime);
    const selected = activeIndex(lines, currentTime);
    const activeProgress = selected > 0
      ? Math.max(0, Math.min(1, centerIndex - selected + 1))
      : 1;
    const palette = themeColors();
    const first = Math.max(0, Math.floor(centerIndex) - 5);
    const last = Math.min(lines.length - 1, Math.ceil(centerIndex) + 5);

    ctx.save();
    ctx.beginPath();
    ctx.rect(830, top, 994, bottom - top);
    ctx.clip();
    for (let index = first; index <= last; index++) {
      const line = lines[index];
      const y = centerY + (index - centerIndex) * spacing;
      const edgeAlpha = Math.min((y - top) / fadeDistance, (bottom - y) / fadeDistance);
      const alpha = Math.max(0, Math.min(1, edgeAlpha));
      const isActive = index === selected;
      ctx.globalAlpha = isActive ? activeProgress : alpha;
      if (isActive) {
        ctx.fillStyle = palette.activeBackground;
        ctx.fillRect(830, y - 27, 994, 76);
        ctx.fillStyle = palette.activeAccent;
        ctx.fillRect(830, y - 27, 5, 76);
      }
      ctx.fillStyle = isActive ? palette.activeTime : palette.idleTime;
      ctx.font = pickFont("time", timeFont(21));
      ctx.fillText(formatTime(parseTime(line.time)), 850, y + 5);
      ctx.fillStyle = isActive ? palette.activeText : palette.idleText;
      ctx.font = pickFont("lyric", (isActive ? "700 " : "400 ") + "30px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(line.text || "（空白歌词）", 750), 1000, y + 3);
      if (line.translation) {
        ctx.fillStyle = isActive ? palette.activeTranslation : palette.idleTranslation;
        ctx.font = pickFont("translation", "20px Georgia,'Microsoft YaHei',serif");
        ctx.fillText(fitText(line.translation, 760), 1000, y + 32);
      }
      ctx.strokeStyle = palette.lyricLine;
      ctx.beginPath(); ctx.moveTo(842, y + 55); ctx.lineTo(1810, y + 55); ctx.stroke();
    }
    ctx.restore();
  }

  function updateLyricDisplayButtons() {
    const scrolling = project.lyricDisplay === "scroll";
    el["lyric-style-timeline"].setAttribute("aria-pressed", String(!scrolling));
    el["lyric-style-scroll"].setAttribute("aria-pressed", String(scrolling));
  }

  function status(message, error = false) {
    el["export-status"].textContent = message;
    el["export-status"].classList.toggle("error", error);
  }

  function saveDraft() {
    if(concertWorker)return;
    if(rainOn()&&!exportState)rainEditor();
    el["save-state"].textContent = "保存中";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(persistDraft, 250);
  }

  let draftWriteQueue = Promise.resolve();
  async function persistDraft() {
    if (!draftStorageReadable) {
      el["save-state"].textContent = "草稿读取失败，请保存 JSON";
      return false;
    }
    try {
      const snapshot = structuredClone(project);
      const write = draftWriteQueue.catch(() => {}).then(() => window.SongcutPendantStorage.write({format:'songcut-pendant-draft-v1',project:snapshot,legacySnapshot:legacyDraftBaseline}));
      draftWriteQueue = write;
      await write;
      el["save-state"].textContent = "已保存到本机";
      return true;
    } catch (_) {
      el["save-state"].textContent = "存储空间不足";
      return false;
    }
  }

  function updateMetadataFields() {
    el["song-title"].value = project.title;
    el["song-artist"].value = project.artist;
    el["song-album"].value = project.album;
    el["song-duration"].value = formatTime(project.duration);
    el["song-tags"].value = project.tags;
    el["song-footer"].value = project.footer;
    el["song-description"].value = project.description;
    el.seek.max = String(project.duration);
    updateTransport();
  }

  function loadCoverData(data) {
    if (!data) {
      coverImage = null;
      el["cover-name"].textContent = "视频也可使用 · PNG、JPG、WebP";
      updateVisualControls();
      return;
    }
    const image = new Image();
    image.onload = () => {
      if (project.coverData !== data) return;
      coverImage = image;
      refreshHydrogenPalette();
      if (project.visualSource === "cover") applyVisualTransform(project.coverTransform);
      else drawPreview();
    };
    image.onerror = () => {
      coverImage = null;
      status("封面图片无法打开。", true);
    };
    image.src = data;
    el["cover-name"].textContent = "已载入封面";
    updateVisualControls();
  }

  function updateTransport() {
    if(timingUi?.visible())return;
    sequenceUi?.tick();
    const duration = mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration;
    el["time-readout"].textContent = formatTime(currentTime) + " / " + formatTime(duration);
    el.seek.max = String(Math.max(1, duration));
    el.seek.value = String(Math.min(currentTime, duration));
    el.seek.style.setProperty("--played", (100 * el.seek.valueAsNumber / Number(el.seek.max)) + "%");
    const isPlaying = mediaEl && !mediaEl.paused;
    const playLabel = isPlaying ? "暂停" : "播放";
    if (el["play-toggle"].getAttribute("aria-label") !== playLabel) {
      el["play-toggle"].innerHTML = isPlaying
        ? '<svg class="transport-icon pause-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.7" y="5.8" width="4.2" height="12.4" rx="2.1"/><rect x="13.1" y="5.8" width="4.2" height="12.4" rx="2.1"/></svg>'
        : '<svg class="transport-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6.8c0-1.1 1.2-1.7 2.2-1.1l8.1 5.1a1.4 1.4 0 0 1 0 2.4l-8.1 5.1A1.4 1.4 0 0 1 8 17.2z"/></svg>';
      el["play-toggle"].setAttribute("aria-label", playLabel);
    }
    const lines = sortedLyrics();
    const active = lines[activeIndex(lines, currentTime)]?.id ?? null;
    if (active !== lastActiveId) {
      lastActiveId = active;
      document.querySelectorAll(".lyric-row").forEach(row => {
        row.classList.toggle("is-active", Number(row.dataset.id) === active);
      });
    }
  }

  function onTimeChange() {
    currentTime = mediaEl ? mediaEl.currentTime : currentTime;
    updateTransport();
    if (!mediaEl || mediaEl.paused) drawPreview();
  }

  function cancelVideoFrameDraw() {
    if (videoFrameRequest && typeof video.cancelVideoFrameCallback === "function") {
      video.cancelVideoFrameCallback(videoFrameRequest);
    }
    videoFrameRequest = 0;
  }

  function scheduleVideoFrameDraw() {
    if (arranged() || mediaEl !== video || video.paused || videoFrameRequest || typeof video.requestVideoFrameCallback !== "function" || window.SongcutPendants.hasActiveMotion(project,video.currentTime)) return;
    videoFrameRequest = video.requestVideoFrameCallback(() => {
      videoFrameRequest = 0;
      if (mediaEl !== video || video.paused) return;
      if (window.SongcutPendants.hasActiveMotion(project,video.currentTime)) return;
      currentTime = video.currentTime;
      updateTransport();
      drawPreview();
      scheduleVideoFrameDraw();
    });
  }

  function onMediaPlay(element) {
    updateTransport();
    if (element === video&&!timingUi?.visible()) scheduleVideoFrameDraw();
  }

  function onMediaPause(element) {
    if (element === video) cancelVideoFrameDraw();
    updateTransport();
  }

  function setCurrentTime(seconds) {
    sequenceUi?.endTest();
    const duration = mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration;
    const target = Math.max(0, Math.min(seconds, duration || 0));
    currentTime = target;
    if (mediaEl && mediaEl.readyState >= 1) mediaEl.currentTime = target;
    updateTransport();
    drawPreview();
  }

  function makeButton(text, title, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = text;
    button.title = title;
    button.setAttribute("aria-label", title);
    button.addEventListener("click", handler);
    return button;
  }

  function makeInput(className, value, placeholder, onChange, eventName = "input") {
    const input = document.createElement("input");
    input.className = className;
    input.value = value;
    input.placeholder = placeholder;
    input.addEventListener(eventName, () => onChange(input.value));
    return input;
  }

  function retimeLine(line,time) {
    const delta=parseTime(time)-parseTime(line.time);
    if((project.theme==="liubai"||arranged()) && line.text.includes("<"))line.text=Liubai.shiftWords(line.text,delta);
    line.time=time;
  }

  function renderLyricEditor() {
    const list = el["lyric-list"];
    list.replaceChildren();
    const lines = sortedLyrics();
    el["line-count"].textContent = lines.length + " 行";
    el["clear-lyrics"].disabled = lines.length === 0;
    document.getElementById("locate-line").disabled = !lines.length;
    el["apply-lyric-offset"].disabled = lines.length === 0;
    if (!lines.length) {
      const empty = document.createElement("div");
      empty.className = "lyric-empty";
      empty.textContent = "还没有歌词。添加第一句，或批量导入 LRC。";
      list.appendChild(empty);
      return;
    }
    lines.forEach((line, index) => {
      const row = document.createElement("article");
      row.className = "lyric-row";
      row.dataset.id = String(line.id);
      const top = document.createElement("div");
      top.className = "lyric-row-top";
      const number = document.createElement("span");
      number.className = "lyric-index";
      number.textContent = "第 " + String(index + 1).padStart(2, "0") + " 句";
      top.appendChild(number);
      top.appendChild(makeButton("取当前时间", "把当前播放时间填给这句", () => {
        retimeLine(line,formatTime(currentTime, true));
        saveDraft();
        renderLyricEditor();
        drawPreview();
      }));
      top.appendChild(makeButton("▶", "跳到这句", () => setCurrentTime(parseTime(line.time))));
      top.appendChild(makeButton("×", "删除这句", () => {
        project.lyrics = project.lyrics.filter(item => item.id !== line.id);
        saveDraft();
        renderLyricEditor();
        drawPreview();
      }));
      const fields = document.createElement("div");
      fields.className = "lyric-row-fields";
      const time = makeInput("time-input", line.time, "00:00", value => {
        retimeLine(line,value);
        saveDraft();
        renderLyricEditor();
        drawPreview();
      }, "change");
      time.setAttribute("aria-label", "第 " + (index + 1) + " 句时间");
      const text = makeInput("", line.text, "歌词文字", value => {
        if(line.wordMs&&timing.units(line.text).length!==timing.units(value).length){
          delete line.wordMs;status("本句字数已改变，请进入「歌词对轴」重新标记本句逐字时间。");
        }
        line.text = value;
        saveDraft();
        drawPreview();
      });
      text.setAttribute("aria-label", "第 " + (index + 1) + " 句歌词");
      const translation = makeInput("translation", line.translation, "翻译 / 副歌词（可选）", value => {
        line.translation = value;
        saveDraft();
        drawPreview();
      });
      translation.setAttribute("aria-label", "第 " + (index + 1) + " 句翻译");
      fields.append(time, text, translation);
      row.append(top, fields);
      list.appendChild(row);
    });
    lastActiveId = null;
    updateTransport();
  }

  function addLine() {
    const id = Date.now() + Math.floor(Math.random() * 100000);
    project.lyrics.push({
      id,
      time: formatTime(currentTime, true),
      text: "",
      translation: ""
    });
    saveDraft();
    renderLyricEditor();
    drawPreview();
    const row = el["lyric-list"].querySelector('[data-id="' + id + '"]');
    row?.querySelector(".time-input + input")?.focus();
  }

  function clearLyrics() {
    const count = project.lyrics.length;
    if (!count) return;
    project.lyrics = [];
    el["lyrics-file-name"].textContent = "导入时追加到已有歌词。";
    saveDraft();
    renderLyricEditor();
    drawPreview();
    status(`已清空 ${count} 句歌词。`);
  }

  function applyLyricOffset() {
    const rawOffset = el["lyric-offset"].value.trim();
    const offset = Number(rawOffset);
    if (!rawOffset || !Number.isFinite(offset) || !el["lyric-offset"].checkValidity()) {
      return status("请输入 -3600 到 3600 秒之间的有效偏移量。", true);
    }
    if (offset === 0) return status("偏移量为 0 秒，歌词时间没有变化。", true);
    const count = project.lyrics.length;
    if (!count) return status("请先导入或添加歌词。", true);
    let clampedCount = 0;
    project.lyrics = project.lyrics.map(line => {
      const shiftedCentiseconds = Math.round((parseTime(line.time) + offset) * 100);
      if (shiftedCentiseconds < 0) clampedCount++;
      const updated={...line};
      retimeLine(updated,line.wordMs?timing.stamp(Math.max(0,Math.round((parseTime(line.time)+offset)*1000))):formatTime(Math.max(0, shiftedCentiseconds) / 100, true));
      return updated;
    });
    saveDraft();
    renderLyricEditor();
    drawPreview();
    const action = offset > 0 ? "后移" : "前移";
    const note = clampedCount ? `，其中 ${clampedCount} 句已归到 00:00` : "";
    status(`已将 ${count} 句歌词整体${action} ${Math.abs(offset)} 秒${note}。`);
  }

  function appendLyrics(lines) {
    if (!lines.length) return false;
    const nextId = Math.max(Date.now(), ...project.lyrics.map(line => Number(line.id) || 0)) + 1;
    project.lyrics.push(...lines.map((line, index) => timing.normalize({ ...line, id: nextId + index })));
    saveDraft();
    renderLyricEditor();
    drawPreview();
    return true;
  }

  function importOnlineLyrics(mode, rows, updates) {
    if (exportState) throw new Error("请等当前导出结束后再导入歌词。");
    const current = project.lyrics;
    let message;
    if (mode === "fill") {
      if (!updates.length) throw new Error("没有时间匹配的空白译文。");
      for (const {index, text} of updates) current[index].translation = text;
      message = "已补入 " + updates.length + " 句译文，原文与时间轴不变。";
    } else {
      const keep = mode === "append" ? current : [];
      if (!rows.length || rows.length + keep.length > 1000) throw new Error("请检查歌词数量，最多支持 1000 句。");
      const first = Math.max(Date.now(), ...current.map(l => Number(l.id) || 0)) + 1;
      project.lyrics = keep.concat(rows.map((row, i) => ({...row, id:first + i})));
      project.rain.pending = "";
      project.rain.estimated = false;
      if (!mediaEl) {
        project.duration = Math.max(project.duration, parseTime(rows.at(-1).time) + 5);
        el["song-duration"].value = formatTime(project.duration);
        el.seek.max = String(project.duration);
      }
      message = "已从在线搜索导入 " + rows.length + " 句歌词。";
    }
    el["lyrics-file-name"].textContent = message;
    saveDraft();
    renderLyricEditor();
    drawPreview();
    status(message);
  }

  function applyTranslations(text) {
    const resultEl = document.getElementById("translation-result");
    const lines = sortedLyrics();
    if (!lines.length) { resultEl.textContent = "请先导入或填写原文歌词。"; return; }
    if (!text.trim()) { resultEl.textContent = "请先粘贴翻译或选择翻译文件。"; return; }
    let result;
    try {
      result = matchTranslations(lines, text);
    } catch (error) {
      resultEl.textContent = "翻译导入失败，请刷新页面重试；已有歌词未修改。";
      console.error("Translation import failed:", error);
      return;
    }
    for (const update of result.updates) lines[update.index].translation = update.text;
    if (result.updates.length) { saveDraft(); renderLyricEditor(); drawPreview(); }
    const mode = result.mode === "time" ? "按时间匹配" : "按行对应";
    resultEl.textContent = `${mode}：已填入 ${result.updates.length} 句，保留已有翻译 ${result.skipped} 句，未匹配 ${result.unmatched} 句。`;
  }

  async function importTranslationFile() {
    const input = document.getElementById("translation-file");
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (!/\.(txt|lrc)$/i.test(file.name)) throw new Error("请选择 TXT 或 LRC 文件。");
      applyTranslations(decodeLyricBytes(await file.arrayBuffer()));
    } catch (error) {
      document.getElementById("translation-result").textContent = "翻译文件读取失败：" + (error?.message || String(error));
    } finally { input.value = ""; }
  }

  function importLrc() {
    const raw = el["lrc-text"].value.trim();
    if (!raw) return status("先粘贴歌词或逐行文本。", true);
    if(rainOn()){
      const count=rainImport(raw);
      if(!count)return status("没有找到有效歌词。",true);
      el["lrc-text"].value="";el["lrc-text"].closest("details").open=false;
      status("已导入 "+count+" 句，请选择片段或继续对轴。");return;
    }
    const imported = parseLyricText(raw, { startAt: currentTime, allowUntimed: true });
    if (!appendLyrics(imported)) return status("没有找到可导入的歌词。", true);
    el["lrc-text"].value = "";
    el["lrc-text"].closest("details").open = false;
    status("已导入 " + imported.length + " 句歌词。");
  }

  async function importLyricFile() {
    const input = el["lyrics-file-input"];
    const file = input.files?.[0];
    if (!file) return;
    try {
      if (!/\.(txt|lrc)$/i.test(file.name)) {
        return status("请选择 .txt 或 .lrc 歌词文件。", true);
      }
      const text = decodeLyricBytes(await file.arrayBuffer());
      if(rainOn()){
        const count=rainImport(text);
        if(!count)return status("没有找到有效歌词。",true);
        el["lyrics-file-name"].textContent=file.name+" · 已追加 "+count+" 句";
        el["lrc-text"].closest("details").open=false;
        status("已导入 "+count+" 句，请选择片段或继续对轴。");return;
      }
      const imported = parseLyricText(text, { allowUntimed: false });
      if (!appendLyrics(imported)) {
        return status("文件中没有找到有效的 [时间]（歌词）行。", true);
      }
      el["lyrics-file-name"].textContent = file.name + " · 已追加 " + imported.length + " 句";
      status("已从 " + file.name + " 导入 " + imported.length + " 句歌词。");
    } catch (error) {
      status("歌词文件读取失败：" + (error?.message || String(error)), true);
    } finally {
      input.value = "";
    }
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function fileStem() {
    return (project.title || "歌切视频").replace(/[\\/:*?"<>|]/g, "_").slice(0, 60);
  }

  async function saveJson() {
    const snapshot = { ...project, fonts: { ...project.fonts } };
    if (document.getElementById("font-embed").checked) {
      try { snapshot.fontFiles = await studioFonts.pack(snapshot); }
      catch (error) { return status("无法附带字体：" + error.message, true); }
    }
    const json = JSON.stringify(snapshot, null, 2);
    downloadBlob(new Blob([json], { type: "application/json" }), fileStem() + "-项目.json");
    status("项目 JSON 已保存。歌曲文件需要下次重新导入。");
  }

  function warmSequence(){
    if(!arranged())return;
    const names=usedThemes();
    if(names.has("winter"))warmWinter();
    if(names.has("mist"))warmMist();
    if(names.has("rain")&&!RainStudio.ready())
      RainStudio.load().then(drawPreview).catch(err=>status(err.message,true));
    if(names.has("liubai")&&!project.coverData)Liubai.readyArt().catch(()=>{});
    if(sequencePendants().length)pendantUi.preload(sequencePendants()).catch(()=>{});
  }

  async function prepareSequence(themes,record=false,png=false){
    if(themes.has("mist")){
      if(!project.lyrics.some(l=>l.text.trim()&&parseTime(l.time)<songLength()))
        throw Error("雾窗需要至少一句时长范围内的原文。");
      await MistStudio.load();
      if(project.mist.useVideo){
        if(mediaKind!=="video"||!mediaURL||!video.videoWidth)
          throw Error("雾窗 · 请导入视频，或取消「用导入的视频作背景」。");
      }else if(mistBackground.issue())throw Error("雾窗 · "+mistBackground.issue());
    }
    if(themes.has("winter")){
      if(!project.lyrics.some(l=>l.text.trim()&&parseTime(l.time)<songLength()))
        throw Error("冬日来信需要至少一句时长范围内的原文。");
      await WinterStudio.load();
      if(project.winter.useVideo){
        if(mediaKind!=="video"||!mediaURL||!video.videoWidth)
          throw Error("冬日来信 · 请导入直播视频，或取消「用导入的视频作背景」。");
      }else if(winterBackground.issue())throw Error("冬日来信 · "+winterBackground.issue());
    }
    if(themes.has("rain")){
      if(rainBackground.issue())throw Error("雨落成诗 · "+rainBackground.issue());
      if(!hasRainWords())throw Error("雨落成诗需要先导入歌词。");
      await RainStudio.load();
    }
    if(themes.has("arcade")&&!ArcadeStudio.timeline(project.lyrics,parseTime,songLength(),project.arcade.mode).length)
      throw Error("电玩街机需要至少一句时长范围内的原文。");
    if(themes.has("flow-player")&&(flowBackgroundLoading||(project.flowBackgroundName&&!flowBackgroundFile)))
      throw Error("流光播放器 · 请等待背景载入，或重新选择背景。");
    if(themes.has("vinyl-player")&&(vinylMotionLoading||(project.vinylMotionName&&!vinylMotionFile)))
      throw Error("黑胶歌词 · 请等待背景载入，或重新选择动态背景。");
    if(themes.has("liubai")&&!project.coverData&&!(mediaKind==="video"&&project.visualSource==="video"))await Liubai.readyArt();
    for(const theme of themes){
      if(theme==="arcade")continue;
      const missing=theme==="rain"?project.fonts.rainLyric&&!studioFonts.get(project.fonts.rainLyric):
        studioFonts.usedIds(project,theme).some(id=>!studioFonts.get(id));
      if(missing)throw Error(sequence.themes[theme]+" · 请重新载入自定义字体。");
    }
    if([...themes].some(t=>!canvasTheme(t))){
      if(project.visualSource==="cover"&&project.coverData&&!coverImage)throw Error("封面尚未载入完成。");
      if(mediaKind==="video"&&project.visualSource==="video"&&!video.videoWidth)throw Error("请等待视频载入完成。");
    }
    if(!png){
      const items=sequencePendants();
      if(!record&&items.some(p=>!p.muted&&p.data.startsWith("data:video/")))
        throw Error("编排中有开启声音的视频挂件，请选「实时录制」保留混音，或先静音挂件。");
      await pendantUi.preload(items);
    }
  }

  // Per-export decoders never seek the preview media or change the editor's selected shot.
  function sequenceReader(signal,png=false){
    const decoders=new Map();
    async function read(key,url,t){
      if(!decoders.has(key)){
        const reader=key==="rain"?await rainBackground.reader(signal):
          key==="mist"?await mistBackground.reader(signal):
          key==="winter"?await winterBackground.reader(signal):await RainBackground.videoReader(url,signal);
        decoders.set(key,reader);
      }
      return decoders.get(key).frame(t);
    }
    async function draw(context,t){
      const state=sequenceState(t);
      const names=new Set([state.theme,state.from].filter(Boolean));
      const frames={png,pendants:new Map()};
      if(names.has("rain"))frames.rain=await read("rain",null,t);
      if(names.has("winter")&&!project.winter.useVideo&&project.winter.backgroundName)
        frames.winter=await read("winter",null,t);
      if(names.has("mist")&&!project.mist.useVideo&&project.mist.backgroundName)
        frames.mist=await read("mist",null,t);
      if(names.has("flow-player")&&flowBackgroundFile)frames.flow=await read("flow",flowBackgroundURL,t);
      if(names.has("vinyl-player")&&vinylMotionFile)frames.vinyl=await read("vinyl",vinylMotionURL,t);
      if((names.has("winter")&&project.winter.useVideo)||
         (names.has("mist")&&project.mist.useVideo)||
         ([...names].some(t=>!canvasTheme(t))&&mediaKind==="video"&&project.visualSource==="video"))
        frames.video=await read("video",mediaURL,t);
      if(!png)for(const theme of names){
        for(const p of project.pendants[theme]||[]){
          if(p.data.startsWith("data:video/")&&SongcutPendants.active(p,t))
            frames.pendants.set(p.id,await read("pendant:"+p.id,p.data,t));
        }
      }
      signal.throwIfAborted();
      renderComposition(context,t,frames);
    }
    return {draw,close(){for(const reader of decoders.values())reader.close();decoders.clear()}};
  }

  async function sequencePng(){
    if(exportState)return;
    const t=currentTime,{theme,from}=sequenceState(t);
    const controller=new AbortController(),pipeline=sequenceReader(controller.signal,true);
    const unlock=lockExportControls();
    exportState={mode:"png",controller};
    try{
      await prepareSequence(new Set([theme,from].filter(Boolean)),false,true);
      const picture=document.createElement("canvas");
      picture.width=canvas.width;picture.height=canvas.height;
      await pipeline.draw(picture.getContext("2d",{alpha:false}),t);
      const blob=await new Promise(resolve=>picture.toBlob(resolve,"image/png"));
      if(!blob)throw Error("未能读取画面。");
      downloadBlob(blob,fileStem()+"-"+formatTime(t,true).replace(/:/g,"-")+".png");
      status("当前编排画面已导出。");
    }catch(err){status("编排截图失败，"+err.message,true)}
    finally{pipeline.close();exportState=null;unlock();sequenceUi.tick(true);drawPreview()}
  }


  async function exportPng() {
    if(arranged()||winterOn()||mistOn())return sequencePng();
    if(rainOn()&&rainBackground.issue())return status(rainBackground.issue(),true);
    if(rainOn()&&(!RainStudio.ready()||!hasRainWords()))return status("请先导入歌词，等待伞面和字体加载完成。",true);
    if(rainOn()&&project.rain.backgroundName){
      const snapshot=document.createElement("canvas"),p=project,time=currentTime;
      snapshot.width=canvas.width;snapshot.height=canvas.height;
      const renderer=RainStudio.create(),name=fileStem();
      renderer.configure(p,sortedLyrics(),parseTime,Number.isFinite(mediaEl?.duration)?mediaEl.duration:p.duration,false);
      let reader;
      try{
        reader=await rainBackground.reader();
        renderer.render(snapshot.getContext("2d"),time,await reader.frame(time));
        const blob=await new Promise(resolve=>snapshot.toBlob(resolve,"image/png"));
        if(!blob)throw Error("无法生成图片。");
        downloadBlob(blob,name+"-"+formatTime(time).replace(/:/g,"-")+".png");
        status("已导出当前画面 PNG。");
      }catch(err){status("背景截图失败，"+err.message,true)}
      finally{reader?.close()}
      return;
    }
    pendantUi?.setSuspend(true);
    drawPreview();
    canvas.toBlob(blob => {
      if (!blob) return status("当前画面导出失败。", true);
      downloadBlob(blob, fileStem() + "-" + formatTime(currentTime).replace(/:/g, "-") + ".png");
      status("已导出当前画面 PNG。");
    }, "image/png");
    pendantUi?.setSuspend(false);
    drawPreview();
  }

  async function exportApi(path, options = {}) {
    const response = await fetch(path, { cache: "no-store", ...options });
    const value = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(value.error || "本机合成服务没有响应");
    return value;
  }

  function lockExportControls() {
    winterArea.end();mistArea.end();
    if (videoDrag) {
      videoDrag = null;
      canvas.classList.remove("is-panning");
    }
    const controls = [...document.querySelectorAll("input,textarea,select,button")]
      .filter(control => control !== el["cancel-export"] && control !== el["export-video"] && control !== el["shutdown-studio"]);
    const previous = controls.map(control => [control, control.disabled]);
    controls.forEach(control => { control.disabled = true; });
    el["export-video"].disabled = true;
    return () => {
      previous.forEach(([control, disabled]) => { control.disabled = disabled; });
      el["export-video"].disabled = false;
    };
  }

  function downloadExport(path, state, filename) {
    const link = document.createElement("a");
    link.href = path;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    state.delivered = true;
  }

  async function exportRecordedVideo() {
    if (!mediaEl || !mediaFile) return status("请先导入音频或视频素材，再录制歌词视频。", true);
    const duration = mediaEl.duration;
    if (!Number.isFinite(duration) || duration <= 0) return status("素材时长还未读取完成，请稍后再试。", true);
    if (duration > 3600) return status("单次录制目前支持最长 60 分钟的素材。", true);
    if (!canvas.captureStream || typeof MediaRecorder === "undefined") {
      return status("当前浏览器不支持画布实时录制，请改用直接合成。", true);
    }
    const captureMedia = mediaEl.captureStream || mediaEl.mozCaptureStream;
    if (typeof captureMedia !== "function") {
      return status("当前浏览器无法捕获素材音轨，请改用直接合成。", true);
    }
    if (videoIsSelected() && (!video.videoWidth || !video.videoHeight)) return status("视频画面尚未读取完成，请稍后再试。", true);
    if (project.visualSource === "cover" && project.coverData && !coverImage) return status("封面还在载入，请稍后再试。", true);

    const state = { mode: "record", cancelled: false, jobId: "", controller: new AbortController(), uploadQueue: Promise.resolve(), recordedChunks: 0, recordedBytes: 0 };
    state.cancelPromise = new Promise(resolve => { state.resolveCancel = resolve; });
    exportState = state;
    state.unlockControls = lockExportControls();
    el["cancel-export"].classList.remove("hidden");
    el["cancel-export"].textContent = "停止录制";
    mediaEl.pause();
    let canvasStream = null;
    let sourceStream = null;
    let recordingStream = null;
    let recorder = null;
    let stopRecording = null;
    let stopWatchingVisibility = null;
    let audioMix = null;
    try {
      await pendantUi.prepareAudio(arranged()?sequencePendants():undefined);
      if((arranged()?usedThemes().has("rain"):rainOn())&&project.rain.backgroundName){
        currentTime=0;
        await rainBackground.rewind(state.controller.signal);
        state.controller.signal.throwIfAborted();
        drawPreview();
      }
      if(usedThemes().has("mist")&&!project.mist.useVideo&&project.mist.backgroundName){
        currentTime=0;
        await mistBackground.rewind(state.controller.signal);
        state.controller.signal.throwIfAborted();
        drawPreview();
      }
      if(usedThemes().has("winter")&&!project.winter.useVideo&&project.winter.backgroundName){
        currentTime=0;
        await winterBackground.rewind(state.controller.signal);
        state.controller.signal.throwIfAborted();
        drawPreview();
      }
      canvasStream = canvas.captureStream(30);
      const createdPromise = exportApi("/api/recordings", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ duration, filename: fileStem(), ...((arranged()||canvasOnly()||hasWordCues())?{rainRecord:true}:{}) })
      });
      state.jobReady = createdPromise.then(created => {
        state.jobId = created.id;
        return created.id;
      });
      stopWatchingVisibility = window.SongcutRecordingExport.watchRecordingVisibility(document, () => {
        if (state.cancelled || state.recordingError) return;
        window.SongcutRecordingExport.failRecording(
          state, mediaEl, recorder,
          new Error("实时录制时请保持制作台页面在前台；本次录制已中止。")
        );
        if (state.cancelPlayback) state.cancelPlayback();
        state.resolveCancel();
      });
      if (!window.SongcutRecordingExport.canStartRecording(document, state)) throw state.recordingError;
      currentTime = 0;
      drawPreview();
      const playback = window.SongcutRecordingExport.beginPlaybackFromStart(mediaEl, () => {
        if (!window.SongcutRecordingExport.canStartRecording(document, state)) {
          throw state.recordingError || new Error("实时录制时请保持制作台页面在前台；本次录制已中止。");
        }
        sourceStream = captureMedia.call(mediaEl);
        if (mediaKind === "audio" && !sourceStream.getAudioTracks().length) {
          throw new Error("浏览器没有提供音频轨道，请改用直接合成。");
        }
        audioMix=pendantUi.mixRecording(sourceStream);
        const mimeType = window.SongcutRecordingExport.selectRecordingMimeType(MediaRecorder, audioMix.stream.getAudioTracks().length > 0);
        if (!mimeType) throw new Error("当前浏览器没有可用的 WebM 录制格式，请改用直接合成。");
        recordingStream = window.SongcutRecordingExport.combineRecordingStreams(canvasStream, audioMix.stream, MediaStream);
        recorder = new MediaRecorder(recordingStream, { mimeType, videoBitsPerSecond: 8_000_000, audioBitsPerSecond: 192_000 });
        state.recorder = recorder;
        stopRecording = new Promise(resolve => {
          recorder.addEventListener("stop", resolve, { once: true });
          recorder.addEventListener("error", event => {
            window.SongcutRecordingExport.failRecording(
              state, mediaEl, recorder, event.error || new Error("浏览器录制失败")
            );
            resolve();
          }, { once: true });
        });
        recorder.addEventListener("dataavailable", event => {
          if (!event.data || !event.data.size || state.cancelled) return;
          state.uploadQueue = state.uploadQueue.then(async () => {
            const jobId = await state.jobReady;
            if (state.uploadError) return;
            const reply = await exportApi("/api/recordings/" + jobId + "/chunk", {
              method: "POST", headers: { "Content-Type": "application/octet-stream" },
              body: event.data, signal: state.controller.signal
            });
            if (reply.received !== event.data.size) throw new Error("录制片段未完整接收。");
            state.recordedChunks++;
            state.recordedBytes += reply.received;
          }).catch(error => {
            state.uploadError = error;
            window.SongcutRecordingExport.failRecording(state, mediaEl, recorder, error);
          });
        });
        if (!window.SongcutRecordingExport.canStartRecording(document, state)) {
          window.SongcutRecordingExport.failRecording(
            state, mediaEl, recorder,
            state.recordingError || new Error("实时录制时请保持制作台页面在前台；本次录制已中止。")
          );
          throw state.recordingError;
        }
        currentTime = mediaEl.currentTime;
        drawPreview();
        recorder.start(1000);
        state.recordingActive = true;
        status("正在实时录制 00:00 / " + formatTime(duration) + "；请保持页面打开……");
      });
      state.cancelPlayback = playback.cancel;
      await Promise.race([
        Promise.all([createdPromise, playback.ready]),
        state.cancelPromise
      ]);
      if (state.cancelled) throw new Error("录制已停止");
      if (state.recordingError) throw state.recordingError;
      let lastTime = mediaEl.currentTime;
      let stalledMs = 0;
      while (!mediaEl.ended && !state.cancelled) {
        await new Promise(resolve => {
          const wake = () => {
            clearTimeout(timer);
            mediaEl.removeEventListener("ended", wake);
            resolve();
          };
          const timer = setTimeout(wake, 500);
          mediaEl.addEventListener("ended", wake, {once:true});
        });
        if (state.recordingError) throw state.recordingError;
        if (state.uploadError) throw state.uploadError;
        // Natural completion also sets paused, even if the last poll was <10 ms ago.
        if (mediaEl.ended || state.cancelled) break;
        const now = mediaEl.currentTime;
        if (now > lastTime + 0.01) {
          lastTime = now;
          stalledMs = 0;
        } else if (mediaEl.paused) {
          throw new Error("播放中断，录制未完成。请重新开始，或改用直接合成。");
        } else {
          stalledMs += 500;
          if (stalledMs >= 15000) throw new Error("素材播放停滞超过 15 秒，录制已中止。");
        }
        status("正在实时录制 " + formatTime(now) + " / " + formatTime(duration) + "……");
      }
      if (state.cancelled) throw new Error("录制已停止");
      if (recorder.state !== "inactive") recorder.stop();
      await stopRecording;
      await state.uploadQueue;
      if (state.uploadError) throw state.uploadError;
      if (state.recordingError) throw state.recordingError;
      if (state.cancelled) throw new Error("录制已停止");
      if (!state.recordedChunks) throw new Error("浏览器未录到有效数据。");
      await exportApi("/api/recordings/" + state.jobId + "/finish", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chunks: state.recordedChunks, bytes: state.recordedBytes }),
        signal: state.controller.signal
      });
      while (!state.cancelled) {
        const result = await exportApi("/api/recordings/" + state.jobId + "/status", { signal: state.controller.signal });
        if (result.state === "done") break;
        if (result.state === "error") throw new Error(result.error || "录制结果转换失败");
        if (result.state === "cancelled") throw new Error("录制已停止");
        status("正在将录制结果转换为 MP4 " + Math.round(Math.max(0, Math.min(1, result.progress || 0)) * 100) + "%……");
        await new Promise(resolve => setTimeout(resolve, 800));
      }
      if (state.cancelled) throw new Error("录制已停止");
      downloadExport("/api/recordings/" + state.jobId + "/download", state, fileStem() + "-歌词视频.mp4");
      status("实时录制已完成，MP4 正在下载。");
    } catch (error) {
      if (recorder && recorder.state !== "inactive") {
        recorder.stop();
        try { if (stopRecording) await stopRecording; } catch (_) { /* retain the original failure */ }
      }
      try { await state.uploadQueue; } catch (_) { /* cancelled or failed upload */ }
      if (state.jobReady && !state.jobId) {
        try { await state.jobReady; } catch (_) { /* no server job was created */ }
      }
      if (state.jobId) exportApi("/api/recordings/" + state.jobId + "/cancel", { method: "POST" }).catch(() => {});
      if (!state.cancelled) status("实时录制失败：" + (error?.message || String(error)), true);
      else status("实时录制已停止。");
    } finally {
      mediaEl.pause();
      state.recordingActive = false;
      if (stopWatchingVisibility) stopWatchingVisibility();
      [recordingStream, canvasStream, sourceStream].filter(Boolean).forEach(stream => stream.getTracks().forEach(track => track.stop()));
      if(audioMix)audioMix.close();
      if (state.unlockControls) state.unlockControls();
      exportState = null;
      el["cancel-export"].classList.add("hidden");
      el["cancel-export"].textContent = "停止合成";
      updateTransport();
      drawPreview();
    }
  }

  async function exportVideo() {
    if (exportState) return;
    sequenceUi?.endTest();
    if(arranged()||hasWordCues()||winterOn()||mistOn()){
      if(hasWordCues()){
        const lines=sortedLyrics();
        const clash=lines.findIndex((row,i)=>row.wordMs&&parseTime(row.time)+timing.last(row)/1000>=(lines[i+1]?parseTime(lines[i+1].time):mediaEl?.duration));
        if(clash>=0)return status("第 "+(clash+1)+" 句的逐字时间与后一句重叠或超出时长，请先检查歌词对轴。",true);
      }
      if(!mediaFile||!Number.isFinite(mediaEl?.duration)||mediaEl.duration<=0||mediaEl.duration>3600)
        return status("请载入不超过 60 分钟的音频或视频。",true);
      const record=el["export-mode"].value==="record";
      rainArea.end();
      try{
        await prepareSequence(usedThemes(),record);
      }catch(err){return status("编排检查失败，"+err.message,true)}
      if(exportState)return;
      if(record)return exportRecordedVideo();
      return canvasDirect(el["export-mode"].value==="video-direct"?60:30,mediaEl.duration);
    }
    if(canvasOnly()){
      if(rainOn()&&rainBackground.issue())return status(rainBackground.issue(),true);
      rainArea.end();
      if(rainOn()&&(!hasRainWords()||!RainStudio.ready()))return status("请先导入歌词，等待伞面和字体加载完成。",true);
      if(!mediaFile||!Number.isFinite(mediaEl?.duration)||mediaEl.duration<=0||mediaEl.duration>3600)return status("请载入不超过 60 分钟的音频或视频。",true);
      if(arcadeOn()&&!ArcadeStudio.timeline(project.lyrics,parseTime,mediaEl.duration,project.arcade.mode).length)
        return status("请添加至少一句时间在素材范围内的原文歌词。",true);
      if(rainOn()&&project.fonts.rainLyric&&!studioFonts.get(project.fonts.rainLyric))return status("请重新导入自选字体或选择内置字体。",true);
      if(el["export-mode"].value==="record")return exportRecordedVideo();
      return canvasDirect(el["export-mode"].value==="video-direct"?60:30,mediaEl.duration);
    }
    if (!pendantUi.assetsReady()) return status("挂件素材尚未载入完成，请稍后再试；若读取失败请删除后重新导入。", true);
    if (flowBackgroundLoading || vinylMotionLoading) return status("背景素材正在载入，请稍后再导出。", true);
    if (project.theme === "vinyl-player" && project.vinylMotionName && !vinylMotionFile) return status("请先重新导入动态背景，或移除动态背景。", true);
    if (project.theme === "flow-player" && project.flowBackgroundName && !flowBackgroundFile) return status("请先重新导入背景素材，或选择恢复取色背景。", true);
    if (el["export-mode"].value === "record") return exportRecordedVideo();
    const fastVideo = el["export-mode"].value === "video-direct";
    if (!mediaEl || !mediaFile) return status("请先导入音频或视频素材，再合成歌词视频。", true);
    if (fastVideo && !videoIsSelected()) {
      return status("视频直合 60 帧需要导入视频，并选择视频作为画面来源。", true);
    }
    const duration = mediaEl.duration;
    if (!Number.isFinite(duration) || duration <= 0) {
      return status("素材时长还未读取完成，请稍后再试。", true);
    }
    if (duration > 3600) return status("单次合成目前支持最长 60 分钟的素材。", true);
    if (videoIsSelected() && (!video.videoWidth || !video.videoHeight)) {
      return status("视频画面尚未读取完成，请稍后再试。", true);
    }
    if (project.visualSource === "cover" && project.coverData && !coverImage) {
      return status("封面还在载入，请稍后再试。", true);
    }
    const state = { cancelled: false, jobId: "", mode: fastVideo ? "video-direct" : "direct", controller: new AbortController() };
    const apiPrefix = fastVideo ? "/api/direct-video" : "/api/jobs";
    exportState = state;
    state.unlockControls = lockExportControls();
    el["cancel-export"].classList.remove("hidden");
    el["cancel-export"].textContent = "停止合成";
    mediaEl.pause();
    try {
      const availability = await exportApi("/api/status", { signal: state.controller.signal });
      if (!availability.available) throw new Error("本机找不到 FFmpeg，无法合成 MP4。请从启动脚本打开制作台。");
      if (project.theme==="liubai" && availability.liubaiEngine!==1) throw new Error("请先保存项目并重启制作台，加载留白主题合成服务。");
      const fontIds = studioFonts.usedIds(project, project.theme);
      if (studioFonts.rolesFor(project.theme).some(role => project.fontSizes[role]) && !availability.fontSizeEngine) {
        throw new Error("请保存项目并重启 8772 网页版，让合成服务加载自定义字号。");
      }
      if (fontIds.length && availability.fontExportEngine !== 1) {
        throw new Error("请保存项目，关闭并重新启动多字体开发版后再导出。");
      }
      if (fontIds.some(id => !studioFonts.get(id))) throw new Error("请重新导入缺失的字体，或在成片字体中恢复主题默认。");
      const activePendants=(project.pendants?.[project.theme] || []).filter(item=>item.visible !== false);
      if(activePendants.length && availability.pendantEngine !== 1) throw new Error("请保存项目并重启制作台后再导出挂件。");
      if(activePendants.some(item=>item.squash === true) && availability.pendantMotionEngine !== 2) throw new Error("请保存项目并重启制作台后再导出挂件动效。");
      if (vinylMotionFile && project.theme === "vinyl-player" && availability.vinylVideoBackgroundEngine !== 1) throw new Error("请保存项目并重启制作台，再重新导入背景。");
      if (flowBackgroundFile && project.theme === "flow-player" && availability.backgroundUIContrastEngine !== 1) throw new Error("请先保存项目，关闭并重新启动制作台，再导出背景视频。背景素材需重新导入。");
      if (flowBackgroundFile && project.theme === "flow-player" && project.flowBackgroundBlur > 0 && availability.backgroundBlurEngine !== 1) throw new Error("请先保存项目，关闭并重新启动制作台，再使用背景模糊导出。背景素材需重新导入。");
      const hasCustomLayout = Object.values(project.layouts?.[project.theme] || {}).some(t => t.x || t.y || t.scale !== 1 || !t.visible);
      if (hasCustomLayout && availability.layoutEngine !== "ffmpeg-layered-v1") {
        throw new Error("请先保存项目，关闭并重新启动制作台，再进行自定义布局合成。");
      }
      const times = fastVideo ? null : frameTimes(duration, sortedLyrics().map(line => parseTime(line.time)), 5, project.lyricDisplay === "scroll" || ["hydrogen-player","center-record"].includes(project.theme));
      const cutVideoHole = videoIsSelected();
      const placement = cutVideoHole
        ? getVideoPlacement(video.videoWidth, video.videoHeight, coverFrame.size, project.videoTransform)
        : null;
      const created = await exportApi(apiPrefix, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          duration, ...(times ? { times } : {}), useVideo: cutVideoHole, placement, filename: fileStem(),
          project: { ...project, rain:undefined, ...(project.theme==="liubai"?{liubaiRender:Liubai.prepare(liubaiOptions(),duration,fastVideo?60:30)}:{}), fonts: Object.fromEntries(studioFonts.rolesFor(project.theme)
            .filter(role => project.fonts[role]).map(role => [role, project.fonts[role]])), coverData: cutVideoHole || project.theme==="liubai" ? "" : project.coverData,
            pendants: {[project.theme]: activePendants.map(({data,...item})=>({...item,mime:data.slice(5,data.indexOf(';'))}))} }
        }),
        signal: state.controller.signal
      });
      state.jobId = created.id;
      for (const id of fontIds) {
        status("正在送入成片字体……");
        await exportApi(apiPrefix + "/" + state.jobId + "/fonts/" + id, {
          method: "POST", body: studioFonts.get(id).blob, signal: state.controller.signal
        });
      }
      for(let i=0;i<activePendants.length;i++) {
        status(`正在送入挂件 ${i+1} / ${activePendants.length}……`);
        const blob=await (await fetch(activePendants[i].data)).blob();
        await exportApi(apiPrefix+"/"+state.jobId+"/pendants/"+i,{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:blob,signal:state.controller.signal});
      }
      if (project.theme === "flow-player" && flowBackgroundFile) {
        status("正在送入背景素材……");
        await exportApi(apiPrefix + "/" + state.jobId + "/background", {method:"POST", headers:{"Content-Type":"application/octet-stream"},body:flowBackgroundFile,signal:state.controller.signal});
      }
      if (project.theme === "vinyl-player" && vinylMotionFile) {
        status("正在送入背景素材……");
        await exportApi(apiPrefix + "/" + state.jobId + "/background", {method:"POST",headers:{"Content-Type":"application/octet-stream"},body:vinylMotionFile,signal:state.controller.signal});
      }
      status("正在送入原始素材……");
      await exportApi(apiPrefix + "/" + state.jobId + "/media", {
        method: "POST", headers: { "Content-Type": "application/octet-stream" },
        body: mediaFile, signal: state.controller.signal
      });
      await exportApi(apiPrefix + "/" + state.jobId + "/finish", {
        method: "POST", signal: state.controller.signal
      });
      while (!state.cancelled) {
        const result = await exportApi(apiPrefix + "/" + state.jobId + "/status", {
          signal: state.controller.signal
        });
        if (result.state === "done") break;
        if (result.state === "error") throw new Error(result.error || "FFmpeg 合成失败");
        if (result.state === "cancelled") throw new Error("合成已停止");
        const progress = Math.max(0, Math.min(1, result.progress || 0));
        if (fastVideo && result.state === "preparing-overlay") {
          status("正在准备主题画面与歌词……");
        } else if (fastVideo) {
          status("正在直合 60 帧 MP4 " + Math.round(progress * 100) + "%……");
        } else if (result.state === "drawing") {
          status("正在绘制画面 " + Math.round(progress * 200) + "%……");
        } else {
          status("正在合成 MP4 " + Math.round(Math.max(0, progress - 0.5) * 200) + "%……");
        }
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
      if (state.cancelled) throw new Error("合成已停止");
      downloadExport(apiPrefix + "/" + state.jobId + "/download", state, fileStem() + "-歌词视频.mp4");
      status(fastVideo ? "60 帧 MP4 已合成，正在下载。" : "MP4 已合成，正在下载。", false);
    } catch (error) {
      if (state.jobId && !state.cancelled) {
        exportApi(apiPrefix + "/" + state.jobId + "/cancel", { method: "POST" }).catch(() => {});
      }
      status(state.cancelled ? "合成已停止。" : "视频合成失败：" + (error?.message || String(error)), !state.cancelled);
    } finally {
      exportState = null;
      if (state.unlockControls) state.unlockControls();
      el["cancel-export"].classList.add("hidden");
      el["cancel-export"].textContent = "停止合成";
      updateTransport();
      drawPreview();
    }
  }

  function cancelExport() {
    if (!exportState) return;
    exportState.cancelled = true;
    if (exportState.resolveCancel) exportState.resolveCancel();
    if (exportState.cancelPlayback) exportState.cancelPlayback();
    exportState.controller.abort();
    if (exportState.jobId) {
      const prefix = exportState.mode === "record" ? "/api/recordings/" : exportState.mode === "video-direct" ? "/api/direct-video/" : "/api/jobs/";
      exportApi(prefix + exportState.jobId + "/cancel", { method: "POST" }).catch(() => {});
    }
    if (exportState.recorder && exportState.recorder.state !== "inactive") exportState.recorder.stop();
    if (mediaEl) mediaEl.pause();
    status(exportState.mode === "record" ? "正在停止录制……" : "正在停止合成……");
  }

  async function closeStudio() {
    if (!window.confirm("关闭制作台会停止本机服务和正在进行的剪辑或合成。下次使用需要重新双击“启动网页版.bat”。确定关闭吗？")) return;
    clearTimeout(saveTimer);
    if (!(await persistDraft()) && !window.confirm("草稿无法自动保存。建议先保存 JSON。仍要关闭制作台吗？")) {
      status("已取消关闭。请先保存 JSON。", true);
      return;
    }
    if (exportState) cancelExport();
    el["shutdown-studio"].disabled = true;
    status("正在关闭制作台……");
    try {
      await exportApi("/api/shutdown", { method: "POST" });
      if (mediaEl) mediaEl.pause();
      document.getElementById("clip-video").pause();
      document.getElementById("shutdown-screen").classList.remove("hidden");
    } catch (error) {
      el["shutdown-studio"].disabled = false;
      status("关闭失败：" + (error?.message || String(error)), true);
    }
  }

  const contrastCanvas = document.createElement("canvas");
  contrastCanvas.width = 320; contrastCanvas.height = 180;
  const contrastCtx = contrastCanvas.getContext("2d", {willReadFrequently:true});
  let contrastSampleAt = 0;
  const contrastStates = Object.create(null);
  const flowRegions = {
    lyrics: {x:735,y:0,width:1185,height:1080,sample:[810,460,950,110]},
    info: {x:90,y:700,width:580,height:80},
    progress: {x:86,y:786,width:580,height:180},
    controls: {x:90,y:826,width:470,height:68},
    footer: {x:90,y:1006,width:535,height:35}
  };
  const vinylContrastCanvas = document.createElement("canvas");
  vinylContrastCanvas.width = 320; vinylContrastCanvas.height = 180;
  const vinylContrastCtx = vinylContrastCanvas.getContext("2d", {willReadFrequently:true});
  let vinylContrastSampleAt = 0;
  const vinylContrastStates = Object.create(null);
  const vinylRegions = {
    lyrics: {x:1030,y:296,width:730,height:520,sample:[1058,500,650,110]},
    info: {x:1040,y:110,width:700,height:165},
    progress: {x:100,y:896,width:1720,height:66},
    controls: {x:838,y:970,width:250,height:72},
    footer: {x:100,y:997,width:530,height:36}
  };

  function drawPreview() {
    if(timingUi?.visible())return;
    sequenceUi?.tick();
    layoutUi?.refresh();
    const customized = Object.values(project.layouts?.[project.theme] || {}).some(t => t.x || t.y || t.scale !== 1 || !t.visible);
    const directOption = el["export-mode"].querySelector('option[value="video-direct"]');
    const modeLabel=arranged()?"编排合成 60 帧":winterOn()?"冬日合成 60 帧":mistOn()?"雾窗合成 60 帧":hasWordCues()?"逐字合成 60 帧":arcadeOn()?"电玩合成 60 帧":rainOn()?"雨落合成 60 帧":"视频直合 60 帧";
    if(directOption.textContent!==modeLabel)directOption.textContent=modeLabel;
    document.getElementById("layout-export-note").classList.toggle("hidden", !customized||arranged());
    if(arranged()&&visibleTheme("rain"))rainBackground.sync();
    byId("snow-example").hidden=!winterDemo();
    byId("mist-example").hidden=!mistDemo();
    renderComposition(ctx,currentTime);
  }

  function renderComposition(target,time,frames=null){
    const state=sequenceState(time);
    composite(target,state,(surface,theme)=>{
      const local=project.theme===theme?project:{...project,theme};
      const layer=id=>{
        if(!frames?.png)pendantUi?.drawLayer(id,surface,theme,time,frames?.pendants);
      };
      const before=window.SongcutPendantBeforeGroup;
      window.SongcutPendantBeforeGroup=layer;
      surface.save();
      try{
        paintScene(surface,local,time,frames?.video||video,frames?.flow||flowBackgroundVideo,
          frames?.vinyl||vinylMotionVideo,frames,layer);
      }finally{
        surface.restore();window.SongcutPendantBeforeGroup=before;
      }
    });
  }

  function paintScene(ctx,project,currentTime,video,flowBackgroundVideo,vinylMotionVideo,frames,layer){
    const playing=frames&&!frames.png?true:!!mediaEl&&!mediaEl.paused;
    const videoIsSelected=()=>mediaKind==="video"&&project.visualSource==="video";
    const themeColors=()=>THEMES[project.theme]||THEMES.paper;
    function drawCover(x, y, size) {
      ctx.fillStyle = "#172631";
      ctx.fillRect(x, y, size, size);
      const useVideo = videoIsSelected() && video.readyState >= 2;
      const source = useVideo ? video : coverImage;
      if (source) {
        const width = source.videoWidth || source.naturalWidth;
        const height = source.videoHeight || source.naturalHeight;
        if (width && height) {
          try {
            const transform = useVideo ? project.videoTransform : project.coverTransform;
            const placement = getVideoPlacement(width, height, size, transform);
            ctx.save();
            try {
              ctx.beginPath();
              ctx.rect(x, y, size, size);
              ctx.clip();
              ctx.drawImage(source, x + placement.dx, y + placement.dy, placement.dw, placement.dh);
            } finally {
              ctx.restore();
            }
          } catch (_) {
            // A source can be between decoded frames; the fallback remains visible.
          }
        }
      } else {
        const gradient = ctx.createLinearGradient(x, y, x + size, y + size);
        const palette = themeColors();
        gradient.addColorStop(0, palette.coverStart);
        gradient.addColorStop(0.55, palette.coverMiddle);
        gradient.addColorStop(1, palette.coverEnd);
        ctx.fillStyle = gradient;
        ctx.fillRect(x, y, size, size);
        ctx.strokeStyle = palette.coverRing;
        ctx.lineWidth = 7;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.arc(x + size * .5, y + size * .55, size * (.16 + i * .14), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.font = pickFont("coverLabel", "700 32px Georgia, serif");
        ctx.fillStyle = palette.coverText;
        ctx.textAlign = "center";
        ctx.fillText("COVER ART", x + size / 2, y + size / 2);
        ctx.textAlign = "left";
      }
      ctx.strokeStyle = themeColors().coverBorder;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 1, y - 1, size + 2, size + 2);
    }

    function fitText(value, maxWidth) {
      let text = String(value || "");
      while (text && ctx.measureText(text).width > maxWidth) text = text.slice(0, -1);
      return text === String(value || "") ? text : text + "…";
    }

    function drawPlayerBackdrop() {
      let background = null;
      if (flowBackgroundFile && flowBackgroundVideo.readyState >= 2 && !flowBackgroundVideo.seeking && flowBackgroundVideo.videoWidth) {
        background = flowBackgroundVideo;
        if (!flowCachedValid || performance.now()-flowCachedAt >= 120) {
          const sw=flowBackgroundVideo.videoWidth, sh=flowBackgroundVideo.videoHeight, k=Math.max(960/sw,540/sh), cw=960/k, ch=540/k;
          flowCachedCtx.drawImage(flowBackgroundVideo,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,960,540);
          flowCachedValid=true; flowCachedAt=performance.now();
        }
      } else if (flowBackgroundFile && flowCachedValid) background=flowCachedFrame;
      if (background) {
        const sw=background.videoWidth || background.width, sh=background.videoHeight || background.height;
        const scale=Math.max(canvas.width/sw,canvas.height/sh), cw=canvas.width/scale, ch=canvas.height/scale;
        ctx.drawImage(background,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,canvas.width,canvas.height);
        if (project.flowBackgroundBlur > 0) {
          ctx.save(); ctx.filter = `blur(${project.flowBackgroundBlur}px)`;
          ctx.drawImage(background,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,canvas.width,canvas.height);
          ctx.restore();
        }
        return;
      }
      const source = videoIsSelected() && video.readyState >= 2 ? video : (!videoIsSelected() && coverImage ? coverImage : null);
      const sw = source && (source.videoWidth || source.naturalWidth);
      const sh = source && (source.videoHeight || source.naturalHeight);
      if (sw && sh) {
        const scale = Math.max(backdropCanvas.width / sw, backdropCanvas.height / sh);
        const cw = backdropCanvas.width / scale;
        const ch = backdropCanvas.height / scale;
        if (source !== coverImage || cachedBackdropImage !== source) {
          backdropCtx.fillStyle = "#172631";
          backdropCtx.fillRect(0, 0, backdropCanvas.width, backdropCanvas.height);
          backdropCtx.save();
          backdropCtx.filter = "blur(10px) saturate(.75)";
          backdropCtx.drawImage(source, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, backdropCanvas.width, backdropCanvas.height);
          backdropCtx.restore();
          cachedBackdropImage = source === coverImage ? source : null;
        }
        ctx.save();
        ctx.drawImage(backdropCanvas, 0, 0, canvas.width, canvas.height);
        ctx.restore();
      } else {
        ctx.fillStyle = "#172631";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
      const colors = hydrogenTheme.normalizeSettings(project).hydrogenBackgroundColors;
      const wash = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      colors.forEach((color,index) => {
        const rgb=color.slice(1).match(/../g).map(value=>parseInt(value,16));
        wash.addColorStop([0,.56,1][index],"rgba("+rgb.join(",")+",.8)");
      });
      ctx.fillStyle = wash;
      ctx.fillRect(0,0,canvas.width,canvas.height);
    }

    function flowGroupContrast(group) {
      const state = contrastStates[group] || (contrastStates[group] = {source:null,tone:"light",amount:0,sampleAt:0,lastAt:0});
      if (!flowBackgroundFile) { state.source=null; state.colors=null; return null; }
      if (flowBackgroundVideo.readyState < 2 || flowBackgroundVideo.seeking) return state.source === flowBackgroundFile ? (state.colors || null) : null;
      const now=frames?currentTime*1000:performance.now(), fresh=state.source!==flowBackgroundFile;
      const geometry=JSON.stringify(project.layouts?.["flow-player"]?.[group] || {});
      const moved=state.geometry!==geometry;
      if (fresh || moved || now<state.sampleAt || !contrastSampleAt || now-state.sampleAt>=200) {
        try {
          const sw=flowBackgroundVideo.videoWidth, sh=flowBackgroundVideo.videoHeight;
          const k=Math.max(320/sw,180/sh), cw=320/k, ch=180/k;
          contrastCtx.clearRect(0,0,320,180); contrastCtx.save();
          if (project.flowBackgroundBlur>0) contrastCtx.filter=`blur(${project.flowBackgroundBlur/6}px)`;
          contrastCtx.drawImage(flowBackgroundVideo,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,320,180); contrastCtx.restore();
          const region=flowRegions[group], t=project.layouts?.["flow-player"]?.[group] || {x:0,y:0,scale:1};
          const scale=Number(t.scale)||1, sample=region.sample || [region.x,region.y,region.width,region.height];
          const x=region.x+(Number(t.x)||0)+(sample[0]-region.x)*scale, y=region.y+(Number(t.y)||0)+(sample[1]-region.y)*scale;
          const l=Math.max(0,Math.min(319,Math.floor(x/6))), top=Math.max(0,Math.min(179,Math.floor(y/6)));
          const right=Math.max(l+1,Math.min(320,Math.floor((x+sample[2]*scale)/6))), bottom=Math.max(top+1,Math.min(180,Math.floor((y+sample[3]*scale)/6)));
          const data=contrastCtx.getImageData(l,top,right-l,bottom-top).data;
          let sum=0;for(let i=0;i<data.length;i+=4)sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
          state.tone=window.SongcutLyricContrast.chooseTone(sum/(data.length/4)/255,state.tone);
          if(fresh || (moved && (!mediaEl || mediaEl.paused)))state.amount=state.tone==="dark"?1:0;
          state.geometry=geometry;state.source=flowBackgroundFile;state.sampleAt=now;contrastSampleAt=now;
        } catch(_){return null;}
      }
      state.amount=window.SongcutLyricContrast.blendTone(state.amount,state.tone==="dark"?1:0,(now-state.lastAt)/1000);state.lastAt=now;
      function color(light,dark,alpha) {const rgb=light.map((v,i)=>Math.round(v+(dark[i]-v)*state.amount));return `rgba(${rgb.join(",")},${alpha})`;}
      state.colors = {color,active:color([255,250,247],[21,28,36],1),idle:color([255,248,245],[32,42,53],.72),
        activeTranslation:color([255,248,245],[37,49,62],.82),idleTranslation:color([255,248,245],[52,65,77],.5)};
      return state.colors;
    }

    function vinylGroupContrast(group) {
      const state = vinylContrastStates[group] || (vinylContrastStates[group] = {source:null,tone:"light",amount:0,sampleAt:0,lastAt:0});
      if (!vinylMotionFile) { state.source=null; state.colors=null; return null; }
      if (vinylMotionVideo.readyState < 2 || vinylMotionVideo.seeking) return state.source === vinylMotionFile ? (state.colors || null) : null;
      const now=frames?currentTime*1000:performance.now(), fresh=state.source!==vinylMotionFile;
      const geometry=JSON.stringify(project.layouts?.["vinyl-player"]?.[group] || {});
      const moved=state.geometry!==geometry;
      if (fresh || moved || now<state.sampleAt || !vinylContrastSampleAt || now-state.sampleAt>=200) {
        try {
          const sw=vinylMotionVideo.videoWidth, sh=vinylMotionVideo.videoHeight;
          const k=Math.max(320/sw,180/sh), cw=320/k, ch=180/k;
          vinylContrastCtx.clearRect(0,0,320,180); vinylContrastCtx.save();
          if (project.vinylBackgroundBlur>0) vinylContrastCtx.filter=`blur(${project.vinylBackgroundBlur/6}px)`;
          vinylContrastCtx.drawImage(vinylMotionVideo,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,320,180); vinylContrastCtx.restore();
          const region=vinylRegions[group], t=project.layouts?.["vinyl-player"]?.[group] || {x:0,y:0,scale:1};
          const scale=Number(t.scale)||1, sample=region.sample || [region.x,region.y,region.width,region.height];
          const x=region.x+(Number(t.x)||0)+(sample[0]-region.x)*scale, y=region.y+(Number(t.y)||0)+(sample[1]-region.y)*scale;
          const l=Math.max(0,Math.min(319,Math.floor(x/6))), top=Math.max(0,Math.min(179,Math.floor(y/6)));
          const right=Math.max(l+1,Math.min(320,Math.floor((x+sample[2]*scale)/6))), bottom=Math.max(top+1,Math.min(180,Math.floor((y+sample[3]*scale)/6)));
          const data=vinylContrastCtx.getImageData(l,top,right-l,bottom-top).data;
          let sum=0;for(let i=0;i<data.length;i+=4)sum+=.2126*data[i]+.7152*data[i+1]+.0722*data[i+2];
          state.tone=window.SongcutLyricContrast.chooseTone(sum/(data.length/4)/255,state.tone);
          if(fresh || (moved && (!mediaEl || mediaEl.paused)))state.amount=state.tone==="dark"?1:0;
          state.geometry=geometry;state.source=vinylMotionFile;state.sampleAt=now;vinylContrastSampleAt=now;
        } catch(_){return null;}
      }
      state.amount=window.SongcutLyricContrast.blendTone(state.amount,state.tone==="dark"?1:0,(now-state.lastAt)/1000);state.lastAt=now;
      function color(light,dark,alpha) {const rgb=light.map((v,i)=>Math.round(v+(dark[i]-v)*state.amount));return `rgba(${rgb.join(",")},${alpha})`;}
      state.colors = {color,active:color([255,250,247],[21,28,36],1),idle:color([255,248,245],[32,42,53],.72),
        activeTranslation:color([255,248,245],[37,49,62],.82),idleTranslation:color([255,248,245],[52,65,77],.5)};
      return state.colors;
    }

    function drawPlayerCanvas() {
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.globalAlpha = 1; ctx.filter = "none";
      const W = canvas.width;
      const H = canvas.height;
      const palette = themeColors();
      const total = mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration;
      drawPlayerBackdrop();
      const contrast = flowGroupContrast("lyrics");
      const infoContrast = flowGroupContrast("info"), progressContrast = flowGroupContrast("progress"), controlContrast = flowGroupContrast("controls"), footerContrast = flowGroupContrast("footer");
      ctx.fillStyle = "rgba(255,255,255,.025)";
      ctx.fillRect(0, 0, W, H);
      layout.drawGroup(ctx, project, "cover", () => {
      const art = { x: 94, y: 126, size: 560 };
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(art.x, art.y, art.size, art.size, 12);
      ctx.clip();
      ctx.fillStyle = "#172631";
      ctx.fillRect(art.x, art.y, art.size, art.size);
      ctx.translate(art.x, art.y);
      ctx.scale(art.size / coverFrame.size, art.size / coverFrame.size);
      drawCover(0, 0, coverFrame.size);
      ctx.restore();
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,.32)";
      ctx.shadowBlur = 34;
      ctx.shadowOffsetY = 18;
      ctx.strokeStyle = "rgba(255,255,255,.28)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(art.x, art.y, art.size, art.size, 12);
      ctx.stroke();
      ctx.restore();
      });
      layout.drawGroup(ctx, project, "info", () => {
      ctx.textAlign = "left";
      ctx.fillStyle = infoContrast ? infoContrast.color([255,255,255],[21,28,36],.95) : "rgba(255,255,255,.82)";
      ctx.font = pickFont("title", "600 22px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.title || "未命名歌曲", 560), 96, 730);
      ctx.fillStyle = infoContrast ? infoContrast.color([255,255,255],[21,28,36],.85) : "rgba(255,255,255,.66)";
      ctx.font = pickFont("artist", "18px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.artist || "未填写主播", 360), 96, 762);
      ctx.textAlign = "right";
      ctx.fillStyle = infoContrast ? infoContrast.color([255,255,255],[21,28,36],.95) : "rgba(255,255,255,.80)";
      ctx.font = pickFont("album", "700 17px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.album || "歌回切片 / SIDE A", 260), 654, 762);
      ctx.textAlign = "left";
      });
      layout.drawGroup(ctx, project, "lyrics", () => {
      const lines = sortedLyrics();
      const selected = activeIndex(lines, currentTime);
      let center = selected;
      if (project.lyricDisplay === "scroll" && lines.length) center = scrollCenterIndex(lines, currentTime);
      const activeProgress = project.lyricDisplay === "scroll" && selected > 0
        ? Math.max(0, Math.min(1, center - selected + 1))
        : 1;
      const base = project.lyricDisplay === "scroll" ? Math.floor(center) : selected;
      const frac = project.lyricDisplay === "scroll" ? center - base : 0;
      ctx.save();
      ctx.beginPath();
      ctx.rect(735, 0, W - 735, H);
      ctx.clip();
      if (!lines.length) {
        ctx.fillStyle = contrast ? contrast.active : palette.empty;
        ctx.font = pickFont("lyric", "34px 'Microsoft YaHei',sans-serif");
        ctx.fillText("导入歌词后，会在这里逐句浮现", 810, 520);
      } else {
        for (let offset = -3; offset <= 3; offset++) {
          const index = base + offset;
          if (index < 0 || index >= lines.length) continue;
          const line = lines[index];
          const y = 520 + (offset - frac) * 148;
          const distance = Math.abs(offset - frac);
          const alpha = Math.max(.13, 1 - distance * .25);
          const blur = Math.min(5, distance * 1.35);
          const active = index === selected;
          ctx.globalAlpha = active ? activeProgress : alpha;
          ctx.filter = "none";
          ctx.fillStyle = contrast ? (active ? contrast.active : contrast.idle) : (active ? palette.activeText : palette.idleText);
          ctx.font = pickFont("lyric", `${active ? "700 " : "600 "}${active ? 39 : 33}px 'Microsoft YaHei','Noto Sans CJK SC',sans-serif`);
          const lyricText = fitText(line.text || "（空白歌词）", 950);
          if (active) timing.sweep(ctx,lyricText,810,y,lines,index,currentTime,parseTime);
          else flowTextCache.draw(ctx, lyricText, 810, y, blur);
          if (line.translation) {
            ctx.fillStyle = contrast ? (active ? contrast.activeTranslation : contrast.idleTranslation) : (active ? palette.activeTranslation : palette.idleTranslation);
            ctx.font = pickFont("translation", `${active ? 21 : 18}px 'Microsoft YaHei','Noto Sans CJK SC',sans-serif`);
            const translationText = fitText(line.translation, 950);
            if (active) ctx.fillText(translationText, 812, y + 38);
            else flowTextCache.draw(ctx, translationText, 812, y + 38, blur);
          }
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.filter = "none";
      });
      layout.drawGroup(ctx, project, "progress", () => {
      ctx.fillStyle = progressContrast ? progressContrast.color([255,248,245],[21,28,36],.95) : palette.muted;
      ctx.font = pickFont("time", timeFont(18));

      ctx.fillText(formatTime(currentTime), 96, 810);
      ctx.textAlign = "right";
      ctx.fillText("−" + formatTime(Math.max(0, total - currentTime)), 654, 810);
      ctx.textAlign = "left";
      ctx.fillStyle = progressContrast ? progressContrast.color([255,255,255],[21,28,36],.38) : "rgba(255,255,255,.38)";
      ctx.fillRect(96, 820, 558, 3);
      ctx.fillStyle = progressContrast ? progressContrast.color([255,255,255],[21,28,36],.96) : "rgba(255,255,255,.96)";
      ctx.fillRect(96, 820, 558 * Math.min(1, currentTime / Math.max(total, 1)), 3);
      ctx.fillStyle = progressContrast ? progressContrast.color([255,255,255],[21,28,36],.5) : "rgba(255,255,255,.5)";
      ctx.fillRect(96, 950, 558, 4);
      ctx.fillStyle = progressContrast ? progressContrast.color([255,255,255],[21,28,36],.93) : "rgba(255,255,255,.93)";
      ctx.fillRect(96, 950, 558 * Math.min(1, currentTime / Math.max(total, 1)), 4);
      ctx.beginPath();
      ctx.arc(96 + 558 * Math.min(1, currentTime / Math.max(total, 1)), 952, 8, 0, Math.PI * 2);
      ctx.fill();
      });
      layout.drawGroup(ctx, project, "controls", () => {
      ctx.fillStyle = controlContrast ? controlContrast.color([255,255,255],[21,28,36],.85) : "rgba(255,255,255,.52)";
      ctx.font = "700 19px 'Microsoft YaHei',sans-serif";
      ctx.fillText("↻", 96, 872);
      ctx.fillRect(176, 850, 4, 22);
      ctx.beginPath(); ctx.moveTo(214, 849); ctx.lineTo(192, 860); ctx.lineTo(214, 871); ctx.closePath(); ctx.fill();
      ctx.fillStyle = controlContrast ? controlContrast.color([255,248,244],[21,28,36],1) : "#fff8f4";
      ctx.beginPath();
      ctx.arc(360, 860, 29, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = controlContrast ? controlContrast.color([64,53,65],[255,255,255],1) : "#403541";
      ctx.font = "700 21px 'Microsoft YaHei',sans-serif";
      ctx.textAlign = "center";
      if (playing) {
        ctx.fillRect(352, 849, 6, 22); ctx.fillRect(363, 849, 6, 22);
      } else {
        ctx.beginPath(); ctx.moveTo(355, 848); ctx.lineTo(355, 872); ctx.lineTo(372, 860); ctx.closePath(); ctx.fill();
      }
      ctx.textAlign = "left";
      ctx.fillStyle = controlContrast ? controlContrast.color([255,255,255],[21,28,36],.95) : "rgba(255,255,255,.92)";
      ctx.font = "700 28px 'Microsoft YaHei',sans-serif";
      ctx.fillRect(542, 850, 4, 22);
      ctx.beginPath(); ctx.moveTo(508, 849); ctx.lineTo(530, 860); ctx.lineTo(508, 871); ctx.closePath(); ctx.fill();
      });
      layout.drawGroup(ctx, project, "footer", () => {
      ctx.fillStyle = footerContrast ? footerContrast.color([255,255,255],[21,28,36],.9) : "rgba(255,255,255,.76)";
      ctx.font = pickFont("footer", "600 14px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.footer || "", 520), 96, 1030);
      });
    }

    function drawVinylCanvas() {
      ctx.textAlign = "left"; ctx.textBaseline = "alphabetic"; ctx.globalAlpha = 1; ctx.filter = "none";
      const W = canvas.width;
      const H = canvas.height;
      let background = null;
      if (vinylMotionFile && vinylMotionVideo.readyState >= 2 && !vinylMotionVideo.seeking && vinylMotionVideo.videoWidth) {
        background = vinylMotionVideo;
        if (!vinylCachedValid || performance.now()-vinylCachedAt >= 120) {
          const sw=vinylMotionVideo.videoWidth,sh=vinylMotionVideo.videoHeight,k=Math.max(960/sw,540/sh),cw=960/k,ch=540/k;
          vinylCachedCtx.drawImage(vinylMotionVideo,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,960,540);
          vinylCachedValid=true;vinylCachedAt=performance.now();
        }
      } else if (vinylMotionFile && vinylCachedValid) background=vinylCachedFrame;
      if (background) {
        const sw=background.videoWidth || background.width, sh=background.videoHeight || background.height, k=Math.max(W/sw,H/sh), cw=W/k, ch=H/k;
        ctx.drawImage(background,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,W,H);
        if (project.vinylBackgroundBlur > 0) {ctx.save();ctx.filter=`blur(${project.vinylBackgroundBlur}px)`;ctx.drawImage(background,(sw-cw)/2,(sh-ch)/2,cw,ch,0,0,W,H);ctx.restore();}
      } else vinylTheme.drawBackground(ctx, project, vinylBackgroundImage, W, H);
      const lyricContrast=vinylGroupContrast("lyrics"), infoContrast=vinylGroupContrast("info"), progressContrast=vinylGroupContrast("progress"), controlContrast=vinylGroupContrast("controls"), footerContrast=vinylGroupContrast("footer");
      layout.drawGroup(ctx, project, "cover", () => {
      vinylTheme.drawRecord(ctx, () => {
        ctx.save();
        ctx.translate(vinylTheme.LABEL.x, vinylTheme.LABEL.y);
        ctx.scale(vinylTheme.LABEL.size / coverFrame.size, vinylTheme.LABEL.size / coverFrame.size);
        if (videoIsSelected() || coverImage) {
          drawCover(0, 0, coverFrame.size);
        } else {
          const blank = ctx.createLinearGradient(0, 0, 643, 643);
          blank.addColorStop(0, "#203861"); blank.addColorStop(.55, "#a85d53"); blank.addColorStop(1, "#e4c49c");
          ctx.fillStyle = blank; ctx.fillRect(0, 0, 643, 643);
          ctx.strokeStyle = "rgba(255,244,224,.6)"; ctx.lineWidth = 8;
          for (let radius = 95; radius <= 260; radius += 50) {
            ctx.beginPath(); ctx.arc(322, 322, radius, 0, Math.PI * 2); ctx.stroke();
          }
        }
        ctx.restore();
      }, vinylTheme.rotationAngle(currentTime, project.vinylSecondsPerTurn), false);

      });
      layout.drawGroup(ctx, project, "arm", () => vinylTheme.drawArm(ctx));
      layout.drawGroup(ctx, project, "info", () => {
      ctx.textAlign = "left";
      ctx.fillStyle = infoContrast ? infoContrast.active : "rgba(255,250,244,.94)";
      ctx.font = pickFont("title", "700 48px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.title || "未命名歌曲", 670), 1055, 170);
      ctx.fillStyle = infoContrast ? infoContrast.activeTranslation : "rgba(221,233,250,.77)";
      ctx.font = pickFont("artist", "25px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.artist || "未填写主播", 665), 1058, 220);
      ctx.fillStyle = infoContrast ? infoContrast.activeTranslation : "rgba(217,231,249,.57)";
      ctx.font = pickFont("album", "20px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.album || "歌回切片", 670), 1058, 258);

      });
      layout.drawGroup(ctx, project, "lyrics", () => {
      const lines = sortedLyrics();
      const selected = Math.max(0, activeIndex(lines, currentTime));
      const center = project.lyricDisplay === "scroll" ? scrollCenterIndex(lines, currentTime) : selected;
      const first = Math.floor(center);
      const fraction = center - first;
      ctx.save();
      ctx.beginPath();
      ctx.rect(1030, 296, 730, 520);
      ctx.clip();
      if (!lines.length) {
        ctx.fillStyle = lyricContrast ? lyricContrast.active : "rgba(236,243,255,.74)";
        ctx.font = pickFont("lyric", "30px 'Microsoft YaHei',sans-serif");
        ctx.fillText("导入歌词后，会在这里逐句浮现", 1058, 557);
      } else {
        for (let offset = -3; offset <= 3; offset++) {
          const index = first + offset;
          if (index < 0 || index >= lines.length) continue;
          const line = lines[index];
          const y = 555 + (offset - fraction) * 88;
          const active = index === selected;
          const edge = Math.max(0, Math.min(1, (y - 300) / 85, (817 - y) / 85));
          const entering = active && project.lyricDisplay === "scroll" && selected > 0
            ? Math.max(0, Math.min(1, center - selected + 1)) : 1;
          ctx.globalAlpha = edge * (active ? entering : Math.max(.16, .52 - Math.abs(index - center) * .1));
          ctx.fillStyle = lyricContrast ? (active ? lyricContrast.active : lyricContrast.idle) : (active ? "#fffaf4" : "#d1dded");
          ctx.font = pickFont("lyric", (active ? "700 36px " : "500 29px ") + "'Microsoft YaHei',sans-serif");
          const lyric=fitText(line.text || "（空白歌词）",650);
          if(active)timing.sweep(ctx,lyric,1058,y,lines,index,currentTime,parseTime);
          else ctx.fillText(lyric,1058,y);
          if (line.translation) {
            ctx.fillStyle = lyricContrast ? (active ? lyricContrast.activeTranslation : lyricContrast.idleTranslation) : (active ? "#f0e3cf" : "#b9cbe1");
            ctx.font = pickFont("translation", "20px 'Microsoft YaHei',sans-serif");
            ctx.fillText(fitText(line.translation, 650), 1060, y + 30);
          }
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;

      });
      layout.drawGroup(ctx, project, "progress", () => {
      const total = mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration;
      const progress = Math.min(1, currentTime / Math.max(total, 1));
      ctx.fillStyle = progressContrast ? progressContrast.color([244,249,255],[21,28,36],.55) : "rgba(244,249,255,.40)";
      ctx.fillRect(110, 946, 1700, 3);
      ctx.fillStyle = progressContrast ? progressContrast.active : "#f2d99f";
      ctx.fillRect(110, 946, 1700 * progress, 3);
      ctx.beginPath(); ctx.arc(110 + 1700 * progress, 947, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = progressContrast ? progressContrast.active : "rgba(238,246,255,.83)";
      ctx.font = pickFont("time", timeFont(20));
      ctx.textAlign = "left"; ctx.fillText(formatTime(currentTime), 110, 922);
      ctx.textAlign = "right"; ctx.fillText(formatTime(total), 1810, 922);

      });
      layout.drawGroup(ctx, project, "controls", () => {
      ctx.fillStyle = controlContrast ? controlContrast.active : "rgba(255,250,244,.9)";
      ctx.beginPath(); ctx.moveTo(876, 994); ctx.lineTo(854, 1008); ctx.lineTo(876, 1022); ctx.closePath(); ctx.fill();
      ctx.fillRect(850, 995, 4, 27);
      ctx.beginPath(); ctx.arc(960, 1008, 33, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = controlContrast ? controlContrast.color([34,54,87],[255,255,255],1) : "#223657";
      if (playing) {
        ctx.beginPath(); ctx.roundRect(951, 993, 7, 30, 3.5); ctx.fill();
        ctx.beginPath(); ctx.roundRect(963, 993, 7, 30, 3.5); ctx.fill();
      } else {
        ctx.beginPath(); ctx.moveTo(954, 993); ctx.quadraticCurveTo(954, 990, 957, 992);
        ctx.lineTo(973, 1005); ctx.quadraticCurveTo(977, 1008, 973, 1011);
        ctx.lineTo(957, 1024); ctx.quadraticCurveTo(954, 1026, 954, 1023); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = controlContrast ? controlContrast.active : "rgba(255,250,244,.9)";
      ctx.beginPath(); ctx.moveTo(1044, 994); ctx.lineTo(1066, 1008); ctx.lineTo(1044, 1022); ctx.closePath(); ctx.fill();
      ctx.fillRect(1067, 995, 4, 27);
      });
      layout.drawGroup(ctx, project, "footer", () => {
      ctx.textAlign = "left";
      ctx.fillStyle = footerContrast ? footerContrast.active : "rgba(238,246,255,.58)";
      ctx.font = pickFont("footer", "18px 'Microsoft YaHei',sans-serif");
      ctx.fillText(fitText(project.footer || "", 500), 110, 1022);
      });
    }

    function liubaiOptions() {
      const moving=videoIsSelected();
      return {project,lines:sortedLyrics(),time:currentTime,parseTime,moving,
        source:moving?video:coverImage,transform:moving?project.videoTransform:project.coverTransform};
    }
    const W = canvas.width;
    const H = canvas.height;
    const palette = themeColors();
    // During a transition each layer has its own theme, independent of the editor.
    if(project.theme==="mist"){
      const demo=!frames&&mistDemo();
      const source=project.mist.useVideo?
        (frames?frames.video:mediaKind==="video"&&video.readyState>=2?video:null):
        (frames?frames.mist:mistBackground.preview());
      MistStudio.render(ctx,demo?mistClock():currentTime,project,demo?mistLines:sortedLyrics(),
        parseTime,demo?mistDuration:songLength(),source);
      if(!frames)byId("mist-compat").hidden=!MistStudio.software();
      return;
    }
    if(project.theme==="winter"){
      winterPreview ||= WinterStudio.create();
      const demo=!frames&&winterDemo();
      const source=project.winter.useVideo?
        (frames?frames.video:mediaKind==="video"&&video.readyState>=2?video:null):
        (frames?frames.winter:winterBackground.preview());
      const display=demo?{...project,title:project.title||"冬日来信",artist:project.artist||"示例歌手"}:project;
      winterPreview.render(ctx,demo?((performance.now()-winterEpoch)/1000)%winterDuration:currentTime,
        display,demo?winterDemoLines:sortedLyrics(),parseTime,demo?winterDuration:songLength(),source);
      return;
    }
    if(project.theme==="arcade"){
      arcadePreview ||= ArcadeStudio.create();
      const duration=Number.isFinite(mediaEl?.duration)?mediaEl.duration:project.duration;
      arcadePreview.configure(project,project.lyrics,parseTime,duration);
      arcadePreview.render(ctx,currentTime);
      return;
    }
    if(project.theme==="rain"){
      const empty=!project.lyrics.length&&!mediaFile;
      rainPreview.configure(project,sortedLyrics(),parseTime,Number.isFinite(mediaEl?.duration)?mediaEl.duration:project.duration,empty);
      const source=frames?frames.rain:rainBackground.preview();
      if(!frames&&!arranged())rainBackground.sync();
      rainPreview.render(ctx,empty?5.37:currentTime,source);return;
    }
    if (project.theme === "liubai") {
      Liubai.draw(ctx, liubaiOptions());
      layer("top");return;
    }
    if (project.theme === "center-record") {
      centerRecord.draw(ctx, project, {lines: sortedLyrics(), seconds: currentTime,
        duration: mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration, drawCover, parseTime});
      layer("top"); return;
    }
    if (project.theme === "hydrogen-player") {
      hydrogenTheme.draw(ctx, project, {
        lines: sortedLyrics(), seconds: currentTime,
        duration: mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration,
        playing: playing, drawCover, parseTime
      });
      layer("top"); return;
    }
    if (project.theme === "flow-player") {
      drawPlayerCanvas();
      layer("top"); return;
    }
    if (project.theme === "vinyl-player") {
      drawVinylCanvas();
      layer("top"); return;
    }
    if (project.theme === "rainy-night") {
      const night = ctx.createLinearGradient(0, 0, W, H);
      night.addColorStop(0, "#1b385a");
      night.addColorStop(.52, "#23466e");
      night.addColorStop(1, "#142e4d");
      ctx.fillStyle = night;
    } else {
      ctx.fillStyle = palette.canvas;
    }
    ctx.fillRect(0, 0, W, H);
    if (project.theme === "rainy-night") {
      let glow = ctx.createRadialGradient(1330, 475, 25, 1330, 475, 690);
      glow.addColorStop(0, "rgba(91,172,230,.23)");
      glow.addColorStop(1, "rgba(66,155,227,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(790, 0, W - 790, H);
      glow = ctx.createRadialGradient(285, 235, 10, 285, 235, 600);
      glow.addColorStop(0, "rgba(93,194,239,.17)");
      glow.addColorStop(1, "rgba(70,190,244,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, 800, H);
    }
    ctx.strokeStyle = palette.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= W; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y <= H; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    ctx.fillStyle = palette.panel;
    ctx.fillRect(54, 48, W - 108, H - 96);
    ctx.strokeStyle = palette.panelLine;
    ctx.beginPath(); ctx.moveTo(790, 48); ctx.lineTo(790, H - 48); ctx.stroke();
    ctx.textAlign = "left";
    ctx.fillStyle = palette.heading;
    ctx.font = pickFont("decoration", "700 27px 'Microsoft YaHei', sans-serif");
    ctx.fillText("NOW PLAYING", 92, 112);
    ctx.textAlign = "right";
    ctx.fillText("TRACK 01", 735, 112);
    ctx.textAlign = "left";
    drawCover(coverFrame.x, coverFrame.y, coverFrame.size);

    ctx.fillStyle = palette.album;
    ctx.font = pickFont("album", "700 23px 'Microsoft YaHei', sans-serif");
    ctx.fillText(fitText(project.album || "歌回切片", 643), 92, 836);
    ctx.fillStyle = palette.title;
    ctx.font = pickFont("title", "700 64px 'Noto Serif CJK SC','Songti SC',Georgia,serif");
    ctx.fillText(fitText(project.title || "未命名歌曲", 643), 92, 910);
    ctx.fillStyle = palette.artist;
    ctx.font = pickFont("artist", "32px 'Microsoft YaHei',sans-serif");
    ctx.fillText(fitText(project.artist || "未填写主播", 643), 92, 958);
    ctx.fillStyle = palette.tags;
    ctx.font = pickFont("tags", "22px 'Microsoft YaHei',sans-serif");
    ctx.fillText(fitText(project.tags || "", 643), 92, 994);
    ctx.fillStyle = palette.transport;
    ctx.font = "700 24px Georgia,serif";
    ctx.fillText("◁  " + (playing ? "Ⅱ" : "▶") + "  ▷", 92, 1031);
    ctx.fillStyle = palette.muted;
    ctx.font = pickFont("time", timeFont(22));
    const total = mediaEl && Number.isFinite(mediaEl.duration) ? mediaEl.duration : project.duration;
    ctx.fillText(formatTime(currentTime) + " / " + formatTime(total), 284, 1031);
    ctx.fillStyle = palette.progressBase;
    ctx.fillRect(92, 1044, 643, 4);
    ctx.fillStyle = palette.progress;
    ctx.fillRect(92, 1044, 643 * Math.min(1, currentTime / Math.max(total, 1)), 4);

    ctx.fillStyle = palette.eyebrow;
    ctx.font = pickFont("decoration", "700 21px Georgia,serif");
    ctx.fillText(project.lyricDisplay === "scroll" ? "LYRIC SCROLL" : "LYRIC CHRONOLOGY", 842, 105);
    ctx.fillStyle = palette.secondary;
    ctx.font = pickFont("decoration", "700 52px 'Noto Serif CJK SC','Songti SC',Georgia,serif");
    ctx.fillText(project.lyricDisplay === "scroll" ? "歌词滚动" : "歌词时间线", 842, 170);
    const lines = sortedLyrics();
    ctx.textAlign = "right";
    ctx.fillStyle = palette.muted;
    ctx.font = pickFont("decoration", "700 25px Georgia,serif");
    ctx.fillText(lines.length + " LINES", 1810, 169);
    ctx.textAlign = "left";
    ctx.strokeStyle = palette.line;
    ctx.beginPath(); ctx.moveTo(842, 196); ctx.lineTo(1810, 196); ctx.stroke();

    if (!lines.length) {
      ctx.fillStyle = palette.empty;
      ctx.font = pickFont("lyric", "30px 'Microsoft YaHei',sans-serif");
      ctx.fillText("歌词会按照时间出现在这里", 842, 284);
    } else if (project.lyricDisplay === "scroll") {
      drawScrollingLyrics(lines);
    } else {
      const selected = activeIndex(lines, currentTime);
      const start = Math.max(0, Math.min(lines.length - 8, selected - 3));
      const shown = lines.slice(start, start + 8);
      shown.forEach((line, index) => {
        const y = 240 + index * 88;
        const isActive = start + index === selected;
        if (isActive) {
          ctx.fillStyle = palette.activeBackground;
          ctx.fillRect(830, y - 27, 994, 76);
          ctx.fillStyle = palette.activeAccent;
          ctx.fillRect(830, y - 27, 5, 76);
        }
        ctx.fillStyle = isActive ? palette.activeTime : palette.idleTime;
        ctx.font = pickFont("time", timeFont(21));
        ctx.fillText(formatTime(parseTime(line.time)), 850, y + 5);
        ctx.fillStyle = isActive ? palette.activeText : palette.idleText;
        ctx.font = pickFont("lyric", (isActive ? "700 " : "400 ") + "30px 'Microsoft YaHei',sans-serif");
        ctx.fillText(fitText(line.text || "（空白歌词）", 750), 1000, y + 3);
        if (line.translation) {
          ctx.fillStyle = isActive ? palette.activeTranslation : palette.idleTranslation;
          ctx.font = pickFont("translation", "20px Georgia,'Microsoft YaHei',serif");
          ctx.fillText(fitText(line.translation, 760), 1000, y + 32);
        }
        ctx.strokeStyle = palette.lyricLine;
        ctx.beginPath(); ctx.moveTo(842, y + 55); ctx.lineTo(1810, y + 55); ctx.stroke();
      });
    }
    ctx.strokeStyle = palette.line;
    ctx.beginPath(); ctx.moveTo(842, 1000); ctx.lineTo(1810, 1000); ctx.stroke();
    ctx.fillStyle = palette.muted;
    ctx.font = pickFont("description", "700 23px 'Microsoft YaHei',sans-serif");
    ctx.fillText(fitText(project.description || project.album || "", 630), 842, 1038);
    ctx.textAlign = "right";
    ctx.font = pickFont("footer", "700 20px Georgia,serif");
    ctx.fillText(fitText(project.footer || "", 320), 1810, 1038);
    ctx.textAlign = "left";
  }

  let lastMotionPreviewAt=0;
  function animationLoop() {
    if(concertWorker)return;
    if(timingUi?.visible()){
      if(mediaEl)currentTime=mediaEl.currentTime;
      timingUi.tick();requestAnimationFrame(animationLoop);return;
    }
    if(!exportState?.offline)pendantUi?.sync(arranged()?sequenceState(mediaEl?.currentTime??currentTime):null);
    syncFlowBackground(); syncVinylMotion();
    winterBackground.sync();
    mistBackground.sync();
    if(mistDemo()&&MistStudio.ready()&&!byId("workspace-studio").hidden&&performance.now()-mistLast>=31){
      mistLast=performance.now();drawPreview();
    }
    if(winterDemo()&&WinterStudio.ready()&&!byId("workspace-studio").hidden&&performance.now()-winterLast>=31){
      winterLast=performance.now();drawPreview();
    }
    if(arranged()?!visibleTheme("rain"):!rainOn()||!mediaEl||mediaEl.paused)rainBackground.sync();
    if (!arranged() && !canvasOnly() && mediaEl === video && !video.paused && typeof video.requestVideoFrameCallback === "function") {
      currentTime=video.currentTime;
      if (window.SongcutPendants.hasActiveMotion(project,currentTime)) {
        cancelVideoFrameDraw();
        if (performance.now()-lastMotionPreviewAt>=15.5) {
          lastMotionPreviewAt=performance.now();updateTransport();drawPreview();
        }
      } else scheduleVideoFrameDraw();
    } else if (mediaEl && !mediaEl.paused) {
      currentTime = mediaEl.currentTime;
      updateTransport();
      drawPreview();
    }
    requestAnimationFrame(animationLoop);
  }

  function bindMetadata() {
    const pairs = [
      ["song-title", "title"], ["song-artist", "artist"], ["song-album", "album"],
      ["song-tags", "tags"], ["song-footer", "footer"], ["song-description", "description"]
    ];
    pairs.forEach(([id, key]) => {
      el[id].addEventListener("input", () => {
        project[key] = el[id].value;
        saveDraft();
        drawPreview();
      });
    });
    el["song-duration"].addEventListener("change", () => {
      const duration = parseTime(el["song-duration"].value);
      if (duration > 0) {
        project.duration = duration;
        saveDraft();
        updateTransport();
        drawPreview();
      } else {
        el["song-duration"].value = formatTime(project.duration);
      }
    });
  }

  function bindEditorPanels() {
    document.getElementById("panel-lyrics").addEventListener("paste", event => {
      const field = event.target;
      if (event.defaultPrevented || field.disabled || field.readOnly ||
          !field.matches("#lrc-text, #translation-text, .lyric-row-fields input:not(.time-input)")) return;
      const raw = event.clipboardData?.getData("text/plain");
      if (!raw) return;
      const clean = window.SongcutLyrics.cleanLyricPaste(raw);
      if (clean === raw) return;
      event.preventDefault();
      // Native text insertion keeps the selection and undo history in Chromium.
      if (document.activeElement === field && document.execCommand?.("insertText", false, clean)) return;
      field.setRangeText(clean, field.selectionStart, field.selectionEnd, "end");
      field.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const tabs = [...document.querySelectorAll(".tool-tabs button")];
    const layoutButton = document.getElementById("layout-edit");
    const pendantButton = document.getElementById("pendant-edit");
    const pressed = button => button.getAttribute("aria-pressed") === "true";
    function selectTool(tab) {
      if(tab.id!=="tool-rain-scene"&&!tab.disabled)rainArea.end();
      if(tab.id!=="tool-media"&&!tab.disabled){winterArea.end();mistArea.end()}
      if (tab.disabled || pressed(tab)) return;
      for (const button of tabs) {
        button.setAttribute("aria-pressed", String(button === tab));
        document.getElementById(button.getAttribute("aria-controls")).hidden = button !== tab;
      }
      // Leave the canvas ready for cover adjustments once the tool is closed.
      if (tab.id !== "tool-layout" && pressed(layoutButton) && !layoutButton.disabled) layoutButton.click();
      if (tab.id !== "tool-pendants" && pressed(pendantButton) && !pendantButton.disabled) pendantButton.click();
    }
    for (const tab of tabs) tab.addEventListener("click", () => {
      selectTool(tab);
      if (tab.id === "tool-layout" && !pressed(layoutButton) && !layoutButton.disabled) layoutButton.click();
    });
    layoutButton.addEventListener("click", () => {
      if (pressed(layoutButton)) selectTool(document.getElementById("tool-layout"));
    });
    document.getElementById("locate-line").addEventListener("click", () => {
      const row = el["lyric-list"].querySelector(".is-active") || el["lyric-list"].firstElementChild;
      row?.scrollIntoView({ block: "center" });
    });
    document.addEventListener("keydown", event => {
      if (document.getElementById("workspace-studio").hidden || exportState || event.defaultPrevented ||
          event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
          event.target.isContentEditable || event.target.closest("textarea, select, input:not([type=range]), summary, [role=textbox], dialog")) return;
      if (event.key === "Escape") {
        if (pressed(pendantButton)) pendantButton.click();
        else if (pressed(layoutButton)) layoutButton.click();
      }
      if (event.code !== "Space" || !mediaEl || event.target.closest("a, button:not(#play-toggle), [role=button]")) return;
      event.preventDefault();
      if (!event.repeat) el["play-toggle"].click();
    });
  }

  function bindFileDrops() {
    const targets = document.querySelectorAll(".upload-box, .clip-viewer, .clip-audio-picker");
    for (const target of targets) {
      const input = target.control || target.querySelector("input") || document.getElementById("clip-file");
      target.addEventListener("dragover", event => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        if (!input.disabled) target.classList.add("drop-active");
      });
      target.addEventListener("dragleave", event => {
        if (!target.contains(event.relatedTarget)) target.classList.remove("drop-active");
      });
      target.addEventListener("drop", event => {
        event.preventDefault();
        target.classList.remove("drop-active");
        if (input.disabled) return;
        const files = event.dataTransfer.files;
        const file = files[0];
        const kind = input.accept.split("/")[0];
        const extensions = {
          audio: /\.(mp3|wav|flac|m4a|ogg|aac|opus)$/i,
          video: input.id==="clip-file" ? /\.(mp4|flv|mkv|ts|mts|m2ts|mov|webm|m4v|avi)$/i : /\.(mp4|mkv|mov|webm|m4v|avi)$/i,
          image: /\.(jpg|jpeg|png|webp|gif|bmp|avif)$/i
        };
        if (files.length !== 1 || !(file.type.startsWith(kind + "/") || extensions[kind].test(file.name))) {
          const message = "请拖入一个匹配此区域的文件。";
          if (target.closest("#workspace-clip")) document.getElementById("clip-status").textContent = message;
          else status(message, true);
          return;
        }
        input.files = files;
        input.dispatchEvent(new Event("change", { bubbles: true }));
      });
    }
    // A missed drop must not replace the open project with a local file.
    for (const type of ["dragover", "drop"]) {
      document.addEventListener(type, event => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      });
    }
    for (const label of document.querySelectorAll("label[for]")) {
      if (label.control?.type !== "file" || !label.control.hidden) continue;
      label.tabIndex = 0;
      label.setAttribute("role", "button");
      label.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          if (!event.repeat) label.click();
        }
      });
    }
  }

  let concertUnlink=()=>{};
  function bindMedia() {
    let concertLoading=false,linked=null;
    const importMedia = (file, kind) => {
      if (!file) return;
      if(rainOn()&&!concertLoading&&!timingUi?.visible()&&!hasRainWords()){
        byId("tool-lyrics").click();status("雨落成诗需要先导入歌词，再选择片段。",true);
        el[kind==="video"?"video-input":"media-input"].value="";return;
      }
      timingUi?.changedMedia();
      if(!concertLoading)concertUnlink();
      const replacingMedia = !!mediaURL;
      if (mediaEl === video) cancelVideoFrameDraw();
      if (mediaEl) mediaEl.pause();
      if (mediaURL) URL.revokeObjectURL(mediaURL);
      mediaKind = kind;
      mediaFile = file;
      if(project.theme==="winter")winterVideoState();
      if(project.theme==="mist")mistVideoState();
      if (replacingMedia) project.videoTransform = { x: 0, y: 0, scale: 1 };
      if (mediaKind === "audio" || replacingMedia || !project.coverData) {
        project.visualSource = mediaKind === "video" ? "video" : "cover";
      }
      el["export-mode"].value = mediaKind === "video" && project.visualSource === "video" ? "video-direct" : "direct";
      mediaEl = mediaKind === "video" ? video : audio;
      mediaURL = URL.createObjectURL(file);
      mediaEl.src = mediaURL;
      mediaEl.load();
      if (kind === "video"&&!concertLoading) sampleVinylBackground(mediaURL);
      else {
        vinylSampleToken++;
        vinylPaletteStatus = "未导入视频时使用内置深蓝渐变。";
        updateVinylBackgroundControls();
      }
      el["media-name"].textContent = kind === "audio" ? file.name : "MP3、WAV 等格式";
      el["video-name"].textContent = kind === "video" ? file.name : "MP4、WebM 等格式";
      updateVisualControls();
      saveDraft();
      drawPreview();
      status("已载入本地素材：" + file.name);
    };
    bindRain(importMedia);
    el["media-input"].addEventListener("change", () => importMedia(el["media-input"].files?.[0], "audio"));
    el["video-input"].addEventListener("change", () => importMedia(el["video-input"].files?.[0], "video"));
    const clipView = document.getElementById("workspace-clip");
    const studioView = document.getElementById("workspace-studio");
    const studioActions = document.getElementById("workspace-studio-actions");
    const studioTab = document.getElementById("workspace-studio-tab");
    const clipTab = document.getElementById("workspace-clip-tab");
    const header = document.querySelector(".workbench-header");
    const updateHeaderHeight = () => document.documentElement.style.setProperty("--workbench-height", header.offsetHeight + "px");
    new ResizeObserver(updateHeaderHeight).observe(header);

    let view = "studio";
    const timingTab=byId("workspace-timing-tab"),timingView=byId("workspace-timing");
    const scrollPositions = { studio: 0, clip: 0, timing:0 };
    timingUi=window.attachTimingEditor({
      media:()=>mediaEl,file:()=>mediaFile,lines:sortedLyrics,length:songLength,
      load:importMedia,api:exportApi,download:(blob,ext)=>downloadBlob(blob,fileStem()+ext),
      apply:rows=>{
        if(exportState)return false;
        const start=Date.now();
        project.lyrics=rows.map((line,i)=>({...line,id:line.id??start+i}));
        if(project.rain){project.rain.pending="";project.rain.estimated=false}
        if(!mediaFile){
          project.duration=Math.max(project.duration,parseTime(rows.at(-1).time)+timing.last(rows.at(-1))/1000+5);
          el["song-duration"].value=formatTime(project.duration);
        }
        saveDraft();renderLyricEditor();return true;
      },
      studio:()=>{
        showWorkbench("studio",true);byId("tool-lyrics").click();
        status("已应用 "+project.lyrics.length+" 句歌词，保存项目可保留逐字时间。");
      }
    });
    timingTab.onclick=()=>showWorkbench("timing");
    function showWorkbench(next, resetScroll = false) {
      if (view === next || exportState) return;
      if(next!=="studio"){winterArea.end();mistArea.end()}
      if(next==="clip"&&linked&&(view==="studio"||view==="timing")){
        clipPanel.desk.capture(linked,project);
      }
      byId("cc-return").hidden=!(next==="studio"&&linked);
      if(view==="timing")timingUi.close();
      if(next==="timing"){
        sequenceUi?.endTest();clipPanel.pause();mediaEl?.pause();cancelVideoFrameDraw();
        pendantUi?.sync();syncFlowBackground();syncVinylMotion();rainBackground.sync();
      }
      scrollPositions[view] = window.scrollY;
      view = next;
      const studioActive = next === "studio";
      studioView.hidden = studioActions.hidden = !studioActive;
      clipView.hidden = next!=="clip";
      timingView.hidden = next!=="timing";
      timingTab.setAttribute("aria-pressed",String(next==="timing"));
      studioTab.setAttribute("aria-pressed", String(studioActive));
      clipTab.setAttribute("aria-pressed", String(next==="clip"));
      if (studioActive) {
        clipPanel.pause();
        if(mediaEl)currentTime=mediaEl.currentTime;
        updateTransport();drawPreview();
      } else {
        mediaEl?.pause();
      }
      updateHeaderHeight();
      if(next==="timing")timingUi.open();
      (studioActive ? studioTab : next==="timing"? timingTab : clipTab).focus({ preventScroll: true });
      window.scrollTo(0, resetScroll ? 0 : scrollPositions[next]);
    }

    function setConcertProject(next) {
      clearFlowBackground();clearVinylMotion();project=next;
      sequenceUi.reset();warmSequence();rainBackground.restore();winterBackground.restore();mistBackground.restore();
      pendantUi.clearCache();pendantUi.refresh();
      flowBackgroundStatus();vinylMotionStatus();loadCoverData(project.coverData);
      loadVinylBackgroundData(project.vinylBackgroundData);
      updateThemeControls();updateVisualControls();updateLyricDisplayButtons();updateMetadataFields();
      renderLyricEditor();drawPreview();saveDraft();
    }
    concertUnlink=()=>{linked=null;byId("cc-return").hidden=true};
    byId("cc-return").onclick=()=>showWorkbench("clip");
    async function openConcert(file,song,toTiming){
      const next=song.studio?normalizeProject(song.studio):blankProject();
      next.title=song.title;
      if(!song.studio){next.artist=project.artist;next.theme=project.theme;next.visualSource="video"}
      next.duration=song.len;
      concertLoading=true;
      try{
        if(toTiming)showWorkbench("timing",true);
        importMedia(file,"video");linked={id:song.id,title:song.title};setConcertProject(next);
        if(toTiming)timingUi.open();
        else showWorkbench("studio",true);
        status("已送入「"+song.title+"」，返回剪辑页时保存此曲设置。");
      }finally{concertLoading=false}
    }
    if(concertWorker)window.renderConcertSong=async(file,song,batch)=>{
      const next=normalizeProject(song.studio);
      next.title=song.title;next.duration=song.len;
      concertLoading=true;
      try{
        importMedia(file,"video");setConcertProject(next);
        const themes=usedThemes();
        if((themes.has("flow-player")&&next.flowBackgroundName)||(themes.has("vinyl-player")&&next.vinylMotionName)||(themes.has("rain")&&next.rain.backgroundName)||(themes.has("winter")&&!next.winter.useVideo&&next.winter.backgroundName)||
           (themes.has("mist")&&!next.mist.useVideo&&next.mist.backgroundName))
          throw Error("此曲有外部动态背景，请在制作台单独导出");
        const until=async test=>{
          for(let i=0;i<300;i++){
            batch.controller.signal.throwIfAborted();
            if(test())return;
            await new Promise(r=>setTimeout(r,60));
          }
          throw Error("载入歌曲素材超时");
        };
        await until(()=>mediaEl.readyState>=2&&(!project.coverData||coverImage)&&(!project.vinylBackgroundData||vinylBackgroundImage));
        if(project.lyrics.some(x=>parseTime(x.time)+timing.last(x)/1000>=song.len))
          throw Error("歌词时间超过歌曲长度，请检查对轴");
        await prepareSequence(usedThemes());
        return await canvasDirect(batch.fps,song.len,batch);
      }finally{concertLoading=false}
    };
    const clipPanel = window.SongcutClipPanel.attach({
      concertHost:{
        send:openConcert,
        confirm:()=>!timingUi.pending()&&(!mediaFile&&!project.lyrics.length||window.confirm("将载入此曲的制作设置和混音视频。请先保存当前制作项目。继续？")),
        pending:()=>timingUi.pending(),unlink:concertUnlink
      },
      api: exportApi,
      onBusyChange: busy => { timingTab.disabled = studioTab.disabled = busy; },
      onImport: (file,toTiming) => {
        if(toTiming){timingTab.disabled=false;showWorkbench("timing",true);importMedia(file,"video");return}
        importMedia(file, "video");
        studioTab.disabled = false;
        showWorkbench("studio", true);
        document.getElementById("tool-media").click();
        document.getElementById("panel-media").scrollTop = 0;
      },
      isLocked: () => Boolean(exportState),
      confirmImport: toTiming => {
        if(!toTiming&&rainOn()&&!hasRainWords()){window.alert("请先在制作台导入歌词，再送入片段。");return false}
        if (!mediaFile && !project.lyrics.length) return true;
        const prompt = mediaFile ? "送入选段会替换制作台当前的音视频素材。" : "选段将作为制作台的音视频素材。";
        const lyricsNote = project.lyrics.length ? "现有歌词会保留，请按选段重新对轴。" : "";
        return window.confirm(prompt + lyricsNote + "继续送入？");
      }
    });
    studioTab.addEventListener("click", () => showWorkbench("studio"));
    clipTab.addEventListener("click", () => showWorkbench("clip"));
    if(!concertWorker)showWorkbench("clip");
    [audio, video].forEach(element => {
      element.addEventListener("error",()=>{if(element===mediaEl)timingUi.error()});
      element.addEventListener("loadedmetadata", () => {
        if (element !== mediaEl) return;
        if (Number.isFinite(element.duration) && element.duration > 0) {
          project.duration = element.duration;
          if(rainOn()&&project.rain.pending&&project.rain.pending===rainSignature()){
            project.lyrics.forEach((l,i)=>l.time=formatTime(i*element.duration/project.lyrics.length,true));
            project.rain.pending="";renderLyricEditor();
          }
          el["song-duration"].value = formatTime(element.duration);
          saveDraft();
        }
        currentTime = 0;
        timingUi.mediaReady();
        if (element === video && videoIsSelected()) applyVisualTransform(project.videoTransform);
        updateTransport();
        drawPreview();
      });
      element.addEventListener("loadeddata", () => {
        if (element === mediaEl) {
          refreshHydrogenPalette();
          drawPreview();
        }
      });
      element.addEventListener("timeupdate", onTimeChange);
      element.addEventListener("seeked", () => {
        if (element !== mediaEl) return;
        currentTime = element.currentTime;
        updateTransport();
        drawPreview();
      });
      element.addEventListener("play", () => onMediaPlay(element));
      element.addEventListener("pause", () => onMediaPause(element));
      element.addEventListener("ended", () => onMediaPause(element));
    });
    el["cover-input"].addEventListener("change", () => {
      const file = el["cover-input"].files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        project.coverData = String(reader.result || "");
        project.coverTransform = { x: 0, y: 0, scale: 1 };
        project.visualSource = "cover";
        loadCoverData(project.coverData);
        el["cover-name"].textContent = file.name;
        saveDraft();
      };
      reader.onerror = () => status("封面读取失败。", true);
      reader.readAsDataURL(file);
    });
  }

  function bindVideoFraming() {
    el["visual-source-video"].addEventListener("click", () => {
      if (mediaKind !== "video") return;
      project.visualSource = "video";
      refreshHydrogenPalette();
      updateVisualControls();
      drawPreview();
      saveDraft();
    });
    el["visual-source-cover"].addEventListener("click", () => {
      if (!project.coverData) return;
      project.visualSource = "cover";
      refreshHydrogenPalette();
      updateVisualControls();
      drawPreview();
      saveDraft();
    });
    el["remove-cover"].addEventListener("click", () => {
      project.coverData = "";
      project.visualSource = "video";
      el["cover-input"].value = "";
      loadCoverData("");
      refreshHydrogenPalette(true);
      drawPreview();
      saveDraft();
    });
    el["video-zoom"].addEventListener("input", () => {
      if (!videoIsSelected() && !(project.visualSource === "cover" && project.coverData)) return;
      const transform = videoIsSelected() ? project.videoTransform : project.coverTransform;
      applyVisualTransform({ ...transform, scale: Number(el["video-zoom"].value) });
      saveDraft();
    });
    el["video-reset"].addEventListener("click", () => {
      if (!videoIsSelected() && !(project.visualSource === "cover" && project.coverData)) return;
      applyVisualTransform({ x: 0, y: 0, scale: 1 });
      saveDraft();
    });

    const canvasPoint = event => {
      const rect = canvas.getBoundingClientRect();
      return layout.unmapPoint(project,"cover", {
        x: (event.clientX - rect.left) * canvas.width / rect.width,
        y: (event.clientY - rect.top) * canvas.height / rect.height
      });
    };
    const activeFrame = () => project.theme==="liubai" ? Liubai.frame(project) : project.theme === "flow-player"
      ? { x: 94, y: 126, size: 560 }
      : project.theme === "center-record" ? centerRecord.LABEL
      : project.theme === "vinyl-player" ? vinylTheme.LABEL
      : project.theme === "hydrogen-player" ? hydrogenTheme.ART : coverFrame;
    const insideCover = point => {
      if (canvasOnly() || layoutUi?.editing() || !layout.transform(project,"cover").visible) return false;
      const frame = activeFrame();
      if (["vinyl-player", "center-record"].includes(project.theme)) {
        return Math.hypot(point.x - frame.cx, point.y - frame.cy) <= frame.radius;
      }
      return point.x >= frame.x && point.x <= frame.x + frame.size &&
        point.y >= frame.y && point.y <= frame.y + frame.size;
    };
    canvas.addEventListener("pointerdown", event => {
      if (exportState) return;
      if (!videoIsSelected() && !(project.visualSource === "cover" && project.coverData)) return;
      if (!insideCover(canvasPoint(event))) return;
      const point = canvasPoint(event);
      const frame = activeFrame();
      const transform = videoIsSelected() ? project.videoTransform : project.coverTransform;
      videoDrag = {
        id: event.pointerId, startX: point.x, startY: point.y,
        originX: transform.x, originY: transform.y,
        scale: transform.scale, frameSize: frame.size,
        angle: ["vinyl-player", "center-record"].includes(project.theme)
          ? vinylTheme.rotationAngle(currentTime, project.vinylSecondsPerTurn) : 0
      };
      canvas.setPointerCapture(event.pointerId);
      canvas.classList.add("is-panning");
      event.preventDefault();
    });
    canvas.addEventListener("pointermove", event => {
      if (exportState) {
        videoDrag = null;
        canvas.classList.remove("is-panning");
        return;
      }
      if (!videoDrag || videoDrag.id !== event.pointerId) return;
      const point = canvasPoint(event);
      const screenX = (point.x - videoDrag.startX) / videoDrag.frameSize;
      const screenY = (point.y - videoDrag.startY) / videoDrag.frameSize;
      const angle = videoDrag.angle;
      const localX = screenX * Math.cos(angle) + screenY * Math.sin(angle);
      const localY = -screenX * Math.sin(angle) + screenY * Math.cos(angle);
      applyVisualTransform({
        x: videoDrag.originX + localX,
        y: videoDrag.originY + localY,
        scale: videoDrag.scale
      });
    });
    const finishDrag = event => {
      if (!videoDrag || videoDrag.id !== event.pointerId) return;
      videoDrag = null;
      canvas.classList.remove("is-panning");
      saveDraft();
    };
    canvas.addEventListener("pointerup", finishDrag);
    canvas.addEventListener("pointercancel", finishDrag);
    canvas.addEventListener("wheel", event => {
      if (exportState) return;
      if (!videoIsSelected() && !(project.visualSource === "cover" && project.coverData)) return;
      if (!insideCover(canvasPoint(event))) return;
      event.preventDefault();
      const transform = videoIsSelected() ? project.videoTransform : project.coverTransform;
      const scale = transform.scale * Math.exp(-event.deltaY * 0.001);
      applyVisualTransform({ ...transform, scale });
      saveDraft();
    }, { passive: false });
  }

  function bindVinylBackground() {
    el["vinyl-speed"].addEventListener("input", () => {
      project.vinylSecondsPerTurn = vinylTheme.normalizeSecondsPerTurn(el["vinyl-speed"].value);
      el["vinyl-speed-value"].textContent = `${project.vinylSecondsPerTurn} 秒/圈`;
      drawPreview();
    });
    el["vinyl-speed"].addEventListener("change", saveDraft);
    el["vinyl-bg-video"].addEventListener("click", () => {
      clearVinylMotion(); project.vinylMotionName = ""; vinylMotionStatus();
      project.vinylBackgroundMode = "video-color";
      updateVinylBackgroundControls();
      saveDraft();
      drawPreview();
    });
    el["vinyl-bg-image"].addEventListener("click", () => {
      clearVinylMotion(); project.vinylMotionName = ""; vinylMotionStatus();
      project.vinylBackgroundMode = "custom-image";
      updateVinylBackgroundControls();
      saveDraft();
      drawPreview();
    });
    el["vinyl-bg-input"].addEventListener("change", async () => {
      const file = el["vinyl-bg-input"].files?.[0];
      if (!file) return;
      if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 20_000_000) {
        return status("请导入 20 MB 以内的 PNG、JPG 或 WebP 背景图片。", true);
      }
      let bitmap = null;
      try {
        bitmap = await createImageBitmap(file);
        const prepared = document.createElement("canvas");
        prepared.width = 1920; prepared.height = 1080;
        const target = prepared.getContext("2d", { alpha: false });
        const scale = Math.max(1920 / bitmap.width, 1080 / bitmap.height);
        const cropW = 1920 / scale, cropH = 1080 / scale;
        target.drawImage(bitmap, (bitmap.width - cropW) / 2, (bitmap.height - cropH) / 2,
          cropW, cropH, 0, 0, 1920, 1080);
        clearVinylMotion(); project.vinylMotionName = ""; vinylMotionStatus();
        project.vinylBackgroundData = prepared.toDataURL("image/jpeg", .86);
        project.vinylBackgroundMode = "custom-image";
        loadVinylBackgroundData(project.vinylBackgroundData);
        updateVinylBackgroundControls();
        saveDraft();
        status("已导入黑胶主题背景图片。");
      } catch (_) {
        status("背景图片读取失败，已保留原来的背景。", true);
      } finally {
        if (bitmap) bitmap.close();
        el["vinyl-bg-input"].value = "";
      }
    });
    el["vinyl-bg-remove"].addEventListener("click", () => {
      project.vinylBackgroundData = "";
      project.vinylBackgroundMode = "video-color";
      loadVinylBackgroundData("");
      updateVinylBackgroundControls();
      saveDraft();
    });
  }

  function bindControls() {
    el["hydrogen-appearance"].addEventListener("change", () => {
      project.hydrogenAppearance = el["hydrogen-appearance"].value;
      saveDraft();
      drawPreview();
    });
    el["theme-select"].addEventListener("pointerdown",()=>{if(arranged())mediaEl?.pause()});
    el["theme-select"].addEventListener("change", () => {
      const next = el["theme-select"].value;
      if(arranged()){sequenceUi.choose(next);return}
      if (next === "hydrogen-player" && project.theme !== next) project.lyricDisplay = "scroll";
      project.theme = next;
      pendantUi?.refresh();
      updateThemeControls(); updateLyricDisplayButtons(); saveDraft(); drawPreview();
    });
    el["center-record-speed"].addEventListener("input", () => {
      project.vinylSecondsPerTurn = vinylTheme.normalizeSecondsPerTurn(el["center-record-speed"].value);
      el["center-record-speed-value"].textContent = `${project.vinylSecondsPerTurn} 秒/圈`;
      drawPreview();
    });
    el["center-record-speed"].addEventListener("change", saveDraft);
    for (const [id, key] of [["hydrogen-brightness", "hydrogenBrightness"], ["hydrogen-gradient-strength", "hydrogenGradientStrength"]]) {
      el[id].addEventListener("input", () => {
        project[key] = Number(el[id].value);
        updateHydrogenControls();
        saveDraft();
        drawPreview();
      });
    }
    el["clear-lyrics"].addEventListener("click", () => {
      if (window.confirm("清空全部 " + project.lyrics.length + " 句歌词和翻译？")) clearLyrics();
    });
    el["apply-lyric-offset"].addEventListener("click", applyLyricOffset);
    el["lyric-style-timeline"].addEventListener("click", () => {
      project.lyricDisplay = "timeline";
      updateLyricDisplayButtons();
      saveDraft();
      drawPreview();
    });
    el["lyric-style-scroll"].addEventListener("click", () => {
      project.lyricDisplay = "scroll";
      updateLyricDisplayButtons();
      saveDraft();
      drawPreview();
    });
    el["play-toggle"].addEventListener("click", async () => {
      sequenceUi.endTest();
      if (!mediaEl) return status("先导入一段音频或视频，才能播放。", true);
      if (!mediaEl.paused) mediaEl.pause();
      else {
        try {
          await mediaEl.play();
        } catch (error) {
          status("无法播放素材：" + (error?.message || String(error)), true);
        }
      }
      updateTransport();
    });
    el.seek.addEventListener("input", () => {sequenceUi.endTest();setCurrentTime(Number(el.seek.value))});
    el["prev-line"].addEventListener("click", () => {
      const times = sortedLyrics().map(line => parseTime(line.time));
      const earlier = times.filter(time => time < currentTime - .5);
      setCurrentTime(earlier.length ? earlier[earlier.length - 1] : 0);
    });
    el["next-line"].addEventListener("click", () => {
      const next = sortedLyrics().find(line => parseTime(line.time) > currentTime + .1);
      setCurrentTime(next ? parseTime(next.time) : project.duration);
    });
    el["add-line"].addEventListener("click", addLine);
    el["lrc-import"].addEventListener("click", importLrc);
    document.getElementById("translation-import").addEventListener("click", () => applyTranslations(document.getElementById("translation-text").value));
    document.getElementById("translation-file").addEventListener("change", importTranslationFile);
    el["lyrics-file-input"].addEventListener("change", importLyricFile);
    el["project-save"].addEventListener("click", saveJson);
    document.getElementById('draft-backup-save').addEventListener('click',async()=>{
      try {
        const backup=await window.SongcutPendantStorage.readBackup();
        if(!backup)throw new Error('没有找到备份');
        downloadBlob(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}),'歌切制作台-冲突前草稿.json');
        status('已下载冲突前草稿。');
      } catch(error) {status('读取草稿备份失败：'+(error?.message||String(error)),true);}
    });
    el["export-png"].addEventListener("click", exportPng);
    el["export-video"].addEventListener("click", exportVideo);
    el["shutdown-studio"].addEventListener("click", closeStudio);
    el["cancel-export"].addEventListener("click", cancelExport);
    el["project-import"].addEventListener("change", () => {
      const file = el["project-import"].files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const input = JSON.parse(String(reader.result));
          const next = normalizeProject(input);
          await studioFonts.unpack(input?.fontFiles, next);
          if (exportState) return;
          clearFlowBackground(); clearVinylMotion();
          concertUnlink();
          project = next;
          sequenceUi.reset();
          warmSequence();
          rainBackground.restore();
          winterBackground.restore();mistBackground.restore();
          pendantUi?.clearCache(); pendantUi?.refresh();
          flowBackgroundStatus(); vinylMotionStatus();
          loadCoverData(project.coverData);
          loadVinylBackgroundData(project.vinylBackgroundData);
          updateThemeControls();
          updateVisualControls();
          updateLyricDisplayButtons();
          updateMetadataFields();
          renderLyricEditor();
          drawPreview();
          saveDraft();
          const missing = studioFonts.usedIds(project).some(id => !studioFonts.get(id));
          status(missing ? "项目已导入。部分字体缺失，请重新导入字体和歌曲文件。" :
            "项目已导入。请重新选择歌曲文件。", missing);
        } catch (_) {
          status("JSON 文件格式不正确。", true);
        }
      };
      reader.readAsText(file);
      el["project-import"].value = "";
    });
  }

  layoutUi = layout.attach({canvas,getProject:()=>project,onChange:()=>{drawPreview();saveDraft();},isLocked:()=>!!exportState});
  pendantUi = window.SongcutPendantManager.create({canvas,getProject:()=>project,getTime:()=>currentTime,getMedia:()=>mediaEl,onChange:()=>{drawPreview();saveDraft();},onStatus:status,isLocked:()=>!!exportState});
  window.SongcutPendantBeforeGroup = id => pendantUi?.drawLayer(id);
  pendantUi.refresh();
  document.getElementById("flow-bg-input").addEventListener("change", async event => {
    const file=event.target.files?.[0]; if (!file) return;
    const token=++flowBackgroundToken; flowBackgroundLoading=true; document.getElementById("flow-bg-status").textContent="正在加载背景……";
    let url="";
    try {
      let preview=file;
      if (file.type === "image/gif" || /\.gif$/i.test(file.name)) {
        const response=await fetch("/api/gif-preview",{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:file});
        if (!response.ok) {const err=await response.json(); throw new Error(err.error || "GIF 读取失败");}
        preview=await response.blob();
      }
      url=URL.createObjectURL(preview); const probe=document.createElement("video"); probe.muted=true; probe.preload="auto"; probe.src=url;
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("背景加载超时")),15000); probe.onloadeddata=()=>{clearTimeout(timer);resolve();}; probe.onerror=()=>{clearTimeout(timer);reject(new Error("背景格式无法播放"));};});
      if (token !== flowBackgroundToken) return;
      clearFlowBackground(); flowBackgroundFile=file; flowBackgroundURL=url; url=""; flowBackgroundVideo.src=flowBackgroundURL; flowBackgroundVideo.load();
      project.flowBackgroundName=file.name; flowBackgroundStatus(); saveDraft(); drawPreview();
    } catch(error) { if(token === flowBackgroundToken) { flowBackgroundStatus(); status("背景导入失败："+(error?.message || String(error)),true); } }
    finally {if(url) URL.revokeObjectURL(url); if(token === flowBackgroundToken) flowBackgroundLoading=false; event.target.value="";}
  });
  document.getElementById("flow-bg-blur").addEventListener("input", event => {
    project.flowBackgroundBlur = Math.max(0, Math.min(30, Number(event.target.value) || 0));
    document.getElementById("flow-bg-blur-value").textContent = String(project.flowBackgroundBlur);
    contrastSampleAt = 0; saveDraft(); drawPreview();
  });
  document.getElementById("flow-bg-remove").addEventListener("click",()=>{clearFlowBackground();project.flowBackgroundName="";flowBackgroundStatus();saveDraft();drawPreview();});
  flowBackgroundVideo.addEventListener("loadeddata", async () => {
    if (!mediaEl || mediaEl.paused) {
      flowBackgroundPriming = true;
      try {
        await flowBackgroundVideo.play();
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 400);
          if (typeof flowBackgroundVideo.requestVideoFrameCallback === "function") flowBackgroundVideo.requestVideoFrameCallback(() => {clearTimeout(timer);resolve();});
        });
      } catch (_) { /* may require user interaction */ }
      flowBackgroundPriming = false;
    }
    syncFlowBackground(); drawPreview();
  });
  flowBackgroundVideo.addEventListener("seeked",drawPreview);
  document.getElementById("vinyl-motion-input").addEventListener("change", async event => {
    const file=event.target.files?.[0]; if (!file) return;
    const token=++vinylMotionToken; vinylMotionLoading=true; document.getElementById("vinyl-motion-status").textContent="正在加载背景……";
    let url="";
    try {
      let preview=file;
      if (file.type === "image/gif" || /\.gif$/i.test(file.name)) {
        const response=await fetch("/api/gif-preview",{method:"POST",headers:{"Content-Type":"application/octet-stream"},body:file});
        if (!response.ok) {const err=await response.json(); throw new Error(err.error || "GIF 读取失败");}
        preview=await response.blob();
      }
      url=URL.createObjectURL(preview); const probe=document.createElement("video"); probe.muted=true; probe.preload="auto"; probe.src=url;
      await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error("背景加载超时")),15000); probe.onloadeddata=()=>{clearTimeout(timer);resolve();}; probe.onerror=()=>{clearTimeout(timer);reject(new Error("背景格式无法播放"));};});
      if (token !== vinylMotionToken) return;
      clearVinylMotion(); vinylMotionFile=file; vinylMotionURL=url; url=""; vinylMotionVideo.src=vinylMotionURL; vinylMotionVideo.load();
      project.vinylMotionName=file.name; vinylMotionStatus(); saveDraft(); drawPreview();
    } catch(error) { if(token === vinylMotionToken) { vinylMotionStatus(); status("背景导入失败："+(error?.message || String(error)),true); } }
    finally {if(url) URL.revokeObjectURL(url); if(token === vinylMotionToken) vinylMotionLoading=false; event.target.value="";}
  });
  document.getElementById("vinyl-motion-blur").addEventListener("input", event => {
    project.vinylBackgroundBlur = Math.max(0, Math.min(30, Number(event.target.value) || 0));
    document.getElementById("vinyl-motion-blur-value").textContent = String(project.vinylBackgroundBlur);
    vinylContrastSampleAt = 0; saveDraft(); drawPreview();
  });
  document.getElementById("vinyl-motion-remove").addEventListener("click",()=>{clearVinylMotion();project.vinylMotionName="";vinylMotionStatus();saveDraft();drawPreview();});
  vinylMotionVideo.addEventListener("loadeddata", async () => {
    if (!mediaEl || mediaEl.paused) {
      vinylMotionPriming = true;
      try {
        await vinylMotionVideo.play();
        await new Promise(resolve => {
          const timer = setTimeout(resolve, 400);
          if (typeof vinylMotionVideo.requestVideoFrameCallback === "function") vinylMotionVideo.requestVideoFrameCallback(() => {clearTimeout(timer);resolve();});
        });
      } catch (_) { /* may require user interaction */ }
      vinylMotionPriming = false;
    }
    syncVinylMotion(); drawPreview();
  });
  vinylMotionVideo.addEventListener("seeked",drawPreview);
  vinylMotionStatus();
  flowBackgroundStatus();
  fontUi = studioFonts.attach({
    getProject: () => project,
    onChange: () => { saveDraft(); drawPreview(); },
    onStatus: status
  });
  if (fontStorageError) status("本机字体库读取失败。", true);
  Liubai.bind(()=>project,()=>{drawPreview();saveDraft();},()=>!!exportState,drawPreview);
  bindMetadata();
  bindMedia();
  bindVideoFraming();
  bindVinylBackground();
  bindControls();
  window.SongcutLyricSearch?.attach({project: () => project, apply: importOnlineLyrics});
  bindEditorPanels();
  sequenceUi=window.attachSequenceEditor({
    project:()=>project,time:()=>currentTime,duration:songLength,media:()=>mediaEl,locked:()=>!!exportState,
    stamps:()=>sortedLyrics().filter(line=>line.text.trim()).map(line=>parseTime(line.time)),
    format:formatTime,seek:setCurrentTime,save:saveDraft,
    follow:()=>{
      pendantUi.refresh();updateThemeControls(true);updateLyricDisplayButtons();
    },
    change:()=>{
      if(!arranged()&&!canvasOnly()&&!hasWordCues()&&!videoIsSelected()&&el["export-mode"].value==="video-direct")
        el["export-mode"].value="direct";
      warmSequence();drawPreview();
    }
  });
  sequenceUi.reset();
  warmSequence();
  rainBackground.restore();
  winterBackground.restore();mistBackground.restore();
  bindFileDrops();
  loadCoverData(project.coverData);
  loadVinylBackgroundData(project.vinylBackgroundData);
  updateThemeControls();
  updateVisualControls();
  updateLyricDisplayButtons();
  updateMetadataFields();
  renderLyricEditor();
  drawPreview();
  document.getElementById('draft-backup-save').hidden=!draftBackupAvailable;
  if(!draftStorageReadable) {
    el['save-state'].textContent='草稿读取失败，请保存 JSON';
    status('本机草稿读取失败，已暂停自动保存以保护原有数据。请保存当前 JSON，并检查浏览器存储权限后重新打开。',true);
  }
  requestAnimationFrame(animationLoop);
})();
