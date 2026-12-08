// Sound replacement verified WITHOUT any graphics canon (2026-12-08).
//
// Since the no-fallback decision a public test build no longer starts a map
// whose graphics canon is missing, so sound-replace.test.mjs can no longer
// reach the old-sound path through a pipe + ground map there. This test keeps
// that coverage with a map that needs no canonical graphics at all: one-way
// platforms (no T01 ground, no pipe, no house) and swim water.
//  - water entry / exit: real play on both builds;
//  - pipe travel: the game's own selector (hojaCanonOr, via the test-build
//    probe pipeSound()) called in the running game, plus a source check that every pipe-travel site uses it.
// Restricted build: canonical PT002 / SP118B only. Public test build: the old
// sounds play exactly once (no silence, no double).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const installed = fs.existsSync(path.join(repo, 'dist-current-restricted/restricted/audio'));
const results = {};
let browser; const servers = [];
async function serve(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); servers.push(server);
  return `http://127.0.0.1:${server.address().port}`;
}
test.before(async () => { browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] }); });
test.after(async () => { await browser?.close(); for (const s of servers) { s.closeAllConnections(); await new Promise((r) => s.close(r)); } await writeFile(new URL('./sound-no-graphics-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n'); });

async function run(dir) {
  const base = await serve(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function' && !!window.HOJA_MAP_ASSETS);
  await page.locator('#newProject').click();
  // One-way platform floor (no ground terrain) and swim water: no canonical graphics needed.
  const reqs = await page.evaluate(() => { const m = map(), F = 27; m.theme = 'grassland'; m.width = 96; m.height = 32; m.spawn = { x: 11, y: F - 1 };
    m.terrain = [{ id: 'deck', x: 0, y: F, w: 96, h: 1, kind: 'platform' }];
    m.objects = [{ ...mkObj('water', 60, F - 6), w: 12, h: 6, waterType: 'swim' }];
    refresh(); return window.HOJA_MAP_ASSETS.requirements(m).map((r) => r.id); });
  assert.deepEqual(reqs, [], 'the map needs no canonical graphics');
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  try {
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
  await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
  await game.mouse.click(720, 450).catch(() => {}); await game.keyboard.press('KeyX'); // gesture: unlock + decode
  await game.waitForTimeout(1500);
  const S = () => game.evaluate(() => JSON.parse(JSON.stringify(window.HOJA_SOUND.stats().byId)));
  const d = (a, b, id) => (b[id] || 0) - (a[id] || 0);
  // Pipe travel: the same selector call the pipe code makes.
  const b0 = await S();
  await game.evaluate(() => window.HOJA_TEST_PROBE.pipeSound()); // hojaCanonOr('gimmick.pipe',()=>SFX.hop())
  await game.waitForTimeout(300);
  const b1 = await S();
  // Water: into the swim water, then out of it (real play).
  await game.evaluate(() => window.HOJA_TEST_PROBE.placeHero(66 * 16, 25 * 16));
  await game.waitForTimeout(500);
  const b2 = await S();
  await game.evaluate(() => window.HOJA_TEST_PROBE.placeHero(84 * 16, 25 * 16));
  await game.waitForTimeout(500);
  const b3 = await S();
  const out = { pipe: { canon: d(b0, b1, 'gimmick.pipe'), hop: d(b0, b1, 'move.hop') }, waterIn: { canon: d(b1, b2, 'env.water.enter'), legacy: d(b1, b2, 'env.water.splash') }, waterOut: { canon: d(b2, b3, 'env.water.enter'), legacy: d(b2, b3, 'env.water.splash') }, errors };
  return out;
  } finally { await game.close().catch(() => {}); await page.close().catch(() => {}); }
}

test('source: every pipe-travel and water entry/exit site goes through the canonical selector with the old sound as its alternative', () => {
  const s = fs.readFileSync(path.join(repo, 'web/current/arcade.html'), 'utf8');
  assert.equal((s.match(/hojaCanonOr\('gimmick\.pipe',\(\)=>SFX\.hop\(\)\)/g) || []).length, 2, 'both pipe-travel sites');
  assert.equal((s.match(/hojaCanonOr\('env\.water\.enter',\(\)=>SFX\.waterSplash\(\)\)/g) || []).length, 1, 'water entry/exit site');
  assert.match(s, /function hojaCanonOr\(event,legacy\)\{let ok=false;try\{ok=!!\(window\.HOJA_SOUND&&window\.HOJA_SOUND\.emit\(event\)\);\}catch\(_\)\{\}if\(!ok\)legacy\(\);\}/);
});

test('public test build (no graphics canon needed): the old pipe / water sounds play once each, the canonical ones not at all', async () => {
  const r = results.public = await run('dist-current-test');
  assert.deepEqual(r.pipe, { canon: 0, hop: 1 });
  assert.deepEqual(r.waterIn, { canon: 0, legacy: 1 });
  assert.deepEqual(r.waterOut, { canon: 0, legacy: 1 });
  assert.deepEqual(r.errors, []);
});

test('restricted build (same map): canonical PT002 / SP118B only, the old sounds not at all', { skip: !installed && 'restricted audio pack not installed' }, async () => {
  const r = results.restricted = await run('dist-current-restricted');
  assert.deepEqual(r.pipe, { canon: 1, hop: 0 });
  assert.deepEqual(r.waterIn, { canon: 1, legacy: 0 });
  assert.deepEqual(r.waterOut, { canon: 1, legacy: 0 });
  assert.deepEqual(r.errors, []);
});
