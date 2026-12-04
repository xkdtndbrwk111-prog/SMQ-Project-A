// Phase C performance: same Maker map with many existing monsters, on any test build.
//   node verification/phaseC/perf-mass.mjs <build-folder> [label] [enemyCount]
// Headless Chrome + SwiftShader: compare before/after only (not student-device FPS).
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2]);
const label = process.argv[3] || path.basename(root);
const N = Number(process.argv[4] || 160);
const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
// Phase D-1: capture the Phaser game (any build) to count live display objects/tweens.
await page.context().addInitScript(() => { let P; Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => { P = v; try { const s = v.Game.prototype.step; v.Game.prototype.step = function (...a) { window.__hojaGame = this; return s.apply(this, a); }; } catch {} } }); });
// Phase D-1: optional HOJA_PERF_QUALITY=high|medium|low|minimal pins the
// Adaptive Quality level (same decoration as a build without it). Unset: unchanged.
if (process.env.HOJA_PERF_QUALITY) await page.context().addInitScript((lvl) => { try { localStorage.setItem('hoja.quality.v1', JSON.stringify({ v: 1, mode: 'manual', manualLevel: lvl, stableLevel: lvl, profile: 60 })); } catch {} }, process.env.HOJA_PERF_QUALITY);
const base = `http://127.0.0.1:${server.address().port}`;
await page.goto(base + '/hoja-lab.html'); // any page hosting maker-compat-arcade with the test cartridge boot
await page.waitForFunction(() => { const G = document.getElementById('game')?.contentWindow; return G && typeof G.HOJA_V061_IMPORT === 'function' && G.HOJA_TEST_PROBE?.state?.(); }, null, { timeout: 120000 });
const types = ['JUMPY', 'ROACH', 'MARTIAN', 'ROBOT', 'CIRCUIT', 'OWL', 'BLANKEY', 'HERMIE'];
const W = 400;
const objects = Array.from({ length: N }, (_, k) => ({ id: 'e' + k, type: 'enemy', enemyType: types[k % types.length], x: 60 + Math.floor((k * (W - 70)) / N), y: 13, w: 2, h: 2 }));
const project = { format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 'perf', maps: [{ id: 'p', name: 'p', theme: 'grassland', hojaGroundStyle: 'seasonal', width: W, height: 32, spawn: { x: 4, y: 15 }, terrain: [{ id: 'g', kind: 'ground', x: 0, y: 15, w: W, h: 17 }], objects, events: [] }] };
const t0 = Date.now();
const r = await page.evaluate(async (proj) => {
  const G = document.getElementById('game').contentWindow, P = G.HOJA_TEST_PROBE, w = (ms) => new Promise((x) => setTimeout(x, ms));
  await G.HOJA_V061_IMPORT(proj, null, 'p');
  const t1 = performance.now();
  for (let k = 0; k < 600 && !(P.state() && P.state().x > 0); k++) await w(50);
  const ready = performance.now() - t1;
  await w(2500);
  const fps = [], frames = []; let last = performance.now(), n = 0;
  const end = performance.now() + 8000;
  await new Promise((res) => { const f = (t) => { frames.push(t - last); last = t; if (t < end) G.requestAnimationFrame(f); else res(); }; G.requestAnimationFrame(f); });
  frames.sort((a, b) => a - b);
  const frameTail = { p99: +frames[Math.floor(frames.length * 0.99)].toFixed(1), stalls50: frames.filter((d) => d > 50).length, stalls100: frames.filter((d) => d > 100).length, stalls250: frames.filter((d) => d > 250).length, maxMs: +frames[frames.length - 1].toFixed(1), frames: frames.length };
  const objects = ((window) => (() => { const g = window.__hojaGame; if (!g) return null; let children = 0, visible = 0, tweens = 0; for (const s of g.scene.getScenes(true)) { for (const o of s.children.list) { children++; if (o.visible) visible++; } tweens += s.tweens ? s.tweens.getTweens().length : 0; } return { children, visible, tweens }; })())(G);
  const pool = G.HOJA_TEST_PROBE.perfInfo?.()?.pool || null;
  const st = P.monsterLabState?.();
  const heap = G.performance.memory ? G.performance.memory.usedJSHeapSize / 1048576 : null;
  const d1 = G.HOJA_FRAME_MONITOR ? { monitor: G.HOJA_FRAME_MONITOR.summary(), quality: { level: G.HOJA_QUALITY.level, mode: G.HOJA_QUALITY.mode, transitions: G.HOJA_QUALITY.stats().transitions } } : null;
  return { d1, frameTail, objects, pool, readyMs: Math.round(ready), fps: +(1000 / (frames.reduce((a, b) => a + b, 0) / frames.length)).toFixed(2), p95: +frames[Math.floor(frames.length * 0.95)].toFixed(1), heapMB: heap && +heap.toFixed(2), enemies: st ? st.stats : null, hojaAfter: P.state() };
}, project);
const out = { label, n: N, quality: process.env.HOJA_PERF_QUALITY || null, ...r, wallMs: Date.now() - t0, errors };
fs.appendFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'perf-mass.jsonl'), JSON.stringify(out) + '\n');
console.log(JSON.stringify(out));
await browser.close(); server.closeAllConnections(); server.close();
