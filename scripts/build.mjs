#!/usr/bin/env node
// Assemble dist/ from content/*.json, src/*, assets/* and vendor/*.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const defaultRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const FONTS = ['cm-serif-heavy.woff2', 'cm-sans-regular.woff2', 'cm-sans-bold.woff2', 'cm-hand-regular.woff2'];
const VENDOR = ['gsap.min.js', 'ScrollTrigger.min.js', 'Flip.min.js', 'lenis.min.js', 'lenis.css'];

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);

const readJson = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));

function requireFile(file, hint) {
  if (!fs.existsSync(file)) {
    throw new Error(`missing ${file}${hint ? ` — run: ${hint}` : ''}`);
  }
}

function copyFile(root, fromRel, toRel) {
  const to = path.join(root, toRel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(path.join(root, fromRel), to);
}

function srcsetOf(photo) {
  return [photo.thumb, photo.mid, photo.large]
    .filter(Boolean)
    .map((v) => `${v.src} ${v.w}w`)
    .join(', ');
}

export async function buildProject(rootDir = defaultRoot) {
  const root = rootDir;
  const site = readJson(root, 'content/site.json');
  const chapters = readJson(root, 'content/chapters.json');
  const contentPhotos = readJson(root, 'content/photos.json').filter((p) => !p.hidden);
  const metaPath = path.join(root, 'assets/photo-meta.json');
  requireFile(metaPath, 'npm run assets');
  const photoMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
  requireFile(path.join(root, 'src/css/main.css'));
  requireFile(path.join(root, 'src/js/app.js'));
  for (const font of FONTS) requireFile(path.join(root, 'assets/fonts', font), 'npm run fonts');
  for (const lib of VENDOR) requireFile(path.join(root, 'vendor', lib), 'npm run vendor');

  const count = contentPhotos.length;
  const chapterBySlug = new Map(chapters.map((c) => [c.slug, c]));

  const photos = contentPhotos.map((p, index) => {
    const m = photoMeta[p.id];
    if (!m) throw new Error(`photo-meta.json has no entry for ${p.id} — run: npm run assets`);
    const chapter = chapterBySlug.get(p.chapter);
    if (!chapter) throw new Error(`photo ${p.id} references unknown chapter ${p.chapter}`);
    const no = String(index + 1).padStart(2, '0');
    const pick = (key) => {
      const v = m.variants[key];
      return v ? { src: v.src, w: v.w, h: v.h } : null;
    };
    return {
      id: p.id,
      no,
      chapter: p.chapter,
      chapterNo: chapter.no,
      chapterName: chapter.name,
      alt: `回忆册照片 NO.${no} · ${chapter.name}`,
      w: m.origW,
      h: m.origH,
      small: m.origW < 500,
      thumb: pick('480'),
      mid: pick('960'),
      large: pick('1600'),
      lqip: m.lqip,
      original: m.original,
      ext: m.ext,
      downloadName: `回忆册-NO.${no}-${p.id}.${m.ext}`,
    };
  });

  const chapterCounts = chapters.map((c) => ({
    ...c,
    count: photos.filter((p) => p.chapter === c.slug).length,
  }));

  const heroId = site.hero_photo;
  const hero = photos.find((p) => p.id === heroId);
  if (!hero) throw new Error(`hero photo ${heroId} is not a visible photo`);

  const data = {
    site: { ...site, count },
    chapters: chapterCounts,
    photos,
  };

  const wallCount = `共 ${count} 张`;
  const heroSrc = (hero.mid ?? hero.thumb).src;
  const heroSrcset = srcsetOf(hero);
  const heroSizes = '(min-width: 1024px) 52vw, 100vw';

  const tokens = {
    pageTitle: `${site.title_lines.join('，')} · ${site.year}${site.class_name}回忆册`,
    metaDescription: `${site.year} ${site.class_name} 的班级回忆册，共 ${count} 张照片。`,
    PRELOAD_HERO: `<link rel="preload" as="image" href="${heroSrc}" imagesrcset="${heroSrcset}" imagesizes="${heroSizes}" fetchpriority="high">`,
    ISSUE: escapeHtml(site.issue),
    YEAR: escapeHtml(site.year),
    CLASS_NAME: escapeHtml(site.class_name),
    TITLE_1: escapeHtml(site.title_lines[0]),
    TITLE_2: escapeHtml(site.title_lines[1]),
    SUBTITLE: escapeHtml(site.subtitle),
    HERO_META: escapeHtml(`${site.year} · ${site.class_name} · ${count} 张照片 · ${chapters.length} 个章节`),
    HERO_PICTURE:
      `<img class="hero-img" src="${heroSrc}" srcset="${heroSrcset}" sizes="${heroSizes}" ` +
      `style="aspect-ratio:${hero.w} / ${hero.h}" width="${hero.w}" height="${hero.h}" ` +
      `alt="${escapeHtml(hero.alt)}" fetchpriority="high" decoding="async">`,
    CHAPTER_INDEX: chapterCounts
      .map(
        (c) =>
          `<a class="hero-index-item" href="#wall" data-chapter-link="${c.slug}">` +
          `<span class="hero-index-no">${c.no}</span>${escapeHtml(c.name)}</a>`
      )
      .join(''),
    CHAPTER_TABS:
      `<button type="button" class="tab is-active" data-chapter="all" aria-pressed="true">全部<span class="tab-count">${count}</span></button>` +
      chapterCounts
        .map(
          (c) =>
            `<button type="button" class="tab" data-chapter="${c.slug}" aria-pressed="false">` +
            `${c.no} ${escapeHtml(c.name)}<span class="tab-count">${c.count}</span></button>`
        )
        .join(''),
    WALL_COUNT: wallCount,
    NOSCRIPT_GALLERY:
      '<ul class="noscript-list">' +
      photos
        .map(
          (p) =>
            `<li><a href="${p.original}"><img src="${p.thumb.src}" width="${p.thumb.w}" height="${p.thumb.h}" ` +
            `alt="${escapeHtml(p.alt)}" loading="lazy"></a>` +
            `<p>NO.${p.no} · ${escapeHtml(p.chapterName)}</p></li>`
        )
        .join('') +
      '</ul>',
    ENDING_TITLE: escapeHtml(site.ending_title),
    ENDING_TEXT: escapeHtml(site.ending_text.replaceAll('{count}', String(count))),
    ENDING_NOTICE: escapeHtml(site.ending_notice),
    FOOTER_META: escapeHtml(`${site.issue} · ${site.year} · ${site.class_name}`),
    PRIVACY_NOTE: escapeHtml(site.privacy_note),
    AUTOPLAY_MS: String(site.autoplay_ms || 5000),
  };

  const template = fs.readFileSync(path.join(root, 'src/index.html'), 'utf8');
  const rendered = template.replace(/\{\{(\w+)\}\}/g, (match, key) => {
    if (!(key in tokens)) throw new Error(`unknown template token: ${match}`);
    return tokens[key];
  });
  if (rendered.includes('{{')) throw new Error('unresolved template token left in index.html');

  const dist = path.join(root, 'dist');
  fs.mkdirSync(path.join(dist, 'data'), { recursive: true });
  // Tell GitHub Pages to serve the files as-is (no Jekyll processing).
  fs.writeFileSync(path.join(dist, '.nojekyll'), '', 'utf8');
  fs.writeFileSync(path.join(dist, 'index.html'), rendered, 'utf8');
  fs.writeFileSync(
    path.join(dist, 'data/photos.js'),
    `window.__MEMORY_DATA__ = ${JSON.stringify(data)};\n`,
    'utf8'
  );

  copyFile(root, 'src/css/main.css', 'dist/css/main.css');
  copyFile(root, 'src/js/app.js', 'dist/js/app.js');
  for (const lib of VENDOR) copyFile(root, `vendor/${lib}`, `dist/vendor/${lib}`);
  for (const font of FONTS) copyFile(root, `assets/fonts/${font}`, `dist/assets/fonts/${font}`);

  for (const p of photos) {
    requireFile(path.join(root, 'dist', p.thumb.src), 'npm run assets');
    requireFile(path.join(root, 'dist', p.original), 'npm run assets');
  }

  return { outDir: dist, count, heroId };
}

const isMain = process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;
if (isMain) {
  buildProject()
    .then((r) => console.log(`built: ${r.count} photos, hero ${r.heroId}, ${path.relative(process.cwd(), r.outDir)}/`))
    .catch((err) => {
      console.error(err.message);
      process.exitCode = 1;
    });
}
