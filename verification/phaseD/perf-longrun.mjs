// Phase D-1 long-run stability: minutes of continuous play on one Maker map,
// sampled every 30 s (FPS, p95/p99, stalls, heap after GC, live display
// objects, tweens, VFX pool reuse, quality level).
//   node verification/phaseD/perf-longrun.mjs <build-folder> [minutes=5] [label]
//   HOJA_PERF_QUALITY=high|medium|low|minimal pins the level (unset: Auto).
// Headless Chrome + SwiftShader: compare runs with each other, not with devices.
// D-2 (supervisor): every sample records real elapsed time (wall clock), the
// monotonic clock (stops while the system sleeps), page time and game time, and
// the sample interval. A system sleep or abnormal measurement gap marks the
// sample and the run INVALID; such data is never read as an FPS drop.
// Run long runs under `caffeinate -ims` (verification/phaseD2/longrun-d2.sh).
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const root = path.resolve(process.argv[2]);
const minutes = Number(process.argv[3] || 5);
const label = process.argv[4] || path.basename(root);
const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
page.on('dialog', (d) => d.accept());
await page.context().addInitScript(() => { let P; Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => { P = v; try { const s = v.Game.prototype.step; v.Game.prototype.step = function (...a) { window.__hojaGame = this; return s.apply(this, a); }; } catch {} } }); });
if (process.env.HOJA_PERF_QUALITY) await page.context().addInitScript((lvl) => { try { localStorage.setItem('hoja.quality.v1', JSON.stringify({ v: 1, mode: 'manual', manualLevel: lvl, stableLevel: lvl, profile: 60 })); } catch {} }, process.env.HOJA_PERF_QUALITY);
await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
await page.locator('#newProject').click();
await page.evaluate(() => {
  const m = map(), F = 30, types = ['JUMPY', 'ROACH', 'MARTIAN', 'ROBOT', 'OWL', 'BLANKEY'];
  m.theme = 'grassland'; m.width = 160; m.height = 40; m.spawn = { x: 10, y: F };
  m.terrain = [{ id: 'floor', x: 0, y: F, w: 160, h: 10, kind: 'ground' }, { id: 'ledge', x: 60, y: F - 6, w: 12, h: 1, kind: 'ground' }];
  m.objects = Array.from({ length: 18 }, (_, k) => ({ id: 'e' + k, type: 'enemy', enemyType: types[k % types.length], x: 20 + k * 7, y: F - 3, w: 2, h: 2 }))
    .concat([{ id: 'g1', type: 'gimmick', x: 90, y: F - 7, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 96, speed: 45, radius: 28, embedded: false } }, { id: 's1', type: 'spring', x: 40, y: F - 1, w: 1, h: 1 }]);
  refresh();
});
const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
const errors = []; game.on('pageerror', (e) => errors.push(e.message));
// D-2C: regression run 3's 30-minute run ended with only a Node crash line (cause lost).
// Record browser/page lifecycle events and any harness exception, and always print a
// result JSON; an aborted run is reported as ABORTED (never VALID).
// Stack traces carry this checkout's absolute path and the home directory: masked, so a
// committed result holds no account paths.
const mask = (t) => t == null ? null : String(t).split(process.cwd()).join('<repo>').split(os.homedir()).join('<home>');
const events = []; const ev = (type, detail) => events.push({ type, detail: mask(detail), at: new Date().toISOString() });
game.on('crash', () => ev('game page crash')); game.on('close', () => ev('game page closed'));
page.on('crash', () => ev('editor page crash')); browser.on('disconnected', () => ev('browser disconnected'));
process.on('unhandledRejection', (e) => ev('unhandled rejection', String(e && e.stack || e)));
await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.(), null, { timeout: 60000 });
await game.waitForTimeout(1500);
// Continuous frame log, drained by each sample.
await game.evaluate(() => { window.__ft = []; let last = performance.now(); const f = (t) => { window.__ft.push(t - last); last = t; requestAnimationFrame(f); }; requestAnimationFrame(f); });
const cdp = await game.context().newCDPSession(game);
const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); const h = await cdp.send('Runtime.getHeapUsage'); return +(h.usedSize / 1048576).toFixed(2); };
// Play: run right/left in 3 s legs, jump every 0.7 s; keep the stage timer from ending the run.
let dir = 'KeyD', stop = false, continues = 0;
let playError = null;
const play = (async () => {
  let leg = 0;
  while (!stop) {
    await game.keyboard.down(dir);
    for (let i = 0; i < 4 && !stop; i++) { await game.keyboard.down('Period'); await game.waitForTimeout(250); await game.keyboard.up('Period'); await game.waitForTimeout(450); }
    await game.keyboard.up(dir); dir = dir === 'KeyD' ? 'KeyA' : 'KeyD'; leg++;
    // D-2 (D-1C-3): a player continues after death. Without this the D-1 runs sat on the
    // death dialog for the whole run (hero never moved; every frame excluded as 'death').
    if (await game.evaluate(() => document.getElementById('hojaDeathOverlay')?.classList.contains('is-open')).catch(() => false)) { await game.keyboard.press('Enter'); continues++; }
  }
})().catch((e) => { playError = String(e && e.stack || e); ev('play loop error', playError); });
const samples = [];
const t0 = Date.now();
// Validity limits: sample interval 30 s ± 3 s; wall vs monotonic (system sleep) ≤ 2 s;
// page/game clock vs wall ≤ 2 s; single frame gap ≤ 2 s.
const LIMIT = { intervalMs: 30000, intervalTolMs: 3000, clockTolMs: 2000, frameGapMs: 2000 };
const clocks = async () => ({ wall: Date.now(), mono: Number(process.hrtime.bigint() / 1000000n), ...(await game.evaluate(() => ({ page: performance.now(), game: window.__hojaGame?.loop?.time ?? null /* Phaser loop clock (not the scene clock, which restarts with the scene) */ })).catch(() => ({ page: null, game: null }))) });
let prev = await clocks();
// Negative control (validation of the detector only): HOJA_LONGRUN_INJECT_GAP_MS blocks the
// page once during the first interval, which must turn that sample INVALID.
const injectGap = Number(process.env.HOJA_LONGRUN_INJECT_GAP_MS || 0);
let abort = null;
try { for (let k = 1; k <= minutes * 2; k++) {
  if (k === 1 && injectGap) { await game.waitForTimeout(10000); await game.evaluate((ms) => { const e = performance.now() + ms; while (performance.now() < e); }, injectGap); }
  await game.waitForTimeout(30000 - ((Date.now() - t0) % 30000));
  const s = await game.evaluate(() => {
    const fr = window.__ft.splice(0).sort((a, b) => a - b), q = (p) => +fr[Math.min(fr.length - 1, Math.floor(fr.length * p))].toFixed(1);
    const g = window.__hojaGame; let children = 0, visible = 0, tweens = 0;
    if (g) for (const sc of g.scene.getScenes(true)) { for (const o of sc.children.list) { children++; if (o.visible) visible++; } tweens += sc.tweens ? sc.tweens.getTweens().length : 0; }
    const P = window.HOJA_TEST_PROBE; try { P.setTime?.(600); } catch {}
    const st = P.state?.() || {};
    return { frames: fr.length, fps: +(1000 / (fr.reduce((a, b) => a + b, 0) / fr.length)).toFixed(1), p95: q(0.95), p99: q(0.99), maxMs: q(1), stalls50: fr.filter((d) => d > 50).length, stalls100: fr.filter((d) => d > 100).length, stalls250: fr.filter((d) => d > 250).length,
      children, visible, tweens, pool: P.perfInfo?.()?.pool ? (({ created, reused, released, overCap }) => ({ created, reused, released, overCap }))(P.perfInfo().pool) : null,
      quality: window.HOJA_QUALITY ? { level: window.HOJA_QUALITY.level, mode: window.HOJA_QUALITY.mode, transitions: window.HOJA_QUALITY.stats().transitions } : null, hero: { x: st.x, timeUp: st.timeUp, clear: st.clear, deaths: P.worldInfo?.().deaths ?? null }, frameMonitor: window.HOJA_FRAME_MONITOR ? (({ frames, excluded, excludedBy }) => ({ frames, excluded, excludedBy }))(window.HOJA_FRAME_MONITOR.totals()) : null, qualityInput: window.HOJA_QUALITY ? (({ sampledFrames, excludedFrames, windowFps, history }) => ({ sampledFrames, excludedFrames, windowFps, history }))(window.HOJA_QUALITY.stats()) : null };
  });
  const now = await clocks();
  const d = { wallMs: now.wall - prev.wall, monoMs: now.mono - prev.mono, pageMs: now.page != null && prev.page != null ? +(now.page - prev.page).toFixed(1) : null, gameMs: now.game != null && prev.game != null ? +(now.game - prev.game).toFixed(1) : null };
  const reasons = [];
  if (Math.abs(d.wallMs - LIMIT.intervalMs) > LIMIT.intervalTolMs) reasons.push(`sample interval ${d.wallMs} ms (expected ${LIMIT.intervalMs} ± ${LIMIT.intervalTolMs})`);
  if (d.wallMs - d.monoMs > LIMIT.clockTolMs) reasons.push(`system sleep: wall ${d.wallMs} ms vs monotonic ${d.monoMs} ms`);
  if (d.pageMs != null && Math.abs(d.wallMs - d.pageMs) > LIMIT.clockTolMs) reasons.push(`page clock gap: wall ${d.wallMs} ms vs page ${d.pageMs} ms`);
  if (d.gameMs != null && d.gameMs >= 0 && Math.abs(d.pageMs - d.gameMs) > LIMIT.clockTolMs) reasons.push(`game clock gap: page ${d.pageMs} ms vs game ${d.gameMs} ms`);
  if (s.maxMs > LIMIT.frameGapMs) reasons.push(`frame gap ${s.maxMs} ms`);
  s.timing = { ...d, at: new Date(now.wall).toISOString() };
  s.validity = reasons.length ? { status: 'INVALID', reasons } : { status: 'VALID' };
  prev = now;
  s.minute = +(k / 2).toFixed(1); s.heapMb = await heap(); s.continues = continues;
  samples.push(s);
  console.error(`${label} ${s.minute}min fps=${s.fps} p99=${s.p99} heap=${s.heapMb} children=${s.children} tweens=${s.tweens}`);
  if (playError) throw Error('play loop stopped: ' + playError);
} } catch (e) { abort = { atSample: samples.length + 1, error: mask(e && e.stack || e) }; ev('sampling aborted', abort.error); }
stop = true; await play.catch(() => {});
const first = samples[0] || {}, last = samples.at(-1) || {};
const sv = (f) => samples.length ? f() : null;
const out = { label, build: path.relative(process.cwd(), root), // relative: no local user paths in committed results
  quality: process.env.HOJA_PERF_QUALITY || null, minutes, limits: LIMIT,
  validity: abort ? { status: 'ABORTED', completedSamples: samples.length, expectedSamples: minutes * 2, ...abort } : samples.some((s) => s.validity.status === 'INVALID') ? { status: 'INVALID', samples: samples.filter((s) => s.validity.status === 'INVALID').map((s) => ({ minute: s.minute, reasons: s.validity.reasons })) } : { status: 'VALID' },
  caffeinated: process.env.HOJA_CAFFEINATED === '1', injectedGapMs: injectGap || undefined, events, samples,
  summary: sv(() => ({ fps: [Math.min(...samples.map((s) => s.fps)), Math.max(...samples.map((s) => s.fps))], p99Max: Math.max(...samples.map((s) => s.p99)), stalls100: samples.reduce((a, s) => a + s.stalls100, 0), stalls250: samples.reduce((a, s) => a + s.stalls250, 0),
    heapFirstMb: first.heapMb, heapLastMb: last.heapMb, heapMaxMb: Math.max(...samples.map((s) => s.heapMb)), children: [Math.min(...samples.map((s) => s.children)), Math.max(...samples.map((s) => s.children))], tweens: [Math.min(...samples.map((s) => s.tweens)), Math.max(...samples.map((s) => s.tweens))],
    heroXDistinct: new Set(samples.map((s) => s.hero.x)).size, continues, // validity: 1 distinct x = the run did not play
    poolReuseRatio: last.pool && (last.pool.created + last.pool.reused) ? +(last.pool.reused / (last.pool.created + last.pool.reused)).toFixed(3) : null })), errors };
console.log(JSON.stringify(out));
await browser.close().catch(() => {}); server.closeAllConnections(); server.close();
if (abort) process.exitCode = 1;
