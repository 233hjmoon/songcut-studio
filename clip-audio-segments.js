(function (root) {
  "use strict";
  // Half-open intervals in the original media; editing never modifies its samples.
  function slice(parts, from, to) {
    let cursor = 0;
    const result = [];
    for (const part of parts) {
      const length = part.end - part.start;
      const first = Math.max(0, from - cursor);
      const last = Math.min(length, to - cursor);
      if (first < last) result.push({...part, start: part.start + first, end: part.start + last});
      cursor += length;
      if (cursor >= to) break;
    }
    return result;
  }
  function splice(parts, from, to, replacement) {
    const result = [];
    for (const part of [...slice(parts, 0, from), ...replacement, ...slice(parts, to, Infinity)]) {
      const previous = result.at(-1);
      if (previous && previous.source === part.source && previous.end === part.start) previous.end = part.end;
      else result.push({...part});
    }
    return result;
  }
  const api = {slice, splice};
  if (typeof module !== "undefined") module.exports = api;
  else root.SongcutAudioSegments = api;
})(globalThis);
