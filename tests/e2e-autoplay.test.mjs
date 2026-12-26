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
const noOf = (id) => `NO.${data.photos.find((p) => p.id === id).no}`;
const TICK = 250; // fast-forwarded autoplay interval used by the tests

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

async function setup(page, id, tick = TICK) {
  await page.evaluate((ms) => { document.body.dataset.autoplayMs = String(ms); }, tick);
  await page.evaluate((pid) => { document.querySelector(`.card[data-id="${pid}"] .card-btn`).click(); }, id);
  await page.waitForSelector('#lightbox[open]');
}

const lbNo = async (page) => (await page.textContent('#lb-no')).trim();
const playText = async (page) => (await page.textContent('#lb-play')).trim();

test('autoplay advances to the last photo, ends with 放映结束/重播, and replay restarts at NO.01', async () => {
  const { context, page, diag } = await openPage(browser, server.url);
  const secondLast = data.photos[N - 2].id;
  const last = data.photos[N - 1].id;
  await setup(page, secondLast);
  assert.equal(await playText(page), '自动放映');
  await page.click('#lb-play');
  await sleep(340);
  assert.equal(await lbNo(page), noOf(last));
  assert.equal(await playText(page), '暂停');
  // wait until the slideshow reaches its end state on the last photo
  await page.waitForFunction(() => document.querySelector('#lightbox').dataset.ended === 'true', null, { timeout: 3000 });
  assert.equal(await playText(page), '重播');
  assert.match(await page.textContent('#lb-status'), /放映结束/);
  await sleep(450);
  assert.equal(await lbNo(page), noOf(last), 'must stop on the last photo');

  await page.click('#lb-play'); // replay
  assert.equal(await lbNo(page), noOf('p01'));
  assert.equal(await playText(page), '暂停');
  assert.equal(await page.$eval('#lightbox', (d) => d.dataset.ended), undefined);
  assert.equal((await page.textContent('#lb-status')).trim(), '');
  assert.deepEqual(diag.pageErrors, []);
  await context.close();
});

test('pause/resume works via the button and Space, without stacking timers', async () => {
  const { context, page } = await openPage(browser, server.url);
  await setup(page, 'p01');
  await page.click('#lb-play'); // playing
  assert.equal(await playText(page), '暂停');
  await page.click('#lb-play'); // paused
  assert.equal(await playText(page), '继续');
  assert.match(await page.textContent('#lb-status'), /已暂停/);
  await sleep(400);
  assert.equal(await lbNo(page), noOf('p01'), 'paused slideshow must not advance');

  await page.keyboard.press('Space'); // resume
  assert.equal(await playText(page), '暂停');
  await sleep(340);
  assert.equal(await lbNo(page), noOf('p02'));

  // Two quick toggles (pause + resume) must leave exactly one timer running.
  await page.click('#lb-play'); // pause
  await page.click('#lb-play'); // resume
  await sleep(340);
  assert.equal(await lbNo(page), noOf('p03'), 'exactly one step after one interval');
  await context.close();
});

test('manual navigation during autoplay resets the timer and keeps playing; paused stays put', async () => {
  const { context, page } = await openPage(browser, server.url);
  await setup(page, 'p01', 300);
  await page.click('#lb-play');
  await sleep(200); // close to the first auto-advance
  await page.keyboard.press('ArrowRight');
  assert.equal(await lbNo(page), noOf('p02'));
  assert.equal(await playText(page), '暂停');
  await sleep(190); // past the original deadline (300ms) but before the reset one (200 + 300ms)
  assert.equal(await lbNo(page), noOf('p02'), 'timer should have been reset by manual navigation');
  await sleep(220); // now past the reset deadline
  assert.equal(await lbNo(page), noOf('p03'));

  // pause, then navigate manually: photo changes but stays paused
  await page.click('#lb-play'); // paused
  await page.keyboard.press('ArrowRight');
  assert.equal(await lbNo(page), noOf('p04'));
  assert.equal(await playText(page), '继续');
  await sleep(380);
  assert.equal(await lbNo(page), noOf('p04'), 'paused slideshow must not auto-advance after manual navigation');
  await context.close();
});

test('Ken Burns applies only when motion is allowed; reduced motion still advances', async () => {
  let opened = await openPage(browser, server.url);
  await setup(opened.page, 'p01');
  await opened.page.click('#lb-play');
  await sleep(150);
  const kb = await opened.page.$eval('#lb-img', (img) => ({
    cls: img.classList.contains('is-kenburns'),
    name: getComputedStyle(img).animationName,
  }));
  assert.ok(kb.cls, 'is-kenburns class expected while playing');
  assert.notEqual(kb.name, 'none');
  await opened.context.close();

  opened = await openPage(browser, server.url, { reducedMotion: 'reduce' });
  await setup(opened.page, 'p01');
  await opened.page.click('#lb-play');
  await sleep(150);
  assert.equal(await opened.page.$eval('#lb-img', (img) => img.classList.contains('is-kenburns')), false);
  await sleep(200);
  assert.equal(await lbNo(opened.page), noOf('p02'), 'reduced motion should still auto-advance');
  await opened.context.close();
});

test('Ken Burns restarts on every photo while autoplaying', async () => {
  const { context, page } = await openPage(browser, server.url);
  await setup(page, 'p01');
  await page.evaluate(() => {
    window.__kbStarts = 0;
    document.querySelector('#lb-img').addEventListener('animationstart', (event) => {
      if (event.animationName === 'lb-kenburns') window.__kbStarts += 1;
    });
  });
  await page.click('#lb-play');
  await sleep(640); // two auto-advances at a 250ms tick -> NO.03
  assert.equal(await lbNo(page), noOf('p03'));
  const starts = await page.evaluate(() => window.__kbStarts);
  assert.ok(starts >= 3, `expected a Ken Burns restart per photo, got ${starts} animationstart events`);
  const anim = await page.$eval('#lb-img', (img) => {
    const list = img.getAnimations();
    return list.length ? { state: list[0].playState, time: list[0].currentTime } : null;
  });
  assert.ok(anim && anim.state === 'running', 'Ken Burns should be running on the current photo');
  assert.ok(Number(anim.time) < 250, `Ken Burns should have restarted for the new photo, currentTime=${anim?.time}`);
  await context.close();
});

test('progress ticks match the photo count and follow the current photo', async () => {
  const { context, page } = await openPage(browser, server.url);
  await setup(page, 'p01');
  assert.equal(await page.locator('#lb-ticks .lb-tick').count(), N);
  const tickState = () =>
    page.$$eval('#lb-ticks .lb-tick', (els) =>
      els.map((el, i) => (el.classList.contains('is-current') ? 'C' : el.classList.contains('is-done') ? 'D' : '.')).join('')
    );
  assert.equal((await tickState()).indexOf('C'), 0);
  await page.click('#lb-play');
  await sleep(340);
  const state = await tickState();
  assert.equal(state[0], 'D');
  assert.equal(state.indexOf('C'), 1);
  await context.close();
});
