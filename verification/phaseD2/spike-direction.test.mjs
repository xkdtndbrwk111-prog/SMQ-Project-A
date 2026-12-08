// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-2D/E: C06-2 v0.4 fixed spikes in four directions (game + Maker + K3 contract).
// Approved rule (Notion 04, C06-2): direction = the way the points face
// (up=floor, down=ceiling, right=left wall, left=right wall); the existing 16x8
// hazard (bottom 8px) turns with the image in 90-degree steps; no field = up.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const ctx = {}; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../web/current/js/registry/hoja-compat.js', import.meta.url), 'utf8'), ctx);
const C = ctx.HOJA_COMPAT;
const SPIKE = 'Free/Traps/Spikes/Idle.png';
const project = (objects) => ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 't', maps: [{ id: 'm', width: 64, height: 32, terrain: [], objects }] });
const spike = (id, x, y, dir) => ({ id, type: 'asset', x, y, w: 1, h: 1, assetPath: SPIKE, collision: 'hazard', ...(dir ? { spikeDirection: dir } : {}) });
const J = (v) => JSON.parse(JSON.stringify(v));

test('contract: geometry is the 16x8 bottom-half hazard turned in 90-degree steps', () => {
  assert.deepEqual(J(C.SPIKE_DIRECTIONS), ['up', 'down', 'left', 'right']);
  // Rotate the up rectangle about the tile centre and compare.
  const rot = ([x, y, w, h], deg) => {
    const pts = [[x, y], [x + w, y + h]].map(([px, py]) => { const r = deg * Math.PI / 180, dx = px - 8, dy = py - 8; return [Math.round(8 + dx * Math.cos(r) - dy * Math.sin(r)) || 0, Math.round(8 + dx * Math.sin(r) + dy * Math.cos(r)) || 0]; });
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return [Math.min(...xs) || 0, Math.min(...ys) || 0, Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)];
  };
  const up = J(C.SPIKE_GEOMETRY.up.hazard);
  assert.deepEqual(up, [0, 8, 16, 8], 'existing hazard unchanged');
  for (const d of ['down', 'left', 'right']) assert.deepEqual(J(C.SPIKE_GEOMETRY[d].hazard), rot(up, C.SPIKE_GEOMETRY[d].angle), d);
  assert.equal(C.spikeDirection(spike('a', 0, 0)), 'up');
  assert.equal(C.spikeDirection({ type: 'asset', assetPath: 'Free/Other.png', spikeDirection: 'down' }), null, 'other assets have no direction');
});

test('contract: up/no-field maps stay 6101 byte-identical; other directions require prop:spike_direction (6102)', () => {
  for (const objs of [[spike('a', 1, 1)], [spike('a', 1, 1, 'up')]]) {
    const p = project(objs), before = JSON.stringify(p);
    assert.equal(JSON.stringify(C.stamp(p)), before);
  }
  for (const d of ['down', 'left', 'right']) {
    const p = C.stamp(project([spike('a', 1, 1), spike('b', 3, 1, d)]));
    assert.equal(p.schemaVersion, 6102); assert.deepEqual(J(p.requiredFeatures), ['prop:spike_direction']);
    assert.equal(C.check(p).ok, true, 'this build plays it');
    const old = C.check(p, { features: {} });
    assert.equal(old.ok, false, 'an older client of this design refuses (no silent upward spikes)');
    assert.match(old.errors.join(), /prop:spike_direction/);
    assert.notEqual(p.schemaVersion, 6101, 'already-deployed 6101-only clients refuse it too');
  }
  const bad = project([spike('a', 1, 1, 'diagonal')]);
  assert.equal(C.check(bad).ok, false); assert.match(C.check(bad).errors.join(), /가시 방향/);
});

// ---- Real Maker + game (dist-current-test) ----
const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
let server, browser, page, base;
test.before(async () => {
  server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  page = await browser.newPage({ viewport: { width: 1440, height: 900 }, acceptDownloads: true }); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && !!window.HOJA_COMPAT);
});
test.after(async () => { await browser?.close(); server?.closeAllConnections(); await new Promise((r) => server ? server.close(r) : r()); });

async function save() {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}
const dirSelect = () => page.locator('#props .field', { hasText: '가시 방향' }).locator('select');
const load = (name, v) => page.locator('#file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });

test('Maker + game: four directions render rotated, hazards match the geometry and kill; up path unchanged', async () => {
  const s = await save();
  const p = structuredClone(s); p.title = 'spike-dirs';
  const dirs = ['up', 'down', 'right', 'left'];
  dirs.forEach((d, i) => p.maps[0].objects.push(spike('sp_' + d, 20 + i * 4, 8, d === 'up' ? undefined : d)));
  await load('spikes.json', p);
  await page.waitForFunction(() => project?.title === 'spike-dirs');
  // Maker: property panel offers the direction; save stamps the feature.
  await page.evaluate(() => { selectedId = 'sp_down'; drawSelected(); });
  const opts = await dirSelect().locator('option').evaluateAll((os) => os.map((o) => o.value));
  assert.deepEqual(opts, ['', 'down', 'right', 'left']);
  const saved = await save();
  assert.equal(saved.schemaVersion, 6102); assert.deepEqual(saved.requiredFeatures, ['prop:spike_direction']);
  // Choosing "up" in the panel removes the field (default maps stay 6101).
  await dirSelect().selectOption('');
  assert.equal(await page.evaluate(() => 'spikeDirection' in map().objects.find((o) => o.id === 'sp_down')), false);
  await dirSelect().selectOption('down');
  assert.equal(await page.evaluate(() => map().objects.find((o) => o.id === 'sp_down').spikeDirection), 'down');

  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().project === 'spike-dirs' && !!window.HOJA_TEST_PROBE?.state?.(), null, { timeout: 60000 });
  // Canonical C06 textures load before the Maker objects are built: wait for
  // the spikes instead of reading the scene as soon as the project is loaded.
  await game.waitForFunction(() => { try { return window.HOJA_TEST_PROBE.spikeInfo().images.length === 4; } catch { return false; } }, null, { timeout: 30000 });
  const info = await game.evaluate(() => window.HOJA_TEST_PROBE.spikeInfo());
  const byDir = Object.fromEntries(info.images.map((im) => [im.dir, im]));
  assert.deepEqual(Object.keys(byDir).sort(), [...dirs].sort());
  // Up: original path (top-left origin, angle 0, image's own 16x8 body at +8).
  const up = byDir.up; assert.equal(up.angle, 0); assert.equal(up.originX, 0);
  assert.deepEqual(up.body, { x: up.x, y: up.y + 8, w: 16, h: 8 });
  const tile = up.x / 20; // world px per Maker tile
  const out = { tile, up: up.body };
  for (const d of ['down', 'right', 'left']) {
    // 2026-12-08 (restricted build, no fallback): the canonical C06 sprite is
    // drawn pre-rotated at the tile origin (angle 0, origin 0), never rotated
    // again; the older art was rotated about its centre. Hazards are unchanged.
    const im = byDir[d];
    assert.equal(im.angle, 0, d + ': canonical sprite is not rotated again');
    assert.equal(im.originX, 0, d + ': drawn from the tile origin');
    assert.equal(im.body, null, 'the image carries no body; a separate zone does');
    const ox = im.x, oy = im.y; // tile origin
    assert.equal(ox, (20 + dirs.indexOf(d) * 4) * tile); assert.equal(oy, up.y);
    const z = info.zones.find((q) => q.dir === d); const [hx, hy, hw, hh] = J(C.SPIKE_GEOMETRY[d].hazard);
    assert.deepEqual(z.body, { x: ox + hx, y: oy + hy, w: hw, h: hh }, d + ' hazard');
    out[d] = z.body;
  }
  assert.equal(info.zones.length, 3);
  // Touching each hazard starts a death (same handler as the existing spike).
  for (const d of dirs) {
    const b = d === 'up' ? up.body : out[d];
    await game.evaluate(([x, y]) => window.HOJA_TEST_PROBE.placeHero(x, y), [b.x + b.w / 2, b.y + b.h / 2]);
    await game.waitForFunction(() => window.HOJA_TEST_PROBE.spikeInfo().dying, null, { timeout: 5000 });
    out['died_' + d] = true;
    await game.waitForSelector('#hojaDeathOverlay.is-open', { timeout: 8000 });
    await game.keyboard.press('Enter');
    await game.waitForFunction(() => !window.HOJA_TEST_PROBE.spikeInfo().dying, null, { timeout: 8000 });
  }
  assert.deepEqual(errors, []);
  await game.close();
});
