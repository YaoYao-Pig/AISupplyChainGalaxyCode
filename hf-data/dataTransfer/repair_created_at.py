"""Repair legacy AISCG creation dates in-place *within a new file*, without reindexing.

Requires ijson. Input is the source.json record array used for the snapshot,
not a new sample. Refuse missing, ambiguous, or inconsistent matches.
"""
import argparse
import hashlib
import json
import mmap
import re
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path

import ijson

DATE = re.compile(rb'"createdAt"\s*:\s*"([^"]+)"')


def iso(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')


def digest(path):
    with path.open('rb') as f:
        h = hashlib.sha256()
        for buf in iter(lambda: f.read(2**20), b''):
            h.update(buf)
        return h.hexdigest()


def repair(source, nodes, output):
    if output.exists():
        raise FileExistsError(output)
    with nodes.open('rb') as f:
        wanted = {r['model_id']: None for _, r in ijson.kvitems(f, '')}
    if not wanted:
        raise ValueError('Empty node table')
    print('Unique model IDs:', len(wanted), flush=True)
    with source.open('rb') as f:
        for r in ijson.items(f, 'item'):
            name = r.get('id')
            if name not in wanted:
                continue
            sec = r['createdAt']
            if not isinstance(sec, int) or not 10**9 <= sec < 10**10:
                raise ValueError('Expected integer Unix seconds for ' + name)
            if wanted[name] not in (None, sec):
                raise ValueError('Conflicting timestamps for ' + name)
            wanted[name] = sec
    missing = [k for k, v in wanted.items() if v is None]
    if missing:
        raise ValueError('Unmatched IDs: {} including {}'.format(len(missing), missing[:4]))
    years, days = Counter(), Counter()
    fixed = 0
    patches = []
    before = digest(nodes)
    with nodes.open('rb') as scan, nodes.open('rb') as f, mmap.mmap(f.fileno(), 0, access=mmap.ACCESS_READ) as raw:
        offset = 0
        for key, r in ijson.kvitems(scan, ''):
            match = DATE.search(raw, offset)
            old = r['createdAt']
            if not match or match[1].decode('ascii') != old:
                raise ValueError('Unexpected createdAt format at node ' + key)
            offset = match.end()
            sec = wanted[r['model_id']]
            new = iso(sec)
            if old != new:
                if old != iso(sec // 1000):
                    raise ValueError('Date inconsistent with legacy export at node ' + key)
                patches.append((match.start(1), new.encode('ascii')))
                fixed += 1
            years[new[:4]] += 1
            days[new[:10]] += 1
        if DATE.search(raw, offset) is not None:
            raise ValueError('Extra createdAt field')
        with output.open('xb') as out:
            pos = 0
            for index, value in patches:
                out.write(raw[pos:index])
                out.write(value)
                pos = index + len(value)
            out.write(raw[pos:])
    if nodes.stat().st_size != output.stat().st_size or digest(nodes) != before:
        raise ValueError('Length or input changed. Do not publish.')
    return dict(nodes=sum(years.values()), changed=fixed, by_year=dict(sorted(years.items())),
                days=len(days), first=iso(min(wanted.values())), last=iso(max(wanted.values())),
                original_sha256=before, repaired_sha256=digest(output))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('source', 'nodes', 'output'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    print(json.dumps(repair(args.source, args.nodes, args.output), indent=2))
