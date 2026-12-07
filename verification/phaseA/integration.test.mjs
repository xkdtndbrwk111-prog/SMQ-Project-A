// Phase A-4: common registry end-to-end in a real browser.
// Prerequisites:
//   node tools/build_current.mjs
//   HOJA_TEST_PROBE=1 node tools/build_current.mjs
//   HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs   (needs local industrial install)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const shots = path.join(repo, 'verification/phaseA/screenshots');
// Screenshots that show restricted third-party pixels stay in the git-ignored local folder.
const restrictedShots = path.join(repo, '.local-restricted/screenshots');
fs.mkdirSync(shots, { recursive: true });
const external = [];

async function open(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => {
    try {
      const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!f.startsWith(root + path.sep)) throw Error();
      res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' })[path.extname(f)] || 'text/html');
      res.end(await readFile(f));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const origin = `http://127.0.0.1:${server.address().port}`;
  context.on('request', (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith('data:') && !u.startsWith('blob:')) external.push(u); });
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(origin + '/maker-compat.html');
  await p.locator('#newProject').click();
  await p.evaluate(() => { zoom = 1; view.x = 0; view.y = 0; render(); });
  const close = async () => { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { p, context, errors, close };
}
const canvasBox = (p) => p.locator('#cv').boundingBox();
async function clickTile(p, x, y) {
  const b = await canvasBox(p), z = await p.evaluate(() => zoom), px = b.x + (x * 16 + 8) * z, py = b.y + (y * 16 + 8) * z;
  assert.ok(px < b.x + b.width && py < b.y + b.height, `tile ${x},${y} is outside the visible canvas`);
  await p.mouse.click(px, py);
}
async function save(p) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#save').click()]);
  return JSON.parse(await readFile(await dl.path(), 'utf8'));
}
async function load(p, project) {
  await p.locator('#file').setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await p.waitForFunction((t) => project.title === t, project.title);
}
async function play(p, predicate, arg) {
  const [game] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  const gameErrors = [];
  game.on('pageerror', (e) => gameErrors.push(e.message));
  await game.waitForFunction(predicate, arg, { timeout: 40000 });
  return { game, gameErrors };
}

test('A-4 general path: registry -> palette -> place -> save -> load -> play -> render', async () => {
  const { p, errors, close } = await open('dist-current-test');
  try {
    // Registry status is visible; unimplemented content is listed but never a brush.
    const pendingRows = await p.locator('#registryStatusBody [data-status="graphics_only"]').count();
    assert.ok(pendingRows >= 15, 'graphics-only rows listed');
    await p.getByRole('button', { name: '적', exact: true }).click();
    const enemyCards = await p.locator('#catalog .asset-card[data-type="enemy"]').allInnerTexts();
    assert.deepEqual(enemyCards.map((t) => t.trim()), ['JUMPY', 'OWL', 'HERMIE', 'ROACH', 'BLANKEY', 'BALLOONEY', 'MARTIAN', 'ROBOT', 'CIRCUIT']);
    for (const tab of ['지형', '장치', '적']) {
      await p.getByRole('button', { name: tab, exact: true }).click();
      const names = (await p.locator('#catalog').innerText()).toLowerCase();
      for (const bad of ['grizzly', 'penguin', '변신 아이템', 'push', 'crab']) assert.ok(!names.includes(bad), `${tab} palette must not offer ${bad}`);
    }
    // Industrial theme visibly unavailable in a normal build.
    const opt = p.locator('#mt option[value="industrial"]');
    assert.equal(await opt.isDisabled(), true);
    assert.match(await opt.innerText(), /에셋 미설치/);
    // Approved palette tabs are unchanged where the restricted pack is absent.
    assert.deepEqual(await p.locator('#paletteTabs button').allInnerTexts(), ['지형', '장치', '적']);

    // Representative elements placed through the real palette and canvas.
    await p.evaluate(() => { const m = map(); m.height = 40; m.spawn = { x: 6, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 128, h: 10, kind: 'ground' }, { id: 'ledge', x: 40, y: 22, w: 8, h: 2, kind: 'platform' }]; m.objects = []; project.extensionProbe = { keep: [1, 2, 3] }; m.unknownMapField = 'keep-me'; refresh(); });
    await p.getByRole('button', { name: '적', exact: true }).click();
    await p.locator('#catalog .asset-card[data-type="enemy"]', { hasText: 'JUMPY' }).click();
    await clickTile(p, 30, 27);
    await p.locator('#catalog .asset-card[data-type="enemy"]', { hasText: 'OWL' }).click();
    await clickTile(p, 44, 19);
    await p.getByRole('button', { name: '장치', exact: true }).click();
    await p.locator('#catalog .asset-card[data-type="g_saw"]').click();
    await clickTile(p, 36, 20);
    // Shared autotile: Maker neighbour updates on place / move / delete.
    const CELLS = [[19, 24], [20, 24], [24, 24], [25, 24], [20, 30], [21, 30], [22, 31]];
    await p.evaluate(() => { const m = map(); m.hojaGroundStyle = 'seasonal'; m.terrain.push({ id: 'blockA', x: 20, y: 24, w: 4, h: 3, kind: 'ground' }); refresh(); });
    const before = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS);
    await p.evaluate(() => { map().terrain.push({ id: 'blockB', x: 24, y: 24, w: 2, h: 3, kind: 'ground' }); refresh(); });
    const joined = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS);
    assert.notDeepEqual(joined[2], before[2], 'right edge of A becomes an interior join when B is placed beside it');
    await p.evaluate(() => { map().terrain.find((t) => t.id === 'blockB').x = 30; refresh(); });
    const moved = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS);
    assert.deepEqual(moved[2], before[2], 'moving B away restores A\'s edge');
    await p.evaluate(() => { const m = map(); m.terrain = m.terrain.filter((t) => t.id !== 'blockB'); refresh(); });
    assert.deepEqual(await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS), before, 'delete restores');
    const makerPieces = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS);
    const placed = await p.evaluate(() => map().objects.map((o) => ({ type: o.type, enemyType: o.enemyType, kind: o.gimmick?.kind })));
    assert.deepEqual(placed.map((o) => o.type === 'enemy' ? o.enemyType : o.kind), ['JUMPY', 'OWL', 'saw']);

    // Save -> load -> save is lossless, including unknown fields.
    const saved = await save(p);
    assert.equal(saved.schemaVersion, 6101);
    assert.deepEqual(saved.extensionProbe, { keep: [1, 2, 3] });
    assert.equal(saved.maps[0].unknownMapField, 'keep-me');
    await p.locator('#reset').click();
    saved.title = 'Phase A general';
    await load(p, saved);
    assert.equal(await p.locator('#availabilityBanner').isHidden(), true);
    const again = await save(p);
    assert.deepEqual(again, saved);

    // Play test in the real game; rendering via the engine theme.
    const { game, gameErrors } = await play(p, () => window.HOJA_TEST_PROBE?.registryInfo?.().enemies?.length === 2);
    await game.waitForTimeout(800);
    const info = await game.evaluate(() => HOJA_TEST_PROBE.registryInfo());
    assert.equal(info.registry, 'hoja-common-registry-v1');
    assert.equal(info.themeId, 'grassland');
    assert.equal(info.skin, null);
    assert.deepEqual(info.enemies.sort(), ['JUMPY', 'OWL']);
    assert.deepEqual(info.gimmicks, ['saw']);
    assert.ok(info.bgLayers > 0 && info.defaultSolids > 0);
    assert.deepEqual(info.groundSheets, ['hojaGround_grassland']);
    assert.deepEqual(await game.evaluate((c) => HOJA_TEST_PROBE.groundPieces(c), CELLS), makerPieces, 'Maker and game choose identical connection pieces');
    await game.screenshot({ path: path.join(shots, 'general-play.png') });
    assert.deepEqual(gameErrors, []);
    await game.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('A-4 underwater map: submerged floor, rock and walls use the shared autotile; swim water unchanged', async () => {
  const { p, errors, close } = await open('dist-current-test');
  try {
    await p.evaluate(() => {
      const m = map(); m.height = 40; m.hojaGroundStyle = 'seasonal'; m.spawn = { x: 4, y: 20 };
      m.terrain = [
        { id: 'bankL', x: 0, y: 20, w: 10, h: 20, kind: 'ground' }, { id: 'floor', x: 10, y: 34, w: 30, h: 6, kind: 'ground' },
        { id: 'rock', x: 20, y: 30, w: 4, h: 4, kind: 'ground' }, { id: 'step', x: 30, y: 32, w: 3, h: 2, kind: 'ground' },
        { id: 'bankR', x: 40, y: 20, w: 8, h: 20, kind: 'ground' }, { id: 'land', x: 48, y: 24, w: 30, h: 16, kind: 'ground' }];
      m.objects = [{ id: 'pool', type: 'water', waterType: 'swim', x: 10, y: 22, w: 30, h: 12 }];
      refresh();
    });
    const CELLS = [[20, 30], [23, 30], [21, 32], [19, 34], [24, 34], [30, 32], [32, 33], [10, 34], [39, 34], [40, 21], [9, 21], [40, 30], [47, 24]];
    const makerPieces = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), CELLS);
    assert.ok(makerPieces.every(Boolean));
    // Submerged rock corners connect to the floor: its bottom quadrants are interior, not an underside.
    assert.ok(!makerPieces[3].some((q) => q[1] === 6), 'floor under the rock is not drawn as an exposed underside');
    const { game, gameErrors } = await play(p, () => { try { return window.HOJA_TEST_PROBE.registryInfo().themeId === 'grassland' && HOJA_TEST_PROBE.waterInfo().swim.length > 0; } catch { return false; } });
    const info = await game.evaluate(() => HOJA_TEST_PROBE.registryInfo());
    assert.deepEqual(info.groundSheets, ['hojaGround_grassland']);
    assert.deepEqual(await game.evaluate((c) => HOJA_TEST_PROBE.groundPieces(c), CELLS), makerPieces, 'Maker and game choose identical pieces under water');
    const water = await game.evaluate(() => HOJA_TEST_PROBE.waterInfo());
    assert.equal(water.swim.length, 1, 'swim zone still created by the unchanged water system');
    await game.screenshot({ path: path.join(shots, 'underwater-terrain.png') });
    assert.deepEqual(gameErrors, []);
    await game.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('A-4 restricted pack absent: industrial project is reported, preserved, and refused by the game', async () => {
  const { p, errors, close } = await open('dist-current-test');
  try {
    const project = await p.evaluate(() => structuredClone(project));
    project.title = 'Industrial without pack';
    const m = project.maps[0];
    m.theme = 'industrial'; m.industrialTerrainSet = 'rust';
    m.objects.push({ id: 'decor1', type: 'asset', assetPath: 'industrial:props/toolbox', x: 10, y: 20, w: 1, h: 1, collision: 'pass' });
    await load(p, project);
    await p.locator('#availabilityBanner').waitFor({ state: 'visible' });
    assert.match(await p.locator('#availabilityBanner').innerText(), /설치되지 않았습니다|없습니다/);
    await p.locator('#themeUnavailable').waitFor();
    const roundTrip = await save(p);
    assert.deepEqual(roundTrip, project, 'restricted references are kept byte-for-byte, never silently removed');
    const [popup] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
    await p.waitForFunction(() => /불러오기 실패/.test(document.getElementById('status').textContent), null, { timeout: 40000 });
    assert.match(await p.locator('#status').innerText(), /설치되지 않았습니다/);
    await popup.close();
    // Unknown enemy types are an explicit error, not a silent JUMPY.
    const bad = structuredClone(roundTrip); bad.title = 'Bad enemy'; bad.maps[0].theme = 'grassland';
    bad.maps[0].objects = [{ id: 'e1', type: 'enemy', enemyType: 'GRIZZLY', x: 20, y: 20, w: 2, h: 2 }];
    await load(p, bad);
    assert.match(await p.locator('#availabilityBanner').innerText(), /GRIZZLY/);
    const [g2] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
    await p.waitForFunction(() => /불러오기 실패/.test(document.getElementById('status').textContent), null, { timeout: 40000 });
    assert.match(await p.locator('#status').innerText(), /지원하지 않는 적 종류입니다: GRIZZLY/);
    await g2.close();
    // The existing example project still plays in the same environment.
    await p.locator('#reset').click();
    const { game } = await play(p, () => window.HOJA_TEST_PROBE?.registryInfo?.().themeId === 'grassland');
    await game.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

const restrictedBuilt = fs.existsSync(path.join(repo, 'dist-current-restricted/BUILD.json'));
test('A-4 industrial path (local restricted build): pack -> registry -> Maker -> save/load -> play -> render', { skip: restrictedBuilt ? false : 'BLOCKED: restricted local build not present' }, async () => {
  const { p, errors, close } = await open('dist-current-restricted');
  fs.mkdirSync(restrictedShots, { recursive: true });
  try {
    await p.getByRole('button', { name: '공장', exact: true }).click();
    const decorCount = await p.evaluate(() => REG.industrialDecor.length);
    await p.waitForFunction((n) => document.querySelectorAll('#catalog .asset-card[data-type="asset"]').length === n, decorCount);
    assert.equal(await p.locator('#mt option[value="industrial"]').isDisabled(), false);
    await p.evaluate(() => { const m = map(); m.height = 40; m.width = 96; m.spawn = { x: 6, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 96, h: 10, kind: 'ground' }, { id: 'block', x: 30, y: 24, w: 6, h: 3, kind: 'ground' }, { id: 'ledge', x: 44, y: 22, w: 8, h: 1, kind: 'platform' }]; m.objects = []; refresh(); });
    await p.locator('#mt').selectOption('industrial');
    await p.locator('#mits').selectOption('rust');
    await p.getByRole('button', { name: '공장', exact: true }).click();
    await p.locator('#catalog .asset-card[title*="industrial:props/toolbox"]').click();
    await clickTile(p, 12, 29);
    await p.locator('#catalog .asset-card[title*="industrial:machinery/boiler"]').click();
    await clickTile(p, 20, 29);
    await p.getByRole('button', { name: '적', exact: true }).click();
    await p.locator('#catalog .asset-card[data-type="enemy"]', { hasText: 'ROBOT' }).click();
    await clickTile(p, 40, 27);
    await p.waitForTimeout(300);
    await p.locator('#cv').screenshot({ path: path.join(restrictedShots, 'industrial-maker.png') });
    const ICELLS = [[30, 24], [31, 24], [35, 24], [35, 26], [29, 30], [30, 30], [36, 30], [10, 31]];
    await p.waitForFunction(() => imageCache.has('skinGround_factory_rust')); // E-1: v0.39 sheet (was skinGround_industrial_rust)
    const makerPieces = await p.evaluate((c) => c.map(([x, y]) => editorGroundGrid.pieces(x, y)), ICELLS);
    assert.ok(makerPieces.every(Boolean));
    const saved = await save(p);
    const text = JSON.stringify(saved);
    assert.equal(saved.maps[0].theme, 'industrial');
    assert.equal(saved.maps[0].industrialTerrainSet, 'rust');
    assert.deepEqual(saved.maps[0].objects.filter((o) => o.type === 'asset').map((o) => o.assetPath), ['industrial:props/toolbox', 'industrial:machinery/boiler']);
    assert.ok(!/factory\/PNG|restricted\//.test(text), 'saved project holds logical asset IDs, never pack file paths');
    await p.locator('#reset').click();
    saved.title = 'Phase A industrial';
    await load(p, saved);
    assert.equal(await p.locator('#availabilityBanner').isHidden(), true);
    const { game, gameErrors } = await play(p, () => window.HOJA_TEST_PROBE?.registryInfo?.().skinSolids > 0);
    await game.waitForTimeout(1000);
    const info = await game.evaluate(() => HOJA_TEST_PROBE.registryInfo());
    assert.equal(info.themeId, 'industrial');
    // E-1 (2026-12-05): terrain/background moved from the third-party interim pack
    // to the approved HOJA Factory v0.39 pack: skin pack 'factory', the single
    // tiled brick background became 3 parallax layers (was skinBackground visible,
    // bgLayers 0). Detailed checks: verification/phaseD2/factory-terrain-e1.test.mjs.
    assert.deepEqual(info.skin, { pack: 'factory', set: 'rust' });
    assert.equal(info.skinBackground, null);
    assert.equal(info.bgLayers, 3);
    assert.deepEqual(info.groundSheets, ['hojaSkinGround_factory_rust'], 'ground uses the shared autotile with the skin sheet only');
    assert.equal(info.skinSolids, 1, 'one-way platform strip');
    assert.deepEqual(await game.evaluate((c) => HOJA_TEST_PROBE.groundPieces(c), ICELLS), makerPieces, 'Maker and game choose identical connection pieces');
    assert.equal(info.industrialDecor, 2);
    assert.deepEqual(info.enemies, ['ROBOT']);
    await game.screenshot({ path: path.join(restrictedShots, 'industrial-play.png') });
    assert.deepEqual(gameErrors, []);
    await game.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('A-5 no external requests from Maker or game pages', () => {
  // Phaser is loaded from the jsDelivr CDN by the existing arcade.html (pre-existing, not an asset server).
  const others = external.filter((u) => !u.startsWith('https://cdn.jsdelivr.net/npm/phaser@'));
  assert.deepEqual(others, []);
});
