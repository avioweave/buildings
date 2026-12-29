// Headless browser check + screenshots for the demo.
//   NODE_PATH=/home/ai/dev/anywhere-store/node_modules node test/browser-demo.mjs [baseUrl] [outDir] [--gpu] [--only=name,name]
// Serve the repo root first (python3 -m http.server 18731 --bind 127.0.0.1).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const args = process.argv.slice(2);
const base = (args.find((a) => !a.startsWith('--')) || 'http://127.0.0.1:18731').replace(/\/$/, '');
const out = args.filter((a) => !a.startsWith('--'))[1] || path.resolve('docs/screenshots');
const gpu = args.includes('--gpu');
const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
fs.mkdirSync(out, { recursive: true });

const launchArgs = gpu
  ? ['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist', '--enable-gpu']
  : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const browser = await chromium.launch({ args: launchArgs });
const page = await browser.newPage({ viewport: { width: 1400, height: 820 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.goto(base + '/docs/', { waitUntil: 'load' });
await page.waitForFunction(() => window.demo, null, { timeout: 120000 });
await page.evaluate(() => window.demo.pause());

const results = { gpu: await page.evaluate(() => window.demo.gpu()), shots: [], checks: [] };
const want = (n) => !only.length || only.some((o) => n === o || (o.endsWith('*') && n.startsWith(o.slice(0, -1))));
const shot = async (name, set, extra) => {
  if (!want(name)) return;
  await page.evaluate(([s, e]) => { window.demo.set(s); window.demo.hour(s.hour); if (e && e.look) window.demo.look(e.look[0], e.look[1]); window.demo.render(); }, [set, extra || null]);
  const file = path.join(out, name + '.png');
  await page.locator('#scene').screenshot({ path: file });
  const info = await page.evaluate(() => window.demo.info());
  // pixel sanity: the canvas must not be a flat colour
  const px = await page.evaluate(() => {
    const gl = window.demo.renderer.getContext(); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const b = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, b);
    const seen = new Set(); for (let i = 0; i < b.length; i += 4 * 97) seen.add((b[i] >> 3) << 10 | (b[i + 1] >> 3) << 5 | (b[i + 2] >> 3));
    return seen.size;
  });
  results.shots.push({ name, file, colors: px, info: info.stats.building, calls: info.info.calls, triangles: info.info.triangles });
  results.checks.push({ name, ok: px > 40 });
  console.log(name, px, info.stats.building, info.info.calls, info.info.triangles);
};

const base0 = { holiday: 'none', hour: 14, lod: '0', seed: 7, footprint: 'type', roof: 'auto', pitch: 0, height: 0, zoning: 'auto' };
const typeKeys = await page.evaluate(() => window.demo.types);
const DECADE = { church: 1900, college: 1920, train_station: 1910, courthouse: 1910, barn: 1920, small_business: 1910, library: 1930, post_office: 1940, gazebo: 1900, winery: 2010, highrise: 2000, cemetery: 1900 };
for (const k of typeKeys) await shot('type-' + k, { ...base0, view: 'single', type: k, footprint: 'type', decade: DECADE[k] || 2000, height: k === 'highrise' ? 60 : 0 });
await shot('catalog-lod0', { ...base0, view: 'catalog', decade: 1990 });
await shot('catalog-lod0-1920s', { ...base0, view: 'catalog', decade: 1920 });
await shot('eras-house', { ...base0, view: 'eras', type: 'house', footprint: 'L' });
await shot('eras-small-business', { ...base0, view: 'eras', type: 'small_business', footprint: 'rect' });
// one image per style band (Lewis's decade rule): same footprint + seed, only the band changes
const eraList = await page.evaluate(() => window.demo.eras);
for (const e of eraList) {
  const decade = Math.floor(e.sample / 10) * 10;
  await shot('era-house-' + e.key, { ...base0, view: 'single', type: 'house', footprint: 'L', decade });
  await shot('era-shop-' + e.key, { ...base0, view: 'single', type: 'small_business', footprint: 'rect', decade });
}
await shot('lods-house', { ...base0, view: 'lods', type: 'house', footprint: 'L', decade: 1920 });
await shot('lods-church', { ...base0, view: 'lods', type: 'church', decade: 1900 });
await shot('day-house', { ...base0, view: 'single', type: 'house', footprint: 'L', decade: 1990, hour: 14 });
await shot('night-house', { ...base0, view: 'single', type: 'house', footprint: 'L', decade: 1990, hour: 21 });
await shot('day-street', { ...base0, view: 'street', hour: 15 });
await shot('night-street', { ...base0, view: 'street', hour: 20.5 });
await shot('christmas-street', { ...base0, view: 'street', hour: 19, holiday: 'christmas' });
await shot('halloween-street', { ...base0, view: 'street', hour: 19, holiday: 'halloween' });
await shot('holidays-1910-house', { ...base0, view: 'holidays', type: 'house', footprint: 'rect', decade: 1910, hour: 18.75, seed: 12 });
await shot('holidays-1990-house', { ...base0, view: 'holidays', type: 'house', footprint: 'L', decade: 1990, hour: 18.75, seed: 5 });
await shot('christmas-house', { ...base0, view: 'single', type: 'house', footprint: 'rect', decade: 1900, hour: 19, holiday: 'christmas' });
await shot('halloween-house', { ...base0, view: 'single', type: 'house', footprint: 'rect', decade: 1920, hour: 19, holiday: 'halloween', seed: 3 });
await shot('mainstreet-day', { ...base0, view: 'mainstreet', hour: 15 });
await shot('mainstreet-night', { ...base0, view: 'mainstreet', hour: 21 });
await shot('mainstreet-strip', { ...base0, view: 'mainstreet', hour: 15 }, { look: [[-20, 55, -95], [0, 2, 30]] });
await shot('mainstreet-strip-night', { ...base0, view: 'mainstreet', hour: 21 }, { look: [[-20, 55, -95], [0, 2, 30]] });
for (const fp of ['L', 'U', 'T', 'irregular', 'courtyard', 'octagon']) await shot('footprint-' + fp, { ...base0, view: 'single', type: 'auto', zoning: fp === 'courtyard' ? 'commercial' : 'residential', footprint: fp, decade: 1950, roof: fp === 'courtyard' ? 'auto' : 'hip' });

if (want('stress')) {
  await page.evaluate(() => window.demo.set({ view: 'stress', lod: 'auto', holiday: 'none', hour: 14 }));
  const ft = await page.evaluate(() => window.demo.frameTime(10));
  await page.locator('#scene').screenshot({ path: path.join(out, 'stress-2000.png') });
  const info = await page.evaluate(() => window.demo.info());
  results.stress = { ...ft, batch: info.stats.batch };
  await page.evaluate(() => window.demo.set({ view: 'stress', lod: '3' }));
  results.stressLod3 = { ...(await page.evaluate(() => window.demo.frameTime(10))), batch: (await page.evaluate(() => window.demo.info())).stats.batch };
  console.log('stress', JSON.stringify(results.stress), JSON.stringify(results.stressLod3));
}
results.errors = errors;
fs.writeFileSync(path.join(out, 'results.json'), JSON.stringify(results, null, 1));
await browser.close();
const bad = results.checks.filter((c) => !c.ok);
console.log('errors', errors.length, errors.slice(0, 5));
if (errors.length || bad.length) { console.log('FAILED', bad); process.exit(1); }
console.log('ok', results.shots.length, 'shots');
