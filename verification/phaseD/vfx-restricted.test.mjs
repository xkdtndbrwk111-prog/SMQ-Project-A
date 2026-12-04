// Phase D-1: common VFX playback with real canon sheets. Runs only against the
// LOCAL restricted build (dist-current-restricted; never published) because
// the VFX pack is restricted_local until approved. Skips when not installed.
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
const installed = fs.existsSync(path.join(root, 'restricted/vfx'));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' };
let server, browser, base, game, ctx;

test.before(async () => {
  if (!installed) return;
  server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
  await page.locator('#newProject').click();
  await page.evaluate(() => { const m = map(); m.theme = 'autumn'; m.height = 40; m.width = 160; m.spawn = { x: 6, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 160, h: 10, kind: 'ground' }]; m.objects = []; refresh(); });
  [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  game.errors = []; game.on('pageerror', (e) => game.errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 2500, null, { timeout: 60000 });
});
test.after(async () => { await browser?.close(); if (server) { server.closeAllConnections(); await new Promise((r) => server.close(r)); } });

const P = (expr) => game.evaluate(`(()=>{const P=window.HOJA_TEST_PROBE;return ${expr};})()`);
const until = (expr, ms = 20000) => game.waitForFunction(`(()=>{const P=window.HOJA_TEST_PROBE;return ${expr};})()`, null, { timeout: ms });

test('P17 melee hit plays from canon metadata (frame size, count, anchor, scale) and returns to the pool', { skip: !installed && 'restricted VFX pack not installed' }, async () => {
  assert.equal(await P('P.vfxPlay("vfx:P17",{flipX:true})'), true);
  await until('P.vfxState().sprite?.anim!=null');
  const s = (await P('P.vfxState()')).sprite;
  const meta = await game.evaluate(() => window.HOJA_ASSETS.get('vfx:P17'));
  assert.equal(s.frames, meta.frame.count);
  assert.deepEqual([s.w, s.h], [meta.frame.w, meta.frame.h]);
  assert.equal(s.scale, meta.scale.world);
  assert.equal(s.flipX, true);
  // Flip mirrors the anchor: origin = (w - ax)/w.
  assert.equal(s.originX, +((meta.frame.w - meta.anchor[0]) / meta.frame.w).toFixed(4));
  assert.equal(s.originY, +(meta.anchor[1] / meta.frame.h).toFixed(4));
  await until('P.vfxState().done', 5000);
  const st = await P('P.vfxState()');
  assert.equal(st.sprite.visible, false);
  assert.equal(st.pool.pools['vfx:hojaVfx:vfx:P17:strict'].live, 0);
  // Second play reuses the same sprite and the loaded texture.
  await P('P.vfxPlay("vfx:P17")'); await until('P.vfxState().done', 5000);
  const st2 = await P('P.vfxState()');
  assert.equal(st2.pool.pools['vfx:hojaVfx:vfx:P17:strict'].free, 1);
  assert.equal(st2.stats.missingTexture, 0);
  assert.deepEqual(game.errors, []);
});

test('looping and ground-clipped effects: duration/fade end the loop; clip uses crop (B-8)', { skip: !installed && 'restricted VFX pack not installed' }, async () => {
  const loopId = await game.evaluate(() => window.HOJA_ASSETS.list((e) => e.pack === 'vfx' && e.loop === true && e.frame)[0]?.id);
  assert.ok(loopId, 'a looping VFX entry exists');
  const y = await P("P.state().y");
  await P(`P.vfxPlay(${JSON.stringify(loopId)},{durationMs:600,fadeMs:200,clipBottomY:${y}})`);
  await until('P.vfxState().sprite?.anim!=null');
  const s = (await P('P.vfxState()')).sprite;
  assert.ok(s.crop && s.crop.h < s.h, 'ground clip crops the frame');
  await until('P.vfxState().done', 8000);
  assert.equal((await P('P.vfxState()')).sprite.visible, false);
  assert.deepEqual(game.errors, []);
});

test('unknown id and unavailable texture are safe no-ops (counted, no error)', { skip: !installed && 'restricted VFX pack not installed' }, async () => {
  const before = await P('P.vfxState().stats');
  assert.equal(await P('P.vfxPlay("vfx:NOPE")'), false);
  const after = await P('P.vfxState().stats');
  assert.equal(after.missingMeta, before.missingMeta + 1);
  assert.deepEqual(game.errors, []);
});
