// VFX contract verified WITHOUT any graphics canon (2026-12-08).
// A restricted effect this build does not serve is a safe, counted no-op (no
// error, nothing drawn). quality-browser.test.mjs used to check this on the
// public test build; it now runs on the restricted build (Play Test needs the
// graphics canon), so this keeps the contract with a canon-free map (one-way
// platforms only) on the public test build.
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
test.after(async () => { await browser?.close(); for (const s of servers) { s.closeAllConnections(); await new Promise((r) => s.close(r)); } await writeFile(new URL('./vfx-not-served-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n'); });


test('public test build (canon-free map): an unserved restricted VFX and an unknown id are counted no-ops, no errors', async () => {
  const base = await serve('dist-current-test');
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
  await page.goto(base + '/maker-compat.html');
  await page.waitForFunction(() => typeof map === 'function' && !!window.HOJA_MAP_ASSETS);
  await page.locator('#newProject').click();
  const reqs = await page.evaluate(() => { const m = map(), F = 27; m.theme = 'grassland'; m.width = 96; m.height = 32; m.spawn = { x: 11, y: F - 1 };
    m.terrain = [{ id: 'deck', x: 0, y: F, w: 96, h: 1, kind: 'platform' }]; m.objects = []; refresh(); return window.HOJA_MAP_ASSETS.requirements(m).map((r) => r.id); });
  assert.deepEqual(reqs, [], 'the map needs no canonical graphics');
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  try {
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
    const v = await game.evaluate(() => { const before = JSON.parse(JSON.stringify(window.HOJA_VFX.stats())); const a = window.HOJA_VFX.play(null, 'vfx:NOPE', 0, 0), b = window.HOJA_TEST_PROBE.vfxPlay('vfx:P17'); return { a, b, before, after: window.HOJA_VFX.stats(), url: window.HOJA_ASSETS.url('vfx:P17'), meta: !!window.HOJA_ASSETS.get('vfx:P17') }; });
    results.public = v;
    assert.equal(v.meta, true, 'P17 is a registered effect');
    assert.equal(v.url, null, 'the public test build does not serve the restricted VFX pack');
    assert.equal(v.a, null);
    assert.equal(v.b, false);
    assert.equal(v.after.missingMeta, v.before.missingMeta + 1, 'unknown id counted');
    assert.equal(v.after.missingTexture, v.before.missingTexture + 1, 'unserved effect counted');
    assert.deepEqual(errors, []);
  } finally { await game.close().catch(() => {}); await page.close().catch(() => {}); }
});
