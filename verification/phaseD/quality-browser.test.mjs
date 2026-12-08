// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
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
const root = path.join(repo, 'dist-current-restricted');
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
  // VFX contract: unknown id, or a restricted effect this build does not serve, is a safe no-op (counted, no error).
  const v = await P(game, '(()=>{const a=window.HOJA_VFX.play(null,"vfx:NOPE",0,0),b=P.vfxPlay("vfx:P17");return {a,b,st:window.HOJA_VFX.stats(),url:window.HOJA_ASSETS.url("vfx:P17")};})()').catch((e) => ({ error: e.message }));
  assert.equal(v.error, undefined);
  assert.equal(v.a, null);
  // 2026-12-08: this test runs on the restricted build (Play Test needs the
  // graphics canon), which serves the VFX pack, so P17 plays. The "effect this
  // build does not serve is a counted no-op" contract moved to
  // verification/phaseD2/vfx-not-served.test.mjs (public test build, canon-free map).
  assert.match(String(v.url), /^restricted\/vfx\//, 'restricted build serves the VFX pack');
  assert.equal(v.b, true);
  assert.ok(v.st.missingMeta >= 1, 'the unknown id is counted');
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

/**
 * Drive Phaser's REAL TimeStep.step() with synthetic timestamps at a fixed
 * render rate while 'd' (move right) is held. Starts from resetDelta(), the
 * state after boot / focus / resume, so frame smoothing and the panicMax
 * cooldown are exercised. Deterministic: independent of machine load.
 */
async function drive(halfRate, legacy = false) {
  const g = await openGame();
  await g.game.evaluate(() => window.HOJA_QUALITY.setManual('high'));
  if (legacy) await P(g.game, 'P.legacyLoop()');
  await g.game.waitForFunction(() => window.HOJA_TEST_PROBE.state().onGround !== false, null, { timeout: 20000 }).catch(() => {});
  await g.game.keyboard.down('d');
  const r = await P(g.game, `P.driveLoop(${halfRate ? 1000 / 30 : 1000 / 60}, 1700)`);
  await g.game.keyboard.up('d');
  const errors = g.game.errors.slice();
  await g.ctx.close();
  const first = r.trace.find(([, , x]) => x !== r.trace[0][2]);
  const at = (ms) => { const k = r.trace.findIndex(([gm]) => gm >= ms); return r.trace[k < 0 ? r.trace.length - 1 : k]; };
  return { frames: r.frames, game: Math.round(r.game), physics: Math.round(r.physics), dx: r.dx, physicsAt1000: at(1000)[1], xAt1000: at(1000)[2] - r.trace[0][2], firstMoveGameMs: first ? first[0] : null, errors };
}

test('render rate does not change game results: Phaser loop driven at 60 Hz vs 30 Hz', async () => {
  // Pages run one after another: two open headless pages throttle each other.
  const a = await drive(false), b = await drive(true), old = await drive(true, true);
  results.renderRate = { hz60: a, hz30: b, hz30PhaserDefaults: old };
  // Negative control: Phaser's default panicMax/resetDelta lose physics time at 30 Hz.
  assert.ok(old.game - old.physics > 300, `control: Phaser defaults lag at 30 Hz (${old.physics} vs ${old.game})`);
  assert.ok(a.frames >= b.frames * 1.9, `30 Hz really renders half the frames (${a.frames} vs ${b.frames})`);
  // Physics time follows game time from the first frame (old panicMax: ~0.5x for 120 frames).
  for (const r of [a, b]) assert.ok(Math.abs(r.physics - r.game) <= 34, `physics keeps game time (${r.physics} vs ${r.game})`);
  assert.ok(Math.abs(a.physicsAt1000 - b.physicsAt1000) <= 34, `physics at 1 s equal (${a.physicsAt1000} vs ${b.physicsAt1000})`);
  // Same movement for the same game time: within one 30 Hz frame of travel.
  const speed = a.dx / 1.7;
  assert.ok(a.dx > 100, 'Hoja really moved');
  assert.ok(Math.abs(a.xAt1000 - b.xAt1000) <= speed / 30 + 1, `distance at 1 s equal (${a.xAt1000} vs ${b.xAt1000})`);
  assert.ok(Math.abs(a.dx - b.dx) <= speed / 30 + 1, `distance at 1.7 s equal (${a.dx} vs ${b.dx})`);
  assert.deepEqual([...a.errors, ...b.errors], []);
});
