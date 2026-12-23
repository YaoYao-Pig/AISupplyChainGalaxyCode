import React from 'react';

// React owns the SVG root. The fixed geometry below it lives only as long as
// this layout. Updating a pin does not require re-creating thousands of paths.
function svg(parent, tag, attrs) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const key in attrs) node.setAttribute(key, attrs[key]);
  parent.appendChild(node);
  return node;
}

function makeEdge(parent, edge, narrow) {
  const item = edge.item;
  const key = item.source + ':' + item.target;
  const group = svg(parent, 'g', {
    class: 'lg-edge', 'data-from': item.source, 'data-to': item.target,
    'data-method': item.method, tabindex: 0, role: 'button', 'aria-pressed': 'false'
  });
  const title = svg(group, 'title', {});
  svg(group, 'path', {class: 'lg-stroke lg-detailed', d: edge.path});
  svg(group, 'path', {class: 'lg-stroke lg-simple', d: edge.overview});
  svg(group, 'path', {class: 'lg-arrow', d: edge.arrow});
  svg(group, 'path', {class: 'lg-hit lg-detailed', d: edge.path});
  svg(group, 'path', {class: 'lg-hit lg-simple', d: edge.overview});
  let text;
  if (edge.showLabel) {
    const width = narrow ? 48 : 124;
    const badge = svg(group, 'g', {class: 'lg-badge',
      transform: 'translate(' + edge.labelX + ' ' + edge.labelY + ')'});
    svg(badge, 'rect', {x: -width / 2, y: -10, rx: 9, width, height: 20});
    text = svg(badge, 'text', {'text-anchor': 'middle', y: 4});
  }
  return {edge, key, group, title, text, kind: ''};
}

export default class LineageEdges extends React.Component {
  componentDidMount() {
    this.draw();
  }

  componentDidUpdate(prev) {
    if (prev.map !== this.props.map) this.draw();
    else if (prev.pin !== this.props.pin || prev.language !== this.props.language) {
      this.highlight(prev.language !== this.props.language);
    }
  }

  draw() {
    const fragment = document.createDocumentFragment();
    const map = this.props.map;
    this.byGroup = new Map();
    this.raised = [];
    this.top = null;
    this.rows = map.edges.map((edge, index) => {
      const row = makeEdge(fragment, edge, map.narrow);
      row.index = index;
      this.byGroup.set(row.group, edge);
      return row;
    });
    this.root.textContent = '';
    this.root.appendChild(fragment);
    this.highlight(true);
  }

  highlight(refreshLabels) {
    const {pin, current, labels} = this.props;
    const raised = [];
    let top;
    this.rows.forEach(row => {
      const active = current === row.edge;
      const chosen = pin && pin.selected.edges.has(row.key);
      const related = pin && !pin.step && pin.branch.edges.has(row.key);
      const kind = active ? ' inspected' : chosen ? ' on-path' : !pin ? '' : related ? ' related' : ' muted';
      if (row.kind !== kind) {
        row.group.setAttribute('class', 'lg-edge' + kind);
        if (active || row.kind === ' inspected') row.group.setAttribute('aria-pressed', String(active));
        row.kind = kind;
      }
      const hop = chosen ? pin.path.indexOf(row.edge.item.target) : row.edge.hop;
      if (refreshLabels || hop !== row.hop) {
        const label = labels(row.edge, hop);
        row.group.setAttribute('aria-label', label.title);
        row.title.textContent = label.title;
        if (row.text) row.text.textContent = label.text;
        row.hop = hop;
      }
      if (active) top = row;
      if (chosen || active) raised.push(row);
    });

    // Restore only edges leaving the path, in reverse document order.
    // The rest of the graph stays in place even when clearing a long route.
    const move = (group, before) => {
      if (group.nextSibling === before) return;
      // Reinsert the group so the browser also repaints descendant strokes
      // and badges when their inherited selection state changes.
      const focused = document.activeElement === group;
      this.root.insertBefore(group, before);
      if (focused) group.focus({preventScroll: true});
    };
    const oldTop = this.top;
    this.top = top;
    // Stepping along one path only changes the old and new top edge.
    if (raised.length === this.raised.length && raised.every((row, i) => this.raised[i] === row)) {
      if (oldTop === top) return;
      if (oldTop) {
        const after = raised[raised.indexOf(oldTop) + 1];
        if (after) move(oldTop.group, after.group);
      }
      if (top) move(top.group, null);
      return;
    }
    for (let i = this.raised.length - 1; i >= 0; i--) {
      const row = this.raised[i];
      if (row.kind === ' inspected' || row.kind === ' on-path') continue;
      let index = row.index + 1;
      while (index < this.rows.length && (this.rows[index].kind === ' inspected' ||
             this.rows[index].kind === ' on-path')) index++;
      move(row.group, index < this.rows.length ? this.rows[index].group : null);
    }
    if (top) move(top.group, null);
    let next = top ? top.group : null;
    for (let i = raised.length - 1; i >= 0; i--) {
      if (raised[i] === top) continue;
      move(raised[i].group, next);
      next = raised[i].group;
    }
    this.raised = raised;
  }

  edgeAt(node) {
    return node && node.closest && this.byGroup.get(node.closest('.lg-edge'));
  }

  render() {
    const {map, direction, choose, inspect} = this.props;
    return <svg width={map.width} height={map.height} role="group" aria-label={direction}
      ref={node => {this.root = node;}}
      onMouseOver={e => {
        const edge = this.edgeAt(e.target);
        if (edge && edge !== this.edgeAt(e.relatedTarget)) inspect(edge);
      }}
      onMouseOut={e => {
        if (this.edgeAt(e.target) && !this.edgeAt(e.relatedTarget)) inspect(null);
      }}
      onKeyDown={e => {
        const edge = this.edgeAt(e.target);
        if (edge && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault();
          choose(edge);
        }
      }}
      onClick={e => {
        const edge = this.edgeAt(e.target);
        if (edge) choose(edge);
      }}/>;
  }
}
