// Phase B: supervisor Hoja graphics lab page (dist-current-test/hoja-lab.html).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const shots = path.join(repo, 'verification/phaseB/screenshots'); fs.mkdirSync(shots, { recursive: true });

test('Hoja lab page: every control drives the real in-game Hoja', async () => {
  const root = path.join(repo, 'dist-current-test');
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1500, height: 950 } }); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(`http://127.0.0.1:${server.address().port}/hoja-lab.html`);
    await p.waitForFunction(() => document.getElementById('busy').textContent === '' && /몸체/.test(document.getElementById('info').textContent), null, { timeout: 90000 });
    const info = () => p.locator('#info').innerText();
    const pixels = (id) => p.evaluate((i) => { const c = document.getElementById(i), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let k = 3; k < d.length; k += 4) if (d[k]) n++; return n; }, id);
    const wait = (ms = 700) => p.waitForTimeout(ms);
    // Motion / expression / facing
    await p.selectOption('#motion', 'WALK'); await p.selectOption('#expr', 'smile'); await p.click('#left'); await wait();
    let t = await info();
    assert.match(t, /몸체 {2}hoja_WALK_0/); assert.match(t, /눈 {4}hoja_eyes_WALK · 0:smile/); assert.match(t, /반전 false/); assert.match(t, /틴트 몸체와 동일/);
    assert.ok(await pixels('render') > 1000 && await pixels('ref') > 1000 && await pixels('eye') > 10, 'magnifiers drawn');
    // Frame stepping and playback
    await p.click('#next'); await wait(); assert.match(await info(), /hoja_WALK_1/); assert.match(await p.locator('#frameinfo').innerText(), /2 \/ 8/);
    await p.click('#prev'); await wait(); assert.match(await info(), /hoja_WALK_0/);
    await p.click('#play'); await wait(900); await p.click('#play'); await wait();
    assert.doesNotMatch(await info(), /hoja_WALK_0 /, 'playback advanced frames');
    await p.click('#right'); await wait(); assert.match(await info(), /반전 true/);
    await p.screenshot({ path: path.join(shots, 'lab-day.png') });
    // Time of day, lamp, environments
    await p.selectOption('#tod', 'sunset'); await wait(); assert.match(await info(), /밴드 8\/16/);
    await p.selectOption('#tod', 'night'); await wait(); assert.match(await info(), /밴드 16\/16/);
    await p.check('#lamp'); await wait(900); t = await info(); assert.match(t, /가로등 사본 hojaLamp_WALK/); assert.doesNotMatch(t, /가로등 사본 [^\n]*\(숨김\)/);
    await p.screenshot({ path: path.join(shots, 'lab-night-lamp.png') });
    await p.uncheck('#lamp');
    await p.click('[data-env="water"]'); await p.waitForFunction(() => /수중 예/.test(document.getElementById('info').textContent), null, { timeout: 20000 });
    assert.match(await info(), /수중 사본 {2}hoja_comp_WALK/);
    await p.screenshot({ path: path.join(shots, 'lab-underwater-night.png') });
    await p.click('[data-env="cave"]'); await p.waitForFunction(() => /테마 cave/.test(document.getElementById('info').textContent), null, { timeout: 40000 });
    await wait(900); assert.match(await info(), /밴드 16\/16/);
    await p.screenshot({ path: path.join(shots, 'lab-cave.png') });
    // Sleep keeps its original sprite: no eye layer.
    await p.selectOption('#motion', 'SLEEP'); await wait(); assert.match(await info(), /hoja_SLEEP_\d[\s\S]*눈 {4}[^\n]*\(숨김\)/);
    // Zoom + grid
    await p.selectOption('#zoom', '10'); await p.check('#grid'); await wait();
    assert.equal(await p.evaluate(() => document.getElementById('render').width), 640);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
