"""Generate the static UTC correction for one known bad snapshot. Requires ijson."""
import argparse
from datetime import datetime, timezone
import hashlib
from itertools import zip_longest
import json
from pathlib import Path
import struct

import ijson

BLOCK_SIZE = 16384


def hash_block(rows):
    raw = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()


def generate(legacy, repaired, labels, output):
    seconds = bytearray()
    block, hashes = [], []
    with legacy.open('rb') as old_file, repaired.open('rb') as new_file, labels.open('rb') as names:
        records = zip_longest(ijson.kvitems(old_file, ''), ijson.kvitems(new_file, ''), ijson.items(names, 'item'))
        for i, (old, new, name) in enumerate(records):
            if not old or not new or old[0] != str(i) or new[0] != str(i) or old[1]['model_id'] != name:
                raise ValueError('Node or label order mismatch at index {}'.format(i))
            row, fixed = old[1], new[1]
            old_date = row.pop('createdAt')
            new_date = fixed.pop('createdAt')
            if row != fixed or not row.get('originalId') or not name:
                raise ValueError('Non-date fields differ at index {}'.format(i))
            dt = datetime.strptime(new_date, '%Y-%m-%dT%H:%M:%S.000Z').replace(tzinfo=timezone.utc)
            stamp = int(dt.timestamp())
            expected = datetime.fromtimestamp(stamp // 1000, timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
            if old_date != expected or dt.year < 2000:
                raise ValueError('Inconsistent legacy timestamp at index {}'.format(i))
            seconds.extend(struct.pack('<I', stamp))
            block.append([row['originalId'], name, old_date])
            if len(block) == BLOCK_SIZE:
                hashes.append(hash_block(block))
                block.clear()
    if not seconds:
        raise ValueError('Empty snapshot')
    if block:
        hashes.append(hash_block(block))
    manifest = {
        'graph': 'my_model_galaxy',
        'version': 'v1_updated_links',
        'count': len(seconds) // 4,
        'blockSize': BLOCK_SIZE,
        'blockSha256': hashes,
        'fileSha256': hashlib.sha256(seconds).hexdigest()
    }
    output.mkdir(parents=True, exist_ok=False)
    (output / 'created_at.bin').write_bytes(seconds)
    (output / 'manifest.json').write_bytes((json.dumps(manifest, indent=2) + '\n').encode('utf-8'))
    print(manifest['count'], manifest['fileSha256'])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    for arg in ['legacy', 'repaired', 'labels', 'output']:
        parser.add_argument(arg, type=Path)
    generate(**vars(parser.parse_args()))
