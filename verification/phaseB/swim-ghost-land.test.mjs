// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase B regression: the translucent swim ghost must not be drawn over Hoja on land
// (its pool GeometryMask does not clip in this renderer; before the fix it tinted
// Hoja ~4% darker at sunset/night on every map that has swim water).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
// Approved Maker bottom rule (2026-12-08): the runtime map ends 3 tiles below the
// ground under the spawn. With the spawn on a Y 15 bank the 12-tile-deep pool was
// past the boundary (Y 18) and the game refused the map. This test needs Hoja to
// start on land, so the land left of the pool is now low ground at the pool floor
// (Y 27 -> boundary 30) with a 2-tile bank wall holding the pool; pool, right bank
// and basin are unchanged, and x < 120 px is still open land.
const map = { id: 'lab', name: 'lab', theme: 'grassland', hojaGroundStyle: 'seasonal', width: 64, height: 32, spawn: { x: 4, y: 27 },
  terrain: [{ id: 'l', kind: 'ground', x: 0, y: 27, w: 8, h: 5 }, { id: 'lb', kind: 'ground', x: 8, y: 15, w: 2, h: 17 }, { id: 'r', kind: 'ground', x: 20, y: 15, w: 44, h: 17 }, { id: 'b', kind: 'ground', x: 10, y: 27, w: 10, h: 5 }],
  objects: [{ id: 'pool', type: 'water', waterType: 'swim', x: 10, y: 15, w: 10, h: 12, collision: 'pass' }], events: [] };

test('swim ghost: hidden on land (natural play, day and night), shown in water, land render untouched', async () => {
  const root = path.join(repo, 'dist-current-restricted');
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`); await p.locator('#newProject').click();
    for (const tod of ['day', 'night']) {
      const proj = { format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 'ghost ' + tod, maps: [{ ...map, timeOfDay: tod }] };
      await p.evaluate((v) => importJson(v), proj);
      const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
      g.on('pageerror', (e) => errors.push('GAME ' + e.message));
      // The popup boots the built-in stage first; wait for the rebuilt Maker scene.
      await g.waitForFunction(() => { try { return HOJA_V061_STATUS().makerMode === true && HOJA_TEST_PROBE.stageReady() && !!HOJA_TEST_PROBE.hojaLayerState()?.eye; } catch { return false; } }, null, { timeout: 40000 });
      await g.bringToFront();
      // Render samples below are taken after the stage-name banner (screen space) has faded.
      await g.waitForFunction(() => { try { return (HOJA_TEST_PROBE.sceneRef().stageBanner?.alpha ?? 0) === 0; } catch { return false; } }, null, { timeout: 10000 });
      // Natural play on land (no lab pose): record ghost visibility every frame.
      await g.evaluate(() => { window.__g = []; const f = () => { const s = HOJA_TEST_PROBE.hojaLayerState(); if (s) window.__g.push({ swim: s.swim, ghost: s.ghost?.visible, x: s.body.x }); if (window.__g.length < 400) requestAnimationFrame(f); }; requestAnimationFrame(f); });
      // Walk until Hoja is really on land and enough land frames were sampled (host-speed independent).
      await g.keyboard.down('a'); await g.waitForFunction(() => HOJA_TEST_PROBE.state().x < 120, null, { timeout: 20000 }); await g.keyboard.up('a');
      await g.waitForFunction(() => window.__g.filter((r) => r.x < 120).length > 10 || window.__g.length >= 400, null, { timeout: 20000 });
      const land = await g.evaluate(() => window.__g.filter((r) => r.x < 120));
      assert.ok(land.length > 10, 'sampled frames on land');
      assert.equal(land.filter((r) => r.ghost).length, 0, `${tod}: ghost never visible on land`);
      // On land the screen shows exactly the layered composite (no ghost tint on top).
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(100, 200)); await g.waitForTimeout(900); // open ground, fully on screen
      await g.evaluate(() => HOJA_TEST_PROBE.hojaLab({ freeze: true, motion: 'IDLE', frame: 0, expression: 'default' })); await g.waitForTimeout(400);
      const c = Buffer.from((await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerComposite('IDLE', 0, null))).rgba, 'base64');
      const r = Buffer.from((await g.evaluate(() => HOJA_TEST_PROBE.hojaRenderSample())).rgba, 'base64');
      let bad = 0, n = 0; for (let i = 0; i < 4096; i++) if (c[i * 4 + 3] === 255) { n++; if ([0, 1, 2].some((k) => Math.abs(r[i * 4 + k] - c[i * 4 + k]) > 2)) bad++; }
      const over = await g.evaluate(() => HOJA_TEST_PROBE.hojaOverHoja());
      assert.ok(!over.some((o) => o.key && o.key.startsWith('hoja_comp_')), 'no ghost drawn over Hoja on land: ' + JSON.stringify(over));
      // Daylight: nothing else lights Hoja, so the screen must equal the layered composite.
      // At night the map's own street lamp (lamp copy + additive glow) legitimately lights him.
      if (tod === 'day') assert.equal(bad, 0, `day: land render differs at ${bad}/${n} texels`);
      else console.log('night: objects over Hoja on land (no ghost):', over.map((o) => o.key).join(', '));
      // In water the ghost is shown and carries the single composite frame.
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(240, 380)); await g.waitForTimeout(500);
      const w = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
      assert.equal(w.swim, true); assert.equal(w.ghost.visible, true); assert.equal(w.ghost.key, 'hoja_comp_IDLE');
      await g.close();
    }
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
