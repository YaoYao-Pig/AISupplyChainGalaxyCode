import Promise from 'bluebird';

// Only this exporter snapshot needs recovery. Hash one block at a time to avoid
// constructing another string containing nearly a million model identifiers.
export default function recoverTimeline(snapshot, manifest, loadFile, subtle) {
  const { name, version, labels, nodes } = snapshot;
  const { count, blockSize, blockSha256, fileSha256 } = manifest;
  const first = nodes && nodes[0] && nodes[0].createdAt;
  if (name !== manifest.graph || version !== manifest.version ||
      !Array.isArray(labels) || labels.length !== count ||
      typeof first !== 'string' || first.slice(0, 5) !== '1970-') {
    return Promise.resolve(null);
  }

  function sha256(bytes) {
    return subtle.digest('SHA-256', bytes).then(buffer =>
      Array.from(new Uint8Array(buffer), byte => ('0' + byte.toString(16)).slice(-2)).join(''));
  }

  function verifyBlock(start) {
    const end = Math.min(start + blockSize, count);
    const rows = [];
    for (let i = start; i < end; i++) {
      const row = nodes[i];
      if (!row || labels[i] !== row.model_id) throw new Error('Model order mismatch');
      rows.push([row.originalId, row.model_id, row.createdAt]);
    }
    return sha256(new TextEncoder().encode(JSON.stringify(rows))).then(hash => {
      if (hash !== blockSha256[start / blockSize]) throw new Error('Snapshot mismatch');
      if (end < count) return verifyBlock(end);
      return loadFile();
    });
  }

  return Promise.resolve().then(() => {
    if (!subtle) throw new Error('SHA-256 unavailable');
    if (Object.keys(nodes).length !== count) throw new Error('Node count mismatch');
    return verifyBlock(0);
  }).then(buffer => {
    if (!buffer || buffer.byteLength !== 4 * count) throw new Error('Invalid UTC file length');
    return sha256(buffer).then(hash => {
      if (hash !== fileSha256) throw new Error('UTC checksum mismatch');
      return new DataView(buffer);
    });
  }).catch(error => {
    // A missing optional file must not prevent loading the rest of the graph.
    console.warn('[Timeline] Using original dates:', error.message || error);
    return null;
  });
}
