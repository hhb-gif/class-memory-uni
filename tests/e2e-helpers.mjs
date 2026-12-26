// Shared Playwright helpers for the browser end-to-end tests.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startStaticServer } from '../scripts/serve.mjs';

const require = createRequire(import.meta.url);
const PLAYWRIGHT_PATH =
  process.env.PLAYWRIGHT_PATH || 'E:/OpenCode/projects/prompt-party/node_modules/playwright';

export const { chromium } = require(PLAYWRIGHT_PATH);
export { startStaticServer };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const distDir = path.join(root, 'dist');
export const projectRoot = root;

export async function launchBrowser() {
  return chromium.launch();
}

export async function openPage(browser, baseUrl, options = {}) {
  const {
    width = 1440,
    height = 900,
    reducedMotion = 'no-preference',
    js = true,
    path: urlPath = '',
    block = [],
    deviceScaleFactor = 1,
  } = options;

  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion,
    javaScriptEnabled: js,
    deviceScaleFactor,
  });
  const diag = { consoleErrors: [], pageErrors: [], failed: [], external: [] };
  const page = await context.newPage();

  page.on('console', (msg) => {
    if (msg.type() === 'error') diag.consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => diag.pageErrors.push(String(err)));
  page.on('requestfailed', (req) => {
    diag.failed.push(`${req.url()} :: ${req.failure()?.errorText || 'failed'}`);
  });
  page.on('response', (res) => {
    if (res.status() >= 400) diag.failed.push(`${res.url()} :: HTTP ${res.status()}`);
  });
  page.on('request', (req) => {
    const url = req.url();
    if (!url.startsWith(baseUrl) && !url.startsWith('data:') && !url.startsWith('blob:')) diag.external.push(url);
  });

  for (const pattern of block) {
    await page.route(pattern, (route) => route.abort());
  }

  await page.goto(`${baseUrl}/${urlPath}`, { waitUntil: 'load' });
  if (js) await page.waitForSelector('#wall-grid .card', { timeout: 4000 }).catch(() => {});
  return { context, page, diag };
}

export async function visibleIds(page) {
  return page.$$eval('#wall-grid .card', (els) =>
    els.filter((el) => el.offsetParent !== null).map((el) => el.dataset.id)
  );
}

export async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}
