(() => {
  'use strict';

  function secondsFromStamp(stamp) {
    const match = stamp.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.:](\d{1,3}))?$/);
    if (!match) return null;
    const hours = Number(match[1] || 0);
    const minutes = Number(match[2]);
    const seconds = Number(match[3]);
    if (seconds >= 60 || (match[1] && minutes >= 60)) return null;
    const fraction = match[4] ? Number('0.' + match[4]) : 0;
    return hours * 3600 + minutes * 60 + seconds + fraction;
  }

  function formatStamp(seconds, precision = 2) {
    const unit = 10 ** precision;
    const count = Math.round(seconds * unit);
    const hours = Math.floor(count / (3600 * unit));
    const minutes = Math.floor((count % (3600 * unit)) / (60 * unit));
    const wholeSeconds = Math.floor((count % (60 * unit)) / unit);
    const fraction = count % unit;
    const parts = [minutes, wholeSeconds].map(n => String(n).padStart(2, '0'));
    if (hours) parts.unshift(String(hours).padStart(2, '0'));
    return parts.join(':') + '.' + String(fraction).padStart(precision, '0');
  }

  function unwrap(text) {
    const value = text.trim();
    if ((value.startsWith('（') && value.endsWith('）')) ||
        (value.startsWith('(') && value.endsWith(')'))) {
      return value.slice(1, -1).trim();
    }
    return value;
  }

  function parseLyricText(raw, options = {}) {
    const allowUntimed = options.allowUntimed !== false;
    let nextUntimed = Math.max(0, Number(options.startAt) || 0);
    const result = [];
    const stampPattern = /^\[((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.:]\d{1,3})?)\]/;

    for (const rawRow of String(raw || '').split(/\r?\n/)) {
      let row = rawRow.trim();
      if (!row) continue;
      // Common lyric sites use [mm:ss:cc] for hundredths of a second.
      row = row.replace(/\[(\d{1,2}):(\d{2}):(\d{2})\]/g, '[$1:$2.$3]');
      const times = [];
      let hadStamp = false;
      let match;
      while ((match = row.match(stampPattern))) {
        hadStamp = true;
        const seconds = secondsFromStamp(match[1]);
        if (seconds !== null) {
          const fractionLength = match[1].match(/[.:](\d{1,3})$/)?.[1].length || 0;
          times.push({ seconds, precision: fractionLength === 3 ? 3 : 2 });
        }
        row = row.slice(match[0].length).trimStart();
      }
      if (!times.length) {
        if (hadStamp || !allowUntimed || row.startsWith('[')) continue;
        times.push({ seconds: nextUntimed, precision: 2 });
        nextUntimed += 5;
      }
      const separator = row.indexOf('|');
      const text = unwrap(separator < 0 ? row : row.slice(0, separator));
      const translation = separator < 0 ? '' : unwrap(row.slice(separator + 1));
      if (!text) continue;
      for (const { seconds, precision } of times) {
        result.push({ time: formatStamp(seconds, precision), text, translation, seconds });
      }
    }
    result.sort((a, b) => a.seconds - b.seconds);
    return result.map(({ time, text, translation }) => ({ time, text, translation }));
  }

  function decodeLyricBytes(input) {
    const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      return new TextDecoder('utf-16le').decode(bytes).replace(/^\uFEFF/, '');
    }
    if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      return new TextDecoder('utf-16be').decode(bytes).replace(/^\uFEFF/, '');
    }
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/^\uFEFF/, '');
    } catch (_) {
      return new TextDecoder('gb18030').decode(bytes);
    }
  }

  // Match explicit timestamps exactly; never shift later lines after a missing translation.
  function matchTranslations(lyrics, raw) {
    const lines = String(raw || '').replace(/\r\n?/g, '\n').split('\n');
    const timed = lines.some(line => /^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]/.test(line));
    const updates = [], used = new Set();
    let skipped = 0, unmatched = 0;
    function assign(index, text) {
      if (!text) return;
      if (index < 0 || index >= lyrics.length) { unmatched++; return; }
      used.add(index);
      if (String(lyrics[index].translation || '').trim()) { skipped++; return; }
      updates.push({index, text});
    }
    if (!timed) {
      const plain = lines.filter(line => !/^\s*\[(?:by|ar|ti|al|offset):/i.test(line));
      while (plain.length && !plain[plain.length-1].trim()) plain.pop();
      plain.forEach((line, index) => assign(index, unwrap(line)));
    } else {
      for (const line of lines) {
        if (!line.trim() || /^\s*\[(?:by|ar|ti|al|offset):/i.test(line)) continue;
        const normalized = line.replace(/\[(\d{1,2}):(\d{2}):(\d{2})\]/g, '[$1:$2.$3]');
        const parsed = parseLyricText(normalized, {allowUntimed:false});
        for (const entry of parsed) {
          const target = Math.round(secondsFromStamp(entry.time) * 1000);
          const index = lyrics.findIndex((lyric, i) => !used.has(i) && secondsFromStamp(String(lyric.time || '')) !== null && Math.round(secondsFromStamp(String(lyric.time)) * 1000) === target);
          assign(index, entry.text);
        }
      }
    }
    return {updates, skipped, unmatched, mode: timed ? 'time' : 'order'};
  }

  // Web copies may contain literal HTML spaces and Markdown hard breaks.
  // Keep this separate from time parsing, file import and saved projects.
  function cleanLyricPaste(text) {
    const spaced = text.replace(/\\?&(?:amp;)?(?:nbsp|#0*160|#x0*a0);|\u00a0/gi, ' ');
    const formatted = spaced !== text || /[\r\n]|^\s*\[\d+:\d{2}/.test(text);
    return formatted ? spaced.replace(/\\(?=[ \t]*(?:\r?\n|\r|$))/g, '') : spaced;
  }

  const api = { parseLyricText, decodeLyricBytes, matchTranslations, cleanLyricPaste };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (typeof window !== 'undefined') window.SongcutLyrics = api;
})();
