// Normal points only. Reuse the original buffers and material. The lineage layer
// can still swap this material out and back in without modifying any attributes.
export function stylePoints(view) {
  const material = view.getPointCloud().material;
  // Soft edges must not cut holes in points/lines rendered later.
  material.depthWrite = false;
  material.vertexShader = `
    attribute float size;
    attribute vec4 customColor;
    varying vec4 tint;
    varying float profile;
    varying float relief;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      tint = customColor / 255.0;
      if (size <= 0.0 || tint.a <= 0.0) {
        gl_PointSize = 1.0;
        gl_Position = vec4(2.0,2.0,2.0,1.0);
        return;
      }
      float px = size * 351.0 / max(length(mv.xyz), 0.01);
      float cap = min(42.0, 6.8 + 0.18 * size);
      gl_PointSize = px * inversesqrt(1.0 + (px/cap)*(px/cap));
      profile = smoothstep(1.5, 5.0, gl_PointSize);
      relief = smoothstep(10.0, 12.0, gl_PointSize);
      gl_Position = projectionMatrix * mv;
    }`;
  material.fragmentShader = `
    varying vec4 tint;
    varying float profile;
    varying float relief;
    void main() {
      vec2 delta = gl_PointCoord * 2.0 - 1.0;
      float r2 = dot(delta, delta);
      if (r2 > 1.0 || tint.a <= 0.0) discard;
      float body = 1.0 - smoothstep(0.19, 0.55, r2);
      float glow = (1.0 - r2) * (1.0 - r2);
      float alpha = tint.a * mix(0.72, 0.73 * body + 0.27 * glow, profile);
      if (alpha < 0.009) discard;
      vec2 light = delta + vec2(0.13, 0.16);
      float core = 1.0 - smoothstep(0.0, 0.26, dot(light, light));
      vec3 rgb = mix(tint.rgb, vec3(1.0), 0.34 * core * profile);
      // Only large point sprites need a hemisphere. The screen-space light
      // is stable when orbiting and shares the original category tint.
      if (relief > 0.0) {
        vec2 xy = delta * 1.36;
        float z = sqrt(max(0.0, 1.0 - dot(xy, xy)));
        vec3 normal = vec3(xy, z);
        float diffuse = max(0.0, dot(normal, vec3(-0.48, -0.54, 0.69)));
        float gloss = clamp(dot(normal, vec3(-0.293, -0.338, 0.894)), 0.0, 1.0);
        gloss *= gloss;
        gloss *= gloss;
        gloss *= gloss;
        gloss *= gloss;
        gloss *= gloss;
        float rim = (1.0-z)*(1.0-z);
        vec3 lit = tint.rgb * (0.65 + 0.39 * diffuse + 0.095 * rim);
        lit = mix(lit, vec3(1.0), min(0.80, 0.16 * diffuse + 0.61 * gloss));
        float shell = 1.0 - smoothstep(0.40, 0.61, r2);
        rgb = mix(rgb, lit, relief);
        alpha = mix(alpha, tint.a * (0.86 * shell + 0.14 * glow), relief);
      }
      gl_FragColor = vec4(rgb, alpha);
    }`;
  material.needsUpdate = true;
}

// In drawing-buffer pixels. Mirrors the size cap in the vertex shader.
export function pointDiameter(size, distance) {
  const px = size * 351 / Math.max(distance,.01);
  const cap = Math.min(42, 6.8 + .18 * size);
  return px / Math.sqrt(1 + (px/cap)*(px/cap));
}

// Two screen-space markers. Never recolor or enlarge the underlying model.
export function makeAims(renderer, THREE) {
  const parent = renderer.getContainer();
  const surface = renderer.renderer().domElement;
  const projection = new THREE.Matrix4();
  const v = new THREE.Vector4();
  const eye = new THREE.Vector3();
  const selected = ring('selected', '#ffca73');
  const hovered = ring('hover', '#80e9ff');
  const leader = document.createElement('div');
  leader.style.cssText = 'position:absolute;left:50%;bottom:calc(100% + 5px);height:15px;width:1px;' +
    'background:linear-gradient(to top,#ffcb7780,#ffcb77);';
  const tag = document.createElement('div');
  tag.style.cssText = 'position:absolute;bottom:100%;left:0;transform:translateX(-50%);' +
    'background:rgba(20,28,43,.96);color:#ffe1a4;border:1px solid #ffce807d;border-radius:7px;' +
    'font:600 13px/19px "Segoe UI",sans-serif;padding:3px 10px;max-width:250px;white-space:nowrap;' +
    'overflow:hidden;text-overflow:ellipsis;pointer-events:none;';
  selected.appendChild(leader);
  leader.appendChild(tag);
  function label(name) { tag.textContent = name || ''; }
  function ring(role, color) {
    const el = document.createElement('div');
    el.className = 'galaxy-aim';
    el.dataset.role = role;
    el.setAttribute('aria-hidden', 'true');
    el.style.cssText = 'display:none;position:absolute;top:0;left:0;pointer-events:none;' +
      'border-radius:50%;box-sizing:border-box;transform:translate(-50%,-50%);' +
      'color:'+color+';border:1.5px solid currentColor;' +
      'background:radial-gradient(circle,transparent 25%,'+color+'30 84%);' +
      'box-shadow:0 0 12px '+color+'6b,inset 0 0 6px '+color+'55;';
    if (role === 'selected') {
      const accent = document.createElement('div');
      accent.style.cssText = 'position:absolute;inset:-6px;border-radius:50%;' +
        'background:repeating-conic-gradient(from -16deg,currentColor 0 32deg,transparent 32deg 90deg);' +
        '-webkit-mask:radial-gradient(closest-side,transparent calc(100% - 2px),#fff calc(100% - 1.5px));';
      el.appendChild(accent);
    }
    parent.appendChild(el);
    if (role === 'selected') el.style.borderWidth = '2px';
    return el;
  }
  function hide(el) {
    if (el.style.display !== 'none') el.style.display = 'none';
  }
  function place(el, id, view, width, height) {
    if (id == null || !(view.sizes()[id] > 0) || !(view.colors()[4*id+3] > 0)) return hide(el);
    const p = view.coordinates(), j = id*3;
    v.set(p[j], p[j+1], p[j+2], 1).applyMatrix4(projection);
    if (!(v.w > 0) || Math.max(Math.abs(v.z),Math.abs(v.x),Math.abs(v.y)) > v.w) return hide(el);
    const x = Math.round((1 + v.x / v.w) * width / 2);
    const y = Math.round((1 - v.y / v.w) * height / 2);
    const raw = view.sizes()[id];
    const dx = p[j]-eye.x, dy = p[j+1]-eye.y, dz = p[j+2]-eye.z;
    const diameter = pointDiameter(raw, Math.sqrt(dx*dx + dy*dy + dz*dz)) * width / surface.width;
    const d = Math.round(Math.max(el === selected ? 23 : 17, diameter + (el === selected ? 11 : 7)));
    if (el === selected) {
      const hideLabel = !tag.textContent || y < d/2+52 || x<145 || width-x<145;
      if (leader.hidden !== hideLabel) leader.hidden = hideLabel;
    }
    if (el.dataset.id !== String(id)) el.dataset.id = id;
    if (el.style.display === 'none') el.style.display = 'block';
    if (el.style.left !== x+'px') el.style.left = x+'px';
    if (el.style.top !== y+'px') el.style.top = y+'px';
    if (el.style.width !== d+'px') el.style.width = el.style.height = d+'px';
  }
  function update(current, hover, suppress) {
    if (suppress || (current == null && hover == null)) { hide(selected); hide(hovered); return; }
    const cam = renderer.camera(), view = renderer.getParticleView();
    projection.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
    eye.setFromMatrixPosition(cam.matrixWorld);
    const width = surface.clientWidth, height = surface.clientHeight;
    place(selected,current,view,width,height);
    place(hovered,hover === current ? undefined : hover,view,width,height);
    // Clear the space for a nearby hover card. Keep the selection ring in view.
    if (selected.style.display !== 'none') {
      const dx = parseInt(hovered.style.left,10) - parseInt(selected.style.left,10);
      const dy = parseInt(hovered.style.top,10) - parseInt(selected.style.top,10);
      const occluded = hover === current || (hovered.style.display !== 'none' && Math.abs(dx)<400 && Math.abs(dy)<120);
      const visibility = occluded ? 'hidden' : 'visible';
      if (leader.style.visibility !== visibility) leader.style.visibility = visibility;
    }
  }
  function dispose() {
    selected.remove();
    hovered.remove();
  }
  return {update,dispose,label};
}
