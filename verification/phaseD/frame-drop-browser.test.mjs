// Phase D-1 (supervisor review §1) — REAL BROWSER frame-drop test.
// Unlike frame-timing.test.mjs (synthetic timestamps), this runs the real
// requestAnimationFrame loop. The frame rate is lowered for real by burning
// CPU in Phaser's prestep, and focus really moves to the parent page that
// hosts the game iframe (a minimal host page: same parent/iframe relation as the class/play host).
// Headless SwiftShader: absolute FPS is not a student device number.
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
// Minimal parent page hosting the game in an iframe, with focusable parent UI.
const HOST = '<!doctype html><meta charset="utf-8"><title>host</title><button id="parentUi">parent UI</button><iframe id="game" name="game" src="maker-compat-arcade.html" style="width:1200px;height:700px;border:0"></iframe>';
let server, browser, page, G;
test.before(async () => {
  server = createServer(async (req, res) => { if (req.url.startsWith('/__host.html')) { res.setHeader('Content-Type', 'text/html'); res.end(HOST); return; } try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(`http://127.0.0.1:${server.address().port}/__host.html`);
  // Start the base game from the parent exactly like hoja-lab.html does (built-in test cartridge).
  await page.waitForFunction(() => typeof document.getElementById('game')?.contentWindow?.HOJA_V061_IMPORT === 'function', null, { timeout: 120000 });
  await page.evaluate(async () => { const G = document.getElementById('game').contentWindow;
    const cat = await (await fetch('cartridges/catalog.json')).json(); const entry = cat.cartridges.find((c) => c.id === 'test-joseon-a' && c.test);
    const data = await (await fetch(entry.path)).json();
    G.postMessage({ type: 'HOJA_V058_ARCADE_START', names: [entry.name], sources: [{ sheetName: entry.name, data }] }, location.origin); });
  await page.waitForFunction(() => !!document.getElementById('game').contentWindow.HOJA_TEST_PROBE?.state?.(), null, { timeout: 120000 });
  // Load a plain flat map into the iframe game (same call as phaseC/perf-mass.mjs).
  await page.evaluate(async () => { const G = document.getElementById('game').contentWindow;
    await G.HOJA_V061_IMPORT({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 'frame-drop', maps: [{ id: 'p', name: 'p', theme: 'grassland', hojaGroundStyle: 'seasonal', width: 400, height: 32, spawn: { x: 6, y: 15 }, terrain: [{ id: 'g', kind: 'ground', x: 0, y: 15, w: 400, h: 17 }], objects: [] }] }, null, 'p'); });
  await page.waitForFunction(() => { const P = document.getElementById('game').contentWindow.HOJA_TEST_PROBE; return P.state()?.grounded && P.physicsNow() > 500; }, null, { timeout: 60000 });
});
test.after(async () => {
  fs.writeFileSync(path.join(repo, 'verification/phaseD/frame-drop-browser-results.json'), JSON.stringify(results, null, 1) + '\n');
  await browser?.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
});

/** Real-time window: frames, game and physics time, Hoja x, iframe focus. */
const sample = (ms) => page.evaluate((ms) => new Promise((res) => {
  const g = document.getElementById('game').contentWindow, P = g.HOJA_TEST_PROBE;
  const f0 = P.loopInfo().frame, g0 = P.gameNow(), p0 = P.physicsNow(), x0 = P.state().x, t0 = performance.now();
  setTimeout(() => { const li = P.loopInfo(); res({ wallMs: Math.round(performance.now() - t0), fps: +((li.frame - f0) / ((performance.now() - t0) / 1000)).toFixed(1), game: Math.round(P.gameNow() - g0), physics: Math.round(P.physicsNow() - p0), dx: P.state().x - x0, iframeFocused: g.document.hasFocus() }); }, ms);
}), ms);
const frameWin = () => page.frames().find((f) => f.name() === 'game' || /maker-compat-arcade/.test(f.url()));
const P = (expr) => frameWin().evaluate(`(()=>{const P=window.HOJA_TEST_PROBE;return ${expr};})()`);

async function scenario(burnMs, parentFocus) {
  await P(`P.burnFrames(${burnMs})`);
  await P('P.moveVisual(6*16+8,P.state().y)');
  // Focus: click into the game, or move focus to the parent page.
  await page.locator('#game').click({ position: { x: 20, y: 20 } }).catch(() => {});
  if (parentFocus) await page.locator('#parentUi').click();
  await page.waitForTimeout(800);
  const f = frameWin();
  await f.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyD', key: 'd', bubbles: true })));
  await page.waitForTimeout(600); // reach top speed
  const s = await sample(2000);
  await f.evaluate(() => window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', key: 'd', bubbles: true })));
  await P('P.burnFrames(0)');
  return { ...s, speedPxPerPhysicsS: +(s.dx / (s.physics / 1000)).toFixed(1), physicsPerGame: +(s.physics / s.game).toFixed(3) };
}

test('real frame drop: physics keeps game time and run speed at full, ~30 and ~20 FPS, in focus and with focus on the parent page', async () => {
  const out = {};
  out.full = await scenario(0, false);
  out.burn25 = await scenario(25, false);
  out.burn45 = await scenario(45, false);
  out.parent25 = await scenario(25, true);
  Object.assign(results, out);
  assert.ok(out.burn45.fps < out.full.fps * 0.75, `burn really lowers the frame rate (${out.full.fps} → ${out.burn25.fps} → ${out.burn45.fps})`);
  assert.equal(out.parent25.iframeFocused, false, 'focus really left the game iframe');
  for (const [k, r] of Object.entries(out)) {
    assert.ok(Math.abs(r.physicsPerGame - 1) <= 0.03, `${k}: physics/game ${r.physicsPerGame} (fps ${r.fps})`);
    assert.ok(Math.abs(r.game - r.wallMs) <= 120, `${k}: game time follows wall time (${r.game} vs ${r.wallMs})`);
  }
  const ref = out.full.speedPxPerPhysicsS;
  for (const [k, r] of Object.entries(out)) assert.ok(Math.abs(r.speedPxPerPhysicsS - ref) <= ref * 0.03, `${k}: run speed ${r.speedPxPerPhysicsS} vs ${ref}`);
  // Negative control (last: it changes the loop for the rest of the page):
  // Phaser's default blur clamp with focus on the parent at ~22 FPS loses game time.
  await P('P.legacyLoop()');
  const legacy = await scenario(45, true);
  results.legacyParent45 = legacy;
  assert.ok(legacy.physicsPerGame < 0.85, `control: Phaser defaults lose physics time while the parent has focus (${legacy.physicsPerGame} at ${legacy.fps} FPS)`);
});
