// Phase D-1 Q16: cave terrain vision must cover the whole Maker cave
// (up to 512x256 tiles), not a fixed 128x128 grid.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-test/', import.meta.url)));
test('Q16: a wall past tile 128 hides what is behind it exactly like a wall before tile 128', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    // 200x40 cave; two identical walls (x=30 and x=150), floor at y=34.
    await page.evaluate(() => { const m = map(); m.theme = 'cave'; m.width = 200; m.height = 40; m.spawn = { x: 50, y: 34 }; m.terrain = [{ id: 'floor', x: 0, y: 34, w: 200, h: 6, kind: 'ground' }, { id: 'wallA', x: 30, y: 4, w: 2, h: 30, kind: 'ground' }, { id: 'wallB', x: 150, y: 4, w: 2, h: 30, kind: 'ground' }]; m.objects = []; refresh(); });
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.caveVision(), null, { timeout: 60000 });
    const T = 16, at = (hx, cells) => game.evaluate(([x, y, c]) => window.HOJA_TEST_PROBE.caveFovAt(x, y, c), [hx * T + 8, 33 * T, cells]);
    // Hero 12 tiles right of the wall; probe 6 tiles behind the wall and 4 tiles in front of the hero.
    const left = await at(42, [[24, 30], [46, 30]]);
    const right = await at(162, [[144, 30], [166, 30]]);
    assert.deepEqual([left.w, left.h], [200, 40], 'vision grid covers the whole map');
    assert.equal(left.cells[0].alpha, 255, 'behind wall A is dark');
    assert.equal(left.cells[1].alpha, 0, 'in front of the hero is visible');
    assert.deepEqual(right.cells.map((c) => c.alpha), left.cells.map((c) => c.alpha), 'past tile 128 behaves the same');
    assert.deepEqual(right.cells.map((c) => c.screen), left.cells.map((c) => c.screen), 'and is drawn the same on screen');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
