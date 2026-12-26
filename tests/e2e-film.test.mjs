import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

import { launchBrowser, openPage, sleep, startStaticServer, distDir } from './e2e-helpers.mjs';

function loadData() {
  const code = fs.readFileSync(path.join(distDir, 'data/photos.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  return ctx.window.__MEMORY_DATA__;
}
const data = loadData();
const N = data.photos.length;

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

const trackStyle = (page, row) =>
  page.$eval(`.film-row--${row} .film-track`, (el) => {
    const cs = getComputedStyle(el);
    return { name: cs.animationName, duration: parseFloat(cs.animationDuration), state: cs.animationPlayState };
  });

test('film strip: two rows, each with an original and an aria-hidden duplicate group', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  for (const row of ['a', 'b']) {
    const groups = page.locator(`.film-row--${row} .film-group`);
    assert.equal(await groups.count(), 2);
    const hiddenIndexes = [];
    for (let i = 0; i < 2; i++) {
      if ((await groups.nth(i).getAttribute('aria-hidden')) === 'true') hiddenIndexes.push(i);
      assert.equal(await groups.nth(i).locator('.film-item').count(), N);
    }
    assert.equal(hiddenIndexes.length, 1, `row ${row} needs exactly one aria-hidden duplicate group`);
    // Row B starts its animation at translateX(-50%), so its visible group must be the real one (second).
    assert.equal(hiddenIndexes[0], row === 'b' ? 0 : 1, `row ${row} duplicate group on the wrong side`);
    assert.equal(await groups.nth(hiddenIndexes[0]).locator('.film-item[tabindex="-1"]').count(), N);
  }
  // Roving tabindex: each row exposes exactly one tab stop (its first real item), not 44.
  assert.equal(await page.locator('#film .film-item[tabindex="0"]').count(), 2);
  assert.deepEqual(diag.consoleErrors, []);
  assert.deepEqual(diag.pageErrors, []);
  assert.deepEqual(diag.external, []);
  await context.close();
});

test('reduced motion: row B exposes real photos on screen at load and they open the lightbox', async () => {
  const { context, page } = await openPage(browser, server.url, { reducedMotion: 'reduce' });
  // Row B's sequence starts halfway through the list and animates from translateX(-50%) to 0,
  // so its first real photo must sit at the left edge of the viewport while paused.
  const firstOfRowB = data.photos[Math.floor(N / 2)];
  const btn = page.locator(`.film-row--b .film-group:not([aria-hidden]) .film-item[data-id="${firstOfRowB.id}"]`);
  const box = await btn.boundingBox();
  const vw = await page.evaluate(() => window.innerWidth);
  assert.ok(box && box.x + box.width > 0 && box.x < vw, `row B real item should be on screen, x=${box?.x}`);
  await btn.click();
  await page.waitForSelector('#lightbox[open]');
  assert.equal((await page.textContent('#lb-no')).trim(), `NO.${firstOfRowB.no}`);
  await context.close();
});

test('duplicate (aria-hidden) film items still open their photo and hand focus back safely', async () => {
  const { context, page } = await openPage(browser, server.url);
  await page.evaluate(() => {
    document.querySelector('.film-row--b .film-group[aria-hidden="true"] .film-item[data-id="p03"]').click();
  });
  await page.waitForSelector('#lightbox[open]');
  assert.equal((await page.textContent('#lb-no')).trim(), 'NO.03');
  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () => !document.querySelector('#lightbox').open && !document.documentElement.classList.contains('lb-open')
  );
  const active = await page.evaluate(() => ({
    id: document.activeElement.id,
    inHidden: !!document.activeElement.closest('.film-group[aria-hidden="true"]'),
  }));
  assert.equal(active.inHidden, false, 'focus must never be returned to an aria-hidden duplicate');
  assert.equal(active.id, 'film-toggle');
  await context.close();
});

test('arrow keys move focus between real film items inside a row (roving tabindex)', async () => {
  const { context, page } = await openPage(browser, server.url);
  await page.focus('.film-row--a .film-group:not([aria-hidden]) .film-item[data-id="p01"]');
  await page.keyboard.press('ArrowRight');
  let active = await page.evaluate(() => ({
    id: document.activeElement.dataset.id,
    tabZero: document.querySelectorAll('.film-row--a .film-item[tabindex="0"]').length,
  }));
  assert.equal(active.id, 'p02');
  assert.equal(active.tabZero, 1);
  await page.keyboard.press('End');
  active = await page.evaluate(() => document.activeElement.dataset.id);
  assert.equal(active, `p${String(N).padStart(2, '0')}`);
  await page.keyboard.press('Home');
  assert.equal(await page.evaluate(() => document.activeElement.dataset.id), 'p01');
  await context.close();
});

test('film tracks animate slowly in opposite directions', async () => {
  const { context, page } = await openPage(browser, server.url);
  const a = await trackStyle(page, 'a');
  const b = await trackStyle(page, 'b');
  assert.notEqual(a.name, 'none');
  assert.notEqual(b.name, 'none');
  assert.notEqual(a.name, b.name);
  assert.ok(a.duration >= 60, `row a duration ${a.duration}s < 60s`);
  assert.ok(b.duration >= 60, `row b duration ${b.duration}s < 60s`);
  await context.close();
});

test('toggle button pauses and resumes the film strip', async () => {
  const { context, page } = await openPage(browser, server.url);
  const toggle = page.locator('#film-toggle');
  assert.equal((await toggle.textContent()).trim(), '暂停');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.ok(!(await page.$eval('#film', (el) => el.classList.contains('is-paused'))));

  await toggle.click();
  assert.equal((await toggle.textContent()).trim(), '播放');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.ok(await page.$eval('#film', (el) => el.classList.contains('is-paused')));
  assert.equal((await trackStyle(page, 'a')).state, 'paused');
  assert.equal((await trackStyle(page, 'b')).state, 'paused');

  await toggle.click();
  assert.equal((await toggle.textContent()).trim(), '暂停');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal((await trackStyle(page, 'a')).state, 'running');
  await context.close();
});

test('hovering a film row pauses it until the pointer leaves', async () => {
  const { context, page } = await openPage(browser, server.url);
  // The strip is permanently animating, so Playwright's stability wait would never finish: force the pointer move.
  await page.hover('.film-row--a .film-group:first-child .film-item >> nth=2', { force: true });
  await sleep(120);
  assert.equal((await trackStyle(page, 'a')).state, 'paused');
  await page.mouse.move(4, 4);
  await sleep(120);
  assert.equal((await trackStyle(page, 'a')).state, 'running');
  await context.close();
});

test('reduced motion starts paused but manual play still works', async () => {
  const { context, page } = await openPage(browser, server.url, { reducedMotion: 'reduce' });
  const toggle = page.locator('#film-toggle');
  assert.ok(await page.$eval('#film', (el) => el.classList.contains('is-paused')));
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal((await toggle.textContent()).trim(), '播放');
  assert.equal((await trackStyle(page, 'a')).state, 'paused');

  await toggle.click();
  assert.equal((await trackStyle(page, 'a')).state, 'running');
  assert.equal((await toggle.textContent()).trim(), '暂停');
  await context.close();
});
