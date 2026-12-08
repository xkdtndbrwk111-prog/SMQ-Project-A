// D-2 supervisor decision (2026-12-05): pipe travel -> canonical PT002 (gimmick.pipe),
// entering / leaving swim water -> canonical SP118B (env.water.enter), REPLACING the old
// sounds in the same event (never both). (2026-12-08: a public test build no longer
// starts this map at all — its graphics canon is missing and there is no fallback.)
// Also: the live sound-tuning panel exists in test / local builds (not in release).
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
test.after(async () => { await browser?.close(); for (const s of servers) { s.closeAllConnections(); await new Promise((r) => s.close(r)); } await writeFile(new URL('./sound-replace-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n'); });

// Map: two linked pipes (A at x=10 -> B at x=40), swim water at x=60..71.
async function run(dir) {
  const base = await serve(dir);
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function');
  await page.locator('#newProject').click();
  await page.evaluate(() => { const m = map(), F = 27; m.theme = 'grassland'; m.width = 96; m.height = 32; m.spawn = { x: 11, y: F - 4 };
    m.terrain = [{ id: 'floor', x: 0, y: F, w: 96, h: 5, kind: 'ground' }];
    const A = { ...mkObj('pipe', 10, F - 4), id: 'pA', orientation: 'up', pipeMode: 'linked', targetMapId: m.id, targetPortalId: 'pB' };
    const B = { ...mkObj('pipe', 40, F - 4), id: 'pB', orientation: 'up', pipeMode: 'linked', targetMapId: m.id, targetPortalId: 'pA' };
    const W = { ...mkObj('water', 60, F - 6), w: 12, h: 6, waterType: 'swim' };
    m.objects = [A, B, W]; refresh(); });
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
  await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
  await game.mouse.click(720, 450).catch(() => {}); await game.keyboard.press('KeyX'); // gesture: unlock + decode
  await game.waitForTimeout(1500);
  const S = () => game.evaluate(() => JSON.parse(JSON.stringify(window.HOJA_SOUND.stats().byId)));
  // Pipe: stand on A and press down.
  const b0 = await S();
  // Drop onto the rim of pipe A (centre x = 10*16 + 32) and let it land: entry needs a real landing.
  await game.evaluate(() => window.HOJA_TEST_PROBE.placeHero(10 * 16 + 32, 23 * 16 - 60));
  await game.waitForTimeout(1200);
  await game.keyboard.down('KeyS'); await game.waitForTimeout(400); await game.keyboard.up('KeyS');
  await game.waitForTimeout(1600);
  const b1 = await S();
  // Water: into the swim water, then out of it.
  await game.evaluate(() => window.HOJA_TEST_PROBE.placeHero(66 * 16, 25 * 16));
  await game.waitForTimeout(500);
  const b2 = await S();
  await game.evaluate(() => window.HOJA_TEST_PROBE.placeHero(84 * 16, 26 * 16));
  await game.waitForTimeout(500);
  const b3 = await S();
  const d = (a, b, id) => (b[id] || 0) - (a[id] || 0);
  const tuner = await game.evaluate(() => ({ button: !!document.getElementById('hojaSoundTunerBtn'), api: !!window.HOJA_SOUND_TUNER }));
  const out = { pipe: { canon: d(b0, b1, 'gimmick.pipe'), hop: d(b0, b1, 'move.hop') }, waterIn: { canon: d(b1, b2, 'env.water.enter'), legacy: d(b1, b2, 'env.water.splash') }, waterOut: { canon: d(b2, b3, 'env.water.enter'), legacy: d(b2, b3, 'env.water.splash') }, tuner, errors };
  await page.close(); await game.close().catch(() => {});
  return out;
}

test('restricted build: pipe plays PT002 and water entry/exit SP118B, the old sounds do not play', { skip: !installed && 'restricted audio pack not installed' }, async () => {
  const r = results.restricted = await run('dist-current-restricted');
  assert.deepEqual(r.pipe, { canon: 1, hop: 0 }, 'pipe: canonical only');
  assert.deepEqual(r.waterIn, { canon: 1, legacy: 0 }, 'enter: canonical only');
  assert.deepEqual(r.waterOut, { canon: 1, legacy: 0 }, 'leave: canonical only');
  assert.deepEqual(r.tuner, { button: true, api: true });
  assert.deepEqual(r.errors, []);
});

// Supervisor decision 2026-12-08 (no automatic fallback to older graphics):
// this map's graphics canon (T01 terrain, C05 pipes) is not served by the
// public test build, so its Play Test is now blocked before the game opens and
// the old-sound path can no longer be reached through a Maker Play Test. The
// previous assertions (old pipe / water sounds play) are retired with that
// premise; the restricted test above still proves the canonical replacement.
test('public test build: the sound map is blocked before the game opens (graphics canon missing), not played with old graphics', async () => {
  const base = await serve('dist-current-test');
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  let opened = false; ctx.on('page', () => { opened = true; });
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function');
  await page.locator('#newProject').click();
  await page.evaluate(() => { const m = map(), F = 27; m.theme = 'grassland'; m.width = 96; m.height = 32; m.spawn = { x: 11, y: F - 4 };
    m.terrain = [{ id: 'floor', x: 0, y: F, w: 96, h: 5, kind: 'ground' }];
    m.objects = [{ ...mkObj('pipe', 10, F - 4), id: 'pA', orientation: 'up', pipeMode: 'linked', targetMapId: m.id, targetPortalId: 'pB' }, { ...mkObj('pipe', 40, F - 4), id: 'pB', orientation: 'up', pipeMode: 'linked', targetMapId: m.id, targetPortalId: 'pA' }, { ...mkObj('water', 60, F - 6), w: 12, h: 6, waterType: 'swim' }];
    refresh(); });
  await page.locator('#play').click();
  await page.waitForFunction(() => /실행 차단/.test(document.getElementById('status').textContent), null, { timeout: 15000 });
  await page.waitForTimeout(1000);
  const status = await page.locator('#status').innerText();
  results.public = { blocked: status };
  assert.equal(opened, false, 'no game window');
  assert.match(status, /recovery:t01\/terrain\/forest \[지형: 이 빌드에 정본 에셋이 없습니다\]/);
  assert.match(status, /common:c05\/pipe-head\/forest \[기믹: 이 빌드에 정본 에셋이 없습니다\]/);
  assert.match(status, /common:c05\/pipe-body\/forest \[기믹: 이 빌드에 정본 에셋이 없습니다\]/);
  await ctx.close();
});

test('release build: no tuning panel or tuning storage code', () => {
  const dir = path.join(repo, 'dist-current');
  const hits = [];
  const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(html|js)$/.test(f.name) && /hojaSoundTuner|HOJA_SOUND_TUNER|hoja\.soundTuning/.test(fs.readFileSync(p, 'utf8'))) hits.push(path.relative(dir, p)); } };
  walk(dir);
  assert.deepEqual(hits, []);
});

test('tuning panel (local build): per-sound gain / interval / voices / mute, channel volume, keys stay in the panel, export, reset, import, kept after reload', { skip: !installed && 'restricted audio pack not installed' }, async () => {
  const base = await serve('dist-current-restricted');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function');
  await page.locator('#newProject').click();
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
  await game.evaluate(() => localStorage.removeItem('hoja.soundTuning.v1'));
  await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
  await game.mouse.click(720, 450).catch(() => {}); await game.keyboard.press('KeyX'); // gesture: unlock + decode (as the tests above)
  await game.waitForTimeout(1500);
  const T = () => game.evaluate(() => JSON.parse(JSON.stringify(window.HOJA_SOUND.getTuning())));
  await game.locator('#hojaSoundTunerBtn').click();
  assert.equal(await game.locator('#hojaSoundTuner').isVisible(), true);
  const x0 = await game.evaluate(() => window.HOJA_TEST_PROBE.state().x);
  await game.locator('#hojaTunerFilter').fill('player.revive'); // typing 'd', 'a', 'e' ... must not move Hoja
  await game.locator('#hojaTunerFilter').press('KeyD');
  await game.waitForTimeout(300);
  const x1 = await game.evaluate(() => window.HOJA_TEST_PROBE.state().x);
  await game.locator('#hojaTunerFilter').fill('player.revive');
  const row = game.locator('#hojaTunerRows tr[data-id="player.revive"]');
  await row.locator('input[data-k="gain"]').fill('0.5'); await row.locator('input[data-k="gain"]').dispatchEvent('change');
  await row.locator('input[data-k="minIntervalMs"]').fill('300'); await row.locator('input[data-k="minIntervalMs"]').dispatchEvent('change');
  await row.locator('input[data-k="maxVoices"]').fill('2'); await row.locator('input[data-k="maxVoices"]').dispatchEvent('change');
  await row.locator('input[data-k="muted"]').check();
  await game.locator('#hojaTunerChannels input[data-channel="ambient"]').evaluate((el) => { el.value = '0.4'; el.dispatchEvent(new Event('change')); });
  const t1 = await T();
  const muted = await game.evaluate(() => { const b = window.HOJA_SOUND.stats().tuningMuted; window.HOJA_SOUND.emit('player.revive'); return window.HOJA_SOUND.stats().tuningMuted - b; });
  await game.locator('#hojaTunerExport').click();
  const exported = JSON.parse(await game.locator('#hojaTunerJson').inputValue());
  await game.locator('#hojaTunerReset').click();
  const t2 = await T();
  await game.locator('#hojaTunerImportBtn').click(); // imports the JSON still in the box
  const t3 = await T();
  await game.reload(); await game.waitForFunction(() => !!window.HOJA_SOUND_TUNER, null, { timeout: 30000 });
  const t4 = await T();
  results.tuner = { t1, exported: { format: exported.format, sounds: exported.sounds, channels: exported.channels, base: exported.base }, reset: t2, imported: t3, afterReload: t4, muted, keysMovedHero: x1 !== x0 };
  assert.deepEqual(t1.sounds['player.revive'], { gain: 0.5, minIntervalMs: 300, maxVoices: 2, muted: true });
  assert.equal(t1.channels.ambient, 0.4);
  assert.equal(muted, 1, 'muted sound is silent and counted');
  assert.equal(x1, x0, 'keys typed in the panel do not reach the game');
  assert.equal(exported.format, 'HOJA_SOUND_TUNING'); assert.deepEqual(exported.sounds, t1.sounds); assert.deepEqual(exported.channels, t1.channels);
  const reg = await game.evaluate(() => { const d = window.HOJA_SOUND.tuningDefaults().sounds['player.revive']; return { volume: d.volume, cooldownMs: d.cooldownMs, maxVoices: d.maxVoices }; });
  assert.equal(reg.volume, 0.55); assert.equal(reg.maxVoices, 1); // sound-registry.js CS('player.revive','RT430',{volume:.55,maxVoices:1})
  assert.deepEqual(exported.base['player.revive'], reg, 'export carries the registry base values');
  assert.deepEqual([t2.sounds, t2.channels], [{}, {}], 'reset to defaults');
  assert.deepEqual([t3.sounds, t3.channels], [t1.sounds, t1.channels], 'import restores');
  assert.deepEqual([t4.sounds, t4.channels], [t1.sounds, t1.channels], 'kept after reload (local storage)');
  await game.evaluate(() => { window.HOJA_SOUND_TUNER.reset(); localStorage.removeItem('hoja.soundTuning.v1'); });
  assert.deepEqual(errors, []);
  await page.close(); await game.close().catch(() => {});
});
