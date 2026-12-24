// Only active while inspecting a highlighted chain. The regular fly controls
// keep handling keys. Pointer gestures should never trigger a delayed 3D pick.
export default function chainControls(renderer, THREE, layer, firstId, inspect) {
  const container = renderer.getContainer();
  const camera = renderer.camera();
  const pivot = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const angles = new THREE.Euler();
  let gesture;

  function focus(id) {
    const p = renderer.getParticleView().coordinates();
    pivot.set(p[id * 3], p[id * 3 + 1], p[id * 3 + 2]);
    container.focus();
  }

  function down(e) {
    if (!e.isPrimary || e.button !== 0 || gesture) return;
    // Suppress the legacy mousedown handler, which queues a click before
    // the user has finished dragging.
    e.preventDefault();
    container.focus();
    container.setPointerCapture(e.pointerId);
    gesture = {id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false};
  }

  function move(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    if (!gesture.dragging && dx * dx + dy * dy < 25) return;
    gesture.dragging = true;
    gesture.x = e.clientX;
    gesture.y = e.clientY;
    // Rotate eye and orientation together about the selected model. This
    // keeps the pivot at the same pixel, including after a roll or pan.
    angles.set(-dy * 0.004, -dx * 0.004, 0, 'YXZ');
    rotation.setFromEuler(angles);
    offset.subVectors(camera.position, pivot);
    offset.applyQuaternion(camera.quaternion.clone().inverse());
    camera.quaternion.multiply(rotation).normalize();
    camera.position.copy(offset.applyQuaternion(camera.quaternion)).add(pivot);
  }

  function up(e) {
    if (!gesture || e.pointerId !== gesture.id) return;
    const click = !gesture.dragging && Math.hypot(e.clientX - gesture.x, e.clientY - gesture.y) < 5;
    cancel();
    if (!click) return;
    const rect = container.getBoundingClientRect();
    const id = layer.pick(e.clientX - rect.left, e.clientY - rect.top);
    if (id !== undefined) inspect(id);
  }

  function cancel() {
    if (gesture && container.hasPointerCapture(gesture.id)) container.releasePointerCapture(gesture.id);
    gesture = null;
  }

  function wheel(e) {
    if (e.ctrlKey || e.metaKey || !e.deltaY) return;
    e.preventDefault();
    container.focus();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? container.clientHeight : 1;
    const factor = Math.exp(Math.max(-0.4, Math.min(0.4, e.deltaY * unit * 0.0016)));
    offset.subVectors(camera.position, pivot);
    const distance = offset.length();
    if (!distance) return;
    const next = Math.max(5, Math.min(camera.far * 0.92, distance * factor));
    camera.position.copy(offset.multiplyScalar(next / distance)).add(pivot);
  }

  function destroy() {
    cancel();
    container.classList.remove('chain-active');
    container.removeEventListener('pointerdown', down);
    container.removeEventListener('pointermove', move);
    container.removeEventListener('pointerup', up);
    container.removeEventListener('pointercancel', cancel);
    container.removeEventListener('lostpointercapture', cancel);
    container.removeEventListener('wheel', wheel);
    window.removeEventListener('blur', cancel);
  }

  focus(firstId);
  container.classList.add('chain-active');
  container.addEventListener('pointerdown', down);
  container.addEventListener('pointermove', move);
  container.addEventListener('pointerup', up);
  container.addEventListener('pointercancel', cancel);
  container.addEventListener('lostpointercapture', cancel);
  container.addEventListener('wheel', wheel, {passive: false});
  window.addEventListener('blur', cancel);
  return {focus, destroy};
}
