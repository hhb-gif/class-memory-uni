import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));

const site = readJson('content/site.json');
const chapters = readJson('content/chapters.json');
const photos = readJson('content/photos.json');

// The raw/ directory is the source of truth for which photos exist (copied from the
// university photo folder); raw/raw-meta.json is optional and not used here.
const RAW_EXT = /\.(jpe?g|png)$/i;
const rawFiles = fs
  .readdirSync(path.join(root, 'raw'))
  .filter((name) => RAW_EXT.test(name))
  .map((name) => `raw/${name}`)
  .sort();
const shaCache = new Map();
const sha256 = (raw) => {
  if (!shaCache.has(raw)) shaCache.set(raw, crypto.createHash('sha256').update(fs.readFileSync(path.join(root, raw))).digest('hex'));
  return shaCache.get(raw);
};

const SLUGS = ['classroom', 'events', 'sports', 'volunteer', 'group', 'honors'];
const visible = photos.filter((p) => !p.hidden);
const cjkLength = (s) => [...s].length;

test('site.json carries the agreed identity and copy', () => {
  assert.equal(site.class_name, '2025级2班');
  assert.equal(site.year, '材料与能源学院');
  assert.equal(site.issue, '回忆册 NO.02');
  assert.deepEqual(site.title_lines, ['聚材成器', '蓄能远航']);
  assert.equal(site.subtitle, '—— 材能·青禾的一年');
  assert.equal(site.ending_title, '未完待续');
  assert.ok(site.ending_text.includes('{count}'));
  assert.equal(site.privacy_note, '仅限同学之间留念，请勿外传。');
  assert.ok(Array.isArray(site.title_lines) && site.title_lines.length === 2);
  for (const line of site.title_lines) assert.ok(cjkLength(line) >= 2 && cjkLength(line) <= 12, line);
  const hero = visible.find((p) => p.id === site.hero_photo);
  assert.ok(hero, 'hero_photo must point to a visible photo');
});

test('chapters.json has the six chapters in order', () => {
  assert.equal(chapters.length, 6);
  assert.deepEqual(chapters.map((c) => c.slug), SLUGS);
  assert.deepEqual(chapters.map((c) => c.no), ['01', '02', '03', '04', '05', '06']);
  for (const c of chapters) {
    assert.ok(c.name && c.en && c.blurb, `chapter ${c.slug} incomplete`);
  }
});

test('photos.json has one entry per raw image and only known chapters', () => {
  const referenced = new Set(photos.map((p) => p.raw));
  assert.equal(referenced.size, rawFiles.length, 'every raw image must be referenced exactly once');
  assert.equal(photos.length, rawFiles.length, 'one manifest entry per raw image');
  for (const raw of rawFiles) assert.ok(referenced.has(raw), `missing raw ${raw}`);
  for (const raw of referenced) assert.ok(rawFiles.includes(raw), `photos.json references a missing raw file: ${raw}`);
  assert.equal(new Set(photos.map((p) => p.id)).size, photos.length, 'ids unique');
  for (const p of photos) {
    assert.match(p.id, /^p\d{2}$/);
    assert.ok(SLUGS.includes(p.chapter), `${p.id} bad chapter ${p.chapter}`);
    assert.equal(typeof p.hidden, 'boolean');
  }
});

test('visible photos are unique and cover every chapter', () => {
  const hashes = new Set();
  const perChapter = Object.fromEntries(SLUGS.map((s) => [s, 0]));
  assert.ok(visible.length >= 1, 'there must be at least one visible photo');

  for (const p of visible) {
    const digest = sha256(p.raw);
    assert.ok(!hashes.has(digest), `${p.id} duplicates another visible photo`);
    hashes.add(digest);
    perChapter[p.chapter] += 1;
  }
  for (const slug of SLUGS) assert.ok(perChapter[slug] >= 1, `chapter ${slug} has no visible photo`);
});

test('no authored text descriptions remain on photos', () => {
  for (const p of photos) {
    assert.deepEqual(Object.keys(p).sort(), ['chapter', 'hidden', 'id', 'raw'], `${p.id} has extra fields`);
  }
  assert.ok(!('hero_caption' in site), 'site.json must not carry a hero caption');
});

test('the name/ID table stays hidden while the hero group photo is visible', () => {
  const hidden = photos.filter((x) => x.hidden);
  assert.ok(hidden.length >= 1, 'the name table should be kept out of the public wall');
  for (const p of hidden) {
    assert.ok(SLUGS.includes(p.chapter));
    assert.ok(rawFiles.includes(p.raw));
  }
  const visibleRaw = new Set(visible.map((p) => p.raw));
  assert.ok(visibleRaw.has('raw/c66fee316a57e49541ac26e7928457c2.jpg'), 'campus gate group photo is the hero');
});
