"""Updates the file list in sw.js, so browsers fetch and keep the latest version of Tagbook.

Runs by itself on GitHub after every change to main. To run it by hand: python3 tools/offline.py
"""
import base64, hashlib, json, pathlib, re

ROOT = pathlib.Path(__file__).resolve().parent.parent
SW = ROOT / 'sw.js'

files = {'./': ROOT / 'index.html'}
for folder in ('css', 'js', 'vendor'):
    for f in sorted((ROOT / folder).rglob('*')):
        if f.is_file() and not f.name.startswith('.'):
            files[f.relative_to(ROOT).as_posix()] = f

prints = {name: 'sha256-' + base64.b64encode(hashlib.sha256(f.read_bytes()).digest()).decode() for name, f in files.items()}
listing = json.dumps(prints, indent=1, ensure_ascii=False)

# The cache name covers the file list and the rest of sw.js, so a change to either makes a new version.
old = SW.read_text(encoding='utf-8')
pattern = re.compile(r"const CACHE = 'tagbook-[^']*', FILES = \{.*?\n\};", re.S)
if len(pattern.findall(old)) != 1:
    raise SystemExit('sw.js does not have the expected CACHE and FILES lines.')
version = hashlib.sha256((listing + pattern.sub('', old)).encode()).hexdigest()[:12]
new = pattern.sub(lambda m: f"const CACHE = 'tagbook-{version}', FILES = {listing};", old)

if new == old:
    print('sw.js is already up to date.')
else:
    SW.write_text(new, encoding='utf-8', newline='\n')
    print(f'sw.js updated: {len(prints)} files, version {version}.')
