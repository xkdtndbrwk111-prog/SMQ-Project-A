// Track E-1: factory terrain and background use the approved HOJA Factory v0.39
// graphics (asset registry pack 'factory') instead of the third-party interim tiles.
// Rendering change only: collision must equal the pre-E-1 behaviour, with the
// approved Maker bottom rule (anchor + 3 tiles, 2026-12-08) as the only change.
//
// Prerequisites (local only; the restricted build is git-ignored):
//   node tools/restricted/industrial.mjs install <HOJA-GAME-ASSETS>
//   node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>
//   HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs
//   node --test verification/phaseD2/factory-terrain-e1.test.mjs
//
// Baseline capture (done once, recorded in factory-e1-collision-baseline.json):
//   E1_DIST=<absolute path of a pre-E-1 restricted build> E1_WRITE_BASELINE=1 node --test ...
// Screenshots show restricted art and go to the git-ignored .local-evidence/ only.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const dist = path.resolve(repo, process.env.E1_DIST || 'dist-current-restricted');
const writeBaseline = process.env.E1_WRITE_BASELINE === '1';
const baselineFile = path.join(repo, 'verification/phaseD2/factory-e1-collision-baseline.json');
// 2026-12-08 (supervisor directive): the approved Maker bottom rule (lowest map
// boundary = floor anchor + 3 tiles) applies to factory maps too. The pre-E-1
// baseline above is kept unchanged; this second baseline records the collision
// with the rule applied. Capture: E1_WRITE_BASELINE_3TILE=1 node --test <this file>
const baseline3File = path.join(repo, 'verification/phaseD2/factory-e1-collision-baseline-3tile.json');
const writeBaseline3 = process.env.E1_WRITE_BASELINE_3TILE === '1';
const resultsFile = path.join(repo, 'verification/phaseD2/factory-terrain-e1-results.json');
const evidence = path.join(repo, '.local-evidence/e1-factory');
const SETS = ['steel', 'hazard', 'rust', 'girder'];

// Map used by every case: ground floor, a raised block (inner/outer corners,
// walls), a 1-high strip, a 1x1 block, and two one-way platforms.
function makeMap(m, theme, set) {
  m.height = 40; m.width = 96; m.spawn = { x: 6, y: 30 };
  m.terrain = [
    { id: 'floor', x: 0, y: 30, w: 96, h: 10, kind: 'ground' },
    { id: 'block', x: 30, y: 24, w: 6, h: 6, kind: 'ground' },
    { id: 'strip', x: 56, y: 20, w: 5, h: 1, kind: 'ground' },
    { id: 'dot', x: 66, y: 18, w: 1, h: 1, kind: 'ground' },
    { id: 'ledge', x: 44, y: 22, w: 8, h: 1, kind: 'platform' },
    { id: 'ledge1', x: 72, y: 24, w: 1, h: 1, kind: 'platform' }
  ];
  m.objects = [];
  m.theme = theme;
  if (set) m.industrialTerrainSet = set; else delete m.industrialTerrainSet;
}

// Floor anchor exactly as the game defines it (hojaMakerToStage): the highest
// solid/one-way terrain top under the spawn column, at or below the spawn.
function floorAnchor(m) {
  const tops = m.terrain.filter((t) => m.spawn.x >= t.x && m.spawn.x < t.x + t.w && t.y >= m.spawn.y && t.y < m.height).map((t) => t.y);
  return Math.min(...tops);
}
// The bottom rule applied to a collision snapshot: the world ends 3 tiles below
// the anchor; bodies are cut at that line (bodies wholly below it disappear).
// Everything else (x, y, width, kind, order, one-way strips) must be unchanged.
function applyBottomRule(c, anchorTile) {
  const bottom = Math.min(c.world[1], (anchorTile + 3) * 16);
  const clip = (rs) => rs.filter((r) => r[1] < bottom).map((r) => [r[0], r[1], r[2], Math.min(r[1] + r[3], bottom) - r[1], r[4]]);
  return { solid: clip(c.solid), oneWay: clip(c.oneWay), world: [c.world[0], bottom] };
}

async function open(root) {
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
  const requested = [];
  context.on('request', (r) => requested.push(r.url()));
  const p = await context.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('dialog', (d) => d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  await p.locator('#newProject').click();
  const close = async () => { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { p, errors, requested, close };
}
async function load(p, project) {
  await p.locator('#file').setInputFiles({ name: 'project.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(project)) });
  await p.waitForFunction((t) => project.title === t, project.title);
}
async function play(p) {
  const [game] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  const gameErrors = [];
  game.on('pageerror', (e) => gameErrors.push(e.message));
  await game.waitForFunction(() => window.HOJA_TEST_PROBE?.registryInfo?.().themeId && window.HOJA_TEST_PROBE.sceneRef?.()?.solidGroup, null, { timeout: 40000 });
  await game.waitForTimeout(800);
  return { game, gameErrors };
}
// Collision geometry the player actually meets: static bodies of both groups.
const collisionOf = (game) => game.evaluate(() => {
  const s = HOJA_TEST_PROBE.sceneRef(), rect = (o) => [o.body.x, o.body.y, o.body.width, o.body.height, o.__terrainKind];
  const sort = (a) => a.sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2] || x[3] - y[3]);
  return { solid: sort(s.solidGroup.getChildren().map(rect)), oneWay: sort(s.oneWayGroup.getChildren().map(rect)), world: [s.physics.world.bounds.width, s.physics.world.bounds.height] };
});
// Which image file backs every terrain/background object the scene draws.
const renderInfo = (game) => game.evaluate(() => {
  const s = HOJA_TEST_PROBE.sceneRef(), kids = s.children.list, STAGE = HOJA_TEST_PROBE.stageRef(), HOJA_MAKER_IMAGES = HOJA_TEST_PROBE.makerImagesRef();
  const src = (key) => { try { const im = s.textures.get(key).getSourceImage(); return im?.currentSrc || im?.src || (im instanceof HTMLCanvasElement ? 'canvas' : null); } catch { return null; } };
  const skin = STAGE.makerSkin, files = skin ? window.HOJA_REGISTRY.skinFiles(skin, skin.terrainSet) : null;
  const imgSrc = (id) => HOJA_MAKER_IMAGES.get(id)?.src || null;
  return {
    skin: skin ? { pack: skin.pack, set: skin.terrainSet } : null,
    bgLayers: (s.bgLayers || []).map((l) => ({ key: l.key, src: src(l.key), xFactor: l.xFactor, yFactor: l.yFactor, visible: l.sprite.visible, depth: l.sprite.depth })),
    groundSheets: [...new Set(kids.filter((o) => o.__hojaGroundSheet).map((o) => o.__hojaGroundSheet))],
    groundSheetSource: files?.groundSheet ? imgSrc(files.groundSheet) : null,
    platformSources: files ? Object.fromEntries(Object.entries(files.platform).map(([k, id]) => [k, imgSrc(id)])) : null,
    skinSolids: kids.filter((o) => o.__hojaSkinSolid).map((o) => o.__hojaSkinSolid),
    loadedImages: [...HOJA_MAKER_IMAGES.values()].map((im) => im.src).filter(Boolean),
    oldSingleBg: !!s.hojaSkinBg
  };
});

async function runCase(theme, set, title) {
  const { p, errors, requested, close } = await open(dist);
  try {
    const project = await p.evaluate(() => structuredClone(project));
    project.title = title;
    makeMap(project.maps[0], theme, set);
    await load(p, project);
    assert.equal(await p.locator('#availabilityBanner').isHidden(), true, 'all assets available in the restricted build');
    let makerPieces = null;
    if (theme === 'industrial') {
      await p.waitForFunction((k) => imageCache.has(k), writeBaseline ? 'skinGround_industrial_' + set : 'skinGround_factory_' + set, { timeout: 20000 });
      makerPieces = await p.evaluate(() => [[30, 24], [31, 24], [35, 24], [35, 29], [29, 30], [30, 30], [36, 30], [10, 31], [56, 20], [58, 20], [60, 20], [66, 18]].map(([x, y]) => editorGroundGrid.pieces(x, y)));
      if (!writeBaseline) {
        fs.mkdirSync(evidence, { recursive: true });
        await p.locator('#cv').screenshot({ path: path.join(evidence, `maker-${set}.png`) });
      }
    }
    const { game, gameErrors } = await play(p);
    const collision = await collisionOf(game);
    const render = await renderInfo(game);
    const pieces = await game.evaluate(() => HOJA_TEST_PROBE.groundPieces([[30, 24], [31, 24], [35, 24], [35, 29], [29, 30], [30, 30], [36, 30], [10, 31], [56, 20], [58, 20], [60, 20], [66, 18]]));
    let missingArt = null;
    if (theme === 'industrial' && !writeBaseline) {
      await game.screenshot({ path: path.join(evidence, `play-${set}.png`) });
      // Graphics rule (2026-12-07): no automatic fallback to older art. With an
      // approved background layer missing, rebuilding the background must fail.
      missingArt = await game.evaluate(() => {
        const imgs = HOJA_TEST_PROBE.makerImagesRef(), id = 'factory:scene/parallax_far', im = imgs.get(id);
        imgs.delete(id);
        try { HOJA_TEST_PROBE.rebuildBackground(); return { threw: false, bgLayers: (HOJA_TEST_PROBE.sceneRef().bgLayers || []).map((l) => l.key) }; }
        catch (e) { return { threw: true, message: e.message }; }
        finally { imgs.set(id, im); }
      });
    }
    await game.close();
    return { collision, render, pieces, makerPieces, missingArt, gameErrors, errors: [...errors], requested: [...requested] };
  } finally { await close(); }
}

const built = fs.existsSync(path.join(dist, 'BUILD.json')) && JSON.parse(fs.readFileSync(path.join(dist, 'BUILD.json'), 'utf8')).restrictedLocal === true;
const skip = built ? false : 'BLOCKED: restricted local build not present (local development only)';

if (writeBaseline) {
  test('E-1 baseline capture (pre-E-1 build)', { skip }, async () => {
    const out = { capturedFrom: 'pre-E-1 restricted build (third-party interim skin)', collision: {} };
    for (const set of SETS) {
      const r = await runCase('industrial', set, 'E1 baseline ' + set);
      assert.deepEqual([...r.errors, ...r.gameErrors], []);
      out.collision[set] = r.collision;
      out.pieces = r.pieces;
    }
    fs.writeFileSync(baselineFile, JSON.stringify(out, null, 1) + '\n');
  });
} else {
  test('E-1 factory map renders v0.39 terrain + parallax background, collision unchanged', { skip }, async () => {
    const baseline = JSON.parse(fs.readFileSync(baselineFile, 'utf8'));
    const baseline3 = writeBaseline3 ? null : JSON.parse(fs.readFileSync(baseline3File, 'utf8')), captured3 = {};
    const summary = { schema: 'hoja-e1-factory-v1', build: JSON.parse(fs.readFileSync(path.join(dist, 'BUILD.json'), 'utf8')).gameVersion, sets: {} };
    const shipped = fs.readdirSync(path.join(dist, 'restricted/industrial/factory/PNG/native')).sort();
    assert.ok(!shipped.some((d) => ['terrain', 'platforms', 'background'].includes(d)), 'restricted build no longer carries third-party terrain/platform/background files: ' + shipped);
    const grass = await runCase('grassland', null, 'E1 grassland reference');
    assert.deepEqual([...grass.errors, ...grass.gameErrors], []);
    for (const set of SETS) {
      const r = await runCase('industrial', set, 'E1 factory ' + set);
      const R = r.render;
      assert.deepEqual([...r.errors, ...r.gameErrors], [], set + ': no page errors');
      assert.deepEqual(R.skin, { pack: 'factory', set });
      // Terrain: one v0.39 272x112 sheet through the shared autotile (GROUND_ATLAS).
      assert.deepEqual(R.groundSheets, ['hojaSkinGround_factory_' + set]);
      assert.match(R.groundSheetSource, new RegExp(`/restricted/factory/variants/industrial_ground_${set}\\.png$`));
      assert.match(R.platformSources.left, new RegExp(`/restricted/factory/variants/industrial_platform_${set}_left\\.png$`));
      assert.match(R.platformSources.mid, new RegExp(`/restricted/factory/scene/industrial_platform_${set}_middle\\.png$`));
      assert.match(R.platformSources.right, new RegExp(`/restricted/factory/variants/industrial_platform_${set}_right\\.png$`));
      assert.equal(R.skinSolids.length, 2, 'two one-way platform strips drawn with the skin');
      // Background: the three v0.39 'mixed' parallax layers with the marked test ratios.
      assert.equal(R.oldSingleBg, false, 'third-party single brick background is gone');
      assert.deepEqual(R.bgLayers.map((l) => l.src.replace(/^.*\/restricted\//, '')), ['factory/scene/parallax_far.png', 'factory/scene/parallax_machines.png', 'factory/scene/parallax_supports.png']);
      assert.deepEqual(R.bgLayers.map((l) => l.xFactor), [0.15, 0.35, 0.62]);
      assert.deepEqual(R.bgLayers.map((l) => l.yFactor), [0, 0, 0]);
      assert.ok(R.bgLayers.every((l) => l.visible));
      // No third-party terrain/platform/background file is used or even requested
      // (the Maker's third-party decor stamps are a separate, later retirement step).
      const thirdParty = [...R.loadedImages, ...r.requested].filter((u) => /\/restricted\/industrial\/.*\/(terrain|platforms|background)\//.test(u));
      assert.deepEqual(thirdParty, [], set + ': third-party interim tiles not loaded');
      // Rendering change only: identical collision to the pre-E-1 build and to the
      // same map under the grassland engine theme; identical connection pieces.
      // Collision: the pre-E-1 baseline with only the approved bottom rule applied
      // (derived, so every other body must be unchanged), and the recorded
      // 3-tile baseline. Both baselines are read, never rewritten here.
      const m = {}; makeMap(m, 'industrial', set);
      const expected = applyBottomRule(baseline.collision[set], floorAnchor(m));
      if (writeBaseline3) captured3[set] = r.collision;
      else assert.deepEqual(baseline3.collision[set], expected, set + ': recorded 3-tile baseline = pre-E-1 baseline + bottom rule only');
      assert.deepEqual(r.collision, expected, set + ': collision equals pre-E-1 behaviour with the bottom rule applied');
      assert.deepEqual(r.collision, grass.collision, set + ': collision equals the engine theme (grassland)');
      assert.deepEqual(r.pieces, baseline.pieces, set + ': game ground connection pieces unchanged');
      assert.deepEqual(r.makerPieces, r.pieces, set + ': Maker and game pick identical connection pieces');
      assert.equal(r.missingArt?.threw, true, set + ': missing approved background is an error, not a fallback: ' + JSON.stringify(r.missingArt));
      assert.match(r.missingArt.message, /스킨 배경 누락: factory:scene\/parallax_far/);
      summary.sets[set] = { groundSheet: R.groundSheets[0], bgLayers: R.bgLayers.map((l) => ({ file: l.src.replace(/^.*\/restricted\//, ''), xFactor: l.xFactor })), solids: r.collision.solid.length, oneWay: r.collision.oneWay.length, collisionEqualsBaseline: true, pageErrors: 0 };
    }
    if (writeBaseline3) fs.writeFileSync(baseline3File, JSON.stringify({ capturedFrom: 'integration restricted build (hoja2/integration-phase1), factory v0.39 skin', rule: 'Maker bottom rule: world height = (floor anchor + 3) x 16 px; bodies cut at that line', derivedFrom: 'factory-e1-collision-baseline.json (kept unchanged)', build: summary.build, collision: captured3 }, null, 1) + '\n');
    else fs.writeFileSync(resultsFile, JSON.stringify(summary, null, 1) + '\n');
  });
}
