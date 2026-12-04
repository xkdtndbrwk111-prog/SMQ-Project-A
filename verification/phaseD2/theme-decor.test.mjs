// Phase D-2C: approved theme graphics applied over existing objects.
//  - C07-3 v0.1 theme Goal house (6 themes): same sheet layout, so origin,
//    flip, x2 display size (224x192) and the open/closed frames are unchanged.
//  - VFX P29 (checkpoint re-appearance, once per respawn, no new invulnerability).
// Restricted build (local only) shows the canonical files; the public test build
// keeps the existing house and plays nothing (counted miss).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { loadAssetRegistry } from '../../tools/registry/asset-packs.mjs';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const installed = fs.existsSync(path.join(repo, 'dist-current-restricted/restricted/common'));
const results = {};
let browser;
const servers = [];

async function serve(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}
test.before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
});
test.after(async () => {
  await browser?.close();
  for (const s of servers) { s.closeAllConnections(); await new Promise((r) => s.close(r)); }
  await writeFile(new URL('./theme-decor-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n');
});

async function maker(base) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  // Independent count of Goal-house creations (Phaser factory), to compare
  // with HOJA_THEME_DECOR's per-request log one by one. Installed once even
  // when the page assigns window.Phaser more than once (no double counting).
  await ctx.addInitScript(() => { let P; window.__houseCreates = 0; Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => { P = v; try { const F = v.GameObjects.GameObjectFactory.prototype; if (F.__houseCount) return; F.__houseCount = true; const img = F.image; F.image = function (x, y, key, ...a) { if (key === 'hojaGoalHouse') window.__houseCreates++; return img.call(this, x, y, key, ...a); }; } catch {} } }); });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function');
  await page.locator('#newProject').click();
  return page;
}
async function play(page, theme) {
  await page.evaluate((theme) => { const m = map(); m.theme = theme; m.width = 64; m.height = 32; m.spawn = { x: 6, y: 26 }; m.terrain = [{ id: 'floor', x: 0, y: 27, w: 64, h: 5, kind: 'ground' }]; m.objects = [mkObj('maker_goal', 30, 26)]; refresh(); }, theme);
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  game.errors = []; game.on('pageerror', (e) => game.errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
  return game;
}
const D = (game) => game.evaluate(() => ({ ...window.HOJA_TEST_PROBE.decorInfo(), houseCreates: window.__houseCreates }));

test('restricted build: each theme gets its approved C07-3 house; geometry and frames unchanged', { skip: !installed && 'restricted common pack not installed' }, async () => {
  const base = await serve('dist-current-restricted');
  const page = await maker(base);
  const themes = loadAssetRegistry().list((e) => e.kind === 'goal').map((e) => e.theme);
  assert.deepEqual([...themes].sort(), ['autumn', 'cave', 'grassland', 'tropics', 'underwater', 'winter']);
  const makerThemes = await page.evaluate(() => [...document.querySelectorAll('#newMapTheme option')].map((o) => o.value));
  results.restricted = {};
  for (const theme of themes) {
    if (!makerThemes.includes(theme)) { results.restricted[theme] = 'NOT RUN in the Maker UI (theme not offered) — engine support checked separately'; continue; }
    const game = await play(page, theme);
    await game.waitForFunction(() => window.HOJA_TEST_PROBE.decorInfo().houses.every((h) => h.asset), null, { timeout: 15000 });
    const d = await D(game);
    assert.equal(d.houses.length, 1, theme);
    const h = d.houses[0];
    const want = await game.evaluate((t) => window.HOJA_ASSETS.list((e) => e.kind === 'goal' && e.theme === t)[0].id, theme);
    assert.equal(h.asset, want);
    assert.equal(h.key, 'hojaDecor:' + want);
    assert.equal(h.frame, 'closed');
    assert.deepEqual([h.w, h.h], [224, 192], 'x2 of 112x96, same as the existing house');
    assert.ok([+(32 / 112).toFixed(4), +(80 / 112).toFixed(4)].includes(h.originX), 'door anchor unchanged');
    assert.equal(h.originY, 1);
    // Door opening (setFrame('open')) finds the canonical open frame at the same rect.
    assert.deepEqual(h.frames, { closed: [0, 0, 112, 96], open: [128, 0, 112, 96] });
    // Request-by-request: one request per house created, every request settled,
    // the live house's request applied, earlier ones only discarded (their
    // scene restarted before the file arrived), none failed or unavailable.
    assert.ok(d.houseCreates >= 1);
    assert.equal(d.requests.length, d.houseCreates, 'one request per Goal house created (no duplicate requests)');
    assert.equal(d.stats.requested, d.houseCreates);
    // Each request is checked against the canonical house of ITS OWN scene theme
    // (a Maker cave Play Test first builds a grassland scene, then the cave scene:
    // two houses, two requests, both recorded); the live house is the selected theme.
    const wantFor = await game.evaluate((rs) => rs.map((r) => window.HOJA_ASSETS.list((e) => e.kind === 'goal' && e.theme === window.HOJA_ASSETS.normalizeTheme(r.theme))[0]?.id ?? null), d.requests);
    d.requests.forEach((r, i) => { assert.equal(r.asset, wantFor[i], `request ${r.seq} (${r.theme}): ${JSON.stringify(d.requests)}`); assert.ok(['applied', 'discarded'].includes(r.outcome), `request ${r.seq}: ${r.outcome}`); });
    const live = d.requests.find((r) => r.seq === h.request);
    assert.equal(live.outcome, 'applied', 'the live house request was applied');
    assert.equal(live.asset, want, 'the live house request is for the selected theme');
    assert.equal(d.stats.applied + d.stats.discarded, d.stats.requested);
    assert.equal(d.stats.failed, 0); assert.equal(d.stats.unavailable, 0);
    assert.deepEqual(game.errors, []);
    results.restricted[theme] = { asset: h.asset, size: [h.w, h.h], originX: h.originX, flipX: h.flipX, houseCreates: d.houseCreates, requests: d.requests.map((r) => ({ theme: r.theme, asset: r.asset, outcome: r.outcome })) };
    await game.close();
  }
  await page.context().close();
});

test('restricted build: P29 plays once on checkpoint respawn and returns to the pool', { skip: !installed && 'restricted VFX pack not installed' }, async () => {
  const base = await serve('dist-current-restricted');
  const page = await maker(base);
  const game = await play(page, 'grassland');
  const before = (await D(game)).vfx;
  await game.evaluate(() => window.HOJA_TEST_PROBE.death());
  await game.waitForSelector('#hojaDeathOverlay.is-open', { timeout: 10000 });
  await game.keyboard.press('Enter');
  await game.waitForFunction((n) => window.HOJA_TEST_PROBE.decorInfo().vfx.played === n + 1, before.played, { timeout: 10000 });
  await game.waitForFunction((n) => window.HOJA_TEST_PROBE.decorInfo().vfx.released === n + 1, before.released, { timeout: 10000 });
  const after = (await D(game)).vfx;
  assert.equal(after.missingTexture, before.missingTexture);
  assert.equal(after.missingMeta, before.missingMeta);
  results.p29 = { before, after };
  assert.deepEqual(game.errors, []);
  await page.context().close();
});

test('public test build: existing house and no VFX (counted misses), gameplay path unchanged', async () => {
  const base = await serve('dist-current-test');
  const page = await maker(base);
  const game = await play(page, 'winter');
  const d = await D(game);
  assert.equal(d.houses.length, 1);
  assert.equal(d.houses[0].key, 'hojaGoalHouse');
  assert.equal(d.houses[0].asset, null);
  assert.deepEqual([d.houses[0].w, d.houses[0].h], [224, 192]);
  // Request-by-request: one request per house created; every one unavailable
  // (this build does not serve the canonical file); nothing applied.
  assert.ok(d.houseCreates >= 1);
  assert.equal(d.requests.length, d.houseCreates, 'one request per Goal house created (no duplicate requests)');
  for (const r of d.requests) assert.equal(r.outcome, 'unavailable', `request ${r.seq} (${r.theme})`);
  assert.equal(d.requests.find((r) => r.seq === d.houses[0].request).theme, 'winter', 'the live house request is for the selected theme');
  assert.equal(d.stats.requested, d.houseCreates); assert.equal(d.stats.unavailable, d.houseCreates);
  assert.equal(d.stats.applied, 0); assert.equal(d.stats.failed, 0); assert.equal(d.stats.discarded, 0);
  const before = d.vfx;
  await game.evaluate(() => window.HOJA_TEST_PROBE.death());
  await game.waitForSelector('#hojaDeathOverlay.is-open', { timeout: 10000 });
  await game.keyboard.press('Enter');
  await game.waitForFunction(() => !window.HOJA_TEST_PROBE.spikeInfo().dying, null, { timeout: 10000 });
  const after = (await D(game)).vfx;
  assert.equal(after.played, before.played);
  assert.equal(after.missingTexture, before.missingTexture + 1, 'P29 counted as not served');
  results.public = { house: d.houses[0], decor: d.stats, houseCreates: d.houseCreates, requests: d.requests.map((r) => ({ theme: r.theme, outcome: r.outcome })), vfxBefore: before, vfxAfter: after };
  assert.deepEqual(game.errors, []);
  await page.context().close();
});

test('underwater: not an engine theme (game refuses a JSON-loaded underwater map), so the C07-3 underwater house cannot be shown yet', async () => {
  // Separates "Maker UI lacks the option" from "engine lacks the theme".
  const base = await serve('dist-current-test');
  const page = await maker(base);
  const makerThemes = await page.evaluate(() => [...document.querySelectorAll('#newMapTheme option')].map((o) => o.value));
  const game = await play(page, 'grassland');
  const probe = await game.evaluate(() => {
    const p = { format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 'uw', maps: [{ id: 'm', name: 'uw', theme: 'underwater', width: 64, height: 32, spawn: { x: 6, y: 26 }, terrain: [{ id: 'f', x: 0, y: 27, w: 64, h: 5, kind: 'ground' }], objects: [], events: [] }] };
    let engine; try { engine = window.HOJA_TEST_PROBE.validateProject(p); } catch (e) { engine = 'throw: ' + e.message; }
    let resolve; try { resolve = window.HOJA_REGISTRY.resolveMapTheme('underwater'); } catch (e) { resolve = 'throw: ' + e.message; }
    return { engine, resolve, engineThemes: Object.keys(window.HOJA_REGISTRY.themes || {}), assetThemes: window.HOJA_ASSETS.list((e) => e.kind === 'goal').map((e) => e.theme) };
  });
  results.underwater = { makerOffers: makerThemes.includes('underwater'), ...probe };
  assert.equal(makerThemes.includes('underwater'), false, 'Maker UI does not offer it');
  assert.match(String(probe.resolve), /등록되지 않은 테마/, 'game registry does not know the theme');
  assert.notEqual(probe.engine, true, 'game refuses a JSON-loaded underwater map');
  assert.ok(probe.assetThemes.includes('underwater'), 'the canonical underwater house is registered (asset side ready)');
  await page.context().close();
});
