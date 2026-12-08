// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 (K3) in the real Maker + game (dist-current-test).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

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
test.after(async () => { await browser?.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); });

async function sample() {
  const [file] = await Promise.all([page.waitForEvent('download'), page.locator('#save').click()]);
  return JSON.parse(await readFile(await file.path(), 'utf8'));
}
const load = (name, v) => page.locator('#file').setInputFiles({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v)) });

test('Maker: unknown object type survives load → save unchanged, with a visible warning', async () => {
  const s = await sample();
  assert.equal(s.schemaVersion, 6101); assert.equal('requiredFeatures' in s, false);
  const ext = structuredClone(s); ext.title = 'future-kept';
  ext.maps[0].objects.push({ id: 'fut', type: 'future_thing', x: 4, y: 4, w: 1, h: 1, data: { keep: [1, 2] } });
  await load('ext.json', ext);
  await page.waitForFunction(() => project?.title === 'future-kept');
  assert.match(await page.locator('#status').innerText(), /future_thing/);
  assert.deepEqual(await sample(), ext);
});

test('Maker refuses a project that needs a feature it does not know (no silent loss)', async () => {
  const s = await sample(); const before = await page.evaluate(() => project.title);
  const req = structuredClone(s); req.title = 'needs-new'; req.schemaVersion = 6103; req.requiredFeatures = ['obj:stalactite'];
  req.maps[0].objects.push({ id: 'st', type: 'stalactite', x: 4, y: 4, w: 1, h: 2 });
  await load('req.json', req);
  await page.waitForTimeout(800);
  assert.equal(await page.evaluate(() => project.title), before, 'project not replaced');
});

test('game: Play Test with an unknown object type plays and reports the warning; required features are refused', async () => {
  const s = await sample(); const ext = structuredClone(s); ext.title = 'play-unknown';
  ext.maps[0].objects.push({ id: 'fut', type: 'future_thing', x: 4, y: 4, w: 1, h: 1 });
  await load('ext2.json', ext); await page.waitForFunction(() => project?.title === 'play-unknown');
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().project === 'play-unknown' && !!window.HOJA_TEST_PROBE?.state?.(), null, { timeout: 60000 });
  const st = await game.evaluate(() => window.HOJA_V061_STATUS());
  assert.equal(st.compatWarnings.length, 1); assert.match(st.compatWarnings[0], /future_thing/);
  // Direct engine validation (what a newer Maker could send).
  // Premise updated 2026-12-08 (supervisor directive): 6103 became the current
  // schema (coin/fruit/spring strength), so the "newer Maker" case uses an
  // unsupported version above the engine's current maximum.
  const { future, refusal } = await game.evaluate((p) => { const future = window.HOJA_COMPAT.SCHEMA_MAX + 1, q = structuredClone(p); q.schemaVersion = future; q.requiredFeatures = ['obj:stalactite']; return { future, refusal: window.HOJA_TEST_PROBE.validateProject(q) }; }, s);
  assert.ok(future > 6103, 'future version is above the current schema 6103');
  assert.match(refusal, new RegExp(String(future))); assert.match(refusal, /obj:stalactite/);
  // Existing map still validates exactly as before.
  assert.equal(await game.evaluate((p) => window.HOJA_TEST_PROBE.validateProject(p), s), true);
  assert.deepEqual(errors, []);
});
