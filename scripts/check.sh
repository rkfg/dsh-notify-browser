#!/usr/bin/env bash
# Main verification contour for @rkfg/dsh-notify-browser. Everything stays inside the
# repository: DSH_HOME points at .dsh-test, the harness runs on its own port, and the live
# profile is never touched.
#
#   ./scripts/check.sh
#   DSH_EXPECT_BOOT_FAILURE=1 ./scripts/check.sh   # prove the boot gate can fail
#
# Requires the pinned dependency tree of this workspace (`npm ci`) for the boot contour; the
# static checks and the browser-bundle test run without it.
set -uo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
export DSH_HOME="$root/.dsh-test"
pkg='@rkfg/dsh-notify-browser'
box="$root/packages/@rkfg/dsh-notify-browser"
profiles="$DSH_HOME/profiles"
port=${DSH_TEST_PORT:-3183}

echo "### syntax"
bash "$root/scripts/lint.sh" || exit 1

# Published code is English: comments, log lines and test output alike. Cyrillic belongs to
# the locale dictionaries and to the Russian README, nowhere else.
echo
echo "### language"
python3 - "$root" <<'LANG'
import pathlib, re, sys
root = pathlib.Path(sys.argv[1])
skip = {'.git', '.dsh-test', 'node_modules'}
cyrillic = re.compile(r'[\u0400-\u04ff]')
allowed_suffixes = ('.js', '.mjs', '.sh', '.yml', '.yaml', '.json', '.md', '.svg')
problems = []
for path in sorted(root.rglob('*')):
    if not path.is_file() or skip & set(path.parts):
        continue
    if path.name == 'README.ru.md' or 'locale' in path.parts:
        continue
    if path.suffix not in allowed_suffixes:
        continue
    try:
        lines = path.read_text().splitlines()
    except UnicodeDecodeError:
        continue
    for number, line in enumerate(lines, 1):
        if cyrillic.search(line):
            problems.append(f'{path.relative_to(root)}:{number}: {line.strip()[:70]}')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
LANG
language_status=$?

# A paragraph between the header separator and the body rows silently splits a Markdown
# table in two, and the rows then render as plain text.
echo
echo "### markdown tables"
python3 - "$root" <<'TABLE'
import pathlib, re, sys
root = pathlib.Path(sys.argv[1])
skip = {'.git', '.dsh-test', 'node_modules'}
separator = re.compile(r'^\|[\s:|-]+\|$')
problems = []
for path in sorted(root.rglob('*.md')):
    if skip & set(path.parts):
        continue
    lines = path.read_text().splitlines()
    start = None
    for number in range(len(lines) + 1):
        row = number < len(lines) and lines[number].lstrip().startswith('|')
        if row and start is None:
            start = number
        elif not row and start is not None:
            block = lines[start:number]
            if len(block) < 2 or not separator.match(block[1].strip()):
                problems.append(f'{path.relative_to(root)}:{start + 1}: a table block needs its header and separator')
            start = None
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
TABLE
table_status=$?

# The Russian docs address the reader with the plural form. The word forms below are the
# informal ones that slipped into drafts before; they are listed escaped so this file stays
# English.
echo
echo "### russian wording"
python3 - "$root" <<'WORDS'
import pathlib, re, sys
root = pathlib.Path(sys.argv[1])
skip = {'.git', '.dsh-test', 'node_modules'}
forbidden = [
    (re.compile(r'\b\u0442\u044b\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0442\u0435\u0431\u044f\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0442\u0435\u0431\u0435\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0442\u0432\u043e\u0439\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0442\u0432\u043e\u044f\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0442\u0432\u043e\u0438\b', re.I), 'informal address: address the reader with the plural form'),
    (re.compile(r'\b\u0434\u043e\u0431\u0430\u0432\u044c\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0441\u043e\u0437\u0434\u0430\u0439\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u043f\u0440\u043e\u0432\u0435\u0440\u044c\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u043e\u0442\u043a\u0440\u043e\u0439\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u043d\u0430\u0436\u043c\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0447\u0438\u0442\u0430\u0439\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0441\u043c\u043e\u0442\u0440\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0432\u044b\u0431\u0438\u0440\u0430\u0439\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0437\u0430\u043f\u0443\u0441\u0442\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0443\u0434\u0430\u043b\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0432\u043a\u043b\u044e\u0447\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u0437\u0430\u043c\u0435\u043d\u0438\b', re.I), 'imperative is informal: use the plural form'),
    (re.compile(r'\b\u043f\u0438\u0448\u0438\b', re.I), 'imperative is informal: use the plural form'),
]
problems = []
for path in sorted(root.rglob('*.ru.md')):
    if skip & set(path.parts):
        continue
    for number, line in enumerate(path.read_text().splitlines(), 1):
        for pattern, why in forbidden:
            if pattern.search(line):
                problems.append(f'{path.relative_to(root)}:{number}: {why}: {line.strip()[:60]}')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
WORDS
russian_status=$?

# `npm publish --workspace <name>` only finds a package when the root workspaces glob
# reaches it, so a moved directory has to stay inside the glob.
echo
echo "### workspace wiring"
python3 - "$root" <<'WS'
import glob, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
patterns = json.loads((root / 'package.json').read_text()).get('workspaces', [])
covered = {str(pathlib.Path(m).resolve()) for pattern in patterns for m in glob.glob(str(root / pattern))}
found = {str(path.parent.resolve()): path.parent.name for path in root.glob('packages/**/package.json')}
problems = []
for directory, name in sorted(found.items()):
    if directory not in covered:
        problems.append(f'{pathlib.Path(directory).relative_to(root)} ({name}) is outside the workspaces globs {patterns}')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
WS
workspace_status=$?

# The harness family is versioned per package: cordis, cosmokit and schemastery carry their
# own numbers, only dsh-* follow the harness release. A pin copied from the harness version
# does not exist in the registry, and `dsh plugin add` fails with ERR_PNPM_NO_MATCHING_VERSION.
# Every imported package must also be declared by the package that imports it — this package
# imports nothing outside the Node builtins, so an undeclared dependency here would mean a
# module was added without a manifest change.
echo
echo "### dependency pins"
python3 - "$root" <<'DEPS'
import json, pathlib, re, subprocess, sys
root = pathlib.Path(sys.argv[1])
imported = re.compile(r"from '(@deepseek-ai/[a-z-]+)'")
problems, notes = [], []
cache = {}


def published(name, version):
    if (name, version) in cache:
        return cache[(name, version)]
    result = subprocess.run(['npm', 'view', name, 'versions', '--json'], capture_output=True, text=True)
    if result.returncode != 0:
        cache[(name, version)] = None
        return None
    try:
        versions = json.loads(result.stdout)
    except json.JSONDecodeError:
        cache[(name, version)] = None
        return None
    versions = versions if isinstance(versions, list) else [versions]
    cache[(name, version)] = version in versions
    return cache[(name, version)]


for pkg in ('@rkfg/dsh-notify-browser',):
    box = root / 'packages' / pkg
    declared = json.loads((box / 'package.json').read_text()).get('dependencies', {})
    used = set()
    for source in list(box.glob('*.js')) + list((box / 'lib').glob('*.js')):
        used |= set(imported.findall(source.read_text()))
    for name in sorted(used - set(declared)):
        problems.append(f'{pkg}: imports {name} but does not declare it')
    for name, version in sorted(declared.items()):
        answer = published(name, version)
        if answer is None:
            notes.append(f'{pkg}: {name}@{version} not checked (registry unavailable)')
        elif not answer:
            problems.append(f'{pkg}: {name}@{version} does not exist in the registry')

root_dev = json.loads((root / 'package.json').read_text()).get('devDependencies', {})
for name, version in sorted(root_dev.items()):
    answer = published(name, version)
    if answer is None:
        notes.append(f'workspace: {name}@{version} not checked (registry unavailable)')
    elif not answer:
        problems.append(f'workspace: {name}@{version} does not exist in the registry')
for note in notes:
    print(f'note: {note}')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
DEPS
dependency_status=$?

# The manifest is what the Plugin Manager, the locale lookup and the Loader all read, and
# the patch layer resolves through `exports`: a missing key shows up as a row stuck at
# `pending (waiting for service: …)` half a graph away from here.
echo
echo "### manifests and patch-layer references"
python3 - "$root" <<'META'
import json, pathlib, re, sys
root = pathlib.Path(sys.argv[1])
max_icon = 256 * 1024
required_files = ['index.js', 'client.js', 'cordis.patch.yml', 'locale', 'icon.svg', 'README.md', 'README.ru.md']
required_exports = ['.', './client', './package.json', './locale/*.json', './cordis.patch.yml', './icon']
problems = []
for pkg in ('@rkfg/dsh-notify-browser',):
    pkgdir = root / 'packages' / pkg
    data = json.loads((pkgdir / 'package.json').read_text())
    exports = data.get('exports', {})
    for key in required_exports:
        if key not in exports:
            problems.append(f'{pkg}: missing exports key {key}')
        elif not (pkgdir / str(exports[key]).replace('*.json', 'en.json')).exists():
            problems.append(f'{pkg}: exports {key} → {exports[key]}: target does not exist')
    for key in ('./package.json', './locale/*.json'):
        if key not in exports:
            problems.append(f'{pkg}: missing exports key {key}')
    for field, expected in (('engines.node', '>=20'), ('publishConfig.access', 'public')):
        value = data
        for part in field.split('.'):
            value = value.get(part) if isinstance(value, dict) else None
        if value != expected:
            problems.append(f'{pkg}: {field} should be {expected!r}, got {value!r}')
    if not isinstance(data.get('engines', {}).get('dsh'), str) or not data['engines']['dsh'].strip():
        problems.append(f'{pkg}: engines.dsh is missing — it is the compatibility gate `dsh plugin add` reads')
    if data.get('dsh', {}).get('bundle', {}).get('patch') != './cordis.patch.yml':
        problems.append(f"{pkg}: dsh.bundle.patch should point at ./cordis.patch.yml")
    if data.get('dsh', {}).get('client', {}).get('platform') != 'web':
        problems.append(f'{pkg}: dsh.client.platform should be "web"')
    for lang in ('en', 'zh'):
        path = pkgdir / 'locale' / f'{lang}.json'
        if not path.is_file():
            problems.append(f'{pkg}: missing locale/{lang}.json')
            continue
        meta = json.loads(path.read_text()).get('meta', {})
        for field in ('title', 'description'):
            value = meta.get(field)
            if not isinstance(value, str) or not value.strip():
                problems.append(f'{pkg}: locale/{lang}.json field meta.{field} is empty')
    icon = data.get('icon')
    if icon:
        if not isinstance(icon, str) or icon.startswith(('/', 'http')) or '..' in icon:
            problems.append(f'{pkg}: invalid icon path {icon!r}')
        else:
            target = (pkgdir / icon).resolve()
            if not str(target).startswith(str(pkgdir.resolve())):
                problems.append(f'{pkg}: icon outside the package: {icon}')
            elif target.suffix.lower() not in ('.svg', '.png', '.jpg', '.jpeg', '.webp'):
                problems.append(f'{pkg}: unsupported icon format {icon}')
            elif not target.is_file():
                problems.append(f'{pkg}: icon file not found: {icon}')
            elif target.stat().st_size > max_icon:
                problems.append(f'{pkg}: icon larger than 256 KiB: {icon}')
            elif target.suffix.lower() == '.svg' and 'currentColor' not in target.read_text():
                problems.append(f'{pkg}: the icon does not use currentColor, so it cannot follow the theme')
    client_js = pkgdir / 'client.js'
    if client_js.is_file():
        found = re.search(r'__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"', client_js.read_text(), re.S)
        if found is None:
            problems.append(f'{pkg}: client.js has no __ModuleLoader__.load registration with an id')
        elif found.group(1) != data['name']:
            problems.append(f"{pkg}: client module id {found.group(1)!r} does not match the package name {data['name']!r} — the page will not load")
    files = data.get('files', [])
    for needed in required_files:
        if needed not in files:
            problems.append(f'{pkg}: {needed} missing from files')
    for entry in files:
        if not (pkgdir / entry.replace('*.json', 'en.json')).exists():
            problems.append(f'{pkg}: files entry {entry} does not exist')
    index_js = (pkgdir / 'index.js').read_text()
    extra = set(re.findall(r'^export (?:const|function|class|let) (\w+)', index_js, re.M)) - {'name', 'inject', 'Config', 'apply'}
    if extra:
        problems.append(f"{pkg}: index.js exports {sorted(extra)} beyond the Loader four — the Loader drops the entry namespace")
    if re.search(r'^export default', index_js, re.M):
        problems.append(f'{pkg}: index.js has a default export beside the Loader four')
    patch = pkgdir / 'cordis.patch.yml'
    prefix = data['name'] + '/'
    for name in set(re.findall(r'name:\s*([\w@/.-]+)', patch.read_text())):
        if not name.startswith(prefix):
            continue
        key = './' + name[len(prefix):]
        target = exports.get(key)
        if target is None:
            problems.append(f'{pkg}: the patch references {key}, but exports has no such key')
        elif not (pkgdir / target).is_file():
            problems.append(f'{pkg}: {key} → {target}: file does not exist')
    if data['name'] not in patch.read_text():
        problems.append(f"{pkg}: cordis.patch.yml should insert the entry by package name, not by a relative path")
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
META
manifest_status=$?

echo
echo "### YAML of the patch layers"
python3 - "$root" <<'YAML'
import pathlib, sys
import yaml
root = pathlib.Path(sys.argv[1])
problems = []
for pkg in ('@rkfg/dsh-notify-browser',):
    path = root / 'packages' / pkg / 'cordis.patch.yml'
    try:
        rows = yaml.safe_load(path.read_text())
        if not isinstance(rows, list) or not rows:
            problems.append(f'{pkg}: the patch layer is empty or not a list')
    except Exception as error:
        problems.append(f'{pkg}: {error}')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
YAML
[[ $? -eq 0 ]] || manifest_status=1

# The browser half is where every behavior of this package lives, and it is cheap to cover
# without a browser: the bundle touches the environment through `window` and through `ctx`.
echo
echo "### browser bundle (fake window, fake services)"
node "$root/test/browser-bundle.test.mjs" || bundle_status=$?
bundle_status=${bundle_status:-0}

# --- boot contour: rebuilt from scratch on every run -----------------------------------
# The harness CLI is a development dependency of this workspace, and the contour runs the
# copy the lockfile fixed. A missing tree is the one thing this script cannot work around,
# so it says so once, plainly, instead of failing later inside a boot log.
export PATH="$root/node_modules/.bin:$PATH"
if ! command -v dsh >/dev/null; then
  echo
  echo "### boot contour"
  echo "SKIPPED: the harness CLI is not installed — run \`npm ci\` in $root first, then re-run this script." >&2
  boot_status=0
  skip_boot=1
else
  skip_boot=0
fi

make_profile() {
  local name=$1
  shift
  local dir="$profiles/$name"
  rm -rf "$dir"
  mkdir -p "$dir"
  echo '[]' > "$dir/cordis.yml"
  local bundles
  bundles=$(printf '"%s",' "$@" | sed 's/,$//')
  printf '{\n  "name": "dsh-profile-%s",\n  "private": true,\n  "dependencies": {},\n  "dsh": { "profile": { "bundles": [%s] } }\n}\n' "$name" "$bundles" > "$dir/package.json"
  # The package as it is after `dsh plugin add`: the published file set inside the profile's
  # own node_modules, so the patch layer resolves it through `exports`.
  mkdir -p "$dir/node_modules/@rkfg"
  rm -rf "$dir/node_modules/@rkfg/dsh-notify-browser"
  cp -r "$box" "$dir/node_modules/@rkfg/dsh-notify-browser"
}

echo
echo "### boot contour (the row reaches the page, the client bundle is served)"
[[ $skip_boot == 1 ]] || {
  mkdir -p "$DSH_HOME/logs" "$DSH_HOME/run"
  boot_status=0

  # Two shapes of the same installation: a profile patch that inserts the row, and the
  # bundle form, where the package's own patch layer inserts it.
  make_profile notifytest '@deepseek-ai/dsh-base' '@deepseek-ai/dsh-web-app'
  cat > "$profiles/notifytest/cordis.patch.yml" <<'PATCH'
- insert:
    - id: notify-browser
      name: '@rkfg/dsh-notify-browser'
PATCH

  make_profile notifybundle '@deepseek-ai/dsh-base' '@deepseek-ai/dsh-web-app' '@rkfg/dsh-notify-browser'
  echo '[]' > "$profiles/notifybundle/cordis.patch.yml"

  if [[ ${DSH_EXPECT_BOOT_FAILURE:-0} == 1 ]]; then
    # A gate is only worth having if it can fail: this injects a row that cannot resolve,
    # which is what a broken patch layer looks like in a real profile.
    printf "%s\n" "    - id: notify-browser-unresolvable" "      name: '@rkfg/dsh-notify-browser/no-such-module.js'" >> "$profiles/notifytest/cordis.patch.yml"
  fi

  # One boot, then read what the page is actually handed. `__DSH_BOOT__` in the served index
  # is the proof that matters here: an entry the host loader never resolved cannot appear in
  # it, and a package whose `dsh.client` declaration was not read has no served bundle.
  run_boot() {
    local name=$1
    local at=$2
    local log="$DSH_HOME/logs/$name-boot.log"
    local out="$DSH_HOME/logs/$name"
    rm -rf "$out"
    mkdir -p "$out"
    : > "$log"
    (cd "$DSH_HOME/run" && timeout "${DSH_TEST_TIMEOUT:-45}" dsh --profile "$name" --port "$at" --no-open) >"$log" 2>&1 &
    local pid=$!
    local url=''
    for _ in $(seq 1 60); do
      url=$(sed -n 's/^dsh web: \(http[^ ]*\).*/\1/p' "$log" | head -1)
      [[ -n $url ]] && break
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
    if [[ -n $url ]]; then
      curl -fsS -L -c "$out/cookies" -b "$out/cookies" -o "$out/index.html" "$url" || true
      local plugin origin
      plugin=$(grep -o 'plugins/??@rkfg/dsh-notify-browser/client\.js&rev=[0-9a-f]*' "$out/index.html" 2>/dev/null | head -1)
      origin=$(printf '%s' "$url" | sed -n 's|\(http://[^/]*\).*|\1|p')
      [[ -n $plugin ]] && curl -fsS -b "$out/cookies" -o "$out/client.js" "$origin/$plugin" || true
    fi
    # The timeout is the safety net; this is the normal end of a boot that said everything.
    kill -TERM "$pid" 2>/dev/null
    wait "$pid" 2>/dev/null
    echo "--- $name: $(wc -c < "$out/client.js" 2>/dev/null || echo 0) bytes of the client bundle served"
    grep -inE 'startup failed|did not activate|client-modules|pending \(waiting|failed to import|already declared' "$log" | head -6
  }

  run_boot notifytest "$port"
  run_boot notifybundle "$((port + 1))"

  python3 - "$DSH_HOME" "${DSH_EXPECT_BOOT_FAILURE:-0}" <<'EXPECT'
import json, pathlib, re, sys
home = pathlib.Path(sys.argv[1])
expect_failure = sys.argv[2] == '1'
pkg = '@rkfg/dsh-notify-browser'
bad = ('startup failed', 'did not activate', 'pending (waiting', 'failed to import', 'client-modules')
problems = []
for name in ('notifytest', 'notifybundle'):
    log = (home / 'logs' / f'{name}-boot.log').read_text(errors='replace')
    index = (home / 'logs' / name / 'index.html').read_text(errors='replace') if (home / 'logs' / name / 'index.html').is_file() else ''
    bundle = (home / 'logs' / name / 'client.js').read_text(errors='replace') if (home / 'logs' / name / 'client.js').is_file() else ''
    if expect_failure and name == 'notifytest':
        if not any(word in log for word in bad) and 'notify-browser-unresolvable' not in log:
            problems.append(f'{name}: the injected unresolvable row went unnoticed — the gate cannot fail')
        continue
    if 'dsh web:' not in log:
        problems.append(f'{name}: the harness never printed its server line — the profile did not come up')
    for word in bad:
        if word in log:
            problems.append(f'{name}: the boot log says "{word}"')
    row = re.search(r'\{"id":"' + re.escape(pkg) + r'","url":"([^"]+)","rev":"([0-9a-f]+)"\}', index)
    if row is None:
        problems.append(f'{name}: {pkg} is not in __DSH_BOOT__ — the client entry never reached the page graph')
    if '__ModuleLoader__.load' not in bundle or f'id: "{pkg}"' not in bundle:
        problems.append(f'{name}: the served bundle is not this package\'s client bundle — the page would load nothing')
    elif pkg not in index:
        problems.append(f'{name}: {pkg} does not appear in the served index')
print('no problems' if not problems else '\n'.join(problems))
sys.exit(1 if problems else 0)
EXPECT
  boot_status=$?
}

exit $((manifest_status || language_status || table_status || russian_status || workspace_status || dependency_status || bundle_status || boot_status))
