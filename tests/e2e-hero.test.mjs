// Cinema cover: night sky behind masthead + hero + film strip, projector in the bottom-left,
// a light beam aimed at the slightly tilted cover photo.
import test from 'node:test';
import assert from 'node:assert/strict';

import { launchBrowser, openPage, sleep, startStaticServer, distDir } from './e2e-helpers.mjs';

let server;
let browser;
test.before(async () => {
  server = await startStaticServer(distDir);
  browser = await launchBrowser();
});
test.after(async () => {
  await browser.close();
  await server.close();
});

const geometry = (page) =>
  page.evaluate(() => {
    const offsetWithin = (el, ancestor) => {
      let x = 0;
      let y = 0;
      let node = el;
      while (node && node !== ancestor) {
        x += node.offsetLeft;
        y += node.offsetTop;
        node = node.offsetParent;
      }
      return { x, y, w: el.offsetWidth, h: el.offsetHeight };
    };
    const hero = document.querySelector('.hero');
    const lens = offsetWithin(document.querySelector('.projector-lens'), hero);
    const projector = offsetWithin(document.querySelector('.projector'), hero);
    const figure = offsetWithin(document.querySelector('.hero-figure'), hero);
    const beam = document.querySelector('.hero-beam');
    const clip = getComputedStyle(beam).clipPath;
    const nums = (clip.match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
    const points = [];
    for (let i = 0; i + 1 < nums.length; i += 2) points.push({ x: nums[i], y: nums[i + 1] });
    const matrix = getComputedStyle(document.querySelector('.hero-figure')).transform;
    const m = matrix.match(/matrix\(([^)]+)\)/);
    const angle = m ? (Math.atan2(Number(m[1].split(',')[1]), Number(m[1].split(',')[0])) * 180) / Math.PI : 0;
    return {
      heroWidth: hero.offsetWidth,
      lens: { x: lens.x + lens.w / 2, y: lens.y + lens.h / 2 },
      projector: { x: projector.x, y: projector.y, w: projector.w, h: projector.h },
      figure: { x: figure.x, y: figure.y, w: figure.w, h: figure.h },
      beamClip: clip,
      beamPoints: points,
      beamZ: Number(getComputedStyle(beam).zIndex) || 0,
      figureZ: Number(getComputedStyle(document.querySelector('.hero-figure')).zIndex) || 0,
      angle,
    };
  });

function assertBeamAimedAtLensAndFigure(g) {
  assert.ok(g.beamClip.startsWith('polygon('), `beam clip-path missing: ${g.beamClip}`);
  assert.ok(g.beamPoints.length >= 6, `expected a 6-point beam polygon, got ${g.beamPoints.length}`);
  const first = g.beamPoints[0];
  assert.ok(Math.abs(first.x - g.lens.x) <= 2.5, `beam starts at x=${first.x}, lens is at x=${g.lens.x}`);
  assert.ok(Math.abs(first.y - (g.lens.y - 4)) <= 3, `beam starts at y=${first.y}, lens is at y=${g.lens.y}`);
  const maxX = Math.max(...g.beamPoints.map((p) => p.x));
  assert.ok(maxX >= g.figure.x + g.figure.w, 'beam should reach past the right edge of the photo');
  const minY = Math.min(...g.beamPoints.map((p) => p.y));
  const maxY = Math.max(...g.beamPoints.map((p) => p.y));
  assert.ok(minY <= g.figure.y && maxY >= g.figure.y + g.figure.h, 'beam should fan out over the whole photo');
  assert.ok(g.beamZ < g.figureZ, `beam (z ${g.beamZ}) must sit behind the photo (z ${g.figureZ})`);
}

test('night sky wraps masthead, hero and film strip; the photo wall sits in its own <main> below', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  await sleep(700);
  const info = await page.evaluate(() => {
    const night = document.querySelector('.night');
    const before = getComputedStyle(night, '::before');
    const mastheadRight = document.querySelector('.masthead-right span');
    return {
      hasMasthead: !!night.querySelector('.masthead'),
      hasHero: !!night.querySelector('.hero'),
      hasFilm: !!night.querySelector('#film'),
      hasWall: !!night.querySelector('#wall'),
      wallInMain: !!document.querySelector('main #wall'),
      nightBg: getComputedStyle(night).backgroundColor,
      starTile: before.backgroundImage,
      stars: document.querySelectorAll('.night .star').length,
      mastheadColor: getComputedStyle(mastheadRight).color,
      wallZ: getComputedStyle(document.querySelector('#wall')).backgroundColor,
    };
  });
  assert.ok(info.hasMasthead && info.hasHero && info.hasFilm, 'masthead, hero and film strip must live inside .night');
  assert.equal(info.hasWall, false, 'the photo wall must not be swallowed by the night wrapper');
  assert.ok(info.wallInMain, 'photo wall stays in <main>');
  assert.equal(info.nightBg, 'rgb(7, 11, 22)');
  assert.match(info.starTile, /data:image\/svg\+xml/, 'night sky should carry a star field tile');
  assert.ok(info.stars >= 6, `expected several twinkling stars, got ${info.stars}`);
  assert.equal(info.mastheadColor, 'rgb(243, 238, 229)', 'masthead text must be light on the dark sky');
  assert.deepEqual(diag.pageErrors, []);
  assert.deepEqual(diag.external, []);
  await context.close();
});

test('desktop: projector sits bottom-left and its beam starts at the lens, covering the angled photo', async () => {
  const { context, page } = await openPage(browser, server.url);
  await sleep(1600);
  const g = await geometry(page);
  assert.ok(g.projector.x + g.projector.w / 2 < g.heroWidth / 2, 'projector belongs in the left half of the cover');
  assert.ok(g.projector.w >= 120 && g.projector.h >= 80, 'projector illustration should be clearly visible');
  assertBeamAimedAtLensAndFigure(g);
  assert.ok(g.angle < -0.8 && g.angle > -4, `cover photo should be slightly tilted, got ${g.angle.toFixed(2)}deg`);
  await context.close();
});

test('mobile: projector, beam and tilted photo still line up in the stacked layout', async () => {
  const { context, page, diag } = await openPage(browser, server.url, { width: 390, height: 844 });
  await sleep(1600);
  const g = await geometry(page);
  assert.ok(g.projector.x + g.projector.w <= 390, 'projector fits inside the phone viewport');
  assert.ok(g.projector.y + g.projector.h <= g.figure.y + 4, 'photo sits below the projector on phones');
  assertBeamAimedAtLensAndFigure(g);
  assert.ok(g.angle < -0.5 && g.angle > -3, `mobile tilt out of range: ${g.angle.toFixed(2)}deg`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  assert.ok(overflow <= 1, `cinema cover overflows horizontally by ${overflow}px`);
  assert.deepEqual(diag.pageErrors, []);
  await context.close();
});

test('the whole lower page is dark too: night body, starry wall/ending, light text and WCAG contrast', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  await sleep(600);
  const t = await page.evaluate(() => {
    const cs = (sel, pseudo) => getComputedStyle(document.querySelector(sel), pseudo || null);
    const mainBefore = getComputedStyle(document.querySelector('main'), '::before');
    const cta = cs('.hero-cta');
    return {
      bodyBg: cs('body').backgroundColor,
      wallTitle: cs('.wall-title').color,
      cardChapter: cs('.card-chapter').color,
      tabActive: cs('.tab.is-active').color,
      endingTitle: cs('.ending-title').color,
      endingNotice: cs('.ending-notice').color,
      footerText: cs('.site-footer').color,
      backTop: cs('.back-top').color,
      mainStars: mainBefore.backgroundImage,
      mainStarsZ: Number(mainBefore.zIndex),
      ctaBg: cta.backgroundColor,
      ctaFg: cta.color,
    };
  });
  assert.equal(t.bodyBg, 'rgb(7, 11, 22)');
  assert.equal(t.wallTitle, 'rgb(243, 238, 229)');
  assert.equal(t.endingTitle, 'rgb(243, 238, 229)');
  assert.equal(t.tabActive, 'rgb(243, 238, 229)');
  assert.equal(t.cardChapter, 'rgb(200, 161, 90)');
  assert.match(t.mainStars, /data:image\/svg\+xml/, 'star field should continue behind the photo wall and ending');
  assert.ok(t.mainStarsZ < 0, 'main star layer must sit behind the wall content');
  assert.ok(typeof t.cardChapter === 'string' && Number.isFinite(t.mainStarsZ));

  const lum = (str) => {
    const [r, g, b] = str.match(/[\d.]+/g).slice(0, 3).map(Number).map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const ratio = (a, b) => {
    const la = lum(a);
    const lb = lum(b);
    const hi = Math.max(la, lb);
    const lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  };
  for (const [name, col] of [
    ['footer text', t.footerText],
    ['back-to-top link', t.backTop],
    ['card chapter tag', t.cardChapter],
    ['ending notice', t.endingNotice],
    ['active tab', t.tabActive],
  ]) {
    assert.ok(ratio(col, t.bodyBg) >= 4.5, `${name} contrast ${ratio(col, t.bodyBg).toFixed(2)} < 4.5`);
  }
  assert.ok(ratio(t.ctaFg, t.ctaBg) >= 4.5, `CTA text contrast ${ratio(t.ctaFg, t.ctaBg).toFixed(2)} < 4.5`);
  assert.deepEqual(diag.pageErrors, []);
  await context.close();
});

test('reduced motion turns off star twinkle, beam breathing and lens glow', async () => {
  const { context, page } = await openPage(browser, server.url, { reducedMotion: 'reduce' });
  await sleep(500);
  const anims = await page.evaluate(() => ({
    star: getComputedStyle(document.querySelector('.night .star')).animationName,
    beam: getComputedStyle(document.querySelector('.hero-beam')).animationName,
    lens: getComputedStyle(document.querySelector('.projector'), '::after').animationName,
  }));
  assert.equal(anims.star, 'none');
  assert.equal(anims.beam, 'none');
  assert.equal(anims.lens, 'none');
  await context.close();
});

test('without JavaScript the cinema cover still renders (static beam fallback)', async () => {
  const { context, page } = await openPage(browser, server.url, { js: false, width: 1440, height: 900 });
  const info = await page.evaluate(() => {
    const beam = document.querySelector('.hero-beam');
    const projector = document.querySelector('.projector').getBoundingClientRect();
    return {
      clip: getComputedStyle(beam).clipPath,
      beamVisible: beam.getBoundingClientRect().width > 100,
      projectorWidth: projector.width,
    };
  });
  assert.match(info.clip, /^polygon\(/);
  assert.ok(info.beamVisible);
  assert.ok(info.projectorWidth > 100, 'projector SVG should render without JS');
  await context.close();
});
