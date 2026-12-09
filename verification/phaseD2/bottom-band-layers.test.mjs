// Supervisor 2026-12-08 (revised bottom rule and Maker layers).
// 1. Bottom band: the rows from the ground under the spawn down to the runtime boundary may hold only
//    atlas terrain, water (waterfalls), empty space and pipe bodies. Anything else there, a pipe head
//    included, is replaced by default ground on the cells it covers; whatever lies below the boundary is cut.
// 2. Maker layers: in the environment tab, terrain stays as it is, every other object is translucent and
//    cannot be selected; in the other tabs environment objects are translucent and cannot be selected;
//    a toggle shows or hides the translucent objects.
// Runs on the local restricted build (Maker Play Test needs the canonical graphics).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
const T = 16;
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


test('bottom band: other objects become default ground, pipe body / water / terrain stay, below the boundary is cut', async () => {
  const { p, errors, close } = await start();
  try {
    // 112x34, floor Y 29-31 under the spawn: band = Y 29..31, runtime boundary 32 (rows 32-33 are cut).
    // The floor stops at X 16 so each replacement stands alone and is not merged into the floor's solid.
    const m = { id: 'band', name: 'band', theme: 'grassland', hojaGroundStyle: 'seasonal', width: 112, height: 34, spawn: { x: 4, y: 29 },
      terrain: [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 16, h: 3 }],
      objects: [
        { id: 'e-above', type: 'enemy', enemyType: 'JUMPY', x: 10, y: 27, w: 2, h: 2, facing: 'left' },
        { id: 'e-band', type: 'enemy', enemyType: 'JUMPY', x: 20, y: 29, w: 2, h: 2, facing: 'left' },
        { id: 'c-band', type: 'coin', x: 24, y: 30, w: 1, h: 1 },
        { id: 'box-band', type: 'asset', assetPath: 'Free/Items/Boxes/Box1/Idle.png', x: 26, y: 28, w: 2, h: 2, collision: 'pass' },
        { id: 'falls', type: 'water', x: 30, y: 20, w: 3, h: 14, waterType: 'opaque' },
        { id: 'pipe-body', type: 'pipe', x: 40, y: 25, w: 4, h: 4, orientation: 'up', pipeLength: 7 },
        { id: 'pipe-long', type: 'pipe', x: 58, y: 24, w: 4, h: 4, orientation: 'up', pipeLength: 10 },
        { id: 'pipe-head', type: 'pipe', x: 50, y: 28, w: 4, h: 4, orientation: 'up' },
        // Follow-up decisions: platform gimmicks, doors and event areas stay whole in the band.
        { id: 'goal', type: 'maker_goal', x: 62, y: 28, w: 4, h: 4 },
        { id: 'door', type: 'maker_start', x: 68, y: 28, w: 4, h: 4 },
        { id: 'area', type: 'trigger', x: 74, y: 28, w: 5, h: 4, dialogue: [{ speaker: '호자', text: '시험' }] },
        { id: 'crumble', type: 'crumble', x: 80, y: 29, w: 3, h: 1 },
        { id: 'sink', type: 'sinking', x: 84, y: 29, w: 4, h: 1 },
        { id: 'steps', type: 'gimmick', x: 88, y: 29, w: 6, h: 2, gimmick: { kind: 'stepping_blocks', count: 3, steps: 3, direction: 'right', interval: 1000 } },
        // All movement paths are allowed; points below the boundary stop at it (boundary - height).
        { id: 'lift', type: 'moving', x: 100, y: 25, w: 4, h: 1, standable: true, speed: 40, patrol: { mode: 'pingpong', waypoints: [{ x: 100, y: 25 }, { x: 100, y: 33 }] } },
        { id: 'saw', type: 'saw', x: 106, y: 20, w: 2, h: 2, patrol: { mode: 'pingpong', waypoints: [{ x: 106, y: 20 }, { x: 106, y: 33 }] } }] , events: [] };
    const g = await play(p, project([m], 'band'), errors);
    const b = await g.evaluate(() => HOJA_TEST_PROBE.bandInfo());
    assert.deepEqual(b.fills, [
      { of: 'e-band', type: 'enemy', x: 20, y: 29, w: 2, h: 2 },
      { of: 'c-band', type: 'coin', x: 24, y: 30, w: 1, h: 1 },
      { of: 'box-band', type: 'asset', x: 26, y: 29, w: 2, h: 1 },
      { of: 'pipe-head', type: 'pipe', x: 50, y: 29, w: 4, h: 3 }]);
    assert.deepEqual(b.objectIds, ['e-above', 'falls', 'pipe-body', 'pipe-long', 'goal', 'door', 'area', 'crumble', 'sink', 'steps', 'lift', 'saw']);
    assert.deepEqual(b.paths, [{ id: 'lift', ys: [25, 31] }, { id: 'saw', ys: [20, 30] }], 'paths allowed, stopped at the boundary');
    assert.deepEqual(b.pipes, [{ id: 'pipe-body', y: 25, pipeLength: 7 }, { id: 'pipe-long', y: 24, pipeLength: 8 }], 'pipe bodies kept; a body past the boundary is cut there');
    assert.deepEqual(b.water, [{ id: 'falls', y: 20, h: 12 }], 'waterfall kept, cut at the boundary');
    for (const f of b.fills) assert.ok(b.solids.some((q) => q[0] === f.x * T && q[1] === f.y * T && q[2] === f.w * T && q[3] === f.h * T && q[4] === 'ground'), `ground at ${f.of}`);
    // The Maker's floor guide marks exactly the objects the game replaced (same shared rule).
    const marked = await p.evaluate(() => { const g = floorGuide(map()); render(); return { replaced: g.replaced.map((r) => ({ of: r.id, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h })), buttons: [...document.querySelectorAll('#floorGuideWarnings [data-bottom-fill]')].map((x) => x.dataset.bottomFill), status: document.getElementById('floorGuideStatus').textContent }; });
    assert.deepEqual(marked.replaced, b.fills);
    assert.deepEqual(marked.buttons, b.fills.map((f) => f.of));
    assert.match(marked.status, /기본 지형으로 바뀜 4개/);
    await g.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

// Supervisor 2026-12-09: springs and vending checkpoints are not allowed in the band either; they are
// lifted so their bottom stands on the band top, and the band under them is filled with default ground.
// Terrain and objects that a lifted vending machine then overlaps are removed.
test('bottom band: springs and checkpoints are lifted onto the band, ground fills the band under them, overlaps removed', async () => {
  const { p, errors, close } = await start();
  try {
    // 64x34, floor Y 29-31 under the spawn: band = Y 29..31, boundary 32.
    const m = { id: 'lift', name: 'lift', theme: 'grassland', hojaGroundStyle: 'seasonal', width: 64, height: 34, spawn: { x: 4, y: 29 },
      terrain: [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 16, h: 3 }, { id: 'ledge', kind: 'ground', x: 31, y: 23, w: 2, h: 3 }],
      objects: [
        { id: 'sp-above', type: 'spring', x: 8, y: 28, w: 2, h: 1 },
        { id: 'sp-band', type: 'spring', x: 20, y: 30, w: 2, h: 1 },
        { id: 'cp-band', type: 'maker_checkpoint', x: 30, y: 27, w: 4, h: 4 },
        { id: 'cp-deep', type: 'maker_checkpoint', x: 40, y: 30, w: 4, h: 4 },
        // cp-band ends at X 30-33, Y 25-28: the ledge (Y 23-25) and coin-hit overlap it; coin-miss does not.
        { id: 'coin-hit', type: 'coin', x: 33, y: 26, w: 1, h: 1 },
        { id: 'coin-miss', type: 'coin', x: 36, y: 26, w: 1, h: 1 }], events: [] };
    const g = await play(p, project([m], 'lift'), errors);
    const b = await g.evaluate(() => HOJA_TEST_PROBE.bandInfo());
    assert.deepEqual(b.lifts, [
      { of: 'sp-band', type: 'spring', fromY: 30, y: 28 },
      { of: 'cp-band', type: 'maker_checkpoint', fromY: 27, y: 25 },
      { of: 'cp-deep', type: 'maker_checkpoint', fromY: 30, y: 25 }]);
    assert.deepEqual(b.fills, [
      { of: 'sp-band', type: 'spring', x: 20, y: 29, w: 2, h: 3 },
      { of: 'cp-band', type: 'maker_checkpoint', x: 30, y: 29, w: 4, h: 3 },
      { of: 'cp-deep', type: 'maker_checkpoint', x: 40, y: 29, w: 4, h: 3 }]);
    for (const f of b.fills) assert.ok(b.solids.some((q) => q[0] === f.x * T && q[1] === f.y * T && q[2] === f.w * T && q[3] === f.h * T && q[4] === 'ground'), `ground under ${f.of}`);
    assert.deepEqual(b.objectIds, ['sp-above', 'sp-band', 'cp-band', 'cp-deep', 'coin-miss'], 'lifted objects are kept, the overlapped coin is removed');
    assert.deepEqual(b.removed, { objects: ['coin-hit'], terrain: ['ledge'] });
    assert.ok(!b.solids.some((q) => q[0] === 31 * T && q[1] === 23 * T), 'overlapped ledge removed');
    assert.deepEqual(b.springs, [{ x: 8 * T, y: 29 * T }, { x: 20 * T, y: 29 * T }], 'both springs stand on Y 29');
    assert.deepEqual(b.checkpoints, [{ id: 'cp-band', x: 32 * T, y: 29 * T }, { id: 'cp-deep', x: 42 * T, y: 29 * T }], 'vending machines stand on Y 29');
    const marked = await p.evaluate(() => { const g = floorGuide(map()); render(); return { replaced: g.replaced.map((r) => ({ of: r.id, type: r.type, x: r.x, y: r.y, w: r.w, h: r.h })), lifted: g.lifted.map((l) => [l.id, l.fromY, l.y]), removed: g.removed.map((r) => [r.id, r.x, r.y]), removedButtons: [...document.querySelectorAll('#floorGuideWarnings [data-bottom-removed]')].map((x) => x.dataset.bottomRemoved), fillButtons: document.querySelectorAll('#floorGuideWarnings [data-bottom-fill]').length, liftButtons: [...document.querySelectorAll('#floorGuideWarnings [data-bottom-lift]')].map((x) => x.dataset.bottomLift), status: document.getElementById('floorGuideStatus').textContent }; });
    assert.deepEqual(marked.replaced, b.fills, 'the Maker marks the same ground fills');
    assert.deepEqual(marked.lifted, b.lifts.map((l) => [l.of, l.fromY, l.y]));
    assert.equal(marked.fillButtons, 0);
    assert.deepEqual(marked.liftButtons, ['sp-band', 'cp-band', 'cp-deep']);
    assert.match(marked.status, /위로 올림 3개/);
    assert.deepEqual(marked.removed, [['ledge', 31, 23], ['coin-hit', 33, 26]]);
    assert.deepEqual(marked.removedButtons, ['ledge', 'coin-hit']);
    assert.match(marked.status, /자판기와 겹쳐 제거 2개/);
    assert.doesNotMatch(marked.status, /기본 지형으로 바뀜/);
    await g.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('Maker layers: environment tab edits environment objects only; elsewhere they are locked; toggle hides locked objects', async () => {
  const { p, errors, close } = await start();
  try {
    await p.evaluate(() => { const m = map(); m.theme = 'grassland'; m.width = 64; m.height = 32; m.spawn = { x: 4, y: 29 };
      m.terrain = [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 64, h: 3 }];
      m.objects = [{ id: 'lamp1', type: 'maker_lamp', x: 20, y: 21, w: 2, h: 8 }, { id: 'enemy1', type: 'enemy', enemyType: 'JUMPY', x: 30, y: 27, w: 2, h: 2, facing: 'left' }];
      selectedId = null; refresh(); zoom = 0.6; view.x = 0; view.y = 0; render(); }); // the whole 64x32 map inside the canvas
    // The select tool is the default tool (its button is active).
    assert.equal(await p.locator('#tools button[data-tool="select"]').getAttribute('class'), 'active');
    // Map cell -> page point (canvas pixels are scaled to the canvas element's CSS box).
    // A tab change resizes the palette and so the board; settle the canvas size first, as the Maker's own
    // pointer mapping does, so the point is computed on the canvas the click will land on.
    const at = (x, y) => p.evaluate(([x, y]) => { const bd = document.getElementById('board'); if (bd.clientWidth !== size.w || bd.clientHeight !== size.h) resize(); const [px, py] = toScreen(x, y), r = cv.getBoundingClientRect(); return [r.left + px * r.width / size.w, r.top + py * r.height / size.h]; }, [x, y]);
    const click = async (x, y) => { const s = await at(x, y); await p.mouse.click(s[0], s[1]); return p.evaluate(() => selectedId); };
    const box = async (x0, y0, x1, y1) => { const a = await at(x0, y0), b = await at(x1, y1);
      await p.mouse.move(a[0], a[1]); await p.mouse.down(); await p.mouse.move(b[0], b[1], { steps: 4 }); await p.mouse.up();
      return p.evaluate(() => selectedId ? [selectedId] : [...selectedIds].sort()); };
    // Pixel sum around the enemy, to compare full / translucent / hidden drawing.
    // Every sample redraws through the same path (resize + render): the Maker's ResizeObserver is asynchronous
    // and a sample taken mid-layout would compare two canvas sizes rather than two drawing modes.
    const inkNow = () => p.evaluate(() => { resize(); render(); const [x, y] = toScreen(31, 28); const d = cv.getContext('2d').getImageData(Math.round(x) - 6, Math.round(y) - 6, 12, 12).data; let n = 0; for (let i = 0; i < d.length; i += 4) n += d[i] + d[i + 1] + d[i + 2]; return n; });
    // Background art keeps loading for a while after the editor opens or a tab changes, so a sample counts
    // only once two samples 300 ms apart agree; not settling within 20 tries is a failure.
    const ink = async () => { let a = await inkNow(); for (let i = 0; i < 20; i++) { await p.waitForTimeout(300); const b = await inkNow(); if (b === a) return b; a = b; } throw Error('canvas did not settle'); };
    // Devices tab (normal placement): the lamp is locked, the enemy and the terrain are editable.
    await p.locator('#paletteTabs button[data-palette-tab="objects"]').click();
    assert.equal(await click(20.5, 25), null, 'lamp not selectable outside the environment tab');
    assert.equal(await click(30.5, 28), 'enemy1');
    assert.equal(await click(5.5, 30), 'floor');
    await click(2.5, 5); // empty: clear
    const full = await ink();
    // Environment tab: lamp editable, terrain as it is, enemy locked and translucent.
    await p.locator('#paletteTabs button[data-palette-tab="environment"]').click();
    assert.equal(await click(30.5, 28), null, 'enemy not selectable in the environment tab');
    assert.equal(await click(20.5, 25), 'lamp1');
    assert.equal(await click(5.5, 30), 'floor', 'terrain stays editable');
    await click(2.5, 5);
    const dim = await ink();
    assert.deepEqual(await box(18, 18, 34, 31.5), ['lamp1'], 'marquee picks only editable objects (terrain wider than the box is not inside)');
    await click(2.5, 5);
    await p.locator('#showLockedLayer').uncheck();
    const hidden = await ink();
    assert.ok(full !== dim && dim !== hidden && full !== hidden, `full ${full} / translucent ${dim} / hidden ${hidden}`);
    await p.locator('#showLockedLayer').check();
    assert.equal(await ink(), dim, 'toggling back draws the locked objects translucent again');
    // A selection that becomes locked is dropped when the tab changes.
    assert.equal(await click(20.5, 25), 'lamp1');
    await p.locator('#paletteTabs button[data-palette-tab="terrain"]').click();
    assert.equal(await p.evaluate(() => selectedId), null);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});
