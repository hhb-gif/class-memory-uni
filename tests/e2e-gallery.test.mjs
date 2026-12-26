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
const chapter = (slug) => data.chapters.find((c) => c.slug === slug);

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

test('loads clean and renders every card', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  assert.equal(await page.locator('#wall-grid .card').count(), N);
  assert.equal((await visibleIds(page)).length, N);
  assert.equal(await page.locator('#wall-grid .card .card-text').count(), 0, 'no authored captions on cards');
  const labels = await page.$$eval('#wall-grid .card', (els) => els.map((e) => e.querySelector('.card-no').textContent.trim()));
  assert.equal(labels[0], 'NO.01');
  assert.equal(labels[labels.length - 1], `NO.${String(N).padStart(2, '0')}`);
  assert.deepEqual(diag.consoleErrors, []);
  assert.deepEqual(diag.pageErrors, []);
  assert.deepEqual(diag.failed, []);
  assert.deepEqual(diag.external, []);
  await context.close();
});

test('filter sports shows only that chapter, updates count and URL', async () => {
  const { context, page } = await openPage(browser, server.url);
  await page.click('#wall-tabs .tab[data-chapter="sports"]');
  await sleep(900);
  const ids = await visibleIds(page);
  assert.equal(ids.length, countOf('sports'));
  for (const id of ids) assert.equal(data.photos.find((p) => p.id === id).chapter, 'sports');
  assert.equal((await page.textContent('#wall-count')).trim(), `${chapter('sports').no} ${chapter('sports').name} · ${countOf('sports')} 张`);
  assert.equal(new URL(page.url()).searchParams.get('chapter'), 'sports');
  const tab = page.locator('#wall-tabs .tab[data-chapter="sports"]');
  assert.equal(await tab.getAttribute('aria-pressed'), 'true');
  assert.ok((await tab.getAttribute('class')).includes('is-active'));
  assert.equal(await page.locator('#wall-tabs .tab[aria-pressed="true"]').count(), 1);
  await context.close();
});

test('all tab restores every card and removes the query param', async () => {
  const { context, page } = await openPage(browser, server.url, { path: '?chapter=events' });
  await sleep(700);
  assert.equal((await visibleIds(page)).length, countOf('events'));
  await page.click('#wall-tabs .tab[data-chapter="all"]');
  await sleep(1000);
  assert.equal((await visibleIds(page)).length, N);
  assert.equal((await page.textContent('#wall-count')).trim(), `共 ${N} 张 · 6 个章节`);
  assert.equal(new URL(page.url()).searchParams.has('chapter'), false);
  assert.equal(await page.locator('#wall-tabs .tab[data-chapter="all"]').getAttribute('aria-pressed'), 'true');
  await context.close();
});

test('deep link applies filter on load; invalid slug falls back to all and cleans URL', async () => {
  let opened = await openPage(browser, server.url, { path: '?chapter=classroom' });
  await sleep(900);
  let ids = await visibleIds(opened.page);
  assert.equal(ids.length, countOf('classroom'));
  assert.ok(ids.every((id) => data.photos.find((p) => p.id === id).chapter === 'classroom'));
  assert.equal(await opened.page.locator('#wall-tabs .tab[data-chapter="classroom"]').getAttribute('aria-pressed'), 'true');
  await opened.context.close();

  opened = await openPage(browser, server.url, { path: '?chapter=nope' });
  await sleep(900);
  ids = await visibleIds(opened.page);
  assert.equal(ids.length, N);
  assert.equal(new URL(opened.page.url()).search, '');
  assert.equal(await opened.page.locator('#wall-tabs .tab[data-chapter="all"]').getAttribute('aria-pressed'), 'true');
  await opened.context.close();
});

test('rapid filter clicks settle on the last selected chapter', async () => {
  const { context, page } = await openPage(browser, server.url);
  await page.click('#wall-tabs .tab[data-chapter="sports"]');
  await page.click('#wall-tabs .tab[data-chapter="events"]');
  await page.click('#wall-tabs .tab[data-chapter="classroom"]');
  await sleep(1100);
  const ids = await visibleIds(page);
  assert.equal(ids.length, countOf('classroom'));
  assert.ok(ids.every((id) => data.photos.find((p) => p.id === id).chapter === 'classroom'));
  assert.equal(new URL(page.url()).searchParams.get('chapter'), 'classroom');
  assert.equal(await page.locator('#wall-tabs .tab.is-active').count(), 1);
  await context.close();
});

test('small photos are capped below their native width (never upscaled)', async () => {
  const smallest = data.photos.reduce((a, b) => (b.w < a.w ? b : a), data.photos[0]);
  const expectedCap = Math.round(smallest.w / 1.25);
  const { context, page } = await openPage(browser, server.url);
  const box = await page.locator(`.card[data-id="${smallest.id}"] .card-media`).boundingBox();
  assert.ok(box.width <= expectedCap + 1, `small card rendered ${box.width}px > cap ${expectedCap}px`);
  assert.ok(box.width <= smallest.w, 'small card must never be wider than its source');
  await context.close();
});

test('chapter tabs work with keyboard', async () => {
  const { context, page } = await openPage(browser, server.url);
  await page.focus('#wall-tabs .tab[data-chapter="volunteer"]');
  await page.keyboard.press('Enter');
  await sleep(900);
  const ids = await visibleIds(page);
  assert.equal(ids.length, countOf('volunteer'));
  assert.ok(ids.every((id) => data.photos.find((p) => p.id === id).chapter === 'volunteer'));
  assert.equal(chapter('volunteer').name, '志愿');
  await context.close();
});
