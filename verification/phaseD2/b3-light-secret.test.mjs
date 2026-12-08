// B3 (supervisor 2026-12-08): Maker lights (decoration property) and fake walls
// (terrain flag `secret`) come only from the map data. Maker Play Test needs the
// canonical graphics, so this runs on the local restricted build.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
const T = 16;
const crystal = (id, x, y, light) => ({ id, type: 'asset', assetPath: 'recovery:t04-cave/crystal-cluster', x, y, w: 2, h: 2, collision: 'pass', ...(light ? { light } : {}) });
// 96x32; floor is the bottom 3 rows (approved bottom rule); a real rock wall at x 40
// and a fake wall at x 60, both from Y 10 down to the floor.
const caveMap = (extra = {}) => ({ id: 'b3', name: 'b3', theme: 'cave', width: 96, height: 32, spawn: { x: 4, y: 29 },
  terrain: [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 96, h: 3 }, { id: 'rock', kind: 'ground', x: 40, y: 10, w: 2, h: 19 }, { id: 'fake', kind: 'ground', x: 60, y: 10, w: 2, h: 19, secret: true }],
  objects: [crystal('lit-a', 20, 26, { radius: 200, color: '#80c0ff', intensity: 0.8 }), crystal('lit-b', 80, 26, {}), crystal('plain', 30, 27)], events: [], ...extra });
const project = (maps, title) => ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title, maps });

async function start() {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`); await p.locator('#newProject').click();
  const close = async () => { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { p, errors, close };
}
// Opens a NEW game window (new boot, new boot-seed cave) for the project.
async function play(p, proj, errors) {
  await p.evaluate((v) => importJson(structuredClone(v)), proj);
  const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  g.on('pageerror', (e) => errors.push('GAME ' + e.message));
  // The popup boots the built-in stage first; wait for the rebuilt Maker scene, and fail at once on a refusal.
  await g.waitForFunction(() => { const l = document.querySelector('#hojaMakerLoading'); if (l && !l.hidden && /열지 못했습니다/.test(l.textContent)) return true; try { return HOJA_V061_STATUS().makerMode === true && HOJA_TEST_PROBE.stageReady(); } catch { return false; } }, null, { timeout: 60000 });
  const refused = await g.evaluate(() => { const l = document.querySelector('#hojaMakerLoading'); return l && !l.hidden && /열지 못했습니다/.test(l.textContent) ? l.textContent : null; });
  assert.equal(refused, null, 'map refused');
  await g.waitForTimeout(400);
  return g;
}
const info = (g) => g.evaluate(() => HOJA_TEST_PROBE.b3Info());
const settleLamp = (g) => g.waitForTimeout(350); // light is recomputed every 110 ms

test('Maker cave: lights and fake walls come only from the map data, independent of the boot seed', async () => {
  const { p, errors, close } = await start();
  try {
    const proj = project([caveMap()], 'b3 cave');
    const runs = [];
    for (let boot = 0; boot < 2; boot++) {
      const g = await play(p, proj, errors);
      const b = await info(g);
      // Lights: exactly the two placed lights (no boot-seed lanterns, no lamp posts).
      assert.deepEqual(b.caveLanterns.map((l) => [l.id, l.x, l.y, l.radius, l.intensity, l.color]), [['lit-a', 21 * T, 27 * T, 200, 0.8, '#80c0ff'], ['lit-b', 81 * T, 27 * T, 175, 1, '#ffd689']]);
      assert.deepEqual(b.caveLanterns.map((l) => [l.glowSize, l.glowAlpha, l.glowVisible, l.glowTint]), [[Math.round(200 * 292 / 175), 0.752, true, 0x80c0ff], [292, 0.94, false, 0xffd689]]);
      // lit-b (x 1296) starts outside the camera: halos join the existing cave off-screen cull (hojaStep136Cullables),
      // exactly like the built-in cave lanterns. It must show once the camera reaches it (checked below at x 75).
      // Fake wall: drawn with canonical ground, no collision, not custom terrain, above terrain.
      assert.equal(b.falseWalls.length, 1);
      const w = b.falseWalls[0];
      assert.deepEqual([w.id, w.x, w.y, w.w, w.h], ['fake', 60 * T, 10 * T, 2 * T, 19 * T]);
      assert.ok(w.groundSheet.length > 0 && w.groundSheet.every((k) => /^hojaRecoveryGround_/.test(k)), 'canonical T01 ground art: ' + w.groundSheet);
      assert.ok(w.depth.every((d) => d === 8) && w.alpha.every((a) => a === 1));
      assert.ok(!b.solids.some((s) => s[0] === 60 * T), 'fake wall has no collision');
      assert.ok(b.solids.some((s) => s[0] === 40 * T), 'real rock wall collides');
      assert.deepEqual(b.customTerrain, [], 'fake wall is not drawn as custom (older atlas) terrain');
      // No auto-generated cave scenery (biome tints, crystals, scaffold, lamp posts).
      const scenery = await g.evaluate(() => { const s = HOJA_TEST_PROBE.sceneRef(); return { scaffold: s.children.list.filter((o) => o.texture?.key === 'caveScaffold').length, crystals: s.children.list.filter((o) => o.type === 'Rectangle' && o.angle === 45).length, posts: s.children.list.filter((o) => o.type === 'Rectangle' && o.fillColor === 0xffd689).length, oldWall: s.children.list.filter((o) => o.texture?.key === 'caveGray' || o.texture?.key === 'paV2Terrain').length }; });
      assert.deepEqual(scenery, { scaffold: 0, crystals: 0, posts: 0, oldWall: 0 });
      runs.push(b);
      // Base light at the spawn (far from both lights), more light next to lit-a.
      await settleLamp(g);
      assert.equal((await info(g)).lampIntensity, 0.18, 'base light only at the spawn');
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(21 * 16, 29 * 16 - 21)); await settleLamp(g);
      const near = (await info(g)).lampIntensity;
      assert.ok(near > 0.6 && near <= 0.8 + 1e-9, 'next to lit-a: ' + near);
      // Fake wall fades while Hoja is inside it, and Hoja walks through it.
      await g.bringToFront();
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(56 * 16, 29 * 16 - 21)); await settleLamp(g);
      await g.keyboard.down('d');
      await g.waitForFunction(() => HOJA_TEST_PROBE.state().x > 63 * 16, null, { timeout: 15000 });
      await g.keyboard.up('d');
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(61 * 16, 29 * 16 - 21)); await settleLamp(g);
      assert.ok((await info(g)).falseWalls[0].alpha.every((a) => a === 0.19), 'faded inside');
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(75 * 16, 29 * 16 - 21)); await settleLamp(g);
      { const near = await info(g); assert.ok(near.falseWalls[0].alpha.every((a) => a === 1), 'restored away from it');
        assert.deepEqual(near.caveLanterns.map((l) => l.glowVisible), [false, true], 'halo culling follows the camera'); }
      // The real wall blocks.
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(36 * 16, 29 * 16 - 21)); await settleLamp(g);
      await g.keyboard.down('d'); await g.waitForTimeout(1500); await g.keyboard.up('d');
      assert.ok((await g.evaluate(() => HOJA_TEST_PROBE.state().x)) < 40 * T, 'real wall blocks');
      await g.close();
    }
    const strip = (b) => ({ lights: b.caveLanterns.map((l) => [l.id, l.x, l.y, l.glowSize]), walls: b.falseWalls.map((w) => [w.x, w.y, w.w, w.h]) });
    assert.deepEqual(strip(runs[1]), strip(runs[0]), 'second boot identical');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('Maker cave without lights: only the base light, nothing generated', async () => {
  const { p, errors, close } = await start();
  try {
    const m = caveMap(); m.objects = [crystal('plain', 30, 27)]; m.terrain = m.terrain.filter((t) => !t.secret);
    const g = await play(p, project([m], 'b3 dark'), errors);
    await settleLamp(g);
    const b = await info(g);
    assert.deepEqual([b.caveLanterns.length, b.falseWalls.length, b.stageLights.length, b.stageWalls.length], [0, 0, 0, 0]);
    assert.equal(b.lampIntensity, 0.18);
    const lampHero = await g.evaluate(() => { const s = HOJA_TEST_PROBE.sceneRef(); return { visible: s.lampHero.visible, alpha: +s.lampHero.alpha.toFixed(3) }; });
    assert.deepEqual(lampHero, { visible: true, alpha: 0.18 }, 'Hoja carries the base light');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('surface map: a decoration light glows only in the evening and lights Hoja; a fake wall fades and passes', async () => {
  const { p, errors, close } = await start();
  try {
    const surface = (tod) => ({ ...caveMap({ theme: 'grassland', hojaGroundStyle: 'seasonal', timeOfDay: tod }), id: 's-' + tod, name: 's-' + tod });
    for (const tod of ['day', 'night']) {
      const g = await play(p, project([surface(tod)], 'b3 surface ' + tod), errors);
      await settleLamp(g);
      const b = await info(g);
      assert.deepEqual(b.caveLanterns.length, 0);
      assert.deepEqual(b.surfaceLights.map((l) => [l.id, l.x, l.y, l.radius]), [['lit-a', 21 * T, 27 * T, 200], ['lit-b', 81 * T, 27 * T, 175]]);
      if (tod === 'day') {
        assert.ok(b.surfaceLights.every((l) => l.glowVisible === false), 'no halo by day');
        await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(21 * 16, 29 * 16 - 21)); await settleLamp(g);
        assert.equal((await info(g)).lampIntensity, 0, 'no light on Hoja by day (no base light outside caves)');
      } else {
        assert.deepEqual(b.surfaceLights.map((l) => [l.glowVisible, l.glowAlpha]), [[true, 0.752], [true, 0.94]]);
        await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(21 * 16, 29 * 16 - 21)); await settleLamp(g);
        assert.ok((await info(g)).lampIntensity > 0.6, 'lights Hoja at night');
      }
      const w = b.falseWalls[0];
      assert.ok(w && w.groundSheet.every((k) => /^hojaRecoveryGround_/.test(k)), 'canonical ground on the surface too');
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(61 * 16, 29 * 16 - 21)); await settleLamp(g);
      assert.ok((await info(g)).falseWalls[0].alpha.every((a) => a === 0.19));
      await g.close();
    }
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
