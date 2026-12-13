(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SongcutPendants = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
  const number = (value, fallback) => Number.isFinite(Number(value)) ? Number(value) : fallback;
  const themes = ['liubai', 'flow-player', 'vinyl-player', 'hydrogen-player', 'center-record', 'paper', 'rainy-night'];
  const validData = value => typeof value === 'string' && /^data:(?:image\/(?:png|jpeg|webp|gif)|video\/(?:mp4|webm|ogg|quicktime));base64,[a-z\d+/=]/i.test(value);

  function normalizeCollections(input) {
    const result = {};
    for (const theme of themes) {
      if (!Array.isArray(input?.[theme])) continue;
      result[theme] = input[theme].filter(item => item && validData(item.data)).map((item, i) => {
        const start = clamp(number(item.start, 0), 0, 3600);
        const end = item.end == null || item.end === '' ? null : number(item.end, -1);
        return {
          id: String(item.id || `${theme}-${i}`).slice(0, 120), name: String(item.name || '挂件').slice(0, 160), data: item.data,
          x: clamp(number(item.x, 960), -1920, 3840), y: clamp(number(item.y, 540), -1080, 2160),
          width: clamp(number(item.width, 300), 1, 3840), height: clamp(number(item.height, 300), 1, 2160),
          angle: number(item.angle, 0) % 360, layer: typeof item.layer === 'string' ? item.layer : 'top',
          start, end: end !== null && end > start ? Math.min(end, 3600) : null, muted: item.muted !== false,
          visible: item.visible !== false, squash: item.squash === true
        };
      });
    }
    return result;
  }
  function active(item, time) { return item.visible !== false && time >= item.start && (item.end == null || time < item.end); }
  function hasActiveMotion(project, time) {
    return (project.pendants?.[project.theme] || []).some(item => item.squash === true && active(item,time));
  }
  function mediaTime(time, duration) { return Math.round((((time % duration) + duration) % duration) * 1000000) / 1000000; }
  function motionPose(item, time) {
    if (item.squash !== true) return {scaleX:1,scaleY:1,offsetY:0};
    const value=Number(time), seconds=Number.isFinite(value)?Math.max(0,value):0;
    const amount=(1-Math.cos(4*Math.PI*seconds))/2;
    return {scaleX:1+.2*amount,scaleY:1-.4*amount,offsetY:item.height*.2*amount};
  }
  function contains(item, x, y, time=0) {
    const angle = -(item.angle || 0) * Math.PI / 180, dx=x-item.x, dy=y-item.y;
    const rx=dx*Math.cos(angle)-dy*Math.sin(angle), ry=dx*Math.sin(angle)+dy*Math.cos(angle);
    const pose=motionPose(item,time);
    return Math.abs(rx)<=item.width*pose.scaleX/2 && Math.abs(ry-pose.offsetY)<=item.height*pose.scaleY/2;
  }
  function topmost(items, groups, x, y, time) {
    const rank = item => item.layer==='top' ? groups.length : Math.max(0,groups.indexOf(item.layer));
    return items.map((item,index)=>({item,index})).filter(({item})=>active(item,time) && contains(item,x,y,time))
      .sort((a,b)=>rank(b.item)-rank(a.item) || b.index-a.index)[0]?.item || null;
  }
  function draftDecision(stored, legacyText) {
    let legacy=null;
    try { const v=JSON.parse(legacyText);if(v && typeof v==='object' && !Array.isArray(v))legacy=v; } catch(_) {}
    if(!stored)return {project:legacy,legacy,conflict:false};
    if(stored.format!=='songcut-pendant-draft-v1')return {project:stored,legacy,conflict:false};
    return {project:stored.project,legacy,conflict:!!legacy && stored.legacySnapshot !== legacyText};
  }
  return {normalizeCollections, active, hasActiveMotion, mediaTime, motionPose, contains, topmost, draftDecision, validData};
});
