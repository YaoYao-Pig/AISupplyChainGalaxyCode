// Records are normalized to UTC ISO in service/graph. Index the immutable snapshot once.
const cache = new WeakMap();
const DAY = 86400000;

export default function timelineIndex(nodes) {
  if (cache.has(nodes)) return cache.get(nodes);
  const days = new Set();
  const times = new Float64Array(nodes.length);
  for (let i = 0; i < nodes.length; ++i) {
    const stamp = nodes[i] && nodes[i].createdAt;
    const time = stamp ? Date.parse(stamp) : NaN;
    times[i] = time;
    if (Number.isFinite(time)) days.add(Math.floor(time / DAY));
  }
  // Use the last millisecond of each represented UTC day, including its last model.
  const dates = Array.from(days).sort((a, b) => a - b).map(d => new Date((d + 1) * DAY - 1));
  const index = { times, dates };
  cache.set(nodes, index);
  return index;
}
