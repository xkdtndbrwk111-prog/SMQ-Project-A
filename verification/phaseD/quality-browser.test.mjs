// Phase D-1: Adaptive Quality, frame monitor, pooling and game-time
// independence in the REAL game (dist-current-test, headless Chrome +
// SwiftShader). Maker → Play Test popup, exactly like phaseA/perf.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const root = path.join(repo, 'dist-current-test');
const results = {};
let server, browser, base;
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' };

test.before(async () => {
  server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
});
test.after(async () => {
  fs.writeFileSync(path.join(repo, 'verification/phaseD/quality-browser-results.json'), JSON.stringify(results, null, 1) + '\n');
  await browser?.close(); server?.closeAllConnections(); await new Promise((r) => server.close(r));
});

/** Open Maker, build a flat autumn map (weather on), Play Test → game popup. halfRate halves requestAnimationFrame. */
async function openGame({ halfRate = false, theme = 'autumn' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  if (halfRate) await ctx.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (cb) => raf(() => raf((t) => cb(t))); });
  await ctx.addInitScript(() => { try { localStorage.removeItem('hoja.quality.v1'); } catch {} });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
  await page.locator('#newProject').click();
  await page.evaluate((th) => { const m = map(); m.theme = th; m.height = 40; m.width = 160; m.spawn = { x: 6, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 160, h: 10, kind: 'ground' }]; m.objects = []; refresh(); }, theme);
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  game.errors = []; game.on('pageerror', (e) => game.errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.(), null, { timeout: 60000 });
  await game.waitForFunction(() => window.HOJA_TEST_PROBE.gameNow() > 2500, null, { timeout: 60000 });
  return { ctx, page, game };
}
const P = (g, expr) => g.evaluate(`(()=>{const P=window.HOJA_TEST_PROBE;return ${expr};})()`);
/** Wait for `ms` of game time (load independent). */
const waitGame = (g, ms) => g.evaluate(async (ms) => { const P = window.HOJA_TEST_PROBE, t0 = P.gameNow(), c0 = performance.now(); while (P.gameNow() - t0 < ms && performance.now() - c0 < ms * 30 + 5000) await new Promise((r) => setTimeout(r, 30)); return P.gameNow() - t0; }, ms);

test('D-1 runtime: controller, monitor, pool and VFX contract are live; frames are counted', async () => {
  const { ctx, game } = await openGame();
  // The first 1.5 s after create() are a loading grace (excluded on purpose);
  // the headless popup renders ~30 FPS, so wait long enough for >30 counted frames.
  await waitGame(game, 4000);
  const info = await P(game, 'P.perfInfo()');
  results.runtime = info;
  assert.ok(info.totals.frames > 30, 'frames reach the common monitor');
  assert.equal(info.quality.mode, 'auto');
  assert.ok(info.monitor.p95Ms > 0 && info.monitor.p99Ms >= info.monitor.p95Ms);
  assert.equal(info.weather.total, 26, 'autumn weather keeps its full set of objects');
  // VFX contract without metadata/texture is a safe no-op (counted, no error).
  const v = await game.evaluate(() => { const s = window.HOJA_VFX.play(null, 'vfx:P17', 0, 0); return { r: s, st: window.HOJA_VFX.stats() }; }).catch((e) => ({ error: e.message }));
  assert.equal(v.error, undefined);
  assert.equal(v.r, null);
  assert.deepEqual(game.errors, []);
  await ctx.close();
});

test('quality levels change decoration only: weather/lamp/dust scale, impact feedback does not', async () => {
  const { ctx, game } = await openGame();
  const out = {};
  for (const lvl of ['high', 'medium', 'low', 'minimal']) {
    await game.evaluate((l) => window.HOJA_QUALITY.setManual(l), lvl);
    await waitGame(game, 200);
    const before = await P(game, 'P.perfInfo().pool');
    const burst = await P(game, 'P.perfFx("burst",5)');
    const afterBurst = burst.created + burst.reused - (before ? before.created + before.reused : 0);
    const d0 = await P(game, 'P.perfInfo().pool');
    const dust = await P(game, 'P.perfFx("dust",20)');
    const dustN = dust.created + dust.reused - (d0.created + d0.reused);
    const info = await P(game, 'P.perfInfo()');
    out[lvl] = { weatherVisible: info.weather.visible, lampMode: info.lampMode, burstObjects: afterBurst, dustObjects: dustN };
  }
  results.levels = out;
  assert.deepEqual([out.high, out.medium, out.low, out.minimal].map((o) => o.weatherVisible), [26, 18, 10, 4]);
  for (const l of Object.values(out)) assert.equal(l.burstObjects, 30, 'impact bursts are never reduced');
  assert.equal(out.high.dustObjects, 120);
  assert.ok(out.minimal.dustObjects > 0 && out.minimal.dustObjects < out.medium.dustObjects && out.medium.dustObjects < out.high.dustObjects);
  await game.evaluate(() => window.HOJA_QUALITY.setManual(null));
  assert.deepEqual(game.errors, []);
  await ctx.close();
});

test('paused frames are excluded: no level change while paused, frames counted as excluded', async () => {
  const { ctx, game } = await openGame();
  await game.evaluate(() => window.HOJA_QUALITY.setManual(null));
  const before = await P(game, 'P.perfInfo()');
  await P(game, 'P.perfPause(true)');
  const wall0 = Date.now();
  await game.waitForTimeout(8000);
  const during = await P(game, 'P.perfInfo()');
  await P(game, 'P.perfPause(false)');
  results.pause = { before: before.quality.level, after: during.quality.level, excluded: during.totals.excludedBy, wallMs: Date.now() - wall0, transitionsBefore: before.quality.transitions, transitionsAfter: during.quality.transitions };
  assert.ok((during.totals.excludedBy.pause || 0) > 50, 'pause frames are excluded');
  assert.equal(during.quality.transitions, before.quality.transitions, 'no transition while paused');
  await ctx.close();
});

test('pooling: repeated effects reuse objects; no live-object or tween growth', async () => {
  const { ctx, game } = await openGame();
  await game.evaluate(() => window.HOJA_QUALITY.setManual('high'));
  // Warm-up round fills the pool; growth is then measured against the warm scene.
  await P(game, 'P.perfFx("dust",10),P.perfFx("burst",5),P.perfFx("sparkle",3)'); await waitGame(game, 1500);
  const start = await P(game, 'P.perfInfo()');
  for (let k = 0; k < 10; k++) { await P(game, 'P.perfFx("dust",10),P.perfFx("burst",5),P.perfFx("sparkle",3)'); await waitGame(game, 900); }
  await waitGame(game, 1200);
  const end = await P(game, 'P.perfInfo()');
  results.pool = { start: { children: start.children, tweens: start.tweens, pool: start.pool }, end: { children: end.children, tweens: end.tweens }, pool: end.pool };
  assert.ok(end.pool.reused > end.pool.created, 'most effect objects are reused');
  assert.equal(end.pool.pools.rect.live, 0, 'all effect objects returned to the pool');
  const kinds = await P(game, 'P.childKinds()');
  results.pool.endKinds = kinds;
  const pooled = (hidden) => Object.entries(kinds).filter(([k]) => k.includes(':pool') && k.endsWith(':hidden') === hidden).reduce((n, [, v]) => n + v, 0);
  // Released pool objects stay in the scene hidden (no create/destroy churn).
  assert.equal(pooled(false), 0, 'no released pooled object is still visible');
  assert.equal(pooled(true), end.pool.created, 'every pooled object in the scene is a known, idle pool entry');
  // A leak would add ~180 objects (10 rounds x 18 effects). Unrelated scene life
  // (Hoja's idle sleep 'Z' texts appear after a while) changes a few, so the bound is 10, not 0.
  assert.ok(end.children - start.children <= 10, `no scene growth from effects (${start.children}->${end.children})`);
  assert.ok(end.tweens <= start.tweens + 2, 'no tween leak');
  assert.deepEqual(game.errors, []);
  await ctx.close();
});

/** Hold 'd' (move right; ArrowRight is not bound in Maker Play Test) for `ms` of physics time; sample (physicsNow, x) every frame. */
async function runTrace(game, ms) {
  await game.evaluate(() => { const P = window.HOJA_TEST_PROBE; window.__trace = []; const f = () => { const s = P.state(); window.__trace.push([P.physicsNow(), s.x]); if (!window.__stopTrace) requestAnimationFrame(f); }; window.__stopTrace = false; requestAnimationFrame(f); });
  const t0 = await P(game, 'P.physicsNow()');
  await game.keyboard.down('d');
  await game.waitForFunction(([t, m]) => window.HOJA_TEST_PROBE.physicsNow() - t >= m, [t0, ms], { timeout: ms * 40 + 10000 });
  await game.keyboard.up('d');
  return game.evaluate(() => { window.__stopTrace = true; return window.__trace; });
}
function analyse(trace) {
  const x0 = trace[0][1]; const i0 = trace.findIndex(([, x]) => x !== x0); const [p0] = trace[Math.max(0, i0 - 1)];
  const at = (p) => { for (let i = 1; i < trace.length; i++) if (trace[i][0] >= p) { const [pa, xa] = trace[i - 1], [pb, xb] = trace[i]; return xa + (xb - xa) * ((p - pa) / Math.max(1e-6, pb - pa)); } return trace[trace.length - 1][1]; };
  const dist800 = at(p0 + 800) - x0, speed = (at(p0 + 1400) - at(p0 + 900)) / 0.5;
  const dts = trace.slice(1).map((t, i) => t[0] - trace[i][0]).filter((d) => d > 0).sort((a, b) => a - b);
  return { dist800: +dist800.toFixed(1), speed: +speed.toFixed(1), medianPhysicsPerFrameMs: +dts[dts.length >> 1].toFixed(1), samples: trace.length };
}

test('render rate does not change game results: full vs half requestAnimationFrame rate', async () => {
  // Contexts run one after another: two open headless pages throttle each other.
  const run = async (halfRate) => {
    const g = await openGame({ halfRate });
    // Startup: Phaser's panicMax cooldown used to clamp the first 120 rendered
    // frames to 16.67 ms (half-speed physics for ~4 s at 30 FPS). Measured from
    // the first physics step, while that cooldown would still be running.
    await g.game.waitForFunction(() => window.HOJA_TEST_PROBE.physicsNow() > 0, null, { timeout: 60000 });
    const startup = await g.game.evaluate(() => new Promise((r) => { const P = window.HOJA_TEST_PROBE, p0 = P.physicsNow(), g0 = P.gameNow(); setTimeout(() => r({ physicsPerGame: +((P.physicsNow() - p0) / Math.max(1, P.gameNow() - g0)).toFixed(3), atGameMs: Math.round(g0), atPhysicsMs: Math.round(p0) }), 1500); }));
    await g.game.evaluate(() => window.HOJA_QUALITY.setManual('high'));
    const trace = analyse(await runTrace(g.game, 1700));
    const errors = g.game.errors.slice();
    await g.ctx.close();
    return { ...trace, startup, errors };
  };
  const ra = await run(false), rb = await run(true);
  results.renderRate = { full: ra, half: rb };
  assert.ok(rb.medianPhysicsPerFrameMs >= ra.medianPhysicsPerFrameMs * 1.6, 'half-rate page really renders fewer frames per physics time');
  for (const r of [ra, rb]) assert.ok(r.startup.physicsPerGame > 0.85 && r.startup.physicsPerGame < 1.15, `startup physics keeps game time (${r.startup.physicsPerGame})`);
  assert.ok(Math.abs(ra.speed - rb.speed) <= Math.max(3, ra.speed * 0.02), `steady run speed equal (${ra.speed} vs ${rb.speed})`);
  // Distance after 800 ms of game time: within one 60 Hz physics step of travel at full speed.
  assert.ok(Math.abs(ra.dist800 - rb.dist800) <= ra.speed / 60 + 1, `distance equal (${ra.dist800} vs ${rb.dist800})`);
  assert.deepEqual([...ra.errors, ...rb.errors], []);
});
