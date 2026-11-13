(function (root) {
  'use strict';
  function chooseTone(brightness, previous) {
    if (!Number.isFinite(brightness)) return previous === 'dark' ? 'dark' : 'light';
    if (brightness >= 0.58) return 'dark';
    if (brightness <= 0.42) return 'light';
    return previous === 'dark' ? 'dark' : 'light';
  }
  function blendTone(value, target, seconds) {
    const dt = Math.max(0, Math.min(Number(seconds) || 0, 1));
    return value + (target - value) * (1 - Math.exp(-dt / 0.25));
  }
  const api = { chooseTone, blendTone };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongcutLyricContrast = api;
})(typeof window !== 'undefined' ? window : null);
