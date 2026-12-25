import {pointDiameter} from './nodeAppearance.js';

// A single octree for hover and click. A narrow frustum catches nearby points even if the
// exact cursor ray goes through an adjacent leaf. No scan of the whole cloud.
export default function pointPicker(renderer, THREE) {
  const canvas = renderer.renderer().domElement;
  const projection = new THREE.Matrix4(), v = new THREE.Vector4();
  const eye = new THREE.Vector3(), candidates = [];
  let root;
  // 42 is the shader's diameter cap. Keep the same minimum click tolerance.
  const maxRadius = 42 * .37;
  function visible(index) {
    const view = renderer.getParticleView(), id = index / 3;
    return view && view.sizes()[id] > 0 && view.colors()[4*id+3] > 0;
  }
  function pick(e) {
    if (!root) return;
    const bounds = canvas.getBoundingClientRect();
    const x = e.x - bounds.left, y = e.y - bounds.top;
    const w = bounds.width, h = bounds.height;
    if (!(x>=0 && y>=0 && x<w && y<h)) return;
    const cam = renderer.camera(), view = renderer.getParticleView();
    const points = view.coordinates(), sizes = view.sizes(), colors = view.colors();
    projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    eye.setFromMatrixPosition(cam.matrixWorld);
    const m = projection.elements, scale = w / canvas.width;
    const radius = Math.max(7, maxRadius*scale);
    function plane(axis, bound, sign) {
      const a = sign*(m[axis] - bound*m[3]), b = sign*(m[axis+4] - bound*m[7]);
      const c = sign*(m[axis+8] - bound*m[11]), d = sign*(m[axis+12] - bound*m[15]);
      const maxExtent = Math.abs(a)+Math.abs(b)+Math.abs(c);
      return box => a*box.x + b*box.y + c*box.z + d >= -box.half*maxExtent;
    }
    const left = plane(0, 2*(x-radius)/w - 1, 1), right = plane(0, 2*(x+radius)/w - 1, -1);
    const bottom = plane(1, 1 - 2*(y+radius)/h, 1), top = plane(1, 1 - 2*(y-radius)/h, -1);
    candidates.length = 0;
    root.query(candidates,points,box=>left(box) && right(box) && bottom(box) && top(box));
    let best, score = Infinity, depth = Infinity;
    for (let k=0;k<candidates.length;++k) {
      const i = candidates[k], id = i/3;
      if (!(sizes[id]>0 && colors[4*id+3]>0)) continue;
      v.set(points[i],points[i+1],points[i+2],1).applyMatrix4(projection);
      if (v.w<=0 || Math.max(Math.abs(v.x),Math.abs(v.y),Math.abs(v.z))>v.w) continue;
      const dx = (1+v.x/v.w)*w/2 - x, dy = (1-v.y/v.w)*h/2 - y;
      const dist2 = dx*dx + dy*dy;
      if (dist2 > radius*radius || dist2 > score) continue;
      const a = points[i]-eye.x, b = points[i+1]-eye.y, c = points[i+2]-eye.z;
      const r = pointDiameter(sizes[id], Math.sqrt(a*a+b*b+c*c)) * scale * .37;
      if (dist2 > Math.max(6.75*6.75, r*r)) continue;
      // Prefer the visible disc. Between two discs choose the closest center.
      const s = dist2 + (dist2 <= r*r ? 0 : 512);
      if (s < score || (s === score && v.w < depth)) {
        score = s;
        depth = v.w;
        best = i;
      }
    }
    return best;
  }
  function ready(tree) { root = tree.getRoot(); }
  return {ready, pick, visible};
}
