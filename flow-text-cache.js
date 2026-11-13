(function (root) {
  'use strict';
  function createFlowTextCache(createCanvas, limit = 64) {
    const entries = new Map();
    return {
      draw(ctx, text, x, y, blur) {
        const roundedBlur = Math.round(Math.max(0, Math.min(5, blur)) * 2) / 2;
        const key = JSON.stringify([text, ctx.font, ctx.fillStyle, ctx.textBaseline || 'alphabetic', roundedBlur]);
        let layer = entries.get(key);
        if (layer) {
          entries.delete(key);
          entries.set(key, layer);
        } else {
          layer = createCanvas();
          layer.width = 1300;
          layer.height = 110;
          const target = layer.getContext('2d');
          target.font = ctx.font;
          target.fillStyle = ctx.fillStyle;
          target.textBaseline = ctx.textBaseline || 'alphabetic';
          target.filter = roundedBlur ? `blur(${roundedBlur}px)` : 'none';
          target.fillText(text, 24, 68);
          entries.set(key, layer);
          while (entries.size > limit) entries.delete(entries.keys().next().value);
        }
        ctx.drawImage(layer, x - 24, y - 68);
      },
      size() { return entries.size; }
    };
  }
  const api = { createFlowTextCache };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.SongcutFlowTextCache = api;
})(typeof window !== 'undefined' ? window : null);
