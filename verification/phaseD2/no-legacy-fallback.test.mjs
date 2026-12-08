// Supervisor decision 2026-12-08: no automatic fallback to older graphics.
//  - A Maker map's Play Test (and the game's own start) is blocked when an
//    essential canonical asset it really uses is missing: the asset ID and the
//    reason are shown; editing and saving still work.
//  - A missing pure decoration is skipped with a warning (dev Play Test only)
//    and stays in the map data.
//  - Release validation fails on ANY missing canonical asset.
//  - Physics / collision / hazard areas / display scale are not touched.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { loadMapAssets, validateProjects } from '../../tools/release/validate-map-assets.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const restrictedBuilt = fs.existsSync(path.join(repo, 'dist-current-restricted/restricted/recovery')) && fs.existsSync(path.join(repo, 'dist-current-restricted/restricted/common'));
const results = {};
after(() => fs.writeFileSync(path.join(repo, 'verification/phaseD2/no-legacy-fallback-results.json'), JSON.stringify(results, null, 2) + '\n'));

const mapOf = (theme, objects = [], extra = {}) => ({ id: 'm', name: 'm', theme, hojaGroundStyle: 'seasonal', width: 64, height: 32, spawn: { x: 6, y: 26 }, terrain: [{ id: 'f', x: 0, y: 27, w: 64, h: 5, kind: 'ground' }], objects, events: [], ...extra });
const project = (...maps) => ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 't', maps });

// ---------------------------------------------------------------- unit (VM)
test('requirements: the canonical graphics a map really uses, by the game lookups', () => {
  const M = loadMapAssets().HOJA_MAP_ASSETS;
  const reqs = M.requirements(mapOf('grassland', [
    { id: 'g', type: 'maker_goal', x: 50, y: 23, w: 4, h: 4 },
    { id: 'p', type: 'pipe', x: 20, y: 25, w: 2, h: 2 },
    { id: 's', type: 'spring', x: 30, y: 26, w: 1, h: 1 },
    { id: 'lift', type: 'sinking', x: 36, y: 20, w: 4, h: 1 },
    { id: 'k', type: 'asset', assetPath: 'Free/Traps/Spikes/Idle.png', x: 34, y: 26, w: 1, h: 1, collision: 'hazard' },
    { id: 'd', type: 'asset', assetPath: 'recovery:t04-cave/rock-pile', x: 40, y: 26, w: 1, h: 1 },
    { id: 'dp', type: 'asset', assetPath: 'recovery:t04-cave/crystal-cluster', x: 44, y: 26, w: 1, h: 1, collision: 'pass' },
    { id: 'dc', type: 'asset', assetPath: 'recovery:t04-cave/crystal-small', x: 42, y: 26, w: 1, h: 1, collision: 'solid' },
  ]));
  const by = Object.fromEntries(reqs.map((r) => [r.id, r]));
  results.requirements = reqs.map((r) => ({ id: r.id, role: r.role, essential: r.essential }));
  assert.equal(by['recovery:t01/terrain/forest']?.role, 'terrain');
  assert.equal(by['common:c07/house/forest']?.role, 'goal');
  for (const id of ['common:c05/pipe-head/forest', 'common:c05/pipe-body/forest', 'common:c05/spring-idle/forest', 'common:c05/spring-jump/forest']) assert.equal(by[id]?.role, 'gimmick', id);
  assert.equal(by['common:c06/spike-up/forest']?.role, 'hazard');
  assert.equal(by['common:c03/platform/grassland']?.role, 'platform', 'C03 moving-platform art is required (was an automatic fallback)');
  for (const id of Object.keys(by)) if (!['recovery:t04-cave/rock-pile', 'recovery:t04-cave/crystal-cluster'].includes(id)) assert.equal(by[id].essential, true, id + ' is essential');
  assert.equal(by['recovery:t04-cave/rock-pile'].essential, false, 'pure decoration may be skipped');
  assert.equal(by['recovery:t04-cave/crystal-cluster'].essential, false, "collision 'pass' is pure art");
  assert.equal(by['recovery:t04-cave/crystal-small'].essential, true, 'decoration with collision is essential (skipping it would change play)');
  // Off-grid ground keeps its legacy style by data: no T01 requirement.
  const off = M.requirements({ ...mapOf('grassland'), terrain: [{ id: 'f', x: 0, y: 27.5, w: 64, h: 4.5, kind: 'ground' }] });
  assert.equal(off.length, 0);
  // A theme whose pack is not installed still names its canonical files.
  const fac = M.check(project({ ...mapOf('industrial'), industrialTerrainSet: 'rust' }), { mode: 'dev', isServed: () => false });
  assert.ok(fac.blocked.some((b) => b.id === 'factory:variant/industrial_ground_rust' && b.role === 'terrain'), 'factory ground named');
  const unknown = M.check(project(mapOf('nowhere')), { mode: 'dev' });
  assert.equal(unknown.ok, false); assert.equal(unknown.blocked[0].id, 'theme:nowhere');
  // Every theme with ground names its T01 terrain.
  for (const [theme, id] of Object.entries(M.T01)) assert.ok(M.requirements(mapOf(theme)).some((r) => r.id === id), theme);
});

test('check: dev blocks a missing essential asset with ID and reason, warns for a decoration; release fails on any miss', () => {
  const M = loadMapAssets().HOJA_MAP_ASSETS;
  const p = project(mapOf('grassland', [{ id: 'g', type: 'maker_goal', x: 50, y: 23, w: 4, h: 4 }, { id: 'd', type: 'asset', assetPath: 'recovery:t04-cave/rock-pile', x: 40, y: 26, w: 1, h: 1 }]));
  const none = M.check(p, { mode: 'dev', isServed: () => false });
  assert.equal(none.ok, false);
  assert.deepEqual([...none.blocked.map((b) => b.id)].sort(), ['common:c07/house/forest', 'recovery:t01/terrain/forest']);
  assert.deepEqual([...none.warnings.map((b) => b.id)], ['recovery:t04-cave/rock-pile']);
  assert.match(M.message(none), /^실행 차단: 정본 에셋 누락 — /);
  assert.match(M.message(none), /recovery:t01\/terrain\/forest \[지형: /);
  assert.match(M.message(none), /common:c07\/house\/forest \[도착 지점: /);
  const decorOnly = M.check(p, { mode: 'dev', isServed: (id) => id !== 'recovery:t04-cave/rock-pile' });
  assert.equal(decorOnly.ok, true, 'a missing decoration does not block a dev Play Test');
  assert.match(M.message(decorOnly), /^경고: 장식 정본 누락으로 Play Test에서 생략 — recovery:t04-cave\/rock-pile \[장식: /);
  const release = M.check(p, { mode: 'release', isServed: (id) => id !== 'recovery:t04-cave/rock-pile' });
  assert.equal(release.ok, false, 'release validation fails on a missing decoration too');
  assert.match(M.message(release), /^출시 검증 실패: 정본 에셋 누락 — recovery:t04-cave\/rock-pile/);
  const all = M.check(p, { mode: 'release', isServed: () => true });
  assert.equal(all.ok, true);
  results.check = { dev: M.message(none), decorOnly: M.message(decorOnly), release: M.message(release) };
});

test('release validation tool: fails on unapproved canon (T01, C07 are restricted_local), passes a map without canon', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-release-'));
  try {
    const bad = path.join(tmp, 'bad.json'), ok = path.join(tmp, 'ok.json');
    fs.writeFileSync(bad, JSON.stringify(project(mapOf('grassland', [{ id: 'g', type: 'maker_goal', x: 50, y: 23, w: 4, h: 4 }]))));
    fs.writeFileSync(ok, JSON.stringify(project({ ...mapOf('grassland'), terrain: [] })));
    const r = validateProjects([{ file: 'bad', project: JSON.parse(fs.readFileSync(bad, 'utf8')) }])[0];
    assert.equal(r.ok, false);
    assert.match(r.message, /출시 검증 실패: 정본 에셋 누락 — .*recovery:t01\/terrain\/forest \[지형: 정식 배포 승인\(public_approved\)되지 않은 정본입니다\]/);
    let code = 0;
    try { execFileSync(process.execPath, [path.join(repo, 'tools/release/validate-map-assets.mjs'), bad], { stdio: 'pipe' }); } catch (e) { code = e.status; }
    assert.equal(code, 1, 'CLI exits 1 on a missing canonical asset');
    execFileSync(process.execPath, [path.join(repo, 'tools/release/validate-map-assets.mjs'), ok], { stdio: 'pipe' });
    results.releaseTool = { bad: r.message };
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('static: the old automatic fallback branches are gone from game and Maker (source and every build)', () => {
  const gone = [
    ["'assets/ground/'+season", 'Maker T01 sheet fell back to the old season ground'],
    ["return imageCache.get('makerHouse')", 'Maker goal house fell back to the old house'],
    ["return imageCache.get('Free/Traps/Trampoline/Idle.png')", 'Maker spring fell back to the old trampoline'],
    ['복구 지형 팩 미설치: 기존 지형 사용', 'game T01 fell back to the old terrain'],
    ["window.HOJA_ASSETS?.url(hojaMakerRecoveryTerrainId(m.theme))))&&", 'game ground style depended on T01 being served'],
  ],
  goneJs = [
    ['js/moving-platforms.js', "const url=entry&&assets?.url(entry.id),canonicalKey=entry&&'hojaC03Platform:'+entry.id;\n    function useCanonical", 'C03 platform silently kept the older art when the file was not served'],
  ];
  const files = [['web/current/arcade.html', 'tools/maker_compat/maker.html']];
  for (const b of ['dist-current', 'dist-current-test', 'dist-current-restricted']) if (fs.existsSync(path.join(repo, b, 'arcade.html'))) files.push([b + '/arcade.html', b + '/maker-compat.html']);
  for (const pair of files) for (const f of pair) {
    if (f.startsWith('dist-current/') && f.endsWith('maker-compat.html')) continue; // the release build has no Maker
    const s = fs.readFileSync(path.join(repo, f), 'utf8');
    for (const [needle, why] of gone) assert.equal(s.includes(needle), false, `${f}: ${why}`);
  }
  for (const [file, needle, why] of goneJs) for (const root of ['web/current', 'dist-current-test']) {
    const s = fs.readFileSync(path.join(repo, root, file), 'utf8');
    assert.equal(s.includes(needle), false, `${root}/${file}: ${why}`);
    assert.ok(s.includes('실행 차단: 정본 에셋 누락'), `${root}/${file}: refuses to start instead`);
  }
  // Every build ships the check and loads it before the game / Maker code.
  for (const b of ['dist-current', 'dist-current-test']) {
    assert.ok(fs.existsSync(path.join(repo, b, 'js/registry/hoja-map-assets.js')), b);
    for (const page of b === 'dist-current' ? ['arcade.html'] : ['arcade.html', 'maker-compat.html']) assert.ok(fs.readFileSync(path.join(repo, b, page), 'utf8').includes('js/registry/hoja-map-assets.js'), b + '/' + page);
  }
});

// ---------------------------------------------------------------- browser
const browserP = chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const servers = [];
after(async () => { await (await browserP).close(); for (const s of servers) { s.closeAllConnections(); s.close(); } });
async function serve(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}
async function maker(dir, setup) {
  const base = await serve(dir), ctx = await (await browserP).newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  const page = await ctx.newPage(); page.errors = []; page.warnings = [];
  page.on('pageerror', (e) => page.errors.push(e.message)); page.on('dialog', (d) => d.accept());
  page.on('console', (m) => { if (m.type() === 'warning') page.warnings.push(m.text()); });
  if (setup) await setup(ctx, base);
  await page.goto(base + '/maker-compat.html'); await page.locator('#newProject').click();
  await page.waitForFunction(() => typeof map === 'function' && !!window.HOJA_MAP_ASSETS);
  return { ctx, page, base };
}
const setMap = (page, theme, objects) => page.evaluate(({ theme, objects }) => { const m = map(); m.theme = theme; m.width = 64; m.height = 32; m.spawn = { x: 6, y: 26 }; m.terrain = [{ id: 'f', x: 0, y: 27, w: 64, h: 5, kind: 'ground' }]; m.objects = objects; refresh(); }, { theme, objects });
const GOAL = { id: 'goal', type: 'maker_goal', x: 50, y: 23, w: 4, h: 4 };
async function clickPlay(ctx, page) {
  // Clear the status so a repeated, identical answer is still seen as new.
  await page.evaluate(() => { document.getElementById('status').textContent = ''; });
  const before = '';
  const popup = ctx.waitForEvent('page', { timeout: 8000 }).catch(() => null);
  await page.locator('#play').click();
  // Wait for the final answer, not the intermediate "전달 중" status.
  await page.waitForFunction((b) => { const t = document.getElementById('status').textContent; return t !== b && !/전달 중/.test(t); }, before, { timeout: 30000 });
  return { status: await page.locator('#status').innerText(), popup };
}

test('public test build: Play Test blocked before the game opens (T01 + C07 IDs and reason); editing and saving still work; missing art is marked', async () => {
  const { ctx, page } = await maker('dist-current-test');
  await setMap(page, 'grassland', [GOAL, { id: 's1', type: 'spring', x: 30, y: 26, w: 1, h: 1 }]);
  const before = await page.evaluate(() => structuredClone(map()));
  let opened = false; ctx.on('page', () => { opened = true; });
  await page.locator('#play').click();
  await page.waitForFunction(() => /실행 차단/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  await page.waitForTimeout(1500);
  const status = await page.locator('#status').innerText();
  assert.equal(opened, false, 'no game window is opened');
  assert.match(status, /^실행 차단: 정본 에셋 누락 — /);
  assert.match(status, /recovery:t01\/terrain\/forest \[지형: 이 빌드에 정본 에셋이 없습니다\]/);
  assert.match(status, /common:c07\/house\/forest \[도착 지점: 이 빌드에 정본 에셋이 없습니다\]/);
  assert.match(status, /common:c05\/spring-idle\/forest \[기믹: /);
  assert.deepEqual(await page.evaluate(() => structuredClone(map())), before, 'the map data is untouched');
  // Missing canon is shown as a marker, never as an older graphic.
  const art = await page.evaluate(() => ({ house: !!makerGoalHouseImage().__hojaMissingArt, spring: !!makerSpringImage().__hojaMissingArt, oldHouse: makerGoalHouseImage() === imageCache.get('makerHouse'), oldSpring: makerSpringImage() === imageCache.get('Free/Traps/Trampoline/Idle.png') }));
  assert.deepEqual(art, { house: true, spring: true, oldHouse: false, oldSpring: false });
  // Editing still works.
  await page.evaluate(() => { addAction(); map().objects.push({ id: 'edit1', type: 'coin', x: 12, y: 25, w: 1, h: 1 }); refresh(); });
  assert.ok(await page.evaluate(() => map().objects.some((o) => o.id === 'edit1')));
  // Saving still works: the downloaded JSON is the edited project.
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
  const saved = JSON.parse(await readFile(await dl.path(), 'utf8'));
  const m = saved.maps.find((x) => x.id === before.id);
  assert.ok(m.objects.some((o) => o.id === 'edit1') && m.objects.some((o) => o.id === 'goal'), 'saved project holds the edit and the goal');
  results.publicBlocked = { status, art };
  assert.deepEqual(page.errors, []);
  await ctx.close();
});

test('public test build: the game refuses the map by itself too (no old-terrain start when the Maker check is bypassed)', async () => {
  const { ctx, page } = await maker('dist-current-test');
  await setMap(page, 'winter', []);
  // Bypass ONLY the Maker pre-check (the game window loads its own copy).
  await page.evaluate(() => { const real = window.HOJA_MAP_ASSETS; window.HOJA_MAP_ASSETS = { ...real, check: () => ({ ok: true, mode: 'dev', blocked: [], warnings: [] }), requirements: () => [] }; });
  const { status, popup } = await clickPlay(ctx, page);
  const game = await popup;
  assert.ok(game, 'game window opened');
  assert.match(status, /불러오기 실패/);
  assert.match(status, /실행 차단: 정본 에셋 누락 — recovery:t01\/terrain\/winter \[지형: 이 빌드에 정본 에셋이 없습니다\]/);
  results.gameRefuses = { status };
  await ctx.close();
});

test('restricted build: the same maps play with canon (T01, C07, C05) and no warning', { skip: !restrictedBuilt && 'restricted packs not installed' }, async () => {
  const { ctx, page } = await maker('dist-current-restricted');
  for (const theme of ['grassland', 'winter', 'cave']) {
    await setMap(page, theme, [GOAL, { id: 's1', type: 'spring', x: 30, y: 26, w: 1, h: 1 }]);
    const { status, popup } = await clickPlay(ctx, page);
    assert.match(status, /현재 게임이 1개 맵을 불러왔습니다/, theme);
    const game = await popup; assert.ok(game, theme);
    await game.waitForFunction(() => { try { return window.HOJA_V061_STATUS?.().makerMode && HOJA_TEST_PROBE.stageReady() && /^common:c07\/house\//.test(String(window.HOJA_TEST_PROBE?.decorInfo?.().houses[0]?.asset)); } catch { return false; } }, null, { timeout: 30000 }); // the house is hidden until its canonical texture is applied (async); stageReady: not the boot stage's house
    const h = await game.evaluate(() => window.HOJA_TEST_PROBE.decorInfo().houses[0]);
    assert.equal(h.asset, { grassland: 'common:c07/house/forest', winter: 'common:c07/house/winter', cave: 'common:c07/house/cave' }[theme], theme + ': canonical house of the theme');
    await game.close();
  }
  assert.deepEqual(page.errors, []);
  assert.deepEqual(page.warnings.filter((w) => /정본/.test(w)), []);
  await ctx.close();
});

test('restricted build: a canonical file that fails to load (404) blocks the Play Test', { skip: !restrictedBuilt && 'restricted packs not installed' }, async () => {
  let houseUrl;
  const { ctx, page } = await maker('dist-current-restricted', async (c) => { await c.route(/\/restricted\/common\/.*c07.*house/i, (route) => route.fulfill({ status: 404, body: '' })); });
  await setMap(page, 'grassland', [GOAL]);
  houseUrl = await page.evaluate(() => window.HOJA_MAP_ASSETS.served('common:c07/house/forest'));
  assert.ok(houseUrl, 'the house is served by this build');
  const { status } = await clickPlay(ctx, page);
  assert.match(status, /^실행 차단: 정본 에셋 누락 — common:c07\/house\/forest \[도착 지점: 정본 파일을 불러오지 못했습니다\]/);
  results.essential404 = { status };
  await ctx.close();
});

test('restricted build: a decoration that fails to load is skipped with a warning, stays in the map data, and the run starts', { skip: !restrictedBuilt && 'restricted packs not installed' }, async () => {
  const DECOR = 'recovery:t04-cave/rock-pile';
  const { ctx, page } = await maker('dist-current-restricted', async (c) => { await c.route(/rock-pile/i, (route) => route.fulfill({ status: 404, body: '' })); });
  const obj = { id: 'deco1', type: 'asset', assetPath: DECOR, x: 20, y: 26, w: 1, h: 1 };
  await setMap(page, 'cave', [GOAL, obj]);
  assert.ok(await page.evaluate((id) => !!window.HOJA_MAP_ASSETS.served(id), DECOR), 'decoration is served by this build');
  const { status, popup } = await clickPlay(ctx, page);
  assert.match(status, /현재 게임이 1개 맵을 불러왔습니다/);
  const game = await popup; assert.ok(game);
  const gameErrors = []; game.on('pageerror', (e) => gameErrors.push(e.message));
  await game.waitForFunction(() => { try { return !!window.HOJA_V061_STATUS?.().makerMode; } catch { return false; } }, null, { timeout: 30000 });
  assert.ok(page.warnings.some((w) => w.includes('경고: 장식 정본 누락으로 Play Test에서 생략 — ' + DECOR + ' [장식: 정본 파일을 불러오지 못했습니다]')), 'Maker warns with the ID and reason');
  assert.deepEqual(await page.evaluate((id) => map().objects.find((o) => o.id === id), obj.id), obj, 'decoration stays in the map data');
  assert.deepEqual(gameErrors, []);
  results.decor404 = { status, warning: page.warnings.find((w) => w.includes(DECOR)) };
  await game.close(); await ctx.close();
});

// 2026-12-08: regression for the intermittent "고정 가시 정본 누락" block seen in
// quality-invariance-d2. A Maker load that arrived while the boot scene was still
// preloading started the Maker stage on the boot preload (no C06 spike texture).
// The window is made certain: a boot-only file (hoja-layers.png) is held for
// 3 s, and the Maker's BUILD.json fetch (just before it posts the map) is held
// until that boot-preload request has been seen.
test('restricted build: a Maker load that arrives during the boot preload still gets the canonical spikes and pipe', { skip: !restrictedBuilt && 'restricted packs not installed' }, async () => {
  let preloadSeen; const preloadStarted = new Promise((r) => { preloadSeen = r; });
  const { ctx, page } = await maker('dist-current-restricted', async (c) => {
    await c.route(/\/assets\/hoja\/hoja-layers\.png/, async (route) => { preloadSeen(); await new Promise((r) => setTimeout(r, 3000)); await route.continue(); });
  });
  await ctx.route(/\/BUILD\.json/, async (route) => { if (route.request().frame().page() === page) await Promise.race([preloadStarted, new Promise((r) => setTimeout(r, 15000))]); await route.continue(); });
  const spike = { id: 'k1', type: 'asset', assetPath: 'Free/Traps/Spikes/Idle.png', x: 30, y: 26, w: 1, h: 1, collision: 'hazard' };
  await setMap(page, 'winter', [GOAL, spike, { id: 'p1', type: 'pipe', x: 20, y: 23, w: 2, h: 4 }]);
  const { status, popup } = await clickPlay(ctx, page);
  assert.match(status, /현재 게임이 1개 맵을 불러왔습니다/);
  const game = await popup; assert.ok(game);
  const gameErrors = []; game.on('pageerror', (e) => gameErrors.push(e.message));
  await game.waitForFunction(() => { try { return document.getElementById('gameViewport')?.dataset.boot === 'error' || (window.HOJA_V061_STATUS?.().makerMode && HOJA_TEST_PROBE.sceneRef().children.list.some((o) => o.__hojaAssetPath === 'Free/Traps/Spikes/Idle.png')); } catch { return false; } }, null, { timeout: 30000 });
  assert.deepEqual(gameErrors, [], 'the game started without an error');
  const got = await game.evaluate(() => ({
    spikes: HOJA_TEST_PROBE.sceneRef().children.list.filter((o) => o.__hojaAssetPath === 'Free/Traps/Spikes/Idle.png').map((o) => [o.texture.key, o.__hojaThemeAsset]),
    loading: document.getElementById('hojaMakerLoading')?.textContent || '',
  }));
  assert.deepEqual(got.spikes, [['hojaSpike:common:c06/spike-up/winter', 'common:c06/spike-up/winter']]);
  assert.doesNotMatch(got.loading, /실행 차단/);
  assert.deepEqual(gameErrors, []);
  results.bootPreloadRace = got;
  await game.close(); await ctx.close();
});

// 2026-12-08: a scene restart shut the loader down while the boot scene's house
// file was in flight; that request never settled and a later request for the same
// house waited forever (house hidden). The house files are delayed so the boot
// request is surely in flight when the Maker stage restarts the scene.
test('restricted build: a house request cut off by the scene restart is discarded; the same house still appears in the Maker stage', { skip: !restrictedBuilt && 'restricted packs not installed' }, async () => {
  const { ctx, page } = await maker('dist-current-restricted', async (c) => {
    await c.route(/\/restricted\/common\/.*c07.*house/i, async (route) => { await new Promise((r) => setTimeout(r, 2500)); await route.continue(); });
  });
  await setMap(page, 'grassland', [GOAL]);
  const { status, popup } = await clickPlay(ctx, page);
  assert.match(status, /현재 게임이 1개 맵을 불러왔습니다/);
  const game = await popup; assert.ok(game);
  await game.waitForFunction(() => { try { return HOJA_TEST_PROBE.stageReady() && window.HOJA_V061_STATUS().makerMode; } catch { return false; } }, null, { timeout: 30000 });
  await game.waitForFunction(() => { try { const h = HOJA_TEST_PROBE.decorInfo().houses[0]; return h && h.asset === 'common:c07/house/forest'; } catch { return false; } }, null, { timeout: 20000 });
  const d = await game.evaluate(() => HOJA_TEST_PROBE.decorInfo());
  const live = d.requests.find((r) => r.seq === d.houses[0].request);
  assert.equal(live.outcome, 'applied');
  assert.ok(d.requests.length >= 2, 'the boot scene asked for a house too: ' + JSON.stringify(d.requests));
  assert.deepEqual(d.requests.filter((r) => r.outcome === 'pending'), [], 'no request is left pending');
  results.houseRestart = d.requests;
  await game.close(); await ctx.close();
});
