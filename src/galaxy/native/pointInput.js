import createTree from 'yaot';
import pointPicker from './pointPicker.js';

// Own the pointer stream on the ordinary 3D canvas. The chain overlay handles
// its own events. A stationary pointer never starts another range query.
export default function pointInput(renderer, THREE, handlers) {
  const canvas = renderer.renderer().domElement;
  const picker = pointPicker(renderer, THREE);
  let loading = false, ready = false, disposed = false;
  let pending, press, timer, previous;

  function initialize() {
    if (loading || ready || disposed) return;
    loading = true;
    createTree().initAsync(renderer.getParticleView().coordinates(), tree => {
      if (disposed) return;
      loading = false;
      ready = true;
      picker.ready(tree);
      handlers.ready(tree);
    });
  }

  function move(e) {
    if (!e.isPrimary || e.pointerType === 'touch' || handlers.blocked()) return;
    if (press) {
      if (Math.hypot(e.clientX-press.x, e.clientY-press.y)>5) press.drag = true;
      return;
    }
    pending = {x:e.clientX, y:e.clientY};
    initialize();
  }
  function update() {
    if (!pending || !ready) return;
    const at = pending;
    pending = null;
    if (handlers.blocked() || renderer.input().isMoving() || !canvas.matches(':hover')) return;
    handlers.hover(picker.pick(at), at);
  }
  function leave() {
    pending = null;
    handlers.clear();
  }
  function down(e) {
    if (!e.isPrimary) { press = null; return; }
    if (e.button !== 0 || handlers.blocked()) return;
    initialize();
    pending = null;
    if (!ready) {
      // Keep a stationary pointer eligible for hover when indexing completes.
      if (e.pointerType !== 'touch') pending = {x:e.clientX, y:e.clientY};
      return;
    }
    // Freeze this exact target before any motion during double-click detection.
    press = {pointer:e.pointerId, x:e.clientX, y:e.clientY};
    press.index = picker.pick(press);
  }
  function up(e) {
    if (!press || e.pointerId !== press.pointer) return;
    const saved = press;
    press = null;
    if (saved.drag || handlers.blocked() ||
        Math.hypot(e.clientX-saved.x, e.clientY-saved.y)>5) return;
    const index = saved.index;
    function valid() {
      return !disposed && !handlers.blocked() && (index === undefined || picker.visible(index));
    }
    const same = timer && previous.index === index &&
      Math.hypot(previous.x-saved.x, previous.y-saved.y) <= 5;
    clearTimeout(timer);
    timer = previous = null;
    if (same) {
      if (valid()) handlers.doubleClick(index);
    } else if (e.pointerType === 'touch') {
      if (valid()) handlers.click(index);
    } else {
      previous = saved;
      timer = setTimeout(() => {
        timer = previous = null;
        if (valid()) handlers.click(index);
      }, 300);
    }
  }
  function cancel() {
    pending = press = previous = null;
    clearTimeout(timer);
    timer = null;
  }
  function dispose() {
    disposed = true;
    cancel();
    renderer.offFrame(update);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerdown', down);
    canvas.removeEventListener('pointerleave', leave);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', cancel);
    window.removeEventListener('blur', cancel);
  }

  // Unrender installs a ray test whenever particles() is called. Dispose its
  // listeners before the first pointer event, so it never builds a second tree.
  renderer.hitTest().destroy();
  renderer.onFrame(update);
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerdown', down);
  canvas.addEventListener('pointerleave', leave);
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', cancel);
  window.addEventListener('blur', cancel);
  return {dispose, cancel};
}
