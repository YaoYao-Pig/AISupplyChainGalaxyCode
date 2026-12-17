# UTC recovery for the v1_updated_links snapshot

The legacy exporter divided Unix seconds by 1000 and truncated fractions. This placed all 907,647 creation dates on January 20–21, 1970. Rounding lost the original seconds, so rescaling the bad dates cannot recover them.

## Deployment

The checked-in `created_at.bin` contains exactly one unsigned 32-bit little-endian Unix second per numeric node index (3,630,588 bytes). It contains no names, model cards, credentials or weights. The manifest identifies one legacy graph and snapshot. Webpack bundles the manifest in app.js and emits a content-addressed `timeline-*.bin` beside it. The final build check verifies that the asset referenced in the compiled bundle matches the manifest.

Run the existing `npm run build` with the production data URL set as usual. Publish all of `build/*` together. The browser must be able to fetch the binary from the same static site as app.js over HTTPS or localhost. No server-side data refresh, Python, or regeneration is needed for the current snapshot. Existing cached pages may require a refresh.

The loader validates graph name, selected version, node count, and labels. In numeric index order, it hashes blocks of 16,384 rows containing `[originalId, model_id, createdAt]` as compact JSON encoded in UTF-8. All block hashes and the binary SHA-256 must match before any corrected date is used. Hashing overlaps the remaining graph requests. No data is written back to the API. A different graph, reordered identifiers, or a corrected snapshot cannot receive these dates. A missing asset, checksum mismatch, timeout or unavailable Web Crypto leaves the original dates in place and does not block graph loading.

On the matching legacy snapshot, one binary request should return 200, the timeline should span 2022-03-02 through 2026-03-03, and it should expose 1,463 active UTC days. Verify filtering, closing, and reopening. Restoring the previous frontend reverts the correction. Clients that load only the raw API still see the old dates until the source is replaced.

## Provenance and optional regeneration

The original timestamps were matched to the public graph by model name and checked against the defective export. These SHA-256 digests identify the two local inputs, which are not shipped with the frontend.

| File | SHA-256 |
| --- | --- |
| Legacy nodeData.json | `ddb4faf6f47c1092f691a0374e8abd106c041b97eec2ec63a79ba9ea3260e749` |
| Corrected nodeData.json | `c878f2e722051ca9ef480e44932ef38c88a9cacaa63378a32f9bebf04e284035` |

For maintainers with the matching original source array and the `ijson` Python package, run from the repository root with fresh output paths.

```sh
python hf-data/dataTransfer/repair_created_at.py source.json nodeData.json nodeData.fixed.json
python hf-data/timeline/generate.py nodeData.json nodeData.fixed.json labels.json regenerated
```

Compare the generated manifest and binary with the checked-in files. The generator checks numeric order, model identity, all other node fields and the legacy timestamp conversion. Do not regenerate this overlay for future snapshots that already contain valid dates. New exports use the corrected converter.

## Regression tests

```sh
node --test tests/timeline.cjs tests/timeline-recovery.cjs
python -m pytest -q tests
npm run check:vibe
```
