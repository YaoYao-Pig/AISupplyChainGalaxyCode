"""Regression checks for the HF export and the optional legacy data repair."""
import json
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'hf-data' / 'dataTransfer'))
from convert import convert_timestamp_to_iso


def test_hf_dates():
    expected = '2024-02-29T23:59:59.000Z'
    for value in (1709251199, 1709251199000, '1709251199', '1709251199000',
                  '2024-03-01T07:59:59+08:00', expected):
        assert convert_timestamp_to_iso(value) == expected
    assert convert_timestamp_to_iso(1709251199987) == '2024-02-29T23:59:59.987Z'
    for bad in (None, True, '', 'invalid', float('inf'), float('nan')):
        assert convert_timestamp_to_iso(bad) is None


def test_legacy_repair_preserves_bytes_and_rejects_unsafe_input(tmp_path):
    pytest.importorskip('ijson')
    from repair_created_at import repair, iso
    source, nodes, output = (tmp_path / name for name in ('source', 'nodes', 'output'))
    seconds = 1709251199
    record = {'id': 'hf/m', 'createdAt': seconds}
    old = iso(seconds // 1000)
    original = json.dumps({'2': {'model_id': 'hf/m', 'createdAt': old, 'extra': [None]}},
                          indent=2).encode()
    nodes.write_bytes(original)
    for bad in ([], [record, dict(record, createdAt=seconds+1)], [dict(record, createdAt=seconds+1000)]):
        source.write_text(json.dumps(bad))
        with pytest.raises(ValueError):
            repair(source, nodes, output)
        assert not output.exists()
    source.write_text(json.dumps([record, record]))
    assert repair(source, nodes, output)['changed'] == 1
    assert nodes.read_bytes() == original
    assert output.read_bytes() == original.replace(old.encode(), iso(seconds).encode())
    with pytest.raises(FileExistsError):
        repair(source, nodes, output)
