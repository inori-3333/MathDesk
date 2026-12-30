#!/usr/bin/env python3
"""Package an audited state as first-install content, without account/session data."""
import hashlib
import json
import shutil
import sys
from pathlib import Path

state_path, attachments = map(Path, sys.argv[1:3])
assets = Path('app/src/main/assets')
state = json.loads(state_path.read_text())
questions = [q for q in state['questions'] if not q.get('deleted')]
copied = {}

def bundle(value):
    if isinstance(value, dict):
        return {k: bundle(v) for k, v in value.items()}
    if isinstance(value, list):
        return [bundle(v) for v in value]
    if isinstance(value, str) and value.startswith('local/'):
        source = attachments / value
        if not source.is_file():
            raise ValueError(f'Missing attachment: {source}')
        folder = 'sources' if source.suffix.lower() in ('.pdf', '.doc', '.docx') else 'questions'
        target = f'{folder}/{source.name}'
        if target not in copied:
            data = source.read_bytes()
            destination = assets / target
            if destination.exists() and destination.read_bytes() != data:
                raise ValueError(f'Conflicting asset: {target}')
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, destination)
            copied[target] = hashlib.sha256(data).hexdigest()
        return target
    return value

for q in questions:
    q['history'] = []
    q['ai'] = []
    for key in ('autoTags', 'autoReview', 'duplicateCheck', 'updated'):
        q.pop(key, None)

catalog = json.loads((assets / 'sources.json').read_text()) + state.get('sources', [])
sources = []
for path in dict.fromkeys(q['sourcePath'] for q in questions):
    question = next(q for q in questions if q['sourcePath'] == path)
    source = next((s for s in catalog if s['path'] == path), {})
    sources.append({
        'id': source.get('id') or question.get('sourceId') or hashlib.sha256(path.encode()).hexdigest()[:16],
        'name': question.get('sourceFile') or source.get('name'),
        'path': path,
        'title': question['source'],
        'year': question['year'], 'region': question['region'], 'exam': question['exam'],
        'folder': question['year'] + question['exam'], 'status': '已录入',
    })
questions, sources = bundle(questions), bundle(sources)
for name, content in [('seed.json', questions), ('sources.json', sources)]:
    (assets / name).write_text(json.dumps(content, ensure_ascii=False, separators=(',', ':')))
print(json.dumps({'questions': len(questions), 'sources': len(sources), 'copiedAssets': len(copied),
                  'assetSha256': copied}, ensure_ascii=False, indent=2))
