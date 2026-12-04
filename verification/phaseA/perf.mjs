// Phase A-5 performance comparison. Same steps for any test build folder.
//   node verification/phaseA/perf.mjs <build-folder> [label]
// Headless Chrome with SwiftShader (software GL): absolute FPS is NOT
// representative of student devices; use only for before/after comparison.
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2]);
const label = process.argv[3] || path.basename(root);
const server = createServer(async (req, res) => {
  try {
    const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!f.startsWith(root + path.sep)) throw Error();
    res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' })[path.extname(f)] || 'text/html');
    res.end(await readFile(f));
  } catch { res.writeHead(404).end(); }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('dialog', (d) => d.accept());
// Phase D-1: capture the Phaser game (any build) to count live display objects/tweens.
await page.context().addInitScript(() => { let P; Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => { P = v; try { const s = v.Game.prototype.step; v.Game.prototype.step = function (...a) { window.__hojaGame = this; return s.apply(this, a); }; } catch {} } }); });
const tail = (fr) => ({ p99: +fr[Math.floor(fr.length * 0.99)].toFixed(1), stalls50: fr.filter((d) => d > 50).length, stalls100: fr.filter((d) => d > 100).length, stalls250: fr.filter((d) => d > 250).length, maxMs: +fr[fr.length - 1].toFixed(1), frames: fr.length });
// Phase D-1: optional HOJA_PERF_QUALITY=high|medium|low|minimal pins the
// Adaptive Quality level (same decoration as a build without it). Unset: unchanged.
if (process.env.HOJA_PERF_QUALITY) await page.context().addInitScript((lvl) => { try { localStorage.setItem('hoja.quality.v1', JSON.stringify({ v: 1, mode: 'manual', manualLevel: lvl, stableLevel: lvl, profile: 60 })); } catch {} }, process.env.HOJA_PERF_QUALITY);
// Phase D-1: extra fields from the common frame monitor when the build has it (absent before D-1).
const d1 = async (g) => g.evaluate(() => window.HOJA_FRAME_MONITOR ? { monitor: window.HOJA_FRAME_MONITOR.summary(), stalls: (({ stalls50, stalls100, stalls250, longestLowStreakMs }) => ({ stalls50, stalls100, stalls250, longestLowStreakMs }))(window.HOJA_FRAME_MONITOR.totals()), quality: { level: window.HOJA_QUALITY.level, mode: window.HOJA_QUALITY.mode, transitions: window.HOJA_QUALITY.stats().transitions } } : null).catch(() => null);
const heap = async (p) => { const c = await p.context().newCDPSession(p); await c.send('HeapProfiler.collectGarbage'); const h = await c.send('Runtime.getHeapUsage'); await c.detach(); return +(h.usedSize / 1048576).toFixed(2); };
const t0 = Date.now();
await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
const makerLoadMs = Date.now() - t0;
await page.locator('#newProject').click();
await page.evaluate(() => { const m = map(); m.height = 40; m.spawn = { x: 6, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 128, h: 10, kind: 'ground' }]; m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 30, y: 27, w: 2, h: 2 }, { id: 'e2', type: 'enemy', enemyType: 'OWL', x: 44, y: 19, w: 2, h: 2 }, { id: 'g1', type: 'gimmick', x: 36, y: 20, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 128, speed: 45, radius: 28, embedded: false } }]; refresh(); });
const makerHeapMb = await heap(page);
const ready = () => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.makerBackgroundInfo?.();
let t1 = Date.now();
const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
await game.waitForFunction(ready, null, { timeout: 60000 });
const firstPlayMs = Date.now() - t1;
await game.waitForTimeout(1500);
const frames = await game.evaluate(() => new Promise((res) => { const t = []; let last = performance.now(); const end = last + 5000; const f = (now) => { t.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); }));
frames.sort((a, b) => a - b);
const fps = +(1000 / (frames.reduce((a, b) => a + b, 0) / frames.length)).toFixed(1);
const p95 = +frames[Math.floor(frames.length * 0.95)].toFixed(1);
const d1Frames = await d1(game);
const frameTail = tail(frames);
const pool = await game.evaluate(() => window.HOJA_TEST_PROBE.perfInfo?.()?.pool || null).catch(() => null);
const objects = await game.evaluate(() => (() => { const g = window.__hojaGame; if (!g) return null; let children = 0, visible = 0, tweens = 0; for (const s of g.scene.getScenes(true)) { for (const o of s.children.list) { children++; if (o.visible) visible++; } tweens += s.tweens ? s.tweens.getTweens().length : 0; } return { children, visible, tweens }; })());
const resources = await game.evaluate(() => performance.getEntriesByType('resource').reduce((a, r) => ({ count: a.count + 1, bytes: a.bytes + (r.transferSize || r.encodedBodySize || 0), ms: Math.max(a.ms, r.responseEnd) }), { count: 0, bytes: 0, ms: 0 }));
const gameHeap1 = await heap(game);
// Repeated play tests: A, A, B (title change) x3 + 1 = 10 loads into the same window.
const replays = [];
for (let i = 0; i < 9; i++) {
  if (i % 3 === 2) await page.evaluate((n) => { project.title = 'B' + n; refresh(); }, i);
  t1 = Date.now();
  await page.locator('#play').click();
  await page.waitForFunction(() => /✓/.test(document.getElementById('status').textContent), null, { timeout: 60000 });
  await game.waitForFunction(ready, null, { timeout: 60000 });
  replays.push(Date.now() - t1);
  await page.evaluate(() => { document.getElementById('status').textContent = ''; });
}
await game.waitForTimeout(1500);
const gameHeap10 = await heap(game);
const out = { label, build: path.relative(process.cwd(), root), // relative: no local user paths in committed results
  quality: process.env.HOJA_PERF_QUALITY || null, d1: d1Frames, frameTail, objects, pool, makerLoadMs, makerHeapMb, firstPlayMs, fps, frameP95Ms: p95, resources, gameHeapAfter1Mb: gameHeap1, gameHeapAfter10Mb: gameHeap10, heapGrowthMb: +(gameHeap10 - gameHeap1).toFixed(2), replayMs: { min: Math.min(...replays), max: Math.max(...replays), mean: Math.round(replays.reduce((a, b) => a + b, 0) / replays.length) }, windows: browser.contexts()[0].pages().length };
console.log(JSON.stringify(out));
await browser.close();
server.close();
