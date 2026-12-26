import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { launchBrowser, openPage, sleep, startStaticServer, distDir, projectRoot } from './e2e-helpers.mjs';

function loadData() {
  const code = fs.readFileSync(path.join(distDir, 'data/photos.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  return ctx.window.__MEMORY_DATA__;
}
const data = loadData();
const N = data.photos.length;
const siteTitle = data.site.title_lines;
const shotDir = path.join(projectRoot, 'reports/screenshots');
fs.mkdirSync(shotDir, { recursive: true });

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

const overflowPx = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test('no horizontal overflow at 390 / 768 / 1024 / 1440 (top and wall) + screenshots saved', async () => {
  for (const width of [390, 768, 1024, 1440]) {
    const { context, page, diag } = await openPage(browser, server.url, { width, height: 900 });
    await sleep(1500);
    const topOverflow = await overflowPx(page);
    assert.ok(topOverflow <= 1, `${width}px: hero overflows by ${topOverflow}px`);
    await page.screenshot({ path: path.join(shotDir, `hero-${width}.png`) });

    await page.evaluate(() => window.scrollTo({ top: document.querySelector('#wall').offsetTop, behavior: 'instant' }));
    await sleep(1100);
    const wallOverflow = await overflowPx(page);
    assert.ok(wallOverflow <= 1, `${width}px: wall overflows by ${wallOverflow}px`);
    await page.screenshot({ path: path.join(shotDir, `wall-${width}.png`) });

    await page.evaluate(() => window.scrollTo({ top: document.querySelector('#ending').offsetTop, behavior: 'instant' }));
    await sleep(900);
    const endingOverflow = await overflowPx(page);
    assert.ok(endingOverflow <= 1, `${width}px: ending overflows by ${endingOverflow}px`);
    await page.screenshot({ path: path.join(shotDir, `ending-${width}.png`) });
    assert.deepEqual(diag.pageErrors, []);
    assert.deepEqual(diag.external, []);
    await context.close();
  }
});

test('hero title, hero image, ending copy and privacy note are visible at every width', async () => {
  for (const width of [390, 768, 1024, 1440]) {
    const { context, page } = await openPage(browser, server.url, { width, height: 900 });
    await sleep(1500);
    const title = await page.locator('#hero-title').boundingBox();
    const titleText = (await page.textContent('#hero-title')).replace(/\s+/g, '');
    assert.ok(titleText.includes(siteTitle[0]) && titleText.includes(siteTitle[1]));
    assert.ok(title && title.width <= width, `${width}px: title width ${title?.width}`);
    const img = await page.$eval('.hero-img', (el) => ({ nw: el.naturalWidth, nh: el.naturalHeight }));
    assert.ok(img.nw > 0 && img.nh > 0, 'hero image failed to load');
    assert.equal((await page.textContent('#ending-title')).trim(), '未完待续');
    assert.ok((await page.textContent('.site-footer')).includes('仅限同学之间留念，请勿外传。'));
    await context.close();
  }
});

test('without JavaScript the cover, noscript gallery and ending are still present', async () => {
  const { context, page } = await openPage(browser, server.url, { js: false, width: 1024, height: 900 });
  const text = (await page.textContent('#hero-title')).replace(/\s+/g, '');
  assert.ok(text.includes(siteTitle[0]) && text.includes(siteTitle[1]));
  const hero = await page.$eval('.hero-img', (el) => ({ nw: el.naturalWidth, loaded: el.complete }));
  assert.ok(hero.nw > 0, 'hero image should load without JS');
  assert.equal(await page.locator('.noscript-list img').count(), N);
  assert.ok((await page.textContent('#ending')).includes(`${N} 张照片`));
  assert.ok((await page.textContent('#ending')).includes('上传照片的功能正在筹备中'));
  await context.close();
});

test('mobile touch targets are at least 44px tall (lightbox buttons 44px wide too)', async () => {
  const { context, page } = await openPage(browser, server.url, { width: 390, height: 844 });
  await sleep(1200);

  const rects = await page.evaluate(() => {
    const measure = (sel) =>
      [...document.querySelectorAll(sel)].map((el) => {
        const r = el.getBoundingClientRect();
        return { sel, w: r.width, h: r.height };
      });
    return [
      ...measure('#film-toggle'),
      ...measure('.hero-cta'),
      ...measure('#wall-tabs .tab'),
    ];
  });
  for (const r of rects) assert.ok(r.h >= 44, `${r.sel} height ${r.h} < 44`);

  await page.evaluate(() => document.querySelector('.card[data-id="p02"] .card-btn').click());
  await page.waitForSelector('#lightbox[open]');
  await sleep(300);
  const lbRects = await page.evaluate(() => {
    const out = [];
    for (const sel of ['#lb-close', '#lb-prev', '#lb-next', '#lb-download', '#lb-play']) {
      const el = document.querySelector(sel);
      const r = el.getBoundingClientRect();
      out.push({ sel, w: r.width, h: r.height, top: r.top, left: r.left, bottom: r.bottom, right: r.right });
    }
    return out;
  });
  for (const r of lbRects) {
    assert.ok(r.w >= 44 && r.h >= 44, `${r.sel} is ${r.w}x${r.h}, expected >= 44x44`);
    assert.ok(r.left >= -0.5 && r.top >= -0.5 && r.right <= 390 + 0.5 && r.bottom <= 844 + 0.5, `${r.sel} is outside the viewport`);
  }
  await context.close();
});
