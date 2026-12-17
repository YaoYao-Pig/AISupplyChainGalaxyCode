// Run with Node 18 after npm ci. Use the actual graph normalizer, event bus and store.
process.env.BABEL_DISABLE_CACHE = '1';
require('babel-core/register');
const test = require('node:test');
const assert = require('node:assert/strict');
const graph = require('../src/galaxy/service/graph.js');
const index = require('../src/galaxy/utils/timelineIndex.js');
const events = require('../src/galaxy/service/appEvents.js');
let currentGraph, loading = false;
const scene = require.resolve('../src/galaxy/store/sceneStore.js');
require.cache[scene] = { loaded: true, exports: { getGraph: () => currentGraph, isLoading: () => loading } };
const store = require('../src/galaxy/store/timelineStore.js');
const state = store.getState();

test('seconds, milliseconds and ISO values use the same UTC day', () => {
  const stamp = Date.UTC(2024, 1, 29, 23, 59, 59);
  const values = [stamp / 1000, stamp, String(stamp / 1000), [String(stamp)],
    '2024-03-01T07:59:59.999+08:00', stamp + 1000, 'bad', null, Infinity];
  const nodeData = Object.fromEntries(values.map((createdAt, i) => [i, { createdAt }]));
  const nodes = graph({ nodeData }).getRawData().nodeData;
  const result = index(nodes);
  assert.equal(index(nodes), result);
  assert.deepEqual([...result.times.slice(0, 4)], Array(4).fill(stamp));
  assert.deepEqual(result.dates.map(d => d.toISOString()),
    ['2024-02-29T23:59:59.999Z', '2024-03-01T23:59:59.999Z']);
  assert.equal(result.times.filter(t => t <= result.dates[0]).length, 5);
  assert.equal(result.times.filter(Number.isNaN).length, 3);
});

test('playback, fast close, selection, graph replacement and single-day graphs', () => {
  const original = { setInterval, clearInterval, setTimeout, clearTimeout };
  const ticks = new Set(), pending = new Set(), updates = [];
  const record = date => updates.push(date && date.toISOString());
  const run = callbacks => [...callbacks].forEach(fn => fn());
  const flush = () => { run(pending); pending.clear(); };
  events.timelineChanged.on(record);
  try {
    global.setTimeout = fn => { pending.add(fn); return fn; };
    global.clearTimeout = fn => pending.delete(fn);
    global.setInterval = fn => { ticks.add(fn); return fn; };
    global.clearInterval = fn => ticks.delete(fn);
    const nodeData = ['2024-01-31', '2024-02-29', '2024-03-01', '2024-03-29']
      .map(createdAt => ({ createdAt }));
    currentGraph = graph({ nodeData });
    events.graphDownloaded.fire();
    events.toggleTimeline.fire();
    events.togglePlay.fire();
    flush();
    assert.equal(state.currentDate, '2024-01-31');
    run(ticks);
    flush();
    assert.equal(updates.at(-1), '2024-02-29T23:59:59.999Z');
    run(ticks);
    flush();
    assert.equal(state.currentDate, '2024-03-29');
    assert.equal(state.isPlaying, false);
    assert.equal(ticks.size, 0);
    store.setCurrentIndex(0);
    events.toggleTimeline.fire();
    assert.equal(pending.size, 0);
    assert.equal(updates.at(-1), null);
    for (const event of [events.selectNode, events.downloadGraphRequested]) {
      events.toggleTimeline.fire();
      events.togglePlay.fire();
      event.fire();
      assert.equal(ticks.size + pending.size, 0);
      assert.equal(state.enabled, false);
      assert.equal(updates.at(-1), null);
    }
    loading = true;
    events.toggleTimeline.fire();
    assert.equal(state.enabled, false);
    loading = false;
    currentGraph = graph({ nodeData: [nodeData[0], nodeData[0]] });
    events.graphDownloaded.fire();
    events.toggleTimeline.fire();
    assert.equal(state.totalSteps, 1);
    assert.equal(state.enabled, false);
  } finally {
    events.timelineChanged.off(record);
    Object.assign(global, original);
  }
});
