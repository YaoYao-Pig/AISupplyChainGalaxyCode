// Temporary styling for the 3D inheritance view. Never edit the data used by
// hit testing, task filters or timeline playback.
const MAX_LABELS = 5;
const PANEL_SELECTOR = [
  '.sidebar-container.open', '.node-details', '.search-form', '.search-results',
  '.left-sidebar-rail', '.left-sidebar-container.open .left-sidebar-panel',
  '.timeline-container', '.minimap-container', '.scene-toolbar'
].join(',');

function backgroundMaterial(THREE, attributes) {
  // Use the same attributes and perspective factor as unrender. The soft
  // ceiling preserves relative size at a distance without near-field discs.
  return new THREE.ShaderMaterial({
    // Three r71 only binds custom BufferGeometry attributes listed here.
    attributes,
    transparent: true,
    depthWrite: false,
    vertexShader: `
      attribute float size;
      attribute vec4 customColor;
      varying vec4 tint;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float px = size * 351.0 / max(length(mv.xyz), 0.01);
        gl_PointSize = min(px, 5.0 * px / (px + 4.0));
        tint = customColor / 255.0;
        if (size <= 0.0) tint.a = 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying vec4 tint;
      void main() {
        float r = 2.0 * length(gl_PointCoord - vec2(0.5));
        if (r >= 1.0 || tint.a <= 0.0) discard;
        float alpha = (1.0 - smoothstep(0.4, 1.0, r)) * tint.a * 0.47;
        gl_FragColor = vec4(tint.rgb * vec3(0.69, 0.81, 0.96), alpha);
      }`
  });
}

// The sidebar supplies a flattened traversal. Adjacent entries may be siblings.
function buildChain(items, raw) {
  const byId = new Map();
  const nodes = [];
  const edges = [];
  items.forEach(item => {
    const id = item.id;
    if (byId.has(id) || id < 0 || id * 3 + 2 >= raw.positions.length) return;
    const node = {
      id, name: raw.labels[id], license: item.license || 'N/A',
      current: nodes.length === 0, parentIds: new Set()
    };
    byId.set(id, node);
    nodes.push(node);
  });
  nodes.forEach(node => {
    const parents = raw.outLinks[node.id] || [];
    parents.forEach(id => {
      if (id === node.id || !byId.has(id) || node.parentIds.has(id)) return;
      node.parentIds.add(id);
      edges.push([node, byId.get(id)]);
    });
    node.color = node.current ? '#ffb844' : node.parentIds.size ? '#ffe882' : '#77ebbb';
  });
  return {nodes, edges};
}

export default function createChainHighlight(renderer, THREE) {
  const container = renderer.getContainer();
  const view = renderer.getParticleView();
  const projection = new THREE.Matrix4();
  const clip = new THREE.Vector4();
  const canvas = document.createElement('canvas');
  canvas.className = 'chain-highlight-overlay';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none';
  const ctx = canvas.getContext('2d');
  const material = backgroundMaterial(THREE, view.getPointCloud().material.attributes);
  let cloud, stock, chain, width, height, ratio, panels, checkAt;

  function select(id) {
    if (!chain || !chain.nodes.some(n => n.id === id)) return false;
    chain.nodes.forEach(n => { n.current = n.id === id; });
    panels = null;
    return true;
  }

  // Pick the actual displayed marks. A world-space hit test can miss small
  // points, or pick a background model underneath a label.
  function pick(x, y) {
    if (!chain) return;
    let nearest, best = Infinity;
    chain.nodes.forEach(node => {
      if (!node.shown) return;
      const box = node.box;
      if (box && x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3]) {
        nearest = node.id;
        best = 0;
      }
      const d = Math.hypot(x - node.x, y - node.y);
      if (d < best && d <= (node.current ? 32 : 20) * (width < 1580 ? 0.86 : 1)) {
        nearest = node.id;
        best = d;
      }
    });
    return nearest;
  }

  function show(items, raw) {
    clear();
    if (!ctx || !raw || !raw.positions || !raw.outLinks || !raw.labels) return;
    const next = buildChain(items, raw);
    if (!next.nodes.length) return;
    cloud = view.getPointCloud();
    stock = cloud.material;
    cloud.material = material;
    chain = next;
    container.appendChild(canvas);
    checkAt = 0;
  }

  function clear() {
    if (!chain) return;
    cloud.material = stock;
    container.removeChild(canvas);
    // Release the high-DPI backing store between selections.
    canvas.width = canvas.height = 0;
    chain = stock = cloud = panels = null;
    width = height = 0;
  }

  function update(time) {
    // unrender invokes onFrame after drawing. Use the matrices from that draw,
    // even if flight controls have already started moving the camera again.
    const camera = renderer.camera();
    const positions = view.coordinates();
    const sizes = view.sizes();
    const colors = view.colors();
    const surface = renderer.renderer().domElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let dirty = width !== surface.width || height !== surface.height || ratio !== dpr;
    if (dirty) {
      width = surface.width;
      height = surface.height;
      ratio = dpr;
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      checkAt = 0;
    }
    if (!panels || time >= checkAt) {
      const next = readPanels(container);
      dirty = dirty || !sameRects(panels, next);
      panels = next;
      checkAt = time + 250;
    }
    projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    chain.nodes.forEach(node => {
      const id = node.id, i = id * 3;
      clip.set(positions[i], positions[i + 1], positions[i + 2], 1).applyMatrix4(projection);
      const shown = sizes[id] > 0 && colors[id * 4 + 3] > 0 &&
        clip.w > 0 && Math.abs(clip.z) <= clip.w;
      if (shown !== node.shown) dirty = true;
      node.shown = shown;
      if (!shown) return;
      const x = Math.round((1 + clip.x / clip.w) * width / 2);
      const y = Math.round((1 - clip.y / clip.w) * height / 2);
      if (x !== node.x || y !== node.y) dirty = true;
      node.x = x;
      node.y = y;
    });
    if (dirty) draw(ctx, chain, width, height, panels);
  }

  function dispose() {
    clear();
    material.dispose();
  }

  return {show, update, clear, dispose, select, pick, active: () => !!chain};
}

function readPanels(container) {
  const result = [];
  const ui = container.parentNode.querySelectorAll(PANEL_SELECTOR);
  for (let i = 0; i < ui.length; ++i) {
    const rect = ui[i].getBoundingClientRect();
    if (rect.width && rect.height) result.push([rect.left, rect.top, rect.right, rect.bottom]);
  }
  return result;
}

function sameRects(a, b) {
  return a && a.length === b.length && a.every((box, i) => box.every((n, j) => n === b[i][j]));
}

function line(ctx, a, b, color, width) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function marker(ctx, node, scale) {
  const r = (node.current ? 22 : 16) * scale;
  ctx.save();
  ctx.translate(node.x, node.y);
  ctx.strokeStyle = node.color;
  if (node.current) {
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(0, 0, r + 7, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.fillStyle = '#071221';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.shadowColor = node.color;
  ctx.shadowBlur = 12;
  ctx.stroke();
  ctx.fillStyle = node.color;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function shorten(ctx, value, maxWidth) {
  const text = String(value);
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0, hi = text.length;
  const cut = n => text.slice(0, Math.ceil(n / 2)) + '…' + text.slice(text.length - Math.floor(n / 2));
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (ctx.measureText(cut(mid)).width <= maxWidth) lo = mid;
    else hi = mid;
  }
  return cut(lo);
}

function measureLabel(ctx, node, scale, width) {
  const limit = Math.min(460 * scale, width * 0.42);
  if (node.label && node.label.limit === limit && node.label.scale === scale) return node.label;
  const titleFont = '600 ' + Math.round(18 * scale) + 'px "Segoe UI", Arial, sans-serif';
  const font = Math.round(15 * scale) + 'px "Segoe UI", Arial, sans-serif';
  ctx.font = titleFont;
  const title = shorten(ctx, node.name, limit - 32);
  const titleWidth = ctx.measureText(title).width + 32;
  ctx.font = font;
  const license = shorten(ctx, node.license, limit - 92);
  const w = Math.ceil(Math.max(titleWidth, ctx.measureText(license).width + 92));
  node.label = {titleFont, font, title, license, w, h: Math.round(68 * scale), limit, scale};
  return node.label;
}

// Test the segment against the box on both axes and the line's normal.
function crosses(pair, x, y, w, h) {
  const a = pair[0], b = pair[1];
  if (!a.shown || !b.shown || Math.max(a.x, b.x) < x || Math.min(a.x, b.x) > x + w ||
      Math.max(a.y, b.y) < y || Math.min(a.y, b.y) > y + h) return false;
  const dx = b.x - a.x, dy = b.y - a.y;
  const side = dx * (2 * (y - a.y) + h) - dy * (2 * (x - a.x) + w);
  return Math.abs(side) <= Math.abs(dx) * h + Math.abs(dy) * w;
}

function placeLabel(ctx, node, width, height, scale, occupied, edges) {
  const label = measureLabel(ctx, node, scale, width);
  const w = label.w, h = label.h;
  const gap = Math.round(44 * scale);
  const offsets = [
    [gap, -h - gap], [gap, gap], [-w - gap, -h - gap], [-w - gap, gap],
    [-w / 2, -h - gap], [-w / 2, gap], [gap, -h / 2], [-w - gap, -h / 2]
  ];
  let best;
  for (let i = 0; i < offsets.length; i++) {
    const x = Math.round(node.x + offsets[i][0]);
    const y = Math.round(node.y + offsets[i][1]);
    if (x < 8 || x + w > width - 8 || y < 8 || y + h > height - 8) continue;
    if (occupied.some(b => x < b[2] + 6 && x + w > b[0] - 6 &&
        y < b[3] + 6 && y + h > b[1] - 6)) continue;
    const crossesLine = edges.some(pair => crosses(pair, x, y, w, h));
    if (!best || !crossesLine) best = {x, y};
    if (!crossesLine) break;
  }
  if (best) {
    const x = best.x, y = best.y;
    node.box = [x, y, x + w, y + h];
    occupied.push(node.box);
    const end = {
      x: Math.min(x + w - 10, Math.max(x + 10, node.x)),
      y: Math.min(y + h, Math.max(y, node.y))
    };
    line(ctx, node, end, node.color, 1);
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 8);
    else ctx.rect(x, y, w, h);
    ctx.fillStyle = 'rgba(9,19,31,0.96)';
    ctx.fill();
    ctx.strokeStyle = node.color;
    ctx.globalAlpha = 0.55;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = node.color;
    ctx.fillRect(x, y + 10, 3, h - 20);
    ctx.font = label.titleFont;
    ctx.fillStyle = '#f7faff';
    ctx.fillText(label.title, x + 16, y + Math.round(27 * scale));
    ctx.font = label.font;
    ctx.fillStyle = '#a4b6cf';
    ctx.fillText('License', x + 16, y + h - 15);
    ctx.fillStyle = '#e7effb';
    ctx.fillText(label.license, x + 76, y + h - 15);
    return true;
  }
  return false;
}

// Keep a single arrow on the visible part of each child -> parent segment.
// Screen-space occupancy avoids scanning every label and node for each edge.
function drawArrows(ctx, edges, width, height, scale, occupied) {
  const cell = 8;
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(height / cell);
  const blocked = new Uint8Array(cols * rows);
  const pad = Math.ceil(14 * scale);
  function reserve(left, top, right, bottom) {
    const x0 = Math.max(0, Math.floor((left - pad) / cell));
    const x1 = Math.min(cols, Math.ceil((right + pad) / cell));
    const y0 = Math.max(0, Math.floor((top - pad) / cell));
    const y1 = Math.min(rows, Math.ceil((bottom + pad) / cell));
    if (x1 <= x0) return;
    for (let y = y0; y < y1; y++) blocked.fill(1, y * cols + x0, y * cols + x1);
  }
  occupied.forEach(box => reserve(box[0], box[1], box[2], box[3]));
  const stops = [0.56, 0.42, 0.7, 0.3, 0.82, 0.18, 0.92, 0.08, 0.5];
  edges.forEach(pair => {
    const child = pair[0], parent = pair[1];
    if (!child.shown || !parent.shown) return;
    const dx = parent.x - child.x, dy = parent.y - child.y;
    const length = Math.hypot(dx, dy);
    if (length < 2 * pad) return;

    // Clip the allowable range of the segment parameter to the viewport.
    // A parent may be off-screen while its incoming line is still visible.
    let start = 0, end = 1;
    if (dx) {
      const a = (pad - child.x) / dx, b = (width - pad - child.x) / dx;
      start = Math.max(start, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    } else if (child.x < pad || child.x > width - pad) return;
    if (dy) {
      const a = (pad - child.y) / dy, b = (height - pad - child.y) / dy;
      start = Math.max(start, Math.min(a, b));
      end = Math.min(end, Math.max(a, b));
    } else if (child.y < pad || child.y > height - pad) return;
    if ((end - start) * length < 2 * pad) return;

    for (let i = 0; i < stops.length; i++) {
      const t = start + (end - start) * stops[i];
      const x = child.x + dx * t, y = child.y + dy * t;
      if (blocked[Math.floor(y / cell) * cols + Math.floor(x / cell)]) continue;
      reserve(x - pad, y - pad, x + pad, y + pad);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.atan2(dy, dx));
      ctx.scale(scale, scale);
      ctx.beginPath();
      ctx.moveTo(11, 0);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-5, 0);
      ctx.lineTo(-9, 8);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#08111f';
      ctx.stroke();
      ctx.fillStyle = '#d6f4ff';
      ctx.fill();
      ctx.restore();
      break;
    }
  });
}

function draw(ctx, chain, width, height, panels) {
  ctx.clearRect(0, 0, width, height);
  const scale = width < 1580 ? 0.86 : 1;
  chain.edges.forEach(pair => {
    const a = pair[0], b = pair[1];
    if (!a.shown || !b.shown) return;
    line(ctx, a, b, '#08111f', 6 * scale);
    line(ctx, a, b, '#a8e1ff', 2.7 * scale);
  });
  const visible = chain.nodes.filter(n => n.shown && n.x >= 0 && n.x < width &&
    n.y >= 0 && n.y < height);
  const occupied = panels.slice();
  chain.nodes.forEach(n => { n.box = null; });
  visible.forEach(n => {
    const r = n.current ? 30 : 18;
    occupied.push([n.x - r, n.y - r, n.x + r, n.y + r]);
  });
  let count = 0;
  // Limit placement attempts as well as text, even in a dense merge tree.
  for (let i = 0; i < Math.min(visible.length, 24) && count < MAX_LABELS; i++) {
    if (placeLabel(ctx, visible[i], width, height, scale, occupied, chain.edges)) count++;
  }
  drawArrows(ctx, chain.edges, width, height, scale, occupied);
  // Draw the selected model last so that its double ring remains visible.
  for (let i = visible.length - 1; i >= 0; i--) marker(ctx, visible[i], scale);
}
