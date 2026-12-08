// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 Q16: cave terrain vision must cover the whole Maker cave
// (up to 512x256 tiles), not a fixed 128x128 grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
test('Q16: a wall past tile 128 hides what is behind it exactly like a wall before tile 128', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    // 200x40 cave; two identical walls (x=30 and x=150), floor at y=37.
    // Approved Maker bottom rule (2026-12-08): the runtime map ends 3 tiles below
    // the ground under the spawn, so the floor is the bottom 3 rows (the old 6-row
    // floor at y=34 cut the map to 37 rows). Everything is shifted down 3 tiles;
    // the geometry relative to the hero is unchanged.
    await page.evaluate(() => { const m = map(); m.theme = 'cave'; m.width = 200; m.height = 40; m.spawn = { x: 50, y: 37 }; m.terrain = [{ id: 'floor', x: 0, y: 37, w: 200, h: 3, kind: 'ground' }, { id: 'wallA', x: 30, y: 7, w: 2, h: 30, kind: 'ground' }, { id: 'wallB', x: 150, y: 7, w: 2, h: 30, kind: 'ground' }]; m.objects = []; refresh(); });
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.caveVision(), null, { timeout: 60000 });
    const T = 16, at = (hx, cells) => game.evaluate(([x, y, c]) => window.HOJA_TEST_PROBE.caveFovAt(x, y, c), [hx * T + 8, 36 * T, cells]);
    // Hero 12 tiles right of the wall; probe 6 tiles behind the wall and 4 tiles in front of the hero.
    const left = await at(42, [[24, 33], [46, 33]]);
    const right = await at(162, [[144, 33], [166, 33]]);
    assert.deepEqual([left.w, left.h], [200, 40], 'vision grid covers the whole map');
    assert.equal(left.cells[0].alpha, 255, 'behind wall A is dark');
    assert.equal(left.cells[1].alpha, 0, 'in front of the hero is visible');
    assert.deepEqual(right.cells.map((c) => c.alpha), left.cells.map((c) => c.alpha), 'past tile 128 behaves the same');
    assert.deepEqual(right.cells.map((c) => c.screen), left.cells.map((c) => c.screen), 'and is drawn the same on screen');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});

// Supervisor D-1 review: largest map the game accepts (512x256), a tall map,
// the four map edges, recompute time and memory.
test('Q16: 512x256 and tall caves, map edges, recompute time and memory', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
  const results = {};
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    let game = null; const errors = [];
    const T = 16;
    async function load(title, W, H, terrain, spawn) {
      // Set directly: the game accepts up to 512x256 from a project JSON even
      // though the Maker UI caps caves lower.
      await page.evaluate(([t, W, H, terrain, spawn]) => { project.title = t; const m = map(); m.theme = 'cave'; m.width = W; m.height = H; m.spawn = spawn; m.terrain = terrain; m.objects = []; refresh(); }, [title, W, H, terrain, spawn]);
      if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); game.on('pageerror', (e) => errors.push(e.message)); }
      else await page.locator('#play').click();
      await game.waitForFunction(([t, W]) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.caveVision() && window.HOJA_TEST_PROBE.caveFovStats(1)?.w === W, [title, W], { timeout: 60000 });
    }
    const at = (hx, hy, cells) => game.evaluate(([x, y, c]) => window.HOJA_TEST_PROBE.caveFovAt(x, y, c), [hx * T + 8, hy * T + 8, cells]);
    const stats = () => game.evaluate(() => window.HOJA_TEST_PROBE.caveFovStats(15));

    // Approved Maker bottom rule (2026-12-08): the runtime map ends 3 tiles below
    // the ground under the spawn. Floors are therefore the bottom 3 rows and every
    // map below is shifted down 3 tiles from the pre-rule version (relative
    // geometry unchanged), so the grid still covers the full authored size.
    // Baseline: 128x128 (the fixed-cave grid size).
    await load('fov-128', 128, 128, [{ id: 'floor', x: 0, y: 125, w: 128, h: 3, kind: 'ground' }], { x: 10, y: 124 });
    results.base128 = await stats();

    // 512x256: walls near both ends, floor at the bottom.
    await load('fov-512', 512, 256, [{ id: 'floor', x: 0, y: 253, w: 512, h: 3, kind: 'ground' }, { id: 'wallA', x: 30, y: 223, w: 2, h: 30, kind: 'ground' }, { id: 'wallB', x: 480, y: 223, w: 2, h: 30, kind: 'ground' }], { x: 50, y: 252 });
    // Hero 8 tiles right of the wall; probe 3 tiles behind it and 4 tiles in front of the hero.
    const left = await at(40, 251, [[27, 247], [44, 247]]);
    const right = await at(490, 251, [[477, 247], [494, 247]]);
    assert.ok(left.cells.every((c) => c.screen !== null) && right.cells.every((c) => c.screen !== null), 'probe cells on screen');
    assert.deepEqual([left.w, left.h], [512, 256], 'grid covers the 512x256 map');
    assert.deepEqual(left.cells.map((c) => c.alpha), [255, 0], 'left: behind the wall dark, in front visible');
    assert.deepEqual(right.cells.map((c) => c.alpha), [255, 0], 'right end (x>480) behaves the same');
    assert.deepEqual(right.cells.map((c) => c.screen), left.cells.map((c) => c.screen), `and is drawn the same ${JSON.stringify([left, right])}`);
    // Four corners in open space: hero tile and the corner tile are visible, nothing throws.
    const corners = { topLeft: [1, 1, [[0, 0], [1, 1]]], topRight: [510, 1, [[511, 0], [510, 1]]], bottomLeft: [1, 251, [[0, 252], [1, 251]]], bottomRight: [510, 251, [[511, 252], [510, 251]]] };
    results.corners512 = {};
    for (const [k, [x, y, c]] of Object.entries(corners)) {
      const r = await at(x, y, c);
      results.corners512[k] = { hero: r.hero, alpha: r.cells.map((q) => q.alpha) };
      // Edge tiles are visible but feathered: the V0.47 soft edge counts
      // outside-the-map neighbours as blocked (existing behaviour).
      assert.ok(r.cells[0].alpha < 255 && r.cells[1].alpha === 0, `${k}: corner not dark, hero tile clear ${JSON.stringify(r)}`);
    }
    results.map512 = await stats();

    // Tall map 32x256 with a full-width slab at y=100: vertical occlusion both ways.
    await load('fov-tall', 32, 256, [{ id: 'floor', x: 0, y: 253, w: 32, h: 3, kind: 'ground' }, { id: 'slab', x: 0, y: 100, w: 32, h: 2, kind: 'ground' }], { x: 10, y: 252 });
    const below = await at(16, 120, [[16, 90], [16, 110]]);
    const above = await at(16, 80, [[16, 110], [16, 90]]);
    assert.deepEqual([below.w, below.h], [32, 256]);
    assert.deepEqual(below.cells.map((c) => c.alpha), [255, 0], 'below the slab: above it dark');
    assert.deepEqual(above.cells.map((c) => c.alpha), [255, 0], 'above the slab: below it dark');
    const top = await at(16, 1, [[16, 0], [0, 0], [31, 0]]), bottom = await at(16, 251, [[16, 252], [0, 252], [31, 252]]);
    results.tallEdges = { top: top.cells.map((c) => c.alpha), bottom: bottom.cells.map((c) => c.alpha) };
    assert.ok(top.cells.every((c) => c.alpha < 255), `top edge not dark ${JSON.stringify(top)}`);
    assert.ok(bottom.cells.every((c) => c.alpha < 255), `bottom edge not dark ${JSON.stringify(bottom)}`);
    results.tall = await stats();

    // Memory: buffers are sized by the map; reloading the big map must not keep the old buffers.
    const heaps = [], cdp = await game.context().newCDPSession(game);
    for (let i = 0; i < 4; i++) {
      await load(`fov-512-r${i}`, 512, 256, [{ id: 'floor', x: 0, y: 253, w: 512, h: 3, kind: 'ground' }], { x: 50, y: 252 });
      await game.evaluate(() => new Promise((r) => setTimeout(r, 300)));
      // Sample after a forced GC (same method as phaseD/maker-leak): without it the samples land at random
      // collection points (seen 2026-12-08: 64M,90M,64M,85M, i.e. no growth trend). Threshold unchanged.
      await cdp.send('HeapProfiler.collectGarbage');
      heaps.push((await stats()).heap);
    }
    results.heapAfterReloads512 = heaps;
    const b = results.map512.bytes;
    assert.equal(b.grid + b.maskAlpha + b.maskCanvas, 512 * 256 * 6, 'FOV buffers: 6 bytes per tile');
    if (heaps[0]) assert.ok(heaps[3] - heaps[0] < 8 * 1024 * 1024, `JS heap does not grow across 512x256 reloads: ${heaps}`);
    assert.deepEqual(errors, []);
  } finally {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(new URL('./cave-fov-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
