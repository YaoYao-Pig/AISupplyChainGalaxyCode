// All IDs are snapshot IDs. Edges point from a child to its direct parent.
module.exports = {visibleGraph, traceBranch, followPath};

function neighbors(graph, reverse) {
  const links = new Map();
  graph.nodes.forEach(n => links.set(n.id, []));
  graph.edges.forEach(edge => {
    const from = reverse ? edge.target : edge.source;
    const to = reverse ? edge.source : edge.target;
    if (links.has(from) && links.has(to)) links.get(from).push(to);
  });
  return links;
}

function visibleGraph(graph, folded = new Set()) {
  const links = neighbors(graph, false);
  const levels = new Map(), counts = new Map();
  const queue = [];
  if (graph.nodes.length) {
    queue.push(graph.nodes[0].id);
    levels.set(queue[0], 0);
  }
  // Stop traversal only at folded nodes. A shared ancestor remains visible
  // if any other open branch can reach it, potentially at a new distance.
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (folded.has(id)) continue;
    links.get(id).forEach(parent => {
      counts.set(parent, (counts.get(parent) || 0) + 1);
      if (!levels.has(parent)) {
        levels.set(parent, levels.get(id) + 1);
        queue.push(parent);
      }
    });
  }
  // Keep input ordering stable and preserve snapshot roles (e.g. isRoot).
  const nodes = graph.nodes.filter(n => levels.has(n.id)).map(n =>
    Object.assign({}, n, {level: levels.get(n.id), childCount: counts.get(n.id) || 0}));
  const edges = graph.edges.filter(e =>
    levels.has(e.source) && !folded.has(e.source) && levels.has(e.target));
  return {nodes, edges, unlinked: graph.unlinked || []};
}

function traceBranch(graph, id) {
  const nodes = new Set(), edges = new Set();
  if (!graph.nodes.some(n => n.id === id)) return {nodes, edges};
  const start = graph.nodes[0].id;
  // Separate walks are essential. Reversing at a shared ancestor would
  // incorrectly highlight sibling branches that also use that ancestor.
  function walk(reverse) {
    const links = neighbors(graph, reverse);
    const queue = [id], seen = new Set(queue);
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      nodes.add(from);
      if (reverse && from === start) continue;
      links.get(from).forEach(to => {
        if (!reverse && to === start) return;
        edges.add(reverse ? to + ':' + from : from + ':' + to);
        if (!seen.has(to)) {
          seen.add(to);
          queue.push(to);
        }
      });
    }
  }
  walk(true);
  walk(false);
  return {nodes, edges};
}

// Breadth-first search stores one predecessor per model. Stable input edge
// order breaks ties, without generating all possible paths through a merge.
function shortest(links, start, end, blocked) {
  const queue = [start], prev = new Map([[start, null]]);
  for (let i = 0; i < queue.length && !prev.has(end); i++) {
    const id = queue[i];
    links.get(id).forEach(parent => {
      if (!prev.has(parent) && !blocked.has(parent)) {
        prev.set(parent, id);
        queue.push(parent);
      }
    });
  }
  if (!prev.has(end)) return [];
  const result = [];
  for (let id = end; id !== null; id = prev.get(id)) result.push(id);
  return result.reverse();
}

function followPath(graph, targetNodeId, viaDirectId = null, viaEdge = null) {
  if (!graph.nodes.length) return [];
  const links = neighbors(graph, false);
  if (!links.has(targetNodeId)) return [];
  const start = graph.nodes[0].id;
  let path = [start];
  if (viaDirectId !== null) {
    if (viaDirectId === start || links.get(start).indexOf(viaDirectId) < 0) return [];
    path.push(viaDirectId);
  }
  if (viaEdge && !(path.length === 2 && viaEdge.source === start && viaEdge.target === viaDirectId)) {
    const from = viaEdge.source, to = viaEdge.target;
    if (!links.has(from) || links.get(from).indexOf(to) < 0 || from === to ||
        path.indexOf(to) >= 0 || from === targetNodeId) return [];
    const blocked = new Set(path);
    blocked.add(to);
    blocked.add(targetNodeId);
    const prefix = shortest(links, path[path.length - 1], from, blocked);
    if (!prefix.length) return [];
    path = path.concat(prefix.slice(1), to);
  }
  const suffix = shortest(links, path[path.length - 1], targetNodeId, new Set(path));
  return suffix.length ? path.concat(suffix.slice(1)) : [];
}
