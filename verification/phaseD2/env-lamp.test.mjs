// Supervisor 2026-12-08: street lamps are placed by hand (no automatic placement in Maker maps),
// and the Maker places environment objects from their own palette tab ("환경물").
// The street lamp keeps its existing in-game behaviour (art, night switch, light on Hoja, one-use guide light).
// Maker Play Test needs the canonical graphics, so this runs on the local restricted build.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { trackBrowser, closeBrowser } from '../tools/browser-teardown.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
const T = 16;
const project = (maps, title) => ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title, maps });

async function start() {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await trackBrowser(await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] }));
  const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`); await p.locator('#newProject').click();
  // Bounded teardown: browser.close() hangs here about half the time after all assertions (report §12.5).
  const close = async () => { await closeBrowser(browser); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { p, errors, close };
}
// Opens a NEW game window (new boot, new boot-seed cave) for the project.
async function play(p, proj, errors) {
  await p.evaluate((v) => importJson(structuredClone(v)), proj);
  const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  g.on('pageerror', (e) => errors.push('GAME ' + e.message));
  // The popup boots the built-in stage first; wait for the rebuilt Maker scene, and fail at once on a refusal.
  await g.waitForFunction(() => { const l = document.querySelector('#hojaMakerLoading'); if (l && !l.hidden && /열지 못했습니다/.test(l.textContent)) return true; try { return HOJA_V061_STATUS().makerMode === true && HOJA_TEST_PROBE.stageReady(); } catch { return false; } }, null, { timeout: 60000 });
  const refused = await g.evaluate(() => { const l = document.querySelector('#hojaMakerLoading'); return l && !l.hidden && /열지 못했습니다/.test(l.textContent) ? l.textContent : null; });
  assert.equal(refused, null, 'map refused');
  await g.waitForTimeout(400);
  return g;
}
const info = (g) => g.evaluate(() => HOJA_TEST_PROBE.b3Info());
const settleLamp = (g) => g.waitForTimeout(350); // light is recomputed every 110 ms

const lamp = (id, x) => ({ id, type: 'maker_lamp', x, y: 21, w: 2, h: 8 });
// 96x32 grassland, floor in the bottom 3 rows (approved bottom rule).
const surface = (tod, objects) => ({ id: 's-' + tod, name: 's-' + tod, theme: 'grassland', hojaGroundStyle: 'seasonal', timeOfDay: tod, width: 96, height: 32, spawn: { x: 4, y: 29 },
  terrain: [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 96, h: 3 }], objects, events: [] });

test('Maker: street lamp lives in the environment tab (not devices); a map using it is stamped 6105 with env:street_lamp', async () => {
  const { p, errors, close } = await start();
  try {
    const tabs = await p.$$eval('#paletteTabs button', (b) => b.map((x) => [x.dataset.paletteTab, x.textContent]));
    assert.ok(tabs.some(([id, t]) => id === 'environment' && t === '환경물'), JSON.stringify(tabs));
    await p.locator('#paletteTabs button[data-palette-tab="objects"]').click();
    assert.equal(await p.locator('#catalog .asset-card[data-type="n_lamp"]').count(), 0, 'not in the devices tab');
    await p.locator('#paletteTabs button[data-palette-tab="environment"]').click();
    const card = p.locator('#catalog .asset-card[data-type="n_lamp"]');
    assert.equal(await card.count(), 1);
    assert.match(await card.getAttribute('title'), /가로등/);
    const stamped = await p.evaluate((pr) => { const c = structuredClone(pr); HOJA_COMPAT.stamp(c); return { v: c.schemaVersion, f: c.requiredFeatures, ok: HOJA_COMPAT.check(c).ok }; }, project([surface('day', [lamp('l1', 20)])], 'lamp'));
    assert.deepEqual(stamped, { v: 6105, f: ['env:street_lamp'], ok: true });
    const plain = await p.evaluate((pr) => { const c = structuredClone(pr); HOJA_COMPAT.stamp(c); return { v: c.schemaVersion, f: c.requiredFeatures ?? null }; }, project([surface('day', [])], 'plain'));
    assert.deepEqual(plain, { v: 6101, f: null }, 'maps without lamps are stamped as before');
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('game: no automatic street lamps in Maker maps; hand-placed lamps keep the existing lamp behaviour', async () => {
  // Step trace (diagnostic only): this test has timed out intermittently without reproducing under a
  // debugger; each step is logged with its time so the next TIMEOUT log names the step that stopped.
  const t0 = Date.now(); const step = (s) => console.log(`[env-lamp ${Date.now() - t0}ms] ${s}`);
  step('start');
  const { p, errors, close } = await start();
  try {
    step('play no lamps');
    let g = await play(p, project([surface('night', [])], 'no lamps'), errors);
    assert.deepEqual((await info(g)).streetLamps, [], 'no automatic lamps');
    step('close game'); await g.close();
    for (const tod of ['day', 'night']) {
      step('play ' + tod); g = await play(p, project([surface(tod, [lamp('l1', 20), lamp('l2', 60)])], 'lamps ' + tod), errors);
      await settleLamp(g);
      let b = await info(g);
      assert.deepEqual(b.stageLamps, [{ id: 'l1', x: 21 * T, ground: 29 * T }, { id: 'l2', x: 61 * T, ground: 29 * T }]);
      // Same foot geometry as the automatic lamps had: 2x art, 1 empty row + 2 source pixels buried.
      assert.deepEqual(b.streetLamps.map((l) => [l.x, l.artY, l.y, l.pickup]), [[21 * T, 29 * T + 6, 29 * T - 106, true], [61 * T, 29 * T + 6, 29 * T - 106, true]]);
      step('move ' + tod); await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(21 * 16, 29 * 16 - 21)); await settleLamp(g);
      b = await info(g);
      if (tod === 'day') {
        assert.ok(b.streetLamps.every((l) => l.key === 'hojaStreetLampOff'));
        assert.equal(b.lampIntensity, 0, 'no lamp light by day');
      } else {
        assert.ok(b.streetLamps.every((l) => l.key === 'hojaStreetLampOn'));
        assert.ok(b.lampIntensity > 0.6, `lamp lights Hoja at night ${b.lampIntensity}`);
      }
      step('close game ' + tod); await g.close();
    }
    assert.deepEqual(errors, []);
  } finally { step('close browser'); await close(); step('closed'); }
});
