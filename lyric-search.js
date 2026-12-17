(() => {
  "use strict";
  const parser = typeof window === "undefined" ? require("./lyric-parser.js") : window.SongcutLyrics;
  const sources = {netease: "网易云音乐", lrclib: "LRCLIB", qq: "QQ 音乐", soda: "汽水音乐"};

  function prepare(data) {
    const clean = s => parser.cleanLyricPaste(String(s || "").replace(/\r\n?/g, "\n").replace(/^\uFEFF/, ""));
    const original = clean(data.original);
    const timed = /^\s*\[\d+:\d+/m.test(original);
    if ((original.match(/\[\d+:/g) || []).length > 1000 || original.split("\n").some(x => x.length > 8000)) {
      throw new Error("歌词文件过长，请先用本地文件分段导入。");
    }
    const rows = parser.parseLyricText(original, {allowUntimed: !timed});
    if (!rows.length) throw new Error("没有可导入的歌词，请选择其他版本。");
    if (rows.length > 1000) throw new Error("超过项目的 1000 句上限，请用本地文件分段导入。");
    let missed = 0;
    if (data.translation && timed) {
      const translated = clean(data.translation);
      if (/^\s*\[\d+:\d+/m.test(translated) && (translated.match(/\[\d+:/g) || []).length <= 1000) {
        const targets = new Map();
        for (const row of rows) {
          const key = milliseconds(row.time);
          if (!targets.has(key)) targets.set(key, []);
          targets.get(key).push(row);
        }
        for (const tr of parser.parseLyricText(translated, {allowUntimed:false})) {
          const row = targets.get(milliseconds(tr.time))?.shift();
          if (!row) missed++;
          else if (!row.translation) row.translation = tr.text;
        }
      } else {
        missed = translated.trim() ? 1 : 0;
      }
    }
    return {rows, timed, missed, translations: rows.filter(row => row.translation).length};
  }

  function milliseconds(stamp) {
    const m = String(stamp).match(/^(?:(\d+):)?(\d+):(\d{2})(?:[.:](\d{1,3}))?$/);
    if (!m || Number(m[3]) >= 60) return null;
    return ((Number(m[1] || 0) * 60 + Number(m[2])) * 60 + Number(m[3])) * 1000 +
      Number((m[4] || "").padEnd(3, "0"));
  }

  function fillPlan(lines, entry) {
    if (!entry.timed) return [];
    // A duplicate timestamp is ambiguous for a patch to an existing project.
    const duplicate = new Set([null]);
    for (const group of [lines, entry.rows]) {
      const seen = new Set();
      for (const row of group) {
        const stamp = milliseconds(row.time);
        if (seen.has(stamp)) duplicate.add(stamp);
        seen.add(stamp);
      }
    }
    const byTime = new Map(entry.rows.map(r => [milliseconds(r.time), r.translation]));
    return lines.flatMap((row,index) => {
      const key = milliseconds(row.time);
      const text = byTime.get(key);
      return !duplicate.has(key) && text && !String(row.translation || "").trim() ? [{index,text}] : [];
    });
  }

  function duration(value) {
    if (!value) return "";
    const n = Math.round(value);
    return [Math.floor(n / 60), n % 60].map(x => String(x).padStart(2, "0")).join(":");
  }

  function attach({project, apply}) {
    const get = name => document.getElementById("ls-" + name);
    const dialog = get("dialog"), query = get("query"), source = get("source");
    const results = get("results"), preview = get("preview"), action = get("action");
    const commit = get("import"), translated = get("translation");
    let controller, active, snapshot;
    const node = (tag, text, css) => {
      const item = document.createElement(tag);
      item.textContent = text;
      if (css) item.className = css;
      return item;
    };
    function notice(text, warn = false) {
      get("status").textContent = text;
      get("status").classList.toggle("ls-warn", warn);
    }
    function clearPreview(hint) {
      active = null;
      preview.replaceChildren(node("p", hint, "ls-hint"));
      get("count").textContent = "";
      action.hidden = get("bilingual").hidden = true;
      commit.disabled = true;
      commit.textContent = "导入歌词";
    }
    function reset() {
      controller?.abort();
      controller = null;
      results.replaceChildren(node("p", "输入歌名，或在歌名后加上原唱姓名。", "ls-hint"));
      get("total").textContent = "";
      clearPreview("选择歌曲版本，核对时间轴和译文。");
      notice("可先搜索歌词，再导入录播片段。");
    }
    function controls() {
      if (!active) return;
      const {rows, translations, timed, missed, fills} = active;
      const mode = action.value;
      const existing = project().lyrics.length;
      const over = mode === "append" && rows.length + existing > 1000;
      commit.disabled = !mode || over || (mode === "fill" && !fills.length);
      get("bilingual").hidden = !translations || mode === "fill";
      commit.textContent = mode === "fill" ? "补入 " + fills.length + " 句译文" :
        mode === "replace" ? "替换歌词" : "导入歌词";
      if (over) return notice("追加后会超过项目的 1000 句上限。", true);
      if (mode === "fill") {
        notice(fills.length ? "仅补入时间戳一致的空白译文，保留原文和时间轴。" :
          "没有可补入的译文。请核对时间戳，重复时间或已有译文会跳过。", !fills.length);
        return;
      }
      const info = [];
      if (!timed) info.push("纯文本将从 00:00 起每 5 秒暂排一句，请手动对轴。");
      if (missed) info.push("部分译文缺少对应时间，已跳过。");
      if (existing) info.push("时间线已有 " + existing + " 句。" + (!mode ? "请选择导入方式。" :
        mode === "append" ? "追加会保留原时间戳，可能与已有歌词重叠。" : "替换会移除已有歌词和翻译。"));
      notice(info.join(" ") || "导入后可整体对轴。歌名、主播名、封面及音视频将保持不变。", !timed || !!missed || mode === "replace");
    }
    function show(data) {
      active = prepare(data);
      const {rows, timed, translations} = active;
      active.fills = fillPlan(project().lyrics, active);
      action.hidden = !project().lyrics.length;
      action.querySelector('[value="fill"]').disabled = !translations || !timed;
      action.value = action.hidden ? "append" : "";
      translated.checked = true;
      get("count").textContent = rows.length + " 句" + (translations ? " · " + translations + " 句译文" : "") + (timed ? "" : " · 暂排");
      const entries = document.createDocumentFragment();
      for (const row of rows) {
        const line = node("div", "", "ls-line");
        const copy = node("div", row.text);
        if (row.translation) copy.append(node("small", row.translation));
        line.append(node("time", row.time), copy);
        entries.append(line);
      }
      preview.replaceChildren(entries);
      preview.scrollTop = 0;
      controls();
    }
    function list(songs) {
      results.replaceChildren();
      get("total").textContent = songs.length ? String(songs.length) : "";
      for (const song of songs) {
        const button = node("button", "", "ls-song");
        button.type = "button";
        button.setAttribute("aria-pressed", "false");
        button.append(node("strong", song.title), node("time", duration(song.duration)),
          node("small", [song.artist, song.album].filter(Boolean).join(" · ")),
          node("span", [sources[song.source], song.type].filter(Boolean).join(" · ")));
        button.onclick = () => {
          for (const b of results.children) b.setAttribute("aria-pressed", String(b === button));
          request("lookup", {source: song.source, id: song.id});
        };
        results.append(button);
      }
      results.scrollTop = 0;
    }
    async function request(path, body) {
      controller?.abort();
      const current = controller = new AbortController();
      const timer = setTimeout(() => current.abort(), 13000);
      const searching = path === "search";
      if (searching) {
        results.replaceChildren(node("p", "正在查询…", "ls-hint"));
        get("total").textContent = "";
      }
      clearPreview(searching ? "等待选择歌曲。" : "正在读取歌词…");
      notice(searching ? "正在查询歌曲版本…" : "正在获取原文和译文…");
      try {
        const response = await fetch("/api/lyrics/" + path, {
          method:"POST", headers:{"Content-Type":"application/json"}, signal:current.signal,
          body:JSON.stringify(body)
        });
        const data = await response.json();
        if (controller !== current || !dialog.open) return;
        if (response.status === 404) throw new Error("正在使用旧后台，请保存项目后关闭并重新启动制作台。");
        if (!response.ok) throw new Error(data.error || "查询失败，请重试。");
        if (data.songs) {
          list(data.songs);
          if (!data.songs.length) {
            results.append(node("p", "没有匹配的歌曲", "ls-hint"));
            notice("请精简关键词、切换来源或粘贴单曲完整链接。");
          } else notice("选择一首歌曲，查看歌词与时间戳。");
        } else {
          if (searching) {
            list([data.song]);
            results.firstElementChild.setAttribute("aria-pressed", "true");
          }
          show(data);
        }
      } catch (error) {
        if (controller !== current || !dialog.open) return;
        if (searching) results.replaceChildren(node("p", "未能查询歌曲", "ls-hint"));
        clearPreview("没有可预览的歌词。");
        notice(current.signal.aborted ? "网络超时，请换来源或导入本地歌词。" :
          error instanceof TypeError || error instanceof SyntaxError ? "无法连接制作台的歌词服务，请检查本地后台。" : error.message, true);
      } finally {
        clearTimeout(timer);
        if (controller === current) controller = null;
      }
    }
    get("open").onclick = () => {
      reset();
      snapshot = project();
      query.value = snapshot.title || "";
      dialog.showModal();
      query.select();
    };
    get("close").onclick = () => dialog.close();
    dialog.addEventListener("close", reset);
    query.addEventListener("input", reset);
    source.addEventListener("change", reset);
    get("form").onsubmit = e => {
      e.preventDefault();
      if (!query.value.trim()) return notice("请输入歌名、歌手或单曲链接。", true);
      request("search", {source:source.value, q:query.value.trim()});
    };
    action.onchange = controls;
    commit.onclick = () => {
      if (!active || !action.value || commit.disabled) return;
      if (project() !== snapshot) return notice("项目已变更，请关闭搜索面板后重新打开。", true);
      if (action.value === "replace" && !window.confirm("替换当前的 " + project().lyrics.length + " 句歌词和译文？")) return;
      try {
        const lines = active.rows.map(r => ({...r, translation:translated.checked ? r.translation : ""}));
        const updates = action.value === "fill" ? fillPlan(project().lyrics, active) : [];
        apply(action.value, lines, updates);
        dialog.close();
      } catch (err) { notice(err.message, true); }
    };
  }
  if (typeof module !== "undefined" && module.exports) module.exports = {prepare, fillPlan};
  if (typeof window !== "undefined") window.SongcutLyricSearch = {attach};
})();

