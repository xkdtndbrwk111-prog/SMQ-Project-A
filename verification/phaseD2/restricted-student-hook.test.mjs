// Supervisor 2026-12-09: the LOCAL restricted build gives the student pages (play.html and its arcade.html
// frame) the canonical-graphics hook, so a Maker map loaded on the student screen plays with canon
// (reference-editor). Release and test builds never get the hook (registry-guards checks the release output).
// This test: hook placement per build, and the restricted build's built-in stage still runs on the student
// screen (no page error, no failed request). Texture keys that differ from the test build are printed for the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const HOOK = 'restricted/industrial-local.js';

test('static: only the restricted build loads the hook on play.html and arcade.html', () => {
  for (const [dir, expected] of [['dist-current', false], ['dist-current-test', false], ['dist-current-restricted', true]]) {
    for (const page of ['play.html', 'arcade.html']) {
      const html = fs.readFileSync(path.join(repo, dir, page), 'utf8');
      assert.equal(html.includes(HOOK), expected, `${dir}/${page}`);
    }
    assert.equal(fs.existsSync(path.join(repo, dir, HOOK)), expected, `${dir}/${HOOK}`);
  }
});

async function playBuiltIn(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [], failed = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', (r) => { if (r.status() >= 400) failed.push(r.status() + ' ' + new URL(r.url()).pathname); });
    page.on('requestfailed', (r) => failed.push('failed ' + new URL(r.url()).pathname));
    const info = JSON.parse(fs.readFileSync(path.join(root, 'BUILD.json'), 'utf8'));
    const q = new URLSearchParams({ m: 's', c: 'test-joseon-a', cv: '19065b1d0fc5', gv: info.gameVersion, s: 'spring' });
    await page.goto(`http://127.0.0.1:${server.address().port}/play.html?${q}`);
    await page.locator('#hojaStudentStart:not([disabled])').click({ timeout: 30000 });
    await page.frameLocator('#hqArcadeFrame').locator('#scoreHud').waitFor({ state: 'visible', timeout: 30000 });
    const frame = page.frames().find((f) => f.url().includes('/arcade.html'));
    await frame.waitForFunction(() => { try { return HOJA_TEST_PROBE.stageReady(); } catch { return false; } }, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    const state = await frame.evaluate(() => ({
      hook: !!window.HOJA_RESTRICTED_LOCAL,
      makerMode: !!window.HOJA_MAKER_MODE,
      textures: HOJA_TEST_PROBE.sceneRef().textures.getTextureKeys().sort()
    }));
    return { errors, failed, ...state };
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
}

test('restricted build: the built-in stage runs on the student screen with the hook; no error, no failed request', async () => {
  const restricted = await playBuiltIn('dist-current-restricted');
  assert.equal(restricted.hook, true, 'hook loaded in the arcade frame');
  assert.deepEqual(restricted.errors, []);
  assert.deepEqual(restricted.failed, []);
  const plain = await playBuiltIn('dist-current-test');
  assert.equal(plain.hook, false, 'test build has no hook');
  assert.deepEqual(plain.errors, []);
  const onlyRestricted = restricted.textures.filter((k) => !plain.textures.includes(k));
  const onlyTest = plain.textures.filter((k) => !restricted.textures.includes(k));
  console.log('TEXTURES', JSON.stringify({ restricted: restricted.textures.length, test: plain.textures.length, onlyRestricted, onlyTest }));
});
