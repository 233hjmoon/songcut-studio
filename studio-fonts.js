(function (root) {
  "use strict";

  const labels = {
    rainLyric: "雨落成诗 · 可选自定义字体",
    mistLyric: "雾窗 · 原文",
    winterLyric: "冬日来信 · 原文",
    lyric: "歌词原文", translation: "翻译／副歌词", title: "歌曲名", artist: "主播／歌手",
    album: "专辑／出处", footer: "页脚", time: "播放时间", decoration: "装饰标签",
    coverLabel: "默认封面文字", tags: "标签", description: "歌曲简介"
  };
  const core = ["lyric", "translation", "title", "artist"];
  const standard = [...core, "album", "footer", "time", "coverLabel"];
  const legacy = [...standard, "tags", "description", "decoration"];
  const roles = {
    rain: ["rainLyric"],
    mist: ["mistLyric","translation"],
    winter: ["winterLyric","translation"],
    "liubai": ["lyric","translation"],
    "flow-player": standard, "vinyl-player": standard,
    "hydrogen-player": [...standard, "decoration"],
    "center-record": [...core, "coverLabel"], paper: legacy, "rainy-night": legacy
  };
  const sample = {
    rainLyric: "在雨落下的瞬间",
    mistLyric: "晚风有回音",
    winterLyric: "我把冬天寄给你",
    lyric: "この歌を、あなたに。", translation: "把这首歌送给你。", title: "未命名歌曲",
    artist: "主播名称", album: "歌回切片 / SIDE A", footer: "CREATED LOCALLY",
    time: "00:24 / 03:38", decoration: "VOLUME / LYRIC VIDEO", coverLabel: "COVER ART",
    tags: "歌回 夜晚", description: "歌曲简介"
  };
  const fontLimit = 32 * 1024 * 1024;
  const validId = id => typeof id === "string" && /^[a-f0-9]{64}$/.test(id);
  const library = new Map();
  const installing = new Map();
  let database;

  const rolesFor = theme => roles[theme] || standard;
  function normalize(input) {
    return Object.fromEntries(Object.keys(labels).filter(key => input && validId(input[key])).map(key => [key, input[key]]));
  }
  function usedIds(project, theme) {
    const keys = theme==="mist"&&project.mist?.translation===false?["mistLyric"]:
      theme==="winter"&&project.winter?.translation===false?["winterLyric"]:
      theme ? rolesFor(theme) : Object.keys(labels);
    return [...new Set(keys.map(key => project.fonts?.[key]).filter(validId))];
  }
  function select(project, role, css) {
    const percent = project.fontSizes?.[role];
    if (percent) css = css.replace(/([\d.]+)px/, (_, n) => Math.round(Number(n)*percent/100) + "px");
    const item = library.get(project.fonts?.[role]);
    return item ? css.replace(/(px\s+)/, '$1"' + item.family + '",') : css;
  }
  function normalizeSizes(input) {
    const sizes = {};
    for (const role of Object.keys(labels)) {
      if (!Number.isFinite(input?.[role])) continue;
      const percent = Math.max(50, Math.min(150, Math.round(input[role])));
      if (percent !== 100) sizes[role] = percent;
    }
    return sizes;
  }

  function store() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open("songcut-font-library", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("fonts", { keyPath: "id" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return database;
  }
  async function transaction(mode, access) {
    const db = await store();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("fonts", mode);
      const request = access(tx.objectStore("fonts"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function install(item) {
    if (library.has(item.id)) return library.get(item.id);
    if (installing.has(item.id)) return installing.get(item.id);
    const operation = (async () => {
      const family = "Songcut_" + item.id;
      const face = await new FontFace(family, await item.blob.arrayBuffer()).load();
      document.fonts.add(face);
      const loaded = { ...item, family };
      library.set(item.id, loaded);
      return loaded;
    })();
    installing.set(item.id, operation);
    try { return await operation; }
    finally { installing.delete(item.id); }
  }
  async function add(blob, name, expectedId) {
    if (!/\.(?:ttf|otf)$/i.test(name) || !blob.size || blob.size > fontLimit) {
      throw new Error("请选择 32 MB 以内的 TTF 或 OTF 文件。");
    }
    const bytes = await blob.arrayBuffer();
    const signature = new DataView(bytes).byteLength >= 4 ? new DataView(bytes).getUint32(0) : 0;
    if (![0x00010000, 0x4f54544f].includes(signature)) throw new Error("字体文件格式无效。");
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const id = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (expectedId && id !== expectedId) throw new Error("项目中的字体文件校验失败。");
    const item = { id, name, blob };
    await install(item);
    await transaction("readwrite", entries => entries.put(item));
    return item;
  }
  function toDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }
  async function pack(project) {
    return Promise.all(usedIds(project).filter(id => library.has(id)).map(async id => {
      const item = library.get(id);
      return { id, name: item.name, data: await toDataUrl(item.blob) };
    }));
  }
  async function unpack(input, project) {
    const ids = new Set(usedIds(project));
    if (!Array.isArray(input)) return [];
    return Promise.allSettled(input.filter(item => ids.has(item?.id)).slice(0, ids.size).map(async item => {
      if (library.has(item.id)) return;
      if (typeof item.name !== "string" || typeof item.data !== "string" ||
          !/^data:[\w.+/-]*;base64,/.test(item.data) || item.data.length > Math.ceil(fontLimit / 3) * 4 + 100) {
        throw new Error("项目中的字体文件无效。");
      }
      await add(await (await fetch(item.data)).blob(), item.name, item.id);
    }));
  }
  async function load() {
    const items = await transaction("readonly", entries => entries.getAll());
    return Promise.allSettled(items.map(install));
  }
  function attach({ getProject, onChange, onStatus }) {
    const rows = document.getElementById("font-roles");
    const input = document.getElementById("font-files");
    function refresh() {
      const project = getProject();
      const fragment = document.createDocumentFragment();
      for (const role of rolesFor(project.theme)) {
        const field = document.createElement("div");
        const name = document.createElement("label");
        name.textContent = labels[role];
        const selectFont = document.createElement("select");
        selectFont.add(new Option("主题默认", ""));
        for (const item of library.values()) selectFont.add(new Option(item.name, item.id));
        const selected = project.fonts[role] || "";
        if (selected && !library.has(selected)) selectFont.add(new Option("字体缺失，请重新导入", selected));
        selectFont.value = selected;
        const preview = document.createElement("small");
        preview.className = "font-sample";
        preview.textContent = (role === "lyric" || role === "winterLyric" || role === "mistLyric" ? project.lyrics.find(line => line.text)?.text :
          role === "translation" ? project.lyrics.find(line => line.translation)?.translation : project[role]) || sample[role];
        preview.style.font = select(project, role, '16px "Microsoft YaHei",sans-serif');
        selectFont.addEventListener("change", () => {
          if (selectFont.value) project.fonts[role] = selectFont.value;
          else delete project.fonts[role];
          preview.style.font = select(project, role, '16px "Microsoft YaHei",sans-serif');
          onChange();
        });
        name.append(selectFont);
        const sizeLabel = document.createElement("label");
        sizeLabel.className = "font-size-control";
        const slider = document.createElement("input");
        slider.type = "range"; slider.min = "50"; slider.max = "150";
        slider.value = project.fontSizes[role] || 100;
        slider.setAttribute("aria-label", labels[role] + "字号");
        const value = document.createElement("output");
        value.textContent = slider.value + "%";
        slider.addEventListener("input", () => {
          const percent = slider.valueAsNumber;
          if (percent === 100) delete project.fontSizes[role];
          else project.fontSizes[role] = percent;
          value.textContent = percent + "%";
          preview.style.font = select(project, role, '16px "Microsoft YaHei",sans-serif');
          onChange();
        });
        sizeLabel.append("字号", slider, value);
        field.append(name, sizeLabel, preview);
        fragment.append(field);
      }
      rows.replaceChildren(fragment);
    }
    input.addEventListener("change", async () => {
      const files = [...input.files];
      input.value = "";
      if (!files.length) return;
      const results = await Promise.allSettled(files.map(file => add(file, file.name)));
      refresh();
      onChange();
      const failure = results.find(result => result.status === "rejected");
      const count = results.filter(result => result.status === "fulfilled").length;
      onStatus(failure ? `已导入 ${count} 款字体。 ${failure.reason?.message || "有字体无法读取。"}` :
        `已导入 ${count} 款字体，可为各项文字选择。`, Boolean(failure));
    });
    document.getElementById("studio-font-panel").addEventListener("toggle", refresh);
    refresh();
    return { refresh };
  }
  const api = { normalize, normalizeSizes, rolesFor, usedIds, select, load, attach, pack, unpack, get: id => library.get(id) };
  root.SongcutStudioFonts = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
