// Supervisor decision 2026-12-08: the cave vision (FOV) rule is removed. Underground maps are
// linear maps like the other themes; only the factory keeps its own blackout effect.
// This file replaces the D-1 Q16/Q17 "cave vision covers the whole Maker cave" test
// (cave-fov-size.test.mjs): the large and tall Maker caves it built are kept, and what it
// now checks is that no vision state, mask, DOM overlay or algorithm exists, that the
// whole map stays reachable and unmasked, and that reloading the largest cave does not
// grow the JS heap (same 8 MB threshold, samples after a forced GC).
// Runs on the local restricted build (Maker Play Test needs the canonical graphics).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
const NO_VISION = { sceneState: false, methods: [], dom: [], algorithm: 'undefined' };

test('cave vision removed: 512x256 and tall Maker caves have no vision state or mask; lamps light them; heap stable across reloads', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    let game = null; const errors = [];
    const T = 16;
    async function load(title, W, H, terrain, spawn, objects = []) {
      await page.evaluate(([t, W, H, terrain, spawn, objects]) => { project.title = t; const m = map(); m.theme = 'cave'; m.width = W; m.height = H; m.spawn = spawn; m.terrain = terrain; m.objects = objects; refresh(); }, [title, W, H, terrain, spawn, objects]);
      if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); game.on('pageerror', (e) => errors.push(e.message)); }
      else await page.locator('#play').click();
      await game.waitForFunction((t) => { try { return window.HOJA_V061_STATUS?.().project === t && window.HOJA_V061_STATUS().makerMode === true && window.HOJA_TEST_PROBE.stageReady() && window.HOJA_TEST_PROBE.b3Info().theme === 'cave'; } catch { return false; } }, title, { timeout: 60000 });
      return game.evaluate(() => window.HOJA_TEST_PROBE.b3Info());
    }
    // 512x256 (largest map the game accepts), floor in the bottom 3 rows, a hand-placed street lamp near the spawn.
    const lamp = { id: 'lamp1', type: 'maker_lamp', x: 60, y: 245, w: 2, h: 8 };
    let b = await load('nov-512', 512, 256, [{ id: 'floor', x: 0, y: 253, w: 512, h: 3, kind: 'ground' }, { id: 'wallB', x: 480, y: 223, w: 2, h: 30, kind: 'ground' }], { x: 50, y: 252 }, [lamp]);
    assert.deepEqual(b.vision, NO_VISION, 'no cave vision state, methods, overlays or algorithm');
    assert.deepEqual(b.stageLamps, [{ id: 'lamp1', x: 61 * T, ground: 253 * T }]);
    assert.ok(b.caveLanterns.some((l) => l.id === 'lamp1' && l.x === 61 * T && l.y === 253 * T - 106 && l.radius === 175), `cave lamp light at the bulb ${JSON.stringify(b.caveLanterns)}`);
    assert.deepEqual(b.streetLamps, [], 'a cave lamp is not a surface (day/night) street lamp');
    // The hero reaches the far end of the cave and nothing covers the screen there.
    await game.evaluate(() => HOJA_TEST_PROBE.moveVisual(470 * 16, 253 * 16 - 21));
    await game.waitForTimeout(300);
    b = await game.evaluate(() => window.HOJA_TEST_PROBE.b3Info());
    assert.deepEqual(b.vision, NO_VISION);
    assert.ok((await game.evaluate(() => HOJA_TEST_PROBE.state().x)) > 460 * T);
    // Tall 32x256 cave with a full-width slab: no vision either.
    b = await load('nov-tall', 32, 256, [{ id: 'floor', x: 0, y: 253, w: 32, h: 3, kind: 'ground' }, { id: 'slab', x: 0, y: 100, w: 32, h: 2, kind: 'ground' }], { x: 10, y: 252 });
    assert.deepEqual(b.vision, NO_VISION);
    // Memory: reloading the largest cave does not keep old scene data.
    const heaps = [], cdp = await game.context().newCDPSession(game);
    for (let i = 0; i < 4; i++) {
      await load(`nov-512-r${i}`, 512, 256, [{ id: 'floor', x: 0, y: 253, w: 512, h: 3, kind: 'ground' }], { x: 50, y: 252 });
      await game.evaluate(() => new Promise((r) => setTimeout(r, 300)));
      await cdp.send('HeapProfiler.collectGarbage');
      heaps.push(await game.evaluate(() => performance.memory?.usedJSHeapSize || 0));
    }
    console.log('heaps', heaps);
    if (heaps[0]) assert.ok(heaps[3] - heaps[0] < 8 * 1024 * 1024, `JS heap does not grow across 512x256 reloads: ${heaps}`);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
