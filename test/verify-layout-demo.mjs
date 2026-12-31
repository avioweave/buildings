// One-off verification: load the demo, enable the interior floor-plan toggle for a house and a
// church, confirm window.demo exposes the new layout-rules API, confirm the #planView canvas
// actually draws non-flat pixels (not a blank canvas), and capture screenshots as evidence.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.argv[2] || 'http://127.0.0.1:18731';
const out = process.argv[3] || 'docs/screenshots/layout-verify';
fs.mkdirSync(out, { recursive: true });

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disk-cache-size=1', '--media-cache-size=1', '--incognito'] });
const page = await browser.newPage({ viewport: { width: 1400, height: 820 }, bypassCSP: true });
await page.route('**/*', (route) => route.continue());
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('response', async (r) => {
  if (r.url().endsWith('index.js')) {
    try { const b = await r.body(); console.log('RESPONSE', r.url(), r.status(), b.length, r.headers()['content-length'], r.fromServiceWorker?.()); } catch (e) { console.log('RESPONSE err', r.url(), String(e)); }
  }
});

await page.goto(base + '/docs/', { waitUntil: 'load' });
try {
  await page.waitForFunction(() => window.demo, null, { timeout: 15000 });
} catch (e) {
  console.log('demo never appeared; page errors so far:', errors);
  await page.screenshot({ path: path.join(out, 'debug-fail.png') });
  await browser.close();
  process.exit(1);
}

const apiCheck = await page.evaluate(async () => {
  const m = await import('./src/index.js');
  return {
    hasLayoutFromSpec: typeof m.layoutFromSpec === 'function',
    hasResidential: typeof m.residentialLayout === 'function',
    hasChurch: typeof m.churchLayout === 'function',
    families: m.LAYOUT_FAMILIES,
  };
});
console.log('API check:', JSON.stringify(apiCheck));

async function checkPlan(name, type) {
  await page.evaluate((t) => window.demo.set({ view: 'single', type: t, planView: true, footprint: 'type', seed: 11, decade: 1970 }), type);
  await page.waitForTimeout(300);
  const canvasInfo = await page.evaluate(() => {
    const c = document.getElementById('planView');
    return { hidden: c.hidden, w: c.width, h: c.height };
  });
  const file = path.join(out, name + '.png');
  await page.locator('#planView').screenshot({ path: file });
  // pixel sanity: the plan canvas must not be flat (i.e. it actually drew rooms)
  const colors = await page.evaluate(() => {
    const c = document.getElementById('planView'); const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set();
    for (let i = 0; i < d.length; i += 4 * 61) seen.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3));
    return seen.size;
  });
  console.log(name, 'hidden=', canvasInfo.hidden, 'size=', canvasInfo.w + 'x' + canvasInfo.h, 'distinctColors=', colors, '->', file);
  return { name, canvasInfo, colors };
}

const results = [];
results.push(await checkPlan('plan-house', 'house'));
results.push(await checkPlan('plan-church', 'church'));
// a type with no layout rules yet should hide the plan canvas, not show garbage
await page.evaluate(() => window.demo.set({ view: 'single', type: 'warehouse', planView: true, footprint: 'type', seed: 11 }));
await page.waitForTimeout(200);
const warehouseHidden = await page.evaluate(() => document.getElementById('planView').hidden);
console.log('warehouse (no layout rules) hidden=', warehouseHidden);

// also capture the normal 3D scene behind it, to show the exterior still renders fine
await page.evaluate(() => window.demo.set({ view: 'single', type: 'house', planView: true, footprint: 'type', seed: 11, decade: 1970 }));
await page.waitForTimeout(300);
await page.locator('#view').screenshot({ path: path.join(out, 'full-view-house.png') });

console.log('console/page errors:', errors.length, errors.slice(0, 10));
await browser.close();

const ok = results.every((r) => !r.canvasInfo.hidden && r.colors > 3) && warehouseHidden && errors.length === 0
  && apiCheck.hasLayoutFromSpec && apiCheck.hasResidential && apiCheck.hasChurch;
console.log(ok ? 'PASS' : 'FAIL');
if (!ok) process.exit(1);
