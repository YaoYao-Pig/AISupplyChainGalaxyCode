// Static, layered layout. Rows are drawing coordinates, never hop counts.
// Include one bend slot on each crossed row so long links miss intervening cards.
module.exports = layout;

function layout(graph) {
  const narrow = graph.nodes.length > 5 || graph.edges.length > 4;
  const cardWidth = narrow ? 254 : 318;
  const cardHeight = narrow ? 78 : 86;
  const nodes = graph.nodes.map((item, order) => ({
    item, order, rank: 0, prev: [], next: [], outgoing: [], remaining: 0, width: cardWidth
  }));
  const index = new Map(nodes.map(n => [n.item.id, n]));
  const edges = graph.edges.map(item => {
    const start = index.get(item.source), end = index.get(item.target);
    const edge = {item, start, end, via: []};
    start.outgoing.push(edge);
    end.remaining++;
    return edge;
  });

  // Longest-path layering for the DAG. Keep cyclic data visible by falling
  // back to minimum-distance layers and routing back edges outside the rows.
  const queue = nodes.filter(n => !n.remaining);
  for (let i = 0; i < queue.length; i++) {
    const n = queue[i];
    n.outgoing.forEach(edge => {
      const p = edge.end;
      p.rank = Math.max(p.rank, n.rank + 1);
      if (--p.remaining === 0) queue.push(p);
    });
  }
  const cyclic = queue.length !== nodes.length;
  if (cyclic) nodes.forEach(n => { n.rank = n.item.level; });

  const rows = [];
  function add(n) {
    const row = rows[n.rank] || (rows[n.rank] = []);
    n.pos = row.length;
    row.push(n);
  }
  nodes.forEach(add);
  let outer = 0, slots = 0;
  edges.forEach((edge, i) => {
    let n = edge.start;
    const end = edge.end;
    if (end.rank <= n.rank || slots + end.rank - n.rank > 16000) {
      edge.outer = ++outer;
      return;
    }
    for (let r = n.rank + 1; r < end.rank; r++) {
      const bend = { rank: r, order: nodes.length + i, prev: [n], next: [], width: 36 };
      slots++;
      n.next.push(bend);
      edge.via.push(bend);
      add(bend);
      n = bend;
    }
    n.next.push(end);
    end.prev.push(n);
  });

  orderRows(rows, nodes.length + edges.length + slots);
  const space = 20;
  const pad = 24;
  let span = cardWidth;
  rows.forEach(row => {
    row.span = row.reduce((a, n) => a + n.width + space, -space);
    span = Math.max(span, row.span);
  });
  let y = pad;
  rows.forEach(row => {
    let x = pad + (span - row.span) / 2;
    // Give a fan of outgoing edges more vertical clearance. Straight
    // continuations do not require the same space as several departures.
    const departures = row.reduce((sum, n) => sum + (n.item ? n.outgoing.length : 0), 0);
    row.forEach((n, i) => {
      n.pos = i;
      n.offset = x + n.width / 2 - pad - (span - row.span) / 2;
      n.home = x + n.width / 2;
      n.x = n.home;
      n.y = y;
      x += n.width + space;
    });
    y += cardHeight + (narrow ? 49 + Math.min(departures, 15) * 4 : 72);
  });
  if (narrow) alignRows(rows, span, pad);
  // Separate arrowheads even when many children reuse the same model.
  const entering = new Map();
  edges.forEach(e => {
    if (!entering.has(e.end)) entering.set(e.end, []);
    entering.get(e.end).push(e);
  });
  function spread(list, compare, key) {
    list.sort(compare);
    const stride = Math.min(48, (cardWidth - 28) / list.length);
    list.forEach((e, i) => {e[key] = (i - (list.length - 1) / 2) * stride;});
  }
  const before = e => e.outer ? Infinity : (e.via[e.via.length - 1] || e.start).x;
  const after = e => e.outer ? Infinity : (e.via[0] || e.end).x;
  entering.forEach(list => spread(list, (a, b) => before(a) - before(b), 'inPort'));
  nodes.forEach(n => spread(n.outgoing, (a, b) => after(a) - after(b), 'outPort'));

  // Reserve a separate horizontal position for every curve in each gap,
  // including unlabelled continuations. The stroke runs through the badge
  // centre, so no badge can drift onto another link after spacing.
  const lanes = [];
  const pitch = narrow ? 55 : 131;
  edges.forEach(edge => {
    const start = edge.start;
    edge.hop = !cyclic && start.item.level === start.rank ? start.rank + 1 : null;
    edge.segments = [];
    if (edge.outer) return;
    let x = start.x + edge.outPort;
    edge.via.concat(edge.end).forEach((point, i) => {
      const rank = start.rank + i;
      const tx = point.x + (point === edge.end ? edge.inPort : 0);
      const segment = {point, tx, center: x * 0.48 + tx * 0.52};
      const lane = lanes[rank] || (lanes[rank] = []);
      lane.push(segment);
      edge.segments.push(segment);
      x = tx;
    });
  });
  lanes.forEach(lane => {
    lane.sort((a, b) => a.tx - b.tx || a.center - b.center);
    const spacing = Math.min(pitch, span / lane.length);
    let last = pad - spacing / 2;
    lane.forEach(s => {s.center = Math.max(last + spacing, s.center); last = s.center;});
    last = span + pad + spacing / 2;
    for (let i = lane.length - 1; i >= 0; i--) {
      const s = lane[i];
      s.center = Math.min(s.center, last - spacing);
      s.fits = spacing >= pitch;
      last = s.center;
    }
  });
  edges.forEach(edge => {
    const start = edge.start, end = edge.end;
    let x = start.x + edge.outPort, y = start.y + cardHeight;
    const ex = end.x + edge.inPort, ey = end.y - 1;
    let path = 'M' + x + ' ' + y;
    function connect(tx, ty) {
      if (Math.abs(x-tx) < 0.01) { path += ' V' + ty; y = ty; return; }
      const mid = (ty + y) / 2;
      path += ' C' + x + ' ' + mid + ' ' + tx + ' ' + mid + ' ' + tx + ' ' + ty;
      x = tx; y = ty;
    }
    if (edge.outer) {
      const edgeX = pad + span + 12 * edge.outer;
      path += ' V' + (y + 14) + ' H' + edgeX + ' V' + (ey - 14) + ' H' + ex + ' V' + (ey - 7);
    } else {
      edge.segments.forEach((s, i) => {
        const mid = (s.point.y + y - 6) / 2;
        if (!i) {
          edge.labelX = s.center;
          edge.labelY = mid;
          edge.showLabel = s.fits;
        }
        if (!i && edge.showLabel) {
          connect(s.center, mid - 10);
          y = mid + 10;
          path += ' V' + y;
        }
        if (s.point === end) connect(ex, ey - 7);
        else {
          connect(s.tx, s.point.y);
          y += cardHeight;
          path += ' V' + y;
        }
      });
    }
    edge.path = path;
    // At overview scale there are no badges. One smooth curve per gap
    // avoids the two short bends used to enter and leave each label.
    let ox = start.x + edge.outPort, oy = start.y + cardHeight;
    let clean = 'M' + ox + ' ' + oy;
    edge.segments.forEach(s => {
      const ty = s.point === end ? ey - 7 : s.point.y;
      const mid = (oy + ty) / 2;
      if (Math.abs(ox-s.tx) < 0.01) clean += ' V' + ty;
      else clean += ' C' + ox + ' ' + mid + ' ' + s.tx + ' ' + mid + ' ' + s.tx + ' ' + ty;
      ox = s.tx;
      oy = ty + cardHeight;
      if (s.point !== end) clean += ' V' + oy;
    });
    edge.overview = edge.outer ? path : clean;
    edge.arrow = 'M' + ex + ' ' + ey + ' l-4.5 -9 h9 Z';
  });
  const height = rows.length ? rows[rows.length-1][0].y + cardHeight + pad : 2 * pad;
  return { nodes, edges, cardWidth, cardHeight, narrow, cyclic, width: span + pad * 2 + outer * 12, height };
}
// Reduce inversions on successive rows. Preserve the best crossing count
// reached by either direction; a final upward sweep can undo an earlier gain.
function orderRows(rows, size) {
  function sweep(row, side) {
    row.forEach(n => {
      const adj = n[side];
      n.score = adj.length ? adj.reduce((sum, v) => sum + v.pos, 0) / adj.length : n.pos;
    });
    row.sort((a, b) => a.score - b.score || a.pos - b.pos || a.order - b.order);
    row.forEach((n, i) => {n.pos = i;});
  }
  const compact = size < 800;
  function cost(a, b, side) {
    let c = 0;
    a[side].forEach(u => b[side].forEach(v => {if (u.pos > v.pos) c++;}));
    return c;
  }
  function swapPass(row) {
    for (let i = 1; i < row.length; i++) {
      const a = row[i-1], b = row[i];
      if (cost(a, b, 'prev') + cost(a, b, 'next') <= cost(b, a, 'prev') + cost(b, a, 'next')) continue;
      a.pos = i; b.pos = i-1;
      row[i] = a; row[i-1] = b;
    }
  }
  let best = Infinity;
  function score() {
    let crossings = 0;
    rows.forEach(row => {
      for (let i = 0; i < row.length; i++) {
        for (let j = i + 1; j < row.length; j++) crossings += cost(row[i], row[j], 'next');
      }
    });
    if (crossings < best) {
      best = crossings;
      rows.forEach(row => row.forEach(n => {n.best = n.pos;}));
    }
  }
  for (let pass = 0; pass < (compact ? 8 : 4); pass++) {
    if (pass % 2) {
      for (let r = rows.length-2; r >= 0; r--) sweep(rows[r], 'next');
    } else {
      for (let r = 1; r < rows.length; r++) sweep(rows[r], 'prev');
    }
    if (compact) {
      for (let i = 0; i < 3; i++) rows.forEach(swapPass);
      score();
      if (!best) break;
    }
  }
  if (compact) rows.forEach(row => row.sort((a,b) => a.best - b.best));
}

// Weighted isotonic regression places a row near its neighbours subject to
// hard separation constraints. Consecutive routing slots prefer a straight
// vertical run instead of shifting whenever the number of cards changes.
function alignRows(rows, span, pad) {
  function align(row) {
    const blocks = [];
    row.forEach((n, i) => {
      let weight = 0.12, sum = n.home * weight;
      function pull(other) {
        const k = n.rank === 1 && other.rank === 0 ? 7 : !n.item && !other.item ? 40 : 1;
        weight += k;
        sum += other.x * k;
      }
      n.prev.forEach(pull);
      n.next.forEach(pull);
      const b = {first: i, sum: sum - weight * n.offset, weight};
      while (blocks.length) {
        const a = blocks[blocks.length - 1];
        if (a.sum / a.weight <= b.sum / b.weight) break;
        b.first = a.first;
        b.sum += a.sum;
        b.weight += a.weight;
        blocks.pop();
      }
      blocks.push(b);
    });
    blocks.forEach((b, i) => {
      const limit = i + 1 === blocks.length ? row.length : blocks[i+1].first;
      const base = pad + Math.max(0, Math.min(span - row.span, b.sum / b.weight - pad));
      for (let j = b.first; j < limit; j++) row[j].x = base + row[j].offset;
    });
  }
  const passes = rows.length > 100 ? 4 : 16;
  for (let k = 0; k < passes; k++) {
    rows.forEach(align);
    for (let j = rows.length-2; j >= 0; j--) align(rows[j]);
  }
  // Snap long runs when there is a common free column on every crossed row.
  rows.forEach(row => row.forEach(n => {
    if (n.item || !n.prev[0].item) return;
    const run = [];
    let lo = pad, hi = span + pad, sum = 0, curr = n;
    while (!curr.item) {
      const r = rows[curr.rank], pos = curr.pos;
      const left = r[pos-1], right = r[pos+1];
      lo = Math.max(lo, left ? left.x + (left.width+curr.width)/2 + 20 : pad + curr.width/2);
      hi = Math.min(hi, right ? right.x - (right.width+curr.width)/2 - 20 : span + pad - curr.width/2);
      sum += curr.x;
      run.push(curr);
      curr = curr.next[0];
    }
    if (lo <= hi) run.forEach(v => {v.x = Math.max(lo,Math.min(hi,sum / run.length));});
  }));
}
