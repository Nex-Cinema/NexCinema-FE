import { CAMERA_CONSTRAINTS } from '../../../utils/seatMap3DHelper.js';

export function bindGestures(stage, { orbit, zoom, hover, tap, peek, reset }) {
  const pointers = new Map();
  let down = null;
  let blocked = false;
  let pinch = 0;
  let longPress;
  const clearPress = () => clearTimeout(longPress);
  const position = event => {
    const rect = stage.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };
  const separation = () => {
    const [a, b] = [...pointers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  const start = event => {
    if (event.button !== 0) return;
    const point = position(event);
    clearPress();
    pointers.set(event.pointerId, point);
    stage.setPointerCapture(event.pointerId);
    if (pointers.size === 1) {
      blocked = false;
      down = point;
      if (event.pointerType !== 'mouse') {
        longPress = setTimeout(() => {
          if (peek(point)) blocked = true;
        }, 460);
      }
    } else {
      blocked = true;
      pinch = separation();
    }
  };
  const move = event => {
    const point = position(event);
    const last = pointers.get(event.pointerId);
    if (!last) {
      if (!pointers.size && event.pointerType === 'mouse') hover(point);
      return;
    }
    pointers.set(event.pointerId, point);
    if (pointers.size >= 2) {
      const next = separation();
      if (pinch > 0) zoom(next / pinch);
      pinch = next;
      return;
    }
    if (!blocked && Math.hypot(point.x - down.x, point.y - down.y) <= CAMERA_CONSTRAINTS.dragThresholdPx) return;
    clearPress();
    blocked = true;
    stage.dataset.dragging = 'true';
    hover(null);
    orbit(point.x - last.x, point.y - last.y);
  };
  const finish = event => {
    if (!pointers.delete(event.pointerId)) return;
    clearPress();
    if (!pointers.size) {
      delete stage.dataset.dragging;
      const point = position(event);
      if (
        !blocked &&
        event.type === 'pointerup' &&
        Math.hypot(point.x - down.x, point.y - down.y) <= CAMERA_CONSTRAINTS.dragThresholdPx
      ) {
        tap(point);
      }
    }
  };
  const scroll = event => {
    // Keep the booking page scrollable until the user deliberately focuses the viewer.
    if (!(
      event.ctrlKey ||
      stage.closest(':fullscreen, .auditorium--expanded') ||
      stage.contains(document.activeElement)
    ))
      return;
    event.preventDefault();
    zoom(Math.exp(Math.max(-0.35, Math.min(0.35, -event.deltaY * 0.0014))));
  };
  const events = {
    pointerdown: start,
    pointermove: move,
    pointerup: finish,
    pointercancel: finish,
    lostpointercapture: finish,
    pointerleave: () => hover(null),
    wheel: scroll,
    dblclick: reset,
  };
  for (const [name, fn] of Object.entries(events)) stage.addEventListener(name, fn, { passive: false });
  return () => {
    clearPress();
    for (const [name, fn] of Object.entries(events)) stage.removeEventListener(name, fn);
  };
}
