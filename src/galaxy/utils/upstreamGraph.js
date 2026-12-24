// Directed snapshot edges are child -> parent. The sidebar and the diagram
// share this topology, but only the diagram needs the typed edge buffer.
module.exports = buildUpstreamGraph;
module.exports.withMethods = withMethods;

function declaredLicense(data) {
  const tags = Array.isArray(data.tags) ? data.tags : [];
  const values = tags.filter(t => typeof t === 'string' && t.indexOf('license:') === 0)
    .map(t => t.slice(8)).concat(data.license || [], data.license_name || []);
  for (let i = 0; i < values.length; i++) {
    const label = String(values[i] || '').trim();
    if (label && !/^(none|null|unknown|undefined|n\/a)$/i.test(label)) return label;
  }
  // 'other' is a declaration. A corrected/inferred fixed_license is not.
  return 'N/A';
}

function buildUpstreamGraph(graph, startId, includeMethods = true) {
  const raw = graph && graph.getRawData();
  const nodes = [], edges = [], unlinked = [];
  const result = { nodes, edges, unlinked };
  if (!raw || !raw.labels || !Number.isInteger(startId) || !raw.labels[startId]) return result;

  const byId = new Map();
  function visit(id, level) {
    if (byId.has(id)) return byId.get(id);
    const data = graph.getNodeData(id) || {};
    const node = { id, model: raw.labels[id], level, license: declaredLicense(data),
      isRoot: false, childCount: 0, rules: [] };
    nodes.push(node);
    byId.set(id, node);
    return node;
  }

  visit(startId, 0);
  // BFS gives minimum distance for the flat list. Record every unique edge
  // even when its parent has already been reached on a different path.
  for (let i = 0; i < nodes.length; i++) {
    const child = nodes[i];
    const parents = new Set();
    const links = (raw.outLinks && raw.outLinks[child.id]) || [];
    for (let j = 0; j < links.length; j++) {
      const id = links[j];
      if (id === child.id || !Number.isInteger(id) || !raw.labels[id] || parents.has(id)) continue;
      parents.add(id);
      const parent = visit(id, child.level + 1);
      parent.childCount++;
      edges.push({ source: child.id, target: id });
    }
    child.isRoot = !parents.size;
    // Preserve references missing from the snapshot separately. Never
    // infer a graph edge from a tag, ordered list, or audit message.
    const tags = (graph.getNodeData(child.id) || {}).tags;
    if (Array.isArray(tags)) {
      const pending = new Set();
      tags.forEach(tag => {
        if (typeof tag !== 'string' || tag.indexOf('base_model:') !== 0) return;
        const name = tag.slice(11).replace(/^(finetune|merge|quantized|adapter|quantization):/i, '');
        if (name && name !== child.model) pending.add(name);
      });
      parents.forEach(id => pending.delete(raw.labels[id]));
      pending.forEach(model => unlinked.push({ child: child.model, model }));
    }
  }
  const details = graph.getComplianceDetails && graph.getComplianceDetails(startId);
  const risks = details && details.risks;
  if (Array.isArray(risks) && risks.length) {
    // Only recognize explicit source references from this target's records.
    // Do not guess based on graph depth, license, or substring matches.
    const named = new Map(nodes.map(n => [n.model, n]));
    risks.forEach(risk => {
      if (!risk || !risk.type || typeof risk.reason !== 'string') return;
      const match = risk.reason.match(/\bfrom\s+([^\s()]+?)(?=\s+\(|\s+conflicts\s+with\b|\.?$)/i);
      const source = match && named.get(match[1]);
      if (source && source.id !== startId && source.rules.indexOf(risk.type) < 0) source.rules.push(risk.type);
    });
  }
  return includeMethods ? withMethods(result, raw) : result;
}

// Validate ordering once per immutable snapshot before using binary search.
// Other exports may be unordered. In that case scan once per open, never
// per edge or per frame. The weak key permits unloading the original graph.
const sorted = new WeakMap();
function withMethods(topology, raw) {
  const data = raw && raw.linkData;
  const types = raw && raw.linkTypes;
  const wanted = new Map();
  topology.edges.forEach(edge => {
    if (!wanted.has(edge.source)) wanted.set(edge.source, new Map());
    wanted.get(edge.source).set(edge.target, []);
  });
  if (data && types && wanted.size) {
    if (!sorted.has(data)) {
      let ordered = true;
      for (let i = 3; i < data.length; i += 3) {
        if (data[i] < data[i - 3]) { ordered = false; break; }
      }
      sorted.set(data, ordered);
    }
    const count = Math.floor(data.length / 3);
    function collect(i, targets) {
      const methods = targets && targets.get(data[i + 1]);
      const type = types[data[i + 2]];
      if (methods && type && methods.indexOf(type) === -1) methods.push(type);
    }
    if (sorted.get(data)) {
      wanted.forEach((targets, id) => {
        let lo = 0, hi = count;
        while (lo < hi) {
          const mid = Math.floor((lo + hi) / 2);
          if (data[3 * mid] < id) lo = mid + 1;
          else hi = mid;
        }
        for (let i = lo * 3; i < count * 3 && data[i] === id; i += 3) collect(i, targets);
      });
    } else {
      for (let i = 0; i < count * 3; i += 3) collect(i, wanted.get(data[i]));
    }
  }
  const edges = topology.edges.map(edge => ({
    source: edge.source, target: edge.target,
    method: wanted.get(edge.source).get(edge.target).join(' / ') || 'UNKNOWN'
  }));
  return { nodes: topology.nodes, edges, unlinked: topology.unlinked };
}
