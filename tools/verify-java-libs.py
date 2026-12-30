"""Verify vendored Maven artifacts against the recorded SHA-256 lock."""
import hashlib, json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent / 'app/libs'
manifest = json.loads((root / 'manifest.json').read_text())
assert {p.name for p in root.glob('*.jar')} == {x['file'] for x in manifest}, 'Unexpected or missing Java dependency'
for item in manifest:
    if hashlib.sha256((root / item['file']).read_bytes()).hexdigest() != item['sha256']:
        raise SystemExit('Java dependency checksum mismatch: ' + item['file'])
print('Verified Java dependency checksums')
