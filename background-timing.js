(function (root) {
  'use strict';
  function backgroundTime(songTime, duration) {
    if (!Number.isFinite(songTime) || !Number.isFinite(duration) || duration <= 0) return 0;
    return Math.max(0, songTime) % duration;
  }
  function planSync({playing, ready, seeking, paused, time, target, duration, now, lastSeek}) {
    const plan = {seek:null, play:false, pause:false};
    if (!playing && !paused) plan.pause = true;
    if (ready < 2 || seeking || !Number.isFinite(time) || !Number.isFinite(target)) return plan;
    let drift = Math.abs(time - target);
    if (Number.isFinite(duration) && duration > 0) drift = Math.min(drift, Math.abs(duration - drift));
    if (drift > (playing ? .45 : .04) && (!playing || now - lastSeek >= 1000)) plan.seek = target;
    if (playing && paused) plan.play = true;
    return plan;
  }
  const api = { backgroundTime, planSync };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongcutBackgroundTiming = api;
})(typeof window !== 'undefined' ? window : null);
