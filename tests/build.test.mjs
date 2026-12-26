import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { buildProject } from '../scripts/build.mjs';

const root = path.resolve(import.meta.dirname, '..');
const readJson = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const photosJson = readJson('content/photos.json').filter((p) => !p.hidden);
const chapters = readJson('content/chapters.json');
const site = readJson('content/site.json');
const N = photosJson.length;
const chapterCount = Object.fromEntries(chapters.map((c) => [c.slug, photosJson.filter((p) => p.chapter === c.slug).length]));

let html = '';
let data = null;
let result = null;

test.before(async () => {
  result = await buildProject();
  html = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8');
  const code = fs.readFileSync(path.join(root, 'dist/data/photos.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  data = ctx.window.__MEMORY_DATA__;
});

test('build output: no leftover tokens and all agreed copy is present', () => {
  assert.ok(!html.includes('{{'), 'unresolved template token left in index.html');
  for (const needle of [
    'lang="zh-CN"',
    'name="robots" content="noindex, nofollow"',
    '材料与能源学院',
    '2025级2班',
    '聚材成器',
    '蓄能远航',
    '回忆册 NO.02',
    '未完待续',
    '仅限同学之间留念，请勿外传。',
    'id="film"', 'id="wall"', 'id="ending"', 'id="lightbox"', 'id="wall-grid"', 'id="wall-tabs"', 'id="film-toggle"',
    'data-autoplay-ms="5000"',
  ]) {
    assert.ok(html.includes(needle), `index.html missing: ${needle}`);
  }
  assert.ok(!/<(script|link|img)[^>]+(src|href)="https?:\/\//.test(html), 'external resource reference found');
  assert.ok(!html.includes('url(http'), 'external css url found');
});

test('hero is preloaded, rendered eagerly and keeps its own aspect ratio', () => {
  assert.match(html, /<link rel="preload" as="image"[^>]+href="assets\/photos\/p01-\d+\.webp"/);
  const heroTag = html.match(/<img[^>]+class="hero-img"[^>]*>/);
  assert.ok(heroTag, 'hero img tag missing');
  assert.ok(heroTag[0].includes('fetchpriority="high"'));
  const heroPhoto = data.photos.find((p) => p.id === site.hero_photo);
  assert.ok(
    heroTag[0].includes(`style="aspect-ratio:${heroPhoto.w} / ${heroPhoto.h}"`),
    'hero img must carry its own aspect-ratio inline so any hero (portrait or landscape) renders undistorted'
  );
  const css = fs.readFileSync(path.join(root, 'dist/css/main.css'), 'utf8');
  assert.ok(!css.includes('aspect-ratio: 1280'), 'main.css must not hardcode the cover photo ratio');
  assert.ok(result.heroId === site.hero_photo);
});

test('wall tabs list all chapters with counts', () => {
  const tabsBlock = html.match(/<div id="wall-tabs"[^>]*>([\s\S]*?)<\/div>/);
  assert.ok(tabsBlock, 'wall-tabs block missing');
  assert.ok(!html.includes('hero-caption'), 'hero caption element must be gone');
  assert.ok(!html.includes('lb-caption'), 'lightbox caption element must be gone');
  const tabs = [...tabsBlock[1].matchAll(/data-chapter="([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tabs, ['all', ...chapters.map((c) => c.slug)]);
  assert.ok(tabsBlock[1].includes(`全部<span class="tab-count">${N}</span>`));
  for (const c of chapters) {
    const expected = `<span class="tab-count">${chapterCount[c.slug]}</span>`;
    assert.ok(tabsBlock[1].includes(expected), `tab for ${c.slug} missing count`);
    assert.ok(tabsBlock[1].includes(`${c.no} ${c.name}`), `tab for ${c.slug} missing label`);
  }
});

test('noscript gallery lists every visible photo', () => {
  const ns = html.match(/<noscript>([\s\S]*?)<\/noscript>/);
  assert.ok(ns, 'noscript missing');
  const imgs = ns[1].match(/<img /g) || [];
  assert.equal(imgs.length, N);
  for (const m of ns[1].matchAll(/src="([^"]+)"/g)) {
    assert.match(m[1], /^assets\/photos\/p\d{2}-480\.webp$/);
  }
});

test('photos.js exposes the full data shape', () => {
  assert.ok(data && data.site && data.chapters && data.photos);
  assert.equal(data.photos.length, N);
  data.photos.forEach((p, i) => {
    assert.equal(p.no, String(i + 1).padStart(2, '0'));
    for (const key of ['id', 'no', 'chapter', 'chapterNo', 'chapterName', 'alt', 'w', 'h', 'small', 'thumb', 'mid', 'large', 'lqip', 'original', 'ext', 'downloadName']) {
      assert.ok(key in p, `${p.id} missing ${key}`);
    }
    assert.ok(!('caption' in p), `${p.id} must not carry an authored caption`);
    assert.match(p.alt, /^回忆册照片 NO\.\d{2} · /);
    assert.ok(p.thumb && p.thumb.src.endsWith(`-480.webp`));
    assert.ok(p.mid === null || p.mid.src.endsWith('-960.webp'));
    assert.ok(p.large === null || p.large.src.endsWith('-1600.webp'));
    assert.equal(p.small, p.w < 500);
    assert.match(p.downloadName, /^回忆册-NO\.\d{2}-p\d{2}\.(jpe?g|png)$/);
    assert.match(p.lqip, /^data:image\/webp;base64,/);
  });
  assert.equal(data.site.count, N);
  const total = data.chapters.reduce((sum, c) => sum + c.count, 0);
  assert.equal(total, N);
  for (const c of data.chapters) assert.equal(c.count, chapterCount[c.slug]);
});

test('static assets are copied into dist', () => {
  for (const rel of [
    'dist/index.html', 'dist/data/photos.js', 'dist/css/main.css', 'dist/js/app.js',
    'dist/vendor/gsap.min.js', 'dist/vendor/ScrollTrigger.min.js', 'dist/vendor/Flip.min.js',
    'dist/vendor/lenis.min.js', 'dist/vendor/lenis.css',
    'dist/assets/fonts/cm-serif-heavy.woff2', 'dist/assets/fonts/cm-sans-regular.woff2',
    'dist/assets/fonts/cm-sans-bold.woff2', 'dist/assets/fonts/cm-hand-regular.woff2',
    `dist/assets/photos/${site.hero_photo}-480.webp`,
  ]) {
    assert.ok(fs.existsSync(path.join(root, rel)), `missing ${rel}`);
  }
});
