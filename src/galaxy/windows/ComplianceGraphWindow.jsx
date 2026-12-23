import React from 'react';
import i18n from '../utils/i18n.js';
import layout from '../utils/lineageLayout.js';
import '../../styles/lineage.less';
const {visibleGraph, traceBranch, followPath} = require('../utils/lineageBranches.js');
const keyOf = e => e.source + ':' + e.target;

const t = (key, params) => i18n.t('lineage.' + key, params);
const codes = {FINETUNE: 'FT', MERGE: 'M', ADAPTER: 'A', QUANTIZED: 'Q', UNKNOWN: '?'};

function methodName(method, compact) {
  return method.split(' / ').map(key => {
    if (!Object.prototype.hasOwnProperty.call(codes, key)) return key;
    return compact ? codes[key] : t(key);
  }).join(' / ');
}

function role(item) {
  if (!item.level) return t('target');
  if (item.rules.length) return t('source');
  if (item.childCount > 1) return t('shared');
  return t(item.level === 1 ? 'direct' : 'upstream');
}

function describe(edge, hop = edge.hop) {
  const prefix = hop ? t('hop', {n: hop}) + ' · ' : '';
  return prefix + methodName(edge.item.method, false);
}

// Only this small readout changes on hover. Keep the graph and the 3D
// renderer out of the pointer-move/update loop.
class Readout extends React.Component {
  constructor(props) {
    super(props);
    this.state = {detail: null};
  }

  render() {
    const detail = this.props.pinned || this.state.detail || this.props.target;
    if (detail.start) {
      return <div className="lg-detail">
        <span className="lg-method">{describe(detail, this.props.hop || detail.hop)}</span>
        <div className="lg-pair">
          {this.row(t('child'), detail.start.item)}
          {this.row(t('parent'), detail.end.item)}
        </div>
      </div>;
    }
    const item = detail.item;
    return <div className="lg-detail">
      <span className="lg-method">{role(item)}</span>
      <div className="lg-pair">
        {this.row('', item)}
        <div className="lg-note">{item.rules.length ? item.rules.join(' · ') :
          this.props.empty ? t('isolated') : this.props.pinned ? t('selected') : t('pickHint')}</div>
      </div>
    </div>;
  }

  row(label, item) {
    return <div className="lg-row">
      {label && <span>{label}</span>}
      <strong title={item.model}>{item.model}</strong>
      <code title={item.license}>{item.license}</code>
    </div>;
  }
}

class Diagram extends React.Component {
  constructor(props) {
    super(props);
    this.state = {folded: new Set(), pin: null};
    this.prepare(props.graph, this.state.folded);
    this.view = { x: 0, y: 0, zoom: 1 };
    this.onWheel = this.onWheel.bind(this);
    this.onPointer = this.onPointer.bind(this);
    this.resize = this.resize.bind(this);
  }

  componentDidMount() {
    const port = this.port;
    port.addEventListener('wheel', this.onWheel, {passive: false});
    port.addEventListener('pointerdown', this.onPointer);
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(this.resize);
      this.observer.observe(port);
    } else window.addEventListener('resize', this.resize);
    this.initialView();
  }

  componentWillReceiveProps(next) {
    if (next.graph !== this.props.graph) {
      this.prepare(next.graph, new Set());
      this.setState({folded: new Set(), pin: null});
    }
  }

  componentDidUpdate(previous) {
    if (previous.graph !== this.props.graph) {
      this.readout.setState({detail: null});
      this.initialView();
    }
  }

  componentWillUnmount() {
    if (this.observer) this.observer.disconnect();
    else window.removeEventListener('resize', this.resize);
    this.port.removeEventListener('wheel', this.onWheel);
    this.port.removeEventListener('pointerdown', this.onPointer);
    this.endDrag();
  }

  resize() {
    if (!this.port) return;
    if (this.mode !== 'free') this.reset(this.mode === 'fit');
    else this.paint();
  }

  paint() {
    const v = this.view;
    const clamp = (coord, total, size) => {
      const margin = Math.min(90, size / 3, total / 2);
      return Math.max(margin - total, Math.min(size - margin, coord));
    };
    v.x = clamp(v.x, this.map.width * v.zoom, this.port.clientWidth);
    v.y = clamp(v.y, this.map.height * v.zoom, this.port.clientHeight);
    this.world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.zoom + ')';
    const density = v.zoom < 0.55 ? 'map' : v.zoom < 0.78 ? 'small' : 'detail';
    if (this.world.dataset.density !== density) {
      this.world.dataset.density = density;
      this.port.parentNode.dataset.density = density;
    }
    this.percent.textContent = Math.round(v.zoom * 100) + '%';
  }

  initialView() {
    const scale = Math.min(this.port.clientWidth / this.map.width, this.port.clientHeight / this.map.height);
    this.reset(this.map.nodes.length > 10 && scale >= 0.25);
  }

  reset(fit) {
    const w = this.port.clientWidth, h = this.port.clientHeight;
    if (!w || !h) return;
    const map = this.map;
    const scale = Math.min(1, w / map.width, h / map.height);
    this.mode = fit ? 'fit' : 'target';
    const zoom = fit || scale >= 0.78 ? scale : Math.min(1, w / (map.cardWidth + 30));
    const center = fit ? map.width / 2 : map.nodes[0].x;
    this.view = {zoom, x: w / 2 - center * zoom, y: Math.max(0, (h - map.height * zoom) / 2)};
    this.paint();
  }

  zoom(factor, x, y) {
    const v = this.view, w = this.port.clientWidth, h = this.port.clientHeight;
    const minimum = Math.min(0.32, w / this.map.width, h / this.map.height);
    const next = Math.max(minimum, Math.min(2.5, v.zoom * factor));
    if (x === undefined) { x = w / 2; y = h / 2; }
    this.view = { x: x - (x - v.x) * next / v.zoom, y: y - (y - v.y) * next / v.zoom, zoom: next };
    this.mode = 'free';
    this.paint();
  }

  onWheel(e) {
    e.preventDefault();
    e.stopPropagation();
    const rect = this.port.getBoundingClientRect();
    this.zoom(Math.exp(-Math.max(-140, Math.min(140, e.deltaY)) * 0.002), e.clientX - rect.left, e.clientY - rect.top);
  }

  endDrag() {
    this.drag = null;
    ['pointermove', 'pointerup', 'pointercancel'].forEach(name => window.removeEventListener(name, this.onPointer, true));
  }

  onPointer(e) {
    if (e.type === 'pointerdown' && e.button === 0 && !this.drag) {
      this.drag = {id:e.pointerId, x:e.clientX, y:e.clientY, left:this.view.x, top:this.view.y};
      this.moved = false;
      ['pointermove', 'pointerup', 'pointercancel'].forEach(name => window.addEventListener(name, this.onPointer, true));
    } else if (this.drag && this.drag.id === e.pointerId) {
      if (e.type === 'pointermove') {
        const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
        if (!this.moved && dx * dx + dy * dy < 25) return;
        if (!this.moved) this.port.setPointerCapture(e.pointerId);
        this.moved = true;
        this.mode = 'free';
        this.view.x = this.drag.left + dx;
        this.view.y = this.drag.top + dy;
        this.paint();
      } else this.endDrag();
    }
  }

  inspect(detail, force) {
    if (this.readout && (force || (!this.drag && !this.state.pin))) this.readout.setState({detail});
  }

  prepare(graph, folded) {
    this.visible = folded.size ? visibleGraph(graph, folded) : graph;
    this.map = layout(this.visible);
    this.nodes = new Map(this.map.nodes.map(n => [n.item.id, n]));
    this.edges = new Map(this.map.edges.map(e => [keyOf(e.item), e]));
    this.direct = this.map.nodes[0].outgoing.map(e => e.item.target);
    // A compact title is only a visual abbreviation. The menu, tooltip
    // and pinned readout always keep the exact owner/model identifier.
    const titles = new Map(), prefixes = new Map(), used = new Set();
    this.map.nodes.forEach(n => {
      const name = n.item.model.split('/').pop();
      titles.set(name, (titles.get(name) || 0) + 1);
      const prefix = name.slice(0, 7).toLowerCase();
      prefixes.set(prefix, (prefixes.get(prefix) || 0) + 1);
    });
    this.map.nodes.forEach(n => {
      const name = n.item.model.split('/').pop();
      let caption = name;
      if (titles.get(name) > 1) caption = n.item.model;
      else if (name.length > 15 && prefixes.get(name.slice(0, 7).toLowerCase()) > 1) {
        const cut = Math.max(name.lastIndexOf('-', 9), name.lastIndexOf('_', 9));
        if (cut >= 4) caption = '…' + name.slice(cut + 1);
      }
      const repeated = caption[0] === '…';
      let label = caption.length <= 14 ? caption :
        caption.slice(0, repeated ? 9 : 7) + '…' + caption.slice(repeated ? -3 : -5);
      if (used.has(label.toLowerCase())) {
        const suffix = String(n.item.id);
        label = name.slice(0, Math.max(3, 12 - suffix.length)) + '…#' + suffix;
      }
      used.add(label.toLowerCase());
      n.compact = label;
    });
    this.expandable = new Set(graph.edges.map(e => e.source));
  }

  clear() {
    this.inspect(null, true);
    this.setState({pin: null});
  }

  fold(id) {
    const folded = new Set(this.state.folded);
    if (id == null) folded.clear();
    else if (folded.has(id)) folded.delete(id);
    else folded.add(id);
    const old = this.nodes.get(id);
    const v = this.view;
    const wasFit = this.mode === 'fit';
    this.prepare(this.props.graph, folded);
    this.inspect(null, true);
    this.setState({folded, pin: null}, () => {
      if (id == null || wasFit) return this.reset(true);
      // Keep the handle under the pointer while the other rows compact.
      const now = this.nodes.get(id);
      if (!old || !now) return this.reset(false);
      this.mode = 'free';
      v.x += (old.x - now.x) * v.zoom;
      v.y += (old.y - now.y) * v.zoom;
      this.paint();
    });
  }

  choose(id, via, edge, showFirst) {
    if (id === this.map.nodes[0].item.id && !edge) return this.clear();
    let path = followPath(this.visible, id, via, edge && edge.item);
    let clicked = edge ? Math.max(0, path.length - 1) : 0;
    if (edge && path.length) {
      const previous = this.state.pin;
      if (previous && previous.path[previous.path.length-1] === edge.item.source &&
          previous.path.indexOf(edge.item.target) < 0) {
        path = previous.path.concat(edge.item.target);
        clicked = path.length - 1;
      }
      // Continue a pinned edge only while there is exactly one possible
      // next hop. Leave forks to the user and never follow a loop.
      const seen = new Set(path);
      let next = this.nodes.get(id).outgoing;
      while (next.length === 1 && !seen.has(next[0].item.target)) {
        id = next[0].item.target;
        path.push(id);
        seen.add(id);
        next = this.nodes.get(id).outgoing;
      }
    }
    const routes = [];
    // Offer one shortest path per reachable first parent. Do not enumerate
    // all paths through a sequence of merges.
    this.direct.forEach(first => {
      const ids = followPath(this.visible, id, first);
      if (ids.length) routes.push(ids);
    });
    routes.sort((a, b) => a.length - b.length);
    const branch = traceBranch(this.visible, id);
    const selected = { nodes: new Set(path), edges: new Set() };
    for (let i = 1; i < path.length; i++) selected.edges.add(path[i-1] + ':' + path[i]);
    const step = edge ? clicked : showFirst && path.length > 1 ? 1 : 0;
    const pin = {id, path, routes, branch, selected, step, edge: edge || null};
    this.inspect(null, true);
    this.setState({pin}, () => {
      if (showFirst) this.locate(pin);
    });
  }

  pinEdge(edge) {
    const pin = this.state.pin;
    if (pin) {
      const index = pin.path.indexOf(edge.item.source);
      if (index >= 0 && pin.path[index+1] === edge.item.target) {
        return this.step(index+1, false);
      }
    }
    this.choose(edge.item.target, null, edge, false);
  }

  step(i, move) {
    const pin = this.state.pin;
    if (!pin || i < 1 || i >= pin.path.length) return;
    const next = Object.assign({}, pin, {step: i, edge: null});
    this.setState({pin: next}, () => { if (move) this.locate(next); });
  }

  current(pin) {
    if (pin.edge) return pin.edge;
    const i = pin.step;
    if (!i) return this.nodes.get(pin.id);
    return this.edges.get(pin.path[i-1] + ':' + pin.path[i]);
  }

  locate(pin) {
    const item = this.current(pin);
    const a = item.start || item, b = item.end || item;
    const v = this.view, w = this.port.clientWidth, h = this.port.clientHeight;
    if (this.mode === 'fit') return;
    const spanX = Math.abs(a.x - b.x) + this.map.cardWidth + 36;
    const spanY = Math.abs(a.y - b.y) + this.map.cardHeight + 36;
    const zoom = Math.min(w / spanX, h / spanY, Math.max(1, v.zoom));
    this.view = {zoom, x: w/2 - (a.x + b.x) * zoom/2,
      y: h/2 - (a.y + b.y + this.map.cardHeight) * zoom/2};
    this.mode = 'free';
    this.paint();
  }

  key(e, action) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      action();
    }
  }

  controls() {
    const {folded, pin} = this.state;
    const all = this.props.graph;
    if (!all.edges.length) return null;
    const options = this.map.nodes.slice(1);
    const group = (rule, label) => {
      const members = options.filter(n => !!n.item.rules.length === rule);
      return members.length ? <optgroup label={t(label)}>
        {members.map(n => <option key={n.item.id} value={n.item.id}>{n.item.model}</option>)}
      </optgroup> : null;
    };
    const length = pin ? pin.path.length - 1 : 0;
    const match = pin && pin.routes.find(r => r.length === pin.path.length && r.every((id,i) => pin.path[i] === id));
    const canFold = pin && this.expandable.has(pin.id);
    return <div className="lg-trace">
      <label className="lg-choice">
        <span>{t('trace')}</span>
        <select aria-label={t('trace')} className="lg-destination" value={pin ? pin.id : ''}
            disabled={!options.length}
            onChange={e => e.target.value === '' ? this.clear() : this.choose(Number(e.target.value), null, null, true)}>
          <option value="">{t('choose')}</option>
          {group(true, 'sourceGroup')}{group(false, 'modelGroup')}
        </select>
      </label>
      {pin && (pin.routes.length > 1 || !match && pin.routes.length > 0) &&
        <select className="lg-via" aria-label={t('branches')} title={t('traceHint')}
            value={match ? match[1] : ''} onChange={e => this.choose(pin.id,Number(e.target.value),null,true)}>
          {!match && <option value="" disabled>{t('other')}</option>}
          {pin.routes.map(r => <option key={r[1]} value={r[1]}>{t('route', {
            n:r.length-1, name:this.nodes.get(r[1]).item.model.split('/').pop()})}</option>)}
        </select>}
      {pin && length > 0 && <div className="lg-steps">
        <button type="button" className="lg-back" aria-label={t('prev')} title={t('prev')}
            aria-disabled={pin.step <= 1} onClick={() => this.step(pin.step - 1, true)}>‹</button>
        <span>{pin.step ? t('steps',{i:pin.step,n:length}) : t('review')}</span>
        <button type="button" className="lg-next" aria-label={t('next')} title={t('next')}
            aria-disabled={pin.step >= length} onClick={() => this.step(pin.step + 1, true)}>›</button>
      </div>}
      {canFold && <button type="button" className="lg-fold-selected" onClick={() => this.fold(pin.id)}>
        {t(folded.has(pin.id) ? 'unfold' : 'fold')}</button>}
      {pin && <button type="button" className="lg-clear" onClick={() => this.clear()}>{t('clear')}</button>}
      {folded.size > 0 && <button type="button" className="lg-expand" title={t('hidden',
        {n:all.nodes.length-options.length-1,e:all.edges.length-this.map.edges.length})}
        onClick={() => this.fold(null)}>{t('expandAll')} · {folded.size}</button>}
    </div>;
  }
  renderNode(n) {
    const item = n.item, map = this.map, pin = this.state.pin;
    const split = item.model.indexOf('/');
    const owner = split < 0 ? '' : item.model.slice(0, split);
    const title = item.model.slice(split + 1);
    const current = pin && this.current(pin);
    const active = pin && (current === n || current.start === n || current.end === n);
    const inBranch = pin && (pin.step ? pin.selected.nodes : pin.branch.nodes).has(item.id);
    const folded = this.state.folded.has(item.id);
    const kind = (!item.level ? ' target' : item.rules.length ? ' source' : '') +
      (pin && !inBranch && !active ? ' muted' : '') +
      (pin && pin.selected.nodes.has(item.id) ? ' on-path' : '') +
      (active ? ' inspected' : '') + (folded ? ' folded' : '');
    const style = {left: n.x - map.cardWidth / 2, top: n.y, width: map.cardWidth, height: map.cardHeight};
    const choose = () => this.choose(item.id);
    return <div key={item.id} className={'lg-node' + kind} style={style} data-id={item.id}
        onMouseEnter={() => this.inspect(n)} onMouseLeave={() => this.inspect(null)}>
      <button type="button" className="lg-card-body"
          title={[item.model,t('license') + ' · ' + item.license].concat(item.rules).join('\n')}
          aria-label={item.model + ' · ' + item.license} aria-pressed={!!pin && pin.id === item.id}
          onClick={choose} onFocus={() => this.inspect(n)}>
        <span className="lg-owner"><span>{role(item)}</span><small>{owner}</small></span>
        <strong>{title}</strong>
        <span className="lg-abbr">{n.compact}</span>
        <code>{item.license}</code>
      </button>
      {this.expandable.has(item.id) && <button type="button"
          className="lg-fold" aria-expanded={!folded} title={t(folded ? 'unfold' : 'fold')}
          aria-label={t(folded ? 'unfold' : 'fold') + ' · ' + item.model}
          onClick={() => this.fold(item.id)}>{folded ? '+' : '−'}</button>}
    </div>;
  }

  renderEdge(e) {
    const pin = this.state.pin, key = keyOf(e.item);
    const current = pin && this.current(pin) === e;
    const onPath = pin && pin.selected.edges.has(key);
    const inBranch = pin && !pin.step && pin.branch.edges.has(key);
    const kind = current ? ' inspected' : onPath ? ' on-path' : pin ? (inBranch ? ' related' : ' muted') : '';
    const hop = onPath ? pin.path.indexOf(e.item.target) : e.hop;
    const short = this.map.narrow || e.item.method.includes(' / ');
    const code = methodName(e.item.method, true);
    const text = short ? (hop ? hop + ' · ' : '') + (code.length > 4 ? '…' : code) : describe(e, hop);
    const width = this.map.narrow ? 48 : 124;
    const title = e.start.item.model + ' → ' + e.end.item.model + ' · ' + describe(e, hop);
    const choose = () => this.pinEdge(e);
    return <g className={'lg-edge' + kind} key={key}
        data-from={e.item.source} data-to={e.item.target} data-method={e.item.method}
        tabIndex={0} role="button" aria-label={title} aria-pressed={!!current}
        onClick={choose} onKeyDown={event => this.key(event, choose)}
        onMouseEnter={() => this.inspect(e)} onMouseLeave={() => this.inspect(null)}>
      <title>{title}</title>
      <path className="lg-stroke lg-detailed" d={e.path}/>
      <path className="lg-stroke lg-simple" d={e.overview}/>
      <path className="lg-arrow" d={e.arrow}/>
      <path className="lg-hit lg-detailed" d={e.path}/>
      <path className="lg-hit lg-simple" d={e.overview}/>
      {e.showLabel && <g className="lg-badge" transform={'translate(' + e.labelX + ' ' + e.labelY + ')'}>
        <rect x={-width / 2} y="-10" rx="9" width={width} height="20"/>
        <text textAnchor="middle" y="4">{text}</text>
      </g>}
    </g>;
  }

  render() {
    const map = this.map, graph = this.visible, pin = this.state.pin;
    const detail = pin && this.current(pin);
    const ordered = pin ? map.edges.slice().sort((a,b) => {
      const priority = e => e === detail ? 2 : pin.selected.edges.has(keyOf(e.item)) ? 1 : 0;
      return priority(a) - priority(b);
    }) : map.edges;
    const methods = new Set();
    graph.edges.forEach(e => e.method.split(' / ').forEach(m => methods.add(m)));
    return <div className="lg-panel" onKeyDown={e => {if (e.key === 'Escape') this.clear();}}>
      <div className="lg-toolbar">
        <div className="lg-scope">
          <strong>{i18n.t('chain.direction')}</strong>
          <span title={t('more')}>{t('count', {n: map.nodes.length, e: map.edges.length})}</span>
          {!!this.state.folded.size && <span className="lg-notice">{t('hidden', {
            n:this.props.graph.nodes.length-map.nodes.length,e:this.props.graph.edges.length-map.edges.length})}</span>}
          {map.cyclic && <span className="lg-notice">{t('cycle')}</span>}
          {!!graph.unlinked.length && <span className="lg-notice"
              title={t('refs') + '\n' + graph.unlinked.map(u => u.child + ' → ' + u.model).join('\n')}>
            {t('unlinked', {n: graph.unlinked.length})}
          </span>}
        </div>
        <div className="lg-tools">
          <button type="button" aria-label={t('zoomOut')} onClick={() => this.zoom(0.8)}>−</button>
          <span ref={r => {this.percent = r;}} />
          <button type="button" aria-label={t('zoomIn')} onClick={() => this.zoom(1.25)}>+</button>
          <button type="button" onClick={() => this.reset(true)}>{t('fit')}</button>
          <button type="button" onClick={() => this.reset(false)}>{t('home')}</button>
        </div>
      </div>
      {this.controls()}
      <div className="lg-port" ref={r => {this.port = r;}} onMouseLeave={() => this.inspect(null)}
          onClickCapture={e => {if (this.moved && e.detail) e.stopPropagation();}}
          onClick={e => {
            if (e.target === this.port || e.target === this.world || e.target.tagName.toLowerCase() === 'svg') this.clear();
          }}>
        <div className="lg-world" ref={r => {this.world = r;}} style={{width: map.width, height: map.height}}>
          <svg width={map.width} height={map.height} role="group" aria-label={i18n.t('chain.direction')}>
            {ordered.map(e => this.renderEdge(e))}
          </svg>
          {map.nodes.map(n => this.renderNode(n))}
        </div>
      </div>
      {map.narrow && <div className="lg-legend"><span>{t('legend')}</span>{Array.from(methods).map(m =>
        <span key={m}><b>{methodName(m, true)}</b> {methodName(m, false)}</span>)}</div>}
      {map.narrow && <div className="lg-legend lg-roles">
        <span className="lg-root-key">{t('target')}</span><span className="lg-rule-key">{t('source')}</span>
        {pin && <span className="lg-active-key">{t(pin.step ? 'pinnedHint' : 'selected')}</span>}
      </div>}
      <Readout pinned={detail} hop={pin && pin.step} target={map.nodes[0]} empty={!this.props.graph.edges.length} ref={r => {this.readout = r;}}/>
    </div>;
  }
}

export default function ComplianceGraphWindow(props) {
  const graph = props.viewModel.graph;
  if (!graph || !graph.nodes.length) return null;
  return <Diagram graph={graph} key={graph.nodes[0].id}/>;
}
