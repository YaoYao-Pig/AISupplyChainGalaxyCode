#!/usr/bin/env node
'use strict';

// Run with node tools/quality/lineage-regression.js. No snapshot or browser needed.
const assert = require('assert/strict');
const buildUpstreamGraph = require('../../src/galaxy/utils/upstreamGraph');
const { followPath, traceBranch, visibleGraph } = require('../../src/galaxy/utils/lineageBranches');
const layout = require('../../src/galaxy/utils/lineageLayout');

function snapshot(outLinks, metadata = []) {
  const labels = outLinks.map((_, id) => 'model/' + id);
  const raw = { labels, outLinks };
  return { getRawData: () => raw, getNodeData: id => metadata[id] || {} };
}

// Two paths to model/3 share the last hop to model/5. Model/6 is downstream.
const graph = snapshot([[1, 2, 1, 0], [3], [4], [5], [3], [], [0]], [
  { tags: ['base_model:merge:model/1', 'base_model:missing', 'license:other'] },
  { license: 'None', fixed_license: 'mit' }
]);
const raw = graph.getRawData();
raw.linkTypes = ['MERGE', 'ADAPTER', 'FINETUNE'];
raw.linkData = new Int32Array([0, 1, 0, 0, 2, 0, 1, 3, 1, 2, 4, 2, 3, 5, 2, 6, 0, 1]);
const lineage = buildUpstreamGraph(graph, 0);
assert.deepEqual(lineage.edges.map(e => [e.source, e.target, e.method]), [
  [0, 1, 'MERGE'], [0, 2, 'MERGE'], [1, 3, 'ADAPTER'],
  [2, 4, 'FINETUNE'], [3, 5, 'FINETUNE'], [4, 3, 'UNKNOWN']
]);
assert.deepEqual(lineage.unlinked, [{ child: 'model/0', model: 'missing' }]);
assert.equal(lineage.nodes[0].license, 'other');
assert.equal(lineage.nodes[1].license, 'N/A');

// A branch must not absorb siblings just because they share an ancestor.
assert.deepEqual(traceBranch(lineage, 1), {
  nodes: new Set([0, 1, 3, 5]),
  edges: new Set(['0:1', '1:3', '3:5'])
});
assert.deepEqual(followPath(lineage, 5), [0, 1, 3, 5]);
assert.deepEqual(followPath(lineage, 5, 2), [0, 2, 4, 3, 5]);
const pinned = { source: 4, target: 3 };
assert.deepEqual(followPath(lineage, 5, null, pinned), [0, 2, 4, 3, 5]);
assert.deepEqual(followPath(lineage, 5, 1, pinned), []);
assert.deepEqual(followPath(lineage, 5, null, { source: 3, target: 4 }), []);

// Folding one branch changes the shortest distance without changing the snapshot.
const folded = visibleGraph(lineage, new Set([1]));
const shared = folded.nodes.find(n => n.id === 3);
assert.equal(shared.level, 3);
assert.equal(shared.childCount, 1);
assert.deepEqual(followPath(folded, 5), [0, 2, 4, 3, 5]);
assert.deepEqual(followPath(visibleGraph(lineage, new Set([1, 2])), 5), []);
assert.deepEqual(visibleGraph(lineage), lineage);
assert.equal(lineage.nodes.find(n => n.id === 3).level, 2);

// A drawing row can be deeper than the shortest path to a shared ancestor.
const diagram = layout(lineage);
assert.equal(diagram.cyclic, false);
assert.equal(diagram.nodes.find(n => n.item.id === 3).rank, 3);
assert.equal(diagram.edges.find(e => e.item.source === 3).hop, null);

// A cycle must not allow a route to revisit the target via another branch.
const cycle = buildUpstreamGraph(snapshot([[1], [2, 3], [0, 4], [], []]), 2);
assert.deepEqual(followPath(cycle, 3, 0), [2, 0, 1, 3]);
assert.deepEqual(followPath(cycle, 4, 0), []);
assert.equal(traceBranch(cycle, 0).nodes.has(4), false);
const cyclic = layout(cycle);
assert.equal(cyclic.cyclic, true);
assert.equal(cyclic.edges.length, cycle.edges.length);
assert.ok(cyclic.edges.every(e => e.path && e.overview && e.arrow));

console.log('Lineage regression checks passed.');
