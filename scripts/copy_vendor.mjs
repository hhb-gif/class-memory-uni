#!/usr/bin/env node
// Copy GSAP + Lenis browser builds from the global npm root into vendor/ so
// the site can serve them locally. Committed so deployments do not depend on
// global packages being installed.
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendorDir = path.join(root, 'vendor');

function globalRoot() {
  if (process.env.NPM_GLOBAL_ROOT) return process.env.NPM_GLOBAL_ROOT;
  try {
    return execSync('npm root -g', { encoding: 'utf8' }).trim();
  } catch {
    return '';
  }
}

const g = globalRoot();
const sources = [
  ['gsap/dist/gsap.min.js', 'gsap.min.js'],
  ['gsap/dist/ScrollTrigger.min.js', 'ScrollTrigger.min.js'],
  ['gsap/dist/Flip.min.js', 'Flip.min.js'],
  ['lenis/dist/lenis.min.js', 'lenis.min.js'],
  ['lenis/dist/lenis.css', 'lenis.css'],
];

fs.mkdirSync(vendorDir, { recursive: true });
for (const [rel, name] of sources) {
  const from = path.join(g, rel);
  if (!g || !fs.existsSync(from)) {
    throw new Error(
      `cannot find ${rel} under global node_modules (${g || 'unknown'}). ` +
        'Run: npm i -g gsap@3.15.0 lenis@1.3.25, or set NPM_GLOBAL_ROOT.'
    );
  }
  fs.copyFileSync(from, path.join(vendorDir, name));
  console.log(`vendor/${name}  <-  ${from}`);
}
