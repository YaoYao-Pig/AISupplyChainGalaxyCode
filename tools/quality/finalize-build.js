// The deploy workflow uploads build/* only. Check the asset referenced by this
// bundle (a previous build may have left other hashes in the same directory).
const fs = require('fs');
const crypto = require('crypto');
const manifest = require('../../hf-data/timeline/manifest.json');
const app = fs.readFileSync('build/app.js', 'utf8');
const asset = app.match(/timeline-[a-f0-9]+\.bin/);
if (!asset) throw new Error('Timeline asset reference missing from app.js');
const bytes = fs.readFileSync('build/' + asset[0]);
if (bytes.length !== manifest.count * 4 ||
    crypto.createHash('sha256').update(bytes).digest('hex') !== manifest.fileSha256) {
  throw new Error('Timeline asset does not match the release manifest');
}
for (const file of ['sigma.min.js', 'sigma.layout.forceAtlas2.min.js']) {
  fs.copyFileSync('src/vendor/' + file, 'build/' + file);
}
fs.copyFileSync('src/index.html', 'build/index.html');
console.log('Verified timeline asset', asset[0], manifest.count, 'timestamps');
