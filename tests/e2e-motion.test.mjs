import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { launchBrowser, openPage, visibleIds, sleep, startStaticServer, distDir } from './e2e-helpers.mjs';

function loadData() {
  const code = fs.readFileSync(path.join(distDir, 'data/photos.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  return ctx.window.__MEMORY_DATA__;
}
const data = loadData();
const N = data.photos.length;
const countOf = (slug) => data.photos.filter((p) => p.chapter === slug).length;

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

const hasLenisClass = (page) => page.$eval('html', (el) => el.classList.contains('lenis'));

test('Lenis initializes only when motion is allowed; reduced motion shows everything at once', async () => {
  let opened = await openPage(browser, server.url);
  await sleep(300);
  assert.equal(await hasLenisClass(opened.page), true);
  await opened.context.close();

  opened = await openPage(browser, server.url, { reducedMotion: 'reduce' });
  await sleep(300);
  assert.equal(await hasLenisClass(opened.page), false);
  const opacities = await opened.page.$$eval('#wall-grid .card', (els) => els.map((el) => getComputedStyle(el).opacity));
  assert.ok(opacities.every((o) => o === '1'), 'cards must be fully visible under reduced motion');
  assert.ok(await opened.page.$eval('#film', (el) => el.classList.contains('is-paused')));
  await opened.context.close();
});

test('hero CTA scrolls to the film strip; chapter links filter and scroll to the wall', async () => {
  const { context, page } = await openPage(browser, server.url);
  await sleep(1300); // let the cover intro settle, like a real visitor would
  await page.click('.hero-cta');
  await sleep(1300);
  const filmTop = await page.evaluate(() => document.querySelector('#film').getBoundingClientRect().top);
  const vh = await page.evaluate(() => window.innerHeight);
  assert.ok(filmTop >= -8 && filmTop <= vh * 0.5, `#film top after CTA: ${filmTop}`);

  await page.evaluate(() => window.scrollTo(0, 0));
  await sleep(400);
  await page.click('.hero-index-item[data-chapter-link="sports"]');
  await sleep(1500);
  const ids = await visibleIds(page);
  assert.equal(ids.length, countOf('sports'));
  assert.ok(ids.every((id) => data.photos.find((p) => p.id === id).chapter === 'sports'));
  assert.equal(new URL(page.url()).searchParams.get('chapter'), 'sports');
  const wallTop = await page.evaluate(() => document.querySelector('#wall').getBoundingClientRect().top);
  assert.ok(wallTop >= -8 && wallTop <= vh * 0.4, `#wall top after chapter link: ${wallTop}`);
  await context.close();
});

test('with vendor scripts blocked the wall, film strip and lightbox still work without page errors', async () => {
  const { context, page, diag } = await openPage(browser, server.url, { block: ['**/vendor/*.js'] });
  await sleep(700);
  assert.equal(await page.locator('#wall-grid .card').count(), N);
  assert.ok((await page.locator('#film .film-item').count()) > 0);
  await page.click('.card[data-id="p02"] .card-btn');
  await page.waitForSelector('#lightbox[open]');
  assert.equal((await page.textContent('#lb-no')).trim(), 'NO.02');
  assert.deepEqual(diag.pageErrors, []);
  assert.deepEqual(diag.external, []);
  await context.close();
});

test('filtering with Flip ends consistent with all remaining cards fully visible', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  await page.click('#wall-tabs .tab[data-chapter="events"]');
  await sleep(1200);
  let ids = await visibleIds(page);
  assert.equal(ids.length, countOf('events'));
  assert.ok(ids.every((id) => data.photos.find((p) => p.id === id).chapter === 'events'));
  let opacities = await page.$$eval('#wall-grid .card', (els) =>
    els.filter((el) => !el.hidden).map((el) => getComputedStyle(el).opacity)
  );
  assert.ok(opacities.every((o) => o === '1'), `events opacities: ${opacities.slice(0, 6).join(',')}`);

  await page.click('#wall-tabs .tab[data-chapter="all"]');
  await sleep(1200);
  ids = await visibleIds(page);
  assert.equal(ids.length, N);
  opacities = await page.$$eval('#wall-grid .card', (els) => els.map((el) => getComputedStyle(el).opacity));
  assert.ok(opacities.every((o) => o === '1'), 'all cards should be fully visible after returning to 全部');
  assert.deepEqual(diag.pageErrors, []);
  await context.close();
});

test('smooth anchor targets get focus and hash so the next Tab does not jump back to the top', async () => {
  const { context, page } = await openPage(browser, server.url);
  await sleep(1300);
  await page.evaluate(() => document.querySelector('.skip-link').focus());
  await page.keyboard.press('Enter');
  await sleep(1400);
  let info = await page.evaluate(() => ({
    hash: location.hash,
    scrollY: Math.round(window.scrollY),
    inWall: !!document.activeElement.closest('#wall'),
    active: document.activeElement.tagName + '#' + document.activeElement.id,
  }));
  assert.equal(info.hash, '#wall');
  assert.ok(info.inWall, `focus should land inside #wall, got ${info.active}`);
  const yAtWall = info.scrollY;

  await page.keyboard.press('Tab');
  await sleep(450);
  info = await page.evaluate(() => ({
    scrollY: Math.round(window.scrollY),
    activeClass: String(document.activeElement.className),
  }));
  assert.match(info.activeClass, /\btab\b/, 'next Tab should reach the first chapter tab');
  assert.ok(Math.abs(info.scrollY - yAtWall) <= 4, `Tab after skip link jumped scroll ${yAtWall} -> ${info.scrollY}`);
  await context.close();
});

test('hero CTA and chapter links hand focus to their targets without a scroll jump on the next Tab', async () => {
  const { context, page } = await openPage(browser, server.url);
  await sleep(1300);

  await page.click('.hero-cta');
  await sleep(1400);
  let info = await page.evaluate(() => ({ hash: location.hash, activeId: document.activeElement.id, scrollY: Math.round(window.scrollY) }));
  assert.equal(info.hash, '#film');
  assert.equal(info.activeId, 'film');
  const yAtFilm = info.scrollY;
  await page.keyboard.press('Tab');
  await sleep(350);
  info = await page.evaluate(() => ({ activeId: document.activeElement.id, scrollY: Math.round(window.scrollY) }));
  assert.equal(info.activeId, 'film-toggle');
  assert.ok(Math.abs(info.scrollY - yAtFilm) <= 4, `Tab after CTA jumped scroll ${yAtFilm} -> ${info.scrollY}`);

  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
  await sleep(400);
  await page.click('.hero-index-item[data-chapter-link="sports"]');
  await sleep(1600);
  info = await page.evaluate(() => ({ hash: location.hash, activeId: document.activeElement.id, search: location.search }));
  assert.equal(info.activeId, 'wall');
  assert.equal(info.search, '?chapter=sports', 'setting the hash must not drop the chapter query');
  assert.equal(info.hash, '#wall');
  await context.close();
});

test('hero intro and scroll reveals finish with fully visible elements', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  await sleep(1500);
  const hero = await page.$eval('.hero-title-line', (el) => ({
    opacity: getComputedStyle(el).opacity,
    transform: getComputedStyle(el).transform,
  }));
  assert.equal(hero.opacity, '1');
  assert.ok(hero.transform === 'none' || hero.transform === 'matrix(1, 0, 0, 1, 0, 0)', hero.transform);

  await page.evaluate(() => window.scrollTo(0, document.querySelector('#wall').offsetTop));
  await sleep(1100);
  const firstCards = await page.$$eval('#wall-grid .card', (els) =>
    els.slice(0, 4).map((el) => getComputedStyle(el).opacity)
  );
  assert.ok(firstCards.every((o) => o === '1'), `first cards opacity: ${firstCards.join(',')}`);
  assert.deepEqual(diag.pageErrors, []);
  assert.deepEqual(diag.external, []);
  await context.close();
});
