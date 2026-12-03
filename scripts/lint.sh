#!/usr/bin/env bash
# Syntax check for every module and test, plus a parse of each file a loader or a tool has
# to read: the patch layer as YAML, the published manifest and the locale dictionaries as
# JSON. It needs node and python3 only — no dependency tree — so it runs before `npm ci`.
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
status=0

for f in "$root"/packages/@rkfg/*/*.js "$root"/packages/@rkfg/*/lib/*.js "$root"/test/*.js "$root"/test/*.mjs; do
  [[ -f $f ]] || continue
  node --check "$f" || { echo "syntax: $f" >&2; status=1; }
done

python3 - "$root" <<'PARSE' || status=1
import json, pathlib, sys
import yaml

root = pathlib.Path(sys.argv[1])
problems = []

for patch in sorted(root.glob('packages/@rkfg/*/cordis.patch.yml')):
    try:
        rows = yaml.safe_load(patch.read_text())
    except Exception as error:
        problems.append(f'{patch.relative_to(root)}: {error}')
        continue
    if not isinstance(rows, list) or not rows:
        problems.append(f'{patch.relative_to(root)}: the patch layer is empty or not a list')

for manifest in sorted(root.glob('packages/@rkfg/*/package.json')) + [root / 'package.json']:
    try:
        json.loads(manifest.read_text())
    except Exception as error:
        problems.append(f'{manifest.relative_to(root)}: {error}')

for locale in sorted(root.glob('packages/@rkfg/*/locale/*.json')):
    try:
        data = json.loads(locale.read_text())
    except Exception as error:
        problems.append(f'{locale.relative_to(root)}: {error}')
        continue
    if not isinstance(data.get('meta'), dict):
        problems.append(f'{locale.relative_to(root)}: has no "meta" object')

print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
PARSE

exit $status
