// node --test tests/timeline*.cjs
process.env.BABEL_DISABLE_CACHE = '1';
require('babel-core/register');
const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash, webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const graph = require('../src/galaxy/service/graph.js');
const recover = require('../src/galaxy/service/timelineRecovery.js');
const sha = data => createHash('sha256').update(data).digest('hex');

function fixture() {
  const stamps = [1646263744, 1709251199, 1771925965];
  const labels = ['example/a', 'test/中文', 'example/a'];
  const nodes = {};
  const bytes = new ArrayBuffer(stamps.length * 4);
  const rows = stamps.map((stamp, i) => {
    const originalId = 'id' + i;
    const createdAt = new Date(Math.floor(stamp / 1000) * 1000).toISOString();
    nodes[i] = { originalId, model_id: labels[i], createdAt };
    new DataView(bytes).setUint32(i * 4, stamp, true);
    return [originalId, labels[i], createdAt];
  });
  const meta = {graph: 'example', version: 'v1', count: stamps.length, blockSize: 2,
    blockSha256: [rows.slice(0, 2), rows.slice(2)].map(block => sha(JSON.stringify(block))),
    fileSha256: sha(new Uint8Array(bytes))};
  const snapshot = { name: meta.graph, version: meta.version, labels, nodes };
  return {snapshot, meta, bytes, stamps};
}

test('the release binary is complete and matches the embedded manifest', () => {
  const meta = require('../hf-data/timeline/manifest.json');
  const bytes = readFileSync(require.resolve('../hf-data/timeline/created_at.bin'));
  assert.equal(meta.count, 907647);
  assert.equal(meta.blockSha256.length, Math.ceil(meta.count / meta.blockSize));
  assert.equal(bytes.length, meta.count * 4);
  assert.equal(sha(bytes), meta.fileSha256);
  assert.equal(bytes.readUInt32LE(), 1771925965);
  const days = new Set();
  for (let i = 0; i < bytes.length; i += 4) days.add(Math.floor(bytes.readUInt32LE(i) / 86400));
  const sorted = [...days].sort((a,b) => a-b);
  assert.equal(days.size, 1463);
  assert.equal(new Date(sorted[0]*86400000).toISOString().slice(0,10), '2022-03-02');
  assert.equal(new Date(sorted.at(-1)*86400000).toISOString().slice(0,10), '2026-03-03');
});

test('correction happens only in normalized records, for dictionaries and arrays', async () => {
  for (const asArray of [true, false]) {
    const {snapshot, meta, bytes, stamps} = fixture();
    if (asArray) snapshot.nodes = Object.values(snapshot.nodes);
    const original = JSON.stringify(snapshot);
    const view = await recover(snapshot, meta, () => Promise.resolve(bytes), webcrypto.subtle);
    const result = graph({ labels: snapshot.labels, nodeData: snapshot.nodes }, view).getRawData();
    assert.deepEqual(result.nodeData.map(row => row.createdAt), stamps.map(s => new Date(s*1000).toISOString()));
    assert.equal(JSON.stringify(snapshot), original);
  }
});

test('new or different snapshots skip the asset, including a mismatch in the last block', async () => {
  for (const change of [
    s => { s.name = 'other'; }, s => { s.version = 'v2'; },
    s => { s.nodes[0].createdAt = '2025-01-01'; },
    s => { s.nodes[2].createdAt = '2024-04-05'; },
    s => { s.nodes[2].model_id = s.labels[2] = 'other/model'; },
    s => { s.nodes[2].originalId = 'different'; },
    s => { s.labels.reverse(); s.labels[1] = 'wrong'; },
    s => { [s.nodes[0], s.nodes[2]] = [s.nodes[2], s.nodes[0]]; },
    s => { delete s.nodes[2]; }
  ]) {
    const {snapshot, meta, bytes} = fixture();
    change(snapshot);
    let calls = 0;
    const result = await recover(snapshot, meta, () => { calls++; return bytes; }, webcrypto.subtle);
    assert.equal(result, null);
    assert.equal(calls, 0);
  }
});

test('an unavailable, truncated, or corrupt overlay never breaks graph loading', async () => {
  const {snapshot, meta, bytes} = fixture();
  for (const load of [() => Promise.reject(new Error('timeout')), () => bytes.slice(0, 4),
                     () => new ArrayBuffer(bytes.byteLength)]) {
    const view = await recover(snapshot, meta, load, webcrypto.subtle);
    assert.equal(view, null);
    const result = graph({ nodeData: snapshot.nodes }, view);
    assert.equal(result.getNodeData(0).createdAt, snapshot.nodes[0].createdAt);
  }
  assert.equal(await recover(snapshot, meta, () => bytes, null), null);
});
