// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 (supervisor review §1): game time, movement, jump, fall, AI,
// stalls, focus, pause/quiz/background at 20/30/45/60 Hz.
//
// SYNTHETIC-TIMESTAMP TEST: Phaser's real TimeStep.step() is driven with
// synthetic timestamps (probe driveScript), so the frame rate is exact and the
// result does not depend on machine load. Real browser frame drops are tested
// separately in frame-drop-browser.test.mjs.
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
const T = 16, FLOOR = 30, WALL = 60;
let server, browser, base;
const results = {};
test.before(async () => {
  server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
});
test.after(async () => {
  fs.writeFileSync(path.join(repo, 'verification/phaseD/frame-timing-results.json'), JSON.stringify(results, null, 1) + '\n');
  await browser?.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
});

async function open(legacy = false) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
  await page.locator('#newProject').click();
  await page.evaluate(([F, W]) => { const m = map(); m.theme = 'grassland'; m.height = 40; m.width = 200; m.spawn = { x: 160, y: F };
    m.terrain = [{ id: 'floor', x: 0, y: F, w: 200, h: 10, kind: 'ground' }, { id: 'wall', x: W, y: 10, w: 4, h: F - 10, kind: 'ground' }];
    m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 174, y: F - 3, w: 2, h: 2 }, { id: 'e2', type: 'enemy', enemyType: 'ROACH', x: 180, y: F - 3, w: 2, h: 2 }, { id: 'e3', type: 'enemy', enemyType: 'MARTIAN', x: 188, y: F - 3, w: 2, h: 2 }];
    refresh(); }, [FLOOR, WALL]);
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  game.errors = []; game.on('pageerror', (e) => game.errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 2500, null, { timeout: 60000 });
  await game.evaluate(() => window.HOJA_QUALITY.setManual('high'));
  if (legacy) await game.evaluate(() => window.HOJA_TEST_PROBE.legacyLoop());
  return { ctx, game };
}
const place = (g, tx, ty) => g.evaluate(([x, y]) => window.HOJA_TEST_PROBE.moveVisual(x, y), [tx * T + 8, ty * T - 22]);
const drive = (g, hz, ms, ev = [], o = {}) => g.evaluate(([f, ms, ev, o]) => window.HOJA_TEST_PROBE.driveScript(f, ms, ev, o), [1000 / hz, ms, ev, o]);
const settle = async (g, hz) => drive(g, hz, 500);

/** Run every scenario at one rate in one fresh page. */
async function measure(hz, legacy = false) {
  const { ctx, game } = await open(legacy); const o = { hz };
  // 0. Monster AI from an identical start: restart the scene and drive it from its first frame.
  { const r = await game.evaluate(([f, ms]) => window.HOJA_TEST_PROBE.driveRestart(f, ms), [1000 / hz, 2000]);
    const tr = r.trace, n = r.first.length, len = Array(n).fill(0);
    for (let i = 1; i < tr.length; i++) for (let k = 0; k < n; k++) len[k] += Math.hypot(tr[i].en[k][1] - tr[i - 1].en[k][1], tr[i].en[k][2] - tr[i - 1].en[k][2]);
    o.ai = { types: r.first.map((e) => e[0]), pathPx: len.map((v) => Math.round(v)), end: tr.at(-1).en.map((e) => [e[1], e[2]]), game: tr.at(-1).g, hero: tr.at(-1).hero }; }
  // 1. Run right: physics vs game, timer, distance measured from the first moving frame.
  await place(game, 6, FLOOR); await settle(game, hz);
  let r = await drive(game, hz, 1500, [{ t: 0, type: 'down', key: 'right' }, { t: 1499, type: 'up', key: 'right' }]);
  { const tr = r.trace, k = tr.findIndex((s) => s.x !== r.x0), p0 = tr[Math.max(0, k - 1)].p; const at = (ms) => (tr.find((s) => s.p >= p0 + ms) || tr.at(-1)).x - r.x0;
    o.run = { game: Math.round(r.game), physics: Math.round(r.physics), timer: Math.round(r.remUsed), startMs: tr[k]?.g, d500: at(500), d1000: at(1000), maxStepPx: Math.max(...tr.slice(1).map((s, i) => Math.abs(s.x - tr[i].x))) }; }
  // 2. Full jump (held) and short hop (released at 100 ms): peak and air time.
  const jump = async (releaseAt) => { await place(game, 20, FLOOR); await settle(game, hz);
    const j = await drive(game, hz, 1400, [{ t: 0, type: 'down', key: 'jump' }, { t: releaseAt, type: 'up', key: 'jump' }]);
    const tr = j.trace, up = tr.findIndex((s) => !s.gr), down = tr.findIndex((s, i) => i > up && s.gr);
    return { peak: j.y0 - Math.min(...tr.map((s) => s.y)), air: up >= 0 && down > 0 ? Math.round(tr[down].p - tr[up - 1 < 0 ? 0 : up - 1].p) : null }; };
  o.jump = await jump(900); o.hop = await jump(100);
  // 3. Fall 14 tiles from rest: time to land.
  await place(game, 30, FLOOR - 14);
  r = await drive(game, hz, 1500, [], { warmMs: 0 });
  { const tr = r.trace, land = tr.findIndex((s) => s.gr && s.y > r.y0 + 100); o.fall = { landPhysicsMs: land >= 0 ? Math.round(tr[land].p) : null, dropPx: tr.at(-1).y - r.y0 }; }
  // 5. Long stalls (1 s, 3 s) while running at a wall: no teleport, no tunnelling.
  await place(game, 40, FLOOR); await settle(game, hz);
  r = await drive(game, hz, 7000, [{ t: 0, type: 'down', key: 'right' }, { t: 300, type: 'stall', ms: 1000 }, { t: 1400, type: 'stall', ms: 3000 }, { t: 6990, type: 'up', key: 'right' }]);
  { const tr = r.trace; const steps = tr.slice(1).map((s, i) => ({ dx: Math.abs(s.x - tr[i].x), dp: s.p - tr[i].p })); o.stall = { maxStepPx: Math.max(...steps.map((s) => s.dx)), maxPhysicsPerFrameMs: Math.round(Math.max(...steps.map((s) => s.dp))), finalX: tr.at(-1).x, wallLeft: WALL * T, game: Math.round(r.game), physics: Math.round(r.physics) }; }
  // 6. Window blur (iframe parent / popup behind the editor) for 1 s, then focus.
  await place(game, 70, FLOOR); await settle(game, hz);
  r = await drive(game, hz, 1500, [{ t: 0, type: 'blur' }, { t: 20, type: 'down', key: 'right' }, { t: 1000, type: 'focus' }, { t: 1010, type: 'down', key: 'right' }, { t: 1490, type: 'up', key: 'right' }]);
  { const tr = r.trace, b = tr.find((s) => s.g >= 1000); o.blur = { gameAtFocus: b.g, physicsAtFocus: b.p, game: Math.round(r.game), physics: Math.round(r.physics), dx: tr.at(-1).x - r.x0 }; }
  // 7. Pause 500 ms, quiz 400 ms, background (hidden) 5 s, while holding right.
  await place(game, 70, FLOOR); await settle(game, hz);
  r = await drive(game, hz, 7600, [{ t: 0, type: 'down', key: 'right' }, { t: 200, type: 'pause' }, { t: 700, type: 'unpause' }, { t: 900, type: 'quiz' }, { t: 1300, type: 'quizEnd' }, { t: 1400, type: 'hide', ms: 5000 }, { t: 7590, type: 'up', key: 'right' }]);
  { const tr = r.trace, between = (a, b) => tr.filter((s) => s.g >= a && s.g <= b);
    const pz = between(250, 690), qz = between(950, 1290);
    o.pqh = { timerUsed: Math.round(r.remUsed), physics: Math.round(r.physics), game: Math.round(r.game), pauseTimerDelta: pz.at(-1).rem - pz[0].rem, pausePhysicsDelta: Math.round(pz.at(-1).p - pz[0].p), quizTimerDelta: qz.at(-1).rem - qz[0].rem, maxStepPx: Math.max(...tr.slice(1).map((s, i) => Math.abs(s.x - tr[i].x))), dx: tr.at(-1).x - r.x0 }; }
  o.errors = game.errors.slice();
  await ctx.close();
  return o;
}

const RATES = [60, 45, 30, 20];
const runs = {};
test('measure 60/45/30/20 Hz (one page per rate, sequential)', async () => {
  for (const hz of RATES) runs[hz] = await measure(hz);
  runs.legacy30 = await measure(30, true);
  Object.assign(results, runs);
  for (const hz of RATES) assert.deepEqual(runs[hz].errors, [], hz + ' Hz page errors');
});

const frameMs = (hz) => 1000 / hz;
test('game time: physics and the stage timer follow game time at every rate', () => {
  const L = runs.legacy30.run;
  assert.ok(L.game - L.physics > 500, `control: Phaser defaults run physics at half speed at 30 Hz (${L.physics} vs ${L.game})`);
  for (const hz of RATES) {
    const r = runs[hz].run;
    assert.ok(Math.abs(r.physics - r.game) <= 17, `${hz} Hz physics ${r.physics} vs game ${r.game}`);
    assert.ok(Math.abs(r.timer - r.game) <= 17, `${hz} Hz timer ${r.timer} vs game ${r.game}`);
  }
});

// Tolerances below come from a pre-existing design property, not from timing
// drift: the player and monster controllers set velocity once per RENDERED
// frame (physics.js applyHorizontalMotion; enemies/*.js update), so at low
// rates acceleration steps and turnarounds are quantised to the frame.
// Movement: <= 2 frames of top-speed travel. AI end position: <= 3 frames
// (a late turnaround doubles the offset). Reported in D1_REPORT §2-1.
test('movement: distance over the same physics time equals 60 Hz within two frames of travel', () => {
  const ref = runs[60].run, top = (ref.d1000 - ref.d500) / 0.5;
  for (const hz of RATES) {
    const r = runs[hz].run, tol = top * frameMs(hz) / 1000 * 2 + 2;
    assert.ok(Math.abs(r.d500 - ref.d500) <= tol, `${hz} Hz d500 ${r.d500} vs ${ref.d500} (±${tol.toFixed(1)})`);
    assert.ok(Math.abs(r.d1000 - ref.d1000) <= tol, `${hz} Hz d1000 ${r.d1000} vs ${ref.d1000} (±${tol.toFixed(1)})`);
  }
});

test('jump height and air time; fall time', () => {
  const ref = runs[60];
  for (const hz of RATES) {
    const r = runs[hz];
    assert.ok(Math.abs(r.jump.peak - ref.jump.peak) <= 3, `${hz} Hz full jump peak ${r.jump.peak} vs ${ref.jump.peak}`);
    assert.ok(Math.abs(r.jump.air - ref.jump.air) <= frameMs(hz) + 17, `${hz} Hz air ${r.jump.air} vs ${ref.jump.air}`);
    assert.ok(Math.abs(r.fall.landPhysicsMs - ref.fall.landPhysicsMs) <= frameMs(hz) + 17, `${hz} Hz fall ${r.fall.landPhysicsMs} vs ${ref.fall.landPhysicsMs}`);
    assert.equal(r.fall.dropPx, ref.fall.dropPx, `${hz} Hz lands on the same floor`);
  }
});

test('monster AI from the same start: same path and end position for the same game time', () => {
  const ref = runs[60].ai;
  assert.ok(ref.pathPx.every((v) => v > 30), `every monster really moved (${ref.pathPx})`);
  for (const hz of RATES) {
    const r = runs[hz].ai;
    assert.deepEqual(r.types, ref.types);
    r.pathPx.forEach((v, k) => {
      const speed = ref.pathPx[k] / 2, tol = speed * frameMs(hz) / 1000 * 2 + 3, endTol = speed * frameMs(hz) / 1000 * 3 + 3;
      assert.ok(Math.abs(v - ref.pathPx[k]) <= tol, `${hz} Hz ${r.types[k]} path ${v} vs ${ref.pathPx[k]} (±${tol.toFixed(1)})`);
      const d = Math.hypot(r.end[k][0] - ref.end[k][0], r.end[k][1] - ref.end[k][1]);
      assert.ok(d <= endTol, `${hz} Hz ${r.types[k]} end position off by ${d.toFixed(1)}px (±${endTol.toFixed(1)})`);
    });
  }
});

test('long stalls: no teleport, no physics burst, no tunnelling through the wall', () => {
  for (const hz of RATES) {
    const s = runs[hz].stall;
    assert.ok(s.maxPhysicsPerFrameMs <= 200 + 17, `${hz} Hz physics per frame ${s.maxPhysicsPerFrameMs}`);
    assert.ok(s.maxStepPx <= 260 * 0.2, `${hz} Hz largest per-frame move ${s.maxStepPx}px`);
    assert.ok(s.finalX < s.wallLeft, `${hz} Hz stays left of the wall (${s.finalX} < ${s.wallLeft})`);
  }
});

test('blur/focus: an unfocused visible page keeps real-time physics (Phaser default does not)', () => {
  for (const hz of RATES) {
    const b = runs[hz].blur;
    assert.ok(Math.abs(b.physicsAtFocus - b.gameAtFocus) <= 17, `${hz} Hz while blurred physics ${b.physicsAtFocus} vs game ${b.gameAtFocus}`);
  }
  const L = runs.legacy30.blur;
  assert.ok(L.gameAtFocus - L.physicsAtFocus > 300, `control: Phaser default halves physics while blurred at 30 Hz (${L.physicsAtFocus} vs ${L.gameAtFocus})`);
});

test('pause, quiz and background: timer and physics stop, no jump on return, same result at every rate', () => {
  const ref = runs[60].pqh;
  for (const hz of RATES) {
    const p = runs[hz].pqh;
    assert.ok(p.pausePhysicsDelta <= 17, `${hz} Hz physics stops during pause (${p.pausePhysicsDelta})`);
    assert.ok(Math.abs(p.pauseTimerDelta) <= 17, `${hz} Hz timer stops during pause (${p.pauseTimerDelta})`);
    assert.ok(Math.abs(p.quizTimerDelta) <= 17, `${hz} Hz timer stops during quiz (${p.quizTimerDelta})`);
    assert.ok(p.maxStepPx <= 260 * 0.2, `${hz} Hz no jump on return (${p.maxStepPx}px)`);
    assert.ok(p.game > 5000 && p.physics < 3000, `${hz} Hz background time is not simulated (${p.physics} ms physics)`);
    // Each of the 6 events lands on a frame boundary: allow one frame of travel per event.
    const tol = 260 * frameMs(hz) / 1000 * 6 + 2;
    assert.ok(Math.abs(p.dx - ref.dx) <= tol, `${hz} Hz distance ${p.dx} vs ${ref.dx} (±${tol.toFixed(0)})`);
  }
});
