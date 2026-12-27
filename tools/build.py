"""Build the Chrome Web Store ZIP from reviewed runtime files only."""
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import json
import re
import sys

src = Path(__file__).resolve().parents[1] / 'GameTranslate'
dest = Path(sys.argv[1]) if len(sys.argv) > 1 else Path.cwd()
manifest = json.loads((src / 'manifest.json').read_text(encoding='utf-8'))
files = {'manifest.json','cache.html','cache.js','popup.html','popup.js',
         'worker.js','shared.js','web.js','style.css','game.js',
         'icon16.png','icon32.png','icon48.png','icon128.png'}
refs = {manifest['action']['default_popup'], manifest['background']['service_worker'],
        manifest['options_ui']['page'], *manifest['icons'].values()}
for group in manifest['content_scripts']:
    refs.update(group['js'])
    refs.update(group.get('css', []))
for name in files:
    if name.endswith('.html'):
        refs.update(re.findall(r'(?:src|href)="([^"]+)"', (src/name).read_text(encoding='utf-8')))
if refs - files or manifest['manifest_version'] != 3:
    raise ValueError(f'Check manifest and file list. Missing {refs - files}')
if not re.fullmatch(r'[0-9]+(?:\.[0-9]+){0,3}', manifest['version']):
    raise ValueError('Invalid version')
dest.mkdir(parents=True, exist_ok=True)
target = dest / f'GameTranslate-{manifest["version"]}-Chrome.zip'
with ZipFile(target,'w') as archive:
    for name in sorted(files):
        if (src/name).is_symlink():
            raise ValueError('Unexpected symbolic link')
        info=ZipInfo(name)
        info.create_system=3
        info.external_attr=0o100644 << 16
        archive.writestr(info, (src/name).read_bytes(), compress_type=ZIP_DEFLATED, compresslevel=9)
with ZipFile(target) as archive:
    assert archive.testzip() is None and set(archive.namelist()) == files
    assert all(archive.read(k) == (src/k).read_bytes() for k in files)
print(target, len(files), 'files')
