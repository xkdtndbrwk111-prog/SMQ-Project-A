// Phase D-1 Q17: Maker asset textures must not be reused across projects by
// list index. Loads project A then project B into the same game window.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-test/', import.meta.url)));
test('Q17: a second project with a different asset shows its own picture', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    const setAsset = (title, assetPath) => page.evaluate(([t, a]) => { project.title = t; const m = map(); m.objects = m.objects.filter((o) => o.type !== 'asset'); m.objects.push({ id: 'art', type: 'asset', assetPath: a, x: 10, y: 20, w: 2, h: 2 }); refresh(); }, [title, assetPath]);
    await setAsset('proj-A', 'Free/Items/Boxes/Box1/Idle.png');
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const ready = (t) => game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.makerAssetImages().length > 0, t, { timeout: 60000 });
    await ready('proj-A');
    const a = await game.evaluate(() => window.HOJA_TEST_PROBE.makerAssetImages());
    assert.equal(a.length, 1); assert.equal(a[0].match, true, JSON.stringify(a));
    await setAsset('proj-B', 'Free/Background/Pink.png');
    await page.locator('#play').click();
    await ready('proj-B');
    const b = await game.evaluate(() => window.HOJA_TEST_PROBE.makerAssetImages());
    assert.equal(b.length, 1);
    assert.equal(b[0].path, 'Free/Background/Pink.png');
    assert.equal(b[0].match, true, `project B shows its own picture: ${JSON.stringify(b)}`);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
