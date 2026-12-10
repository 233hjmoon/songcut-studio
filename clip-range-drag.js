(function (root) {
  "use strict";

  function timeAt(clientX, { left, width }, duration) {
    if (!(width > 0) || !(duration > 0)) return 0;
    return Math.max(0, Math.min(1, (clientX - left) / width)) * duration;
  }

  function sortRange(first, last) {
    return first <= last ? [first, last] : [last, first];
  }

  function isDrag(firstX, lastX) {
    return Math.abs(lastX - firstX) >= 4;
  }

  function bind(surface, { getDuration, getOrigin = () => 0, isReady, onBegin, onSeek, onDraft, onSelect }) {
    const input = surface.querySelector('input[type="range"]');
    const page = surface.ownerDocument;
    let gesture;

    function finish() {
      if (!gesture) return;
      const { pointerId } = gesture;
      gesture = null;
      if (surface.hasPointerCapture(pointerId)) surface.releasePointerCapture(pointerId);
      onDraft(null);
    }

    surface.addEventListener("pointerdown", event => {
      if (event.button !== 0 || !event.isPrimary || gesture || !isReady()) return;
      const bounds = surface.getBoundingClientRect();
      const duration = getDuration();
      if (!bounds.width || !duration) return;
      event.preventDefault();
      input?.focus({ preventScroll: true });
      gesture = {
        pointerId: event.pointerId, firstX: event.clientX, moved: false, bounds, duration,
        origin: getOrigin(), start: getOrigin()+timeAt(event.clientX, bounds, duration),
      };
      surface.setPointerCapture(event.pointerId);
      onBegin();
    }, true);

    page.addEventListener("pointermove", event => {
      if (gesture?.pointerId !== event.pointerId) return;
      if (!event.buttons && event.pointerType === "mouse") {
        finish();
        return;
      }
      gesture.moved ||= isDrag(gesture.firstX, event.clientX);
      if (!gesture.moved) return;
      onDraft(sortRange(gesture.start, gesture.origin+timeAt(event.clientX, gesture.bounds, gesture.duration)));
    }, true);

    page.addEventListener("pointerup", event => {
      if (gesture?.pointerId !== event.pointerId) return;
      const { start, firstX, moved, bounds, duration } = gesture;
      const end = gesture.origin+timeAt(event.clientX, bounds, duration);
      finish();
      if (!isReady()) return;
      if (moved || isDrag(firstX, event.clientX)) onSelect(sortRange(start, end));
      else onSeek(end);
    }, true);

    const cancel = event => { if (gesture?.pointerId === event.pointerId) finish(); };
    page.addEventListener("pointercancel", cancel, true);
    page.defaultView?.addEventListener("blur", finish);
    surface.addEventListener("keydown", event => {
      if (event.key !== "Escape" || !gesture) return;
      event.preventDefault();
      finish();
    });
  }

  const api = { timeAt, sortRange, isDrag, bind };
  root.SongcutClipRangeDrag = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
