// Diagnostic for maker-water-exit "left wall aligns" intermittent failure.
// Reproduces the test map, swims into the LEFT wall and samples the game state
// inside the page every animation frame (no Playwright round-trip latency).
//   node verification/phaseA/diag-water-left-wall.mjs [runs]
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-test/', import.meta.url)));
const runs = Number(process.argv[2] || 8);
const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.png': 'image/png', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
const results = [];
for (let run = 0; run < runs; run++) {
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 } }); p.on('dialog', (d) => d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`); await p.locator('#newProject').click();
  await p.evaluate(() => { const m = map(); m.spawn = { x: 16, y: 27 }; m.terrain = [{ id: 'left', kind: 'ground', x: 0, y: 15, w: 10, h: 17 }, { id: 'right', kind: 'ground', x: 20, y: 15, w: 108, h: 17 }, { id: 'base', kind: 'ground', x: 10, y: 27, w: 10, h: 5 }]; m.objects = [{ id: 'pool', type: 'water', waterType: 'swim', x: 10, y: 15, w: 10, h: 12, collision: 'pass' }]; refresh(); });
  const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  await g.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode && HOJA_TEST_PROBE?.state() && HOJA_TEST_PROBE.waterInfo().swim.length === 1, null, { timeout: 30000 });
  await g.bringToFront();
  // Start the in-page recorder, then reproduce the test's key sequence.
  await g.evaluate(() => { window.__rec = []; const t0 = performance.now(); const f = () => { const m = HOJA_TEST_PROBE.swimMotion(), s = HOJA_TEST_PROBE.state(); window.__rec.push({ t: Math.round(performance.now() - t0), x: +m.x.toFixed(2), vx: +m.vx.toFixed(1), blocked: m.blocked, active: m.active, grounded: s.grounded, key: window.__key || '' }); if (window.__rec.length < 4000) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  await g.evaluate(() => { window.__key = 'd'; }); await g.keyboard.down('d');
  await g.waitForFunction(() => HOJA_TEST_PROBE.state().x >= 285, null, { timeout: 6000 });
  await g.waitForFunction(() => HOJA_TEST_PROBE.swimMotion().blocked, null, { timeout: 5000 });
  await g.waitForTimeout(1400); await g.keyboard.up('d');
  await g.evaluate(() => { window.__key = 'a'; }); await g.keyboard.down('a');
  await g.waitForFunction(() => HOJA_TEST_PROBE.state().x <= 187, null, { timeout: 7000 });
  await g.evaluate(() => { window.__mark = window.__rec.length; });
  await g.waitForTimeout(1500); await g.evaluate(() => { window.__key = ''; }); await g.keyboard.up('a');
  await g.waitForTimeout(500);
  const rec = await g.evaluate(() => ({ rec: window.__rec, mark: window.__mark }));
  const right = rec.rec.filter((r) => r.key === 'd' && r.blocked).slice(5);
  const left = rec.rec.slice(rec.mark).filter((r) => r.key === 'a');
  const xs = left.map((r) => r.x);
  results.push({ run, rightSpan: right.length ? +(Math.max(...right.map((r) => r.x)) - Math.min(...right.map((r) => r.x))).toFixed(2) : null, rightBlockedFrames: right.length,
    leftMin: Math.min(...xs), leftMax: Math.max(...xs), leftBlockedFrames: left.filter((r) => r.blocked).length, leftFrames: left.length,
    leftTrace: left.slice(0, 40).map((r) => `${r.t}:${r.x}/${r.vx}${r.blocked ? 'B' : ''}`).join(' ') });
  await g.close(); await p.close();
}
console.log(JSON.stringify(results, null, 1));
await browser.close(); server.close();
