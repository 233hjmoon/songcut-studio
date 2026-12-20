(function (root) {
  "use strict";
  const ART = Object.freeze({ x: 78, y: 130, size: 420 });
  const LYRICS = Object.freeze({ x: 574, textX: 602, width: 1294, textWidth: 1238, top: 116, bottom: 1000, focus: 302 });
  const DEFAULT_GRADIENT = Object.freeze(["#14283b", "#293d4c", "#594636"]);
  const WHITE = "#eff1f3";
  const clamp = (value, low, high, fallback) => {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(high, Math.max(low, number)) : fallback;
  };
  const rgb = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16));
  const hex = values => "#" + values.map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
  const mix = (left, right, fraction) => left.map((v, i) => v + (right[i] - v) * fraction);

  function normalizeSettings(project = {}) {
    const colors = project.hydrogenBackgroundColors;
    return {
      hydrogenAppearance: project.hydrogenAppearance === "light" ? "light" : "dark",
      hydrogenBackgroundColors: Array.isArray(colors) && colors.length === 3 && colors.every(c => /^#[0-9a-f]{6}$/i.test(c))
        ? colors.map(c => c.toLowerCase()) : [...DEFAULT_GRADIENT],
      hydrogenBrightness: clamp(project.hydrogenBrightness, .6, 1.4, 1),
      hydrogenGradientStrength: clamp(project.hydrogenGradientStrength, 0, 1, 1)
    };
  }

  function gradientColorsFromPixels(pixels) {
    const all = [], cool = [], warm = [];
    for (let i = 0; i + 3 < pixels.length; i += 4) {
      const color = Array.from(pixels.slice(i, i + 3));
      const light = color.reduce((a, b) => a + b, 0) / 3;
      if (pixels[i + 3] < 180 || light < 12 || light > 244) continue;
      all.push(color);
      if (color[2] > color[0] * 1.1 || color[1] > color[0] * 1.1) cool.push(color);
      if (color[0] > color[2] * 1.1 && color[0] > color[1] * .9) warm.push(color);
    }
    if (!all.length) return [...DEFAULT_GRADIENT];
    const average = list => [0, 1, 2].map(i => list.reduce((sum, c) => sum + c[i], 0) / list.length);
    const groups = [cool.length ? cool : all, all, warm.length ? warm : all];
    const bases = [[8, 20, 35], [31, 43, 53], [45, 35, 29]];
    return groups.map((group, i) => hex(mix(bases[i], average(group), [.40, .30, .40][i])));
  }

  function sampleSource(source) {
    const sample = document.createElement("canvas");
    sample.width = sample.height = 32;
    const context = sample.getContext("2d", { willReadFrequently: true });
    context.drawImage(source, 0, 0, 32, 32);
    return gradientColorsFromPixels(context.getImageData(0, 0, 32, 32).data);
  }

  function displayColors(project) {
    const settings = normalizeSettings(project);
    if (settings.hydrogenAppearance === "light") {
      return settings.hydrogenBackgroundColors.map(color => hex(
        mix([225,241,244], mix(rgb(color),[225,241,244],.87),settings.hydrogenGradientStrength)
          .map(v => v + (settings.hydrogenBrightness-1)*50)));
    }
    return settings.hydrogenBackgroundColors.map(color =>
      hex(mix([40, 46, 54], rgb(color), settings.hydrogenGradientStrength).map(v => v * settings.hydrogenBrightness)));
  }

  function drawBackground(ctx, project) {
    const colors = displayColors(project);
    const gradient = ctx.createLinearGradient(0, 0, 1920, 1080);
    colors.forEach((color, i) => gradient.addColorStop([0, .56, 1][i], color));
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1920, 1080);
    ctx.fillStyle = project.hydrogenAppearance === "light" ? "rgba(255,255,255,.20)" : "rgba(239,241,243,.035)";
    ctx.fillRect(48, 92, 486, 928);
  }

  function wrapText(value, measure, width, maxLines = 2) {
    const chars = Array.from(String(value || "").replace(/\r/g, ""));
    const rows = [];
    let line = "";
    for (let i = 0; i < chars.length; i++) {
      if (chars[i] !== "\n" && measure(line + chars[i]) <= width) {
        line += chars[i];
        continue;
      }
      if (rows.length === maxLines - 1) {
        while (line && measure(line + "…") > width) line = Array.from(line).slice(0, -1).join("");
        rows.push(line + "…");
        return rows;
      }
      rows.push(line);
      line = chars[i] === "\n" ? "" : chars[i];
    }
    rows.push(line);
    return rows;
  }

  function prepareLyrics(lines, parseTime, measure, measureTranslation = measure, sizes = {}) {
    const mainStep = Math.ceil(34 * (sizes.lyric || 100) / 100);
    const subStep = Math.ceil(24 * (sizes.translation || 100) / 100);
    let offset = 0;
    return lines.map((line, index) => {
      const main = wrapText(line.text || "（空白歌词）", measure, LYRICS.textWidth / 1.08, 2);
      const translation = line.translation ? wrapText(line.translation, measureTranslation, LYRICS.textWidth / 1.08, 1)[0] : "";
      const height = Math.max(88, 24 + Math.ceil((main.length * mainStep + (translation ? subStep : 0)) * 1.08));
      const row = { index, time: parseTime(line.time), main, translation, mainStep, height, offset };
      offset += height;
      return row;
    });
  }

  function layoutPrepared(prepared, seconds, scrolling = true) {
    let selected = -1, from = 0, target = 0, start = 0;
    const ease = p => 1 - Math.pow(1 - Math.max(0, Math.min(1, p)), 3);
    for (const row of prepared) {
      if (row.time > seconds) break;
      from += (target - from) * ease((row.time - start) / .3);
      target = row.offset;
      start = row.time;
      selected = row.index;
    }
    const anchor = scrolling ? from + (target - from) * ease((seconds - start) / .3) : target;
    const rows = prepared.map(row => {
      const top = LYRICS.focus + row.offset - anchor;
      const center = top + row.height / 2;
      const alpha = Math.max(0, Math.min(1, (center - LYRICS.top) / 55, (LYRICS.bottom - center) / 55));
      const active = row.index === selected;
      const nextTime = prepared[row.index + 1]?.time;
      let fill = active ? ease((seconds - row.time) / .3) : 0;
      if (!active && nextTime !== undefined && seconds >= nextTime) {
        fill = ease((nextTime - row.time) / .3) * (1 - ease((seconds - nextTime) / .3));
      }
      return { ...row, top, alpha, active, fill, blur: active ? 0 : 2,
        depth: fill, scale: 1 + .08 * fill, lift: 4 * fill };
    }).filter(row => row.top + row.height > LYRICS.top && row.top < LYRICS.bottom && row.alpha > 0);
    return { selected, anchor, rows };
  }

  function lyricLayout(lines, seconds, parseTime, scrolling, measure) {
    return layoutPrepared(prepareLyrics(lines, parseTime, measure), seconds, scrolling);
  }

  let hydrogenTextCache = null;
  function text(ctx, value, x, y, size, width, color = WHITE, bold = false, mono = false, blur = 0, choose = font => font) {
    ctx.font = choose((bold ? "700 " : "") + size + "px " + (mono ? "Consolas,monospace" : "'Microsoft YaHei',sans-serif"));
    ctx.fillStyle = color;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const fitted = width ? wrapText(value, s => ctx.measureText(s).width, width, 1)[0] : String(value);
    if (blur && root.SongcutFlowTextCache && typeof document !== "undefined") {
      if (!hydrogenTextCache) hydrogenTextCache = root.SongcutFlowTextCache.createFlowTextCache(() => document.createElement("canvas"));
      hydrogenTextCache.draw(ctx, fitted, x, y, blur);
    } else {
      ctx.fillText(fitted, x, y);
    }
  }

  function corner(ctx, x, y, dx, dy, length = 43) {
    ctx.beginPath(); ctx.moveTo(x + dx * length, y); ctx.lineTo(x, y); ctx.lineTo(x, y + dy * length); ctx.stroke();
  }

  let cachedKey = "", cachedRows = [];
  function draw(ctx, project, options) {
    const { lines, seconds, duration, playing, drawCover, parseTime } = options;
    const font = (role, css) => root.SongcutStudioFonts?.select(project, role, css) || css;
    const write = (role, value, x, y, size, width, color, bold, mono, blur) =>
      text(ctx, value, x, y, size, width, color, bold, mono, blur, css => font(role, css));
    const group = (id, draw) => root.SongcutLayout ? root.SongcutLayout.drawGroup(ctx,project,id,draw) : draw();
    const light = project.hydrogenAppearance === "light";
    const ink = light ? "#101c23" : WHITE, muted = light ? "#4b606a" : "#c4ced5";
    const idle = light ? "#304853" : WHITE, sub = light ? "#5a707a" : "#c4ced5";
    ctx.save();
    drawBackground(ctx, project);
    ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
    for (const [x, y] of [[48,92],[534,92],[48,1020],[534,1020]]) ctx.fillStyle = ink, ctx.fillRect(x - 8,y - 8,16,16);
    for (const [x, y] of [[574,92],[1868,92],[574,1020],[1868,1020]]) ctx.strokeRect(x - 8,y - 8,16,16);
    group("cover", () => {
    ctx.save();
    ctx.beginPath(); ctx.rect(ART.x,ART.y,ART.size,ART.size); ctx.clip();
    drawCover(ART.x, ART.y, ART.size);
    ctx.restore();
    ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
    corner(ctx, 64, 116, 1, 1); corner(ctx, 512, 116, -1, 1);
    corner(ctx, 64, 564, 1, -1); corner(ctx, 512, 564, -1, -1);
    });
    group("header", () => {
    write("artist", project.artist || "主播名称", 48, 26, 32, 310, ink, true);
    ctx.save();
    ctx.font = font("title", "700 16px 'Microsoft YaHei',sans-serif");
    const headerTitle = wrapText(String(project.title || "未命名歌曲").replace(/\s+/g," ").trim() || "未命名歌曲",
      s => ctx.measureText(s).width,316,1)[0];
    ctx.textBaseline = "alphabetic";
    const titleMetrics = ctx.measureText(headerTitle);
    const headerWidth = Math.max(100,Math.ceil(titleMetrics.width)+44);
    corner(ctx, 398, 30, 1, 1, 7); corner(ctx, 398, 58, 1, -1, 7);
    corner(ctx, 398+headerWidth, 30, -1, 1, 7); corner(ctx, 398+headerWidth, 58, -1, -1, 7);
    ctx.fillStyle = ink;
    ctx.fillText(headerTitle,398+headerWidth/2+(titleMetrics.actualBoundingBoxLeft-titleMetrics.actualBoundingBoxRight)/2,
      44+(titleMetrics.actualBoundingBoxAscent-titleMetrics.actualBoundingBoxDescent)/2);
    ctx.restore();
    });
    group("info", () => {
    const title = project.title || "未命名歌曲";
    let titleSize = 32;
    while (titleSize > 22) {
      ctx.font = font("title", "700 " + titleSize + "px 'Microsoft YaHei',sans-serif");
      if (ctx.measureText(title).width <= 402) break;
      titleSize--;
    }
    ctx.fillStyle = ink; ctx.fillRect(78, 588, 5, 35);
    write("title", title, 96, 588, titleSize, 402, ink, true);
    const artist = project.artist || "未填写主播";
    if (project.fonts?.artist || project.fonts?.album || project.fontSizes?.artist || project.fontSizes?.album) {
      write("artist", artist, 78, 642, 14, 420, muted);
      const x = 78 + ctx.measureText(artist + " / ").width;
      if (project.album && x < 490) write("album", "/ " + project.album, x - ctx.measureText("/ ").width, 642, 14, 498 - x, muted);
    } else {
      write("artist", [artist, project.album].filter(Boolean).join(" / "), 78, 642, 14, 420, muted);
    }
    });
    group("progress", () => {
    const clock = s => {
      const whole = Math.max(0, Math.floor(s)), hours = Math.floor(whole / 3600);
      return (hours ? String(hours).padStart(2,"0") + ":" : "") + String(Math.floor(whole / 60) % 60).padStart(2,"0") + ":" + String(whole % 60).padStart(2,"0");
    };
    write("time", clock(seconds), 78, 698, 18, 190, ink, true, true);
    ctx.font = font("time", "700 18px Consolas,monospace");
    const total = clock(duration);
    write("time", total, 498 - ctx.measureText(total).width, 698, 18, null, ink, true, true);
    ctx.strokeStyle = ink; ctx.lineWidth = 1;
    ctx.strokeRect(78.5,724.5,419,16);
    ctx.fillStyle = ink; ctx.fillRect(79,725,418 * Math.max(0,Math.min(1,seconds / Math.max(duration,.001))), 15);
    });
    group("controls", () => {
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(185,804); ctx.lineTo(150,825); ctx.lineTo(185,846); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(395,804); ctx.lineTo(430,825); ctx.lineTo(395,846); ctx.stroke();
    if (playing) { ctx.fillRect(278, 802, 2, 46); ctx.fillRect(307, 802, 2, 46); }
    else { ctx.beginPath(); ctx.moveTo(281,802); ctx.lineTo(281,848); ctx.lineTo(314,825); ctx.closePath(); ctx.stroke(); }
    });
    group("volume", () => {
    ctx.lineWidth = 1; ctx.strokeRect(78.5,908.5,419,16);
    ctx.fillRect(79,909,418,15);
    write("decoration", "VOLUME", 78, 930, 15, null, ink, false, true);
    write("decoration", "100", 464, 930, 15, null, ink, false, true);
    });
    group("lyrics", () => {
    // These marks are part of the video layout; the workbench controls remain outside the canvas.
    const key = JSON.stringify([project.fontSizes?.lyric, project.fontSizes?.translation, font("lyric", "28px sans-serif"), font("translation", "18px sans-serif"), lines.map(line => [line.time, line.text, line.translation])]);
    if (key !== cachedKey) {
      const mainMeasure = s => {
        ctx.font = font("lyric", "700 28px 'Microsoft YaHei',sans-serif");
        return ctx.measureText(s).width;
      };
      const translationMeasure = s => {
        ctx.font = font("translation", "18px 'Microsoft YaHei',sans-serif");
        return ctx.measureText(s).width;
      };
      cachedRows = prepareLyrics(lines, parseTime, mainMeasure, translationMeasure, project.fontSizes);
      cachedKey = key;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(LYRICS.x, LYRICS.top, LYRICS.width, LYRICS.bottom - LYRICS.top); ctx.clip();
    if (!lines.length) write("lyric", "导入歌词后，会在这里逐句显示", LYRICS.textX, LYRICS.focus + 12, 28, LYRICS.textWidth, muted);
    for (const row of layoutPrepared(cachedRows, seconds, project.lyricDisplay === "scroll").rows) {
      ctx.globalAlpha = row.alpha;
      const lyric=lines[row.index];
      if(row.active&&lyric.wordMs){
        const f=root.SongcutTiming.fraction(lyric,row.time,cachedRows[row.index+1]?.time??Infinity,seconds,s=>s.length);
        if(f!=null)row.fill=.018+.982*f;
      }
      const fillWidth = Math.round(LYRICS.width * row.fill);
      const faceTop = row.top - row.lift, faceHeight = row.height - 10;
      if (fillWidth > 0) {
        ctx.save();
        ctx.fillStyle = "#000";
        ctx.globalAlpha = row.alpha * .45 * row.depth;
        ctx.shadowColor = "rgba(0,0,0,.65)";
        ctx.shadowBlur = 18 * row.depth; ctx.shadowOffsetY = 10 * row.depth;
        ctx.fillRect(LYRICS.x,faceTop+5*row.depth,fillWidth,faceHeight);
        ctx.restore();
        ctx.fillStyle = "rgba(158,171,184," + row.depth + ")";
        ctx.fillRect(LYRICS.x,faceTop+faceHeight,fillWidth,3*row.depth);
        ctx.fillStyle = WHITE; ctx.fillRect(LYRICS.x,faceTop,fillWidth,faceHeight);
        ctx.fillStyle = "rgba(255,255,255," + row.depth + ")";
        ctx.fillRect(LYRICS.x,faceTop,fillWidth,1.5);
        ctx.fillStyle = "rgba(126,146,164," + .35*row.depth + ")";
        ctx.fillRect(LYRICS.x,faceTop+faceHeight-1,fillWidth,1);
      }
      const drawRowText = dark => {
        ctx.save();
        ctx.filter = "none";
        ctx.translate(LYRICS.textX,faceTop+10); ctx.scale(row.scale,row.scale);
        row.main.forEach((line, i) => write("lyric", line, 0, i * row.mainStep, 28, null, dark ? "#111820" : idle, true, false, row.blur));
        if (row.translation) write("translation", row.translation, 0, 2 + row.main.length * row.mainStep, 18, null, dark ? "#17202a" : sub, false, false, row.blur);
        ctx.restore();
      };
      drawRowText(row.fill === 1);
      if (fillWidth > 0 && row.fill < 1) {
        ctx.save();
        ctx.beginPath(); ctx.rect(LYRICS.x,faceTop,fillWidth,faceHeight); ctx.clip();
        drawRowText(true);
        ctx.restore();
      }
    }
    ctx.restore();
    });
    group("footer", () => {
    write("footer", project.footer || "CREATED LOCALLY", 78, 1041, 13, 650, muted, false, true);
    write("decoration", "1920 x 1080 / LYRIC VIDEO", 1564, 1041, 13, 300, muted, false, true);
    });
    ctx.restore();
  }

  const api = { ART, LYRICS, DEFAULT_GRADIENT, normalizeSettings, gradientColorsFromPixels, sampleSource,
    displayColors, wrapText, prepareLyrics, layoutPrepared, lyricLayout, draw };
  root.SongcutHydrogenTheme = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
