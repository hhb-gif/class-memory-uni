// Regression test for the documented "add a photo" workflow: a new image dropped into raw/
// and listed in photos.json (without an entry in raw/raw-meta.json) must build cleanly.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const root = path.resolve(import.meta.dirname, '..');

test('prepare_assets handles a manually added raw image that is not in raw-meta.json', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cm-add-photo-'));
  try {
    fs.mkdirSync(path.join(tmp, 'scripts'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'content'), { recursive: true });
    fs.mkdirSync(path.join(tmp, 'raw'), { recursive: true });
    fs.copyFileSync(path.join(root, 'scripts/prepare_assets.py'), path.join(tmp, 'scripts/prepare_assets.py'));

    // a.png is a known download (listed in raw-meta.json); b.png was dropped in by hand later.
    fs.copyFileSync(path.join(root, 'raw/IMG_10506.jpg'), path.join(tmp, 'raw/a.jpg'));
    fs.copyFileSync(path.join(root, 'raw/IMG_10507.jpg'), path.join(tmp, 'raw/b.jpg'));

    const metaA = {
      file: 'raw/a.jpg',
      url: 'https://example.invalid/a.jpg',
      bytes: fs.statSync(path.join(tmp, 'raw/a.jpg')).size,
      sha256: '0'.repeat(64), // stale cache value must not leak into the derived manifest
      w: 1920,
      h: 1440,
      format: 'JPEG',
    };
    fs.writeFileSync(path.join(tmp, 'raw/raw-meta.json'), JSON.stringify([metaA]));
    fs.writeFileSync(
      path.join(tmp, 'content/photos.json'),
      JSON.stringify([
        { id: 'p01', raw: 'raw/a.jpg', chapter: 'sports', hidden: false },
        { id: 'p02', raw: 'raw/b.jpg', chapter: 'sports', hidden: false },
      ])
    );

    const res = spawnSync('python', ['scripts/prepare_assets.py'], { cwd: tmp, encoding: 'utf8' });
    assert.equal(res.status, 0, `prepare_assets failed:\n${res.stdout}\n${res.stderr}`);

    const out = JSON.parse(fs.readFileSync(path.join(tmp, 'assets/photo-meta.json'), 'utf8'));
    assert.deepEqual(Object.keys(out), ['p01', 'p02']);
    assert.equal(out.p01.origW, 1920);
    assert.equal(out.p02.origW, 1920, 'dimensions of the manual photo must come from the file itself');
    assert.match(out.p02.sha256, /^[0-9a-f]{64}$/);
    assert.notEqual(out.p02.sha256, '0'.repeat(64));
    for (const rel of ['dist/assets/photos/p02-480.webp', 'dist/originals/p02.jpg', 'dist/originals/p01.jpg']) {
      assert.ok(fs.existsSync(path.join(tmp, rel)), `missing ${rel}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
