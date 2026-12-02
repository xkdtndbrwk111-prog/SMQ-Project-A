// C-9: Maker canvas mapped pointer positions with a stale size until its async
// ResizeObserver ran. Selecting an enemy grows the board (property panel), so a click
// made before the observer fired missed the facing handle. This reproduces it
// deterministically: selection change + pointer event in the same task.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-test/', import.meta.url)));
test('Maker: a click right after a selection change hits the facing handle (no stale canvas size)', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1024, height: 768 } });
    p.on('dialog', (d) => d.accept());
    await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await p.locator('#newProject').click();
    const r = await p.evaluate(async () => {
      zoom = 1; view = { x: 0, y: 0 }; setTool('select');
      const e = mkObj('enemy', 15, 18); e.enemyType = 'ROBOT'; e.facing = 'right'; map().objects = [e];
      selectedId = null; drawSelected(); render();
      await new Promise((r) => setTimeout(r, 300)); // observer settles with nothing selected
      const before = { boardH: document.getElementById('board').clientHeight, sizeH: size.h };
      // select and click in the SAME task: the async ResizeObserver cannot run in between
      selectedId = e.id; drawSelected(); render();
      const grown = { boardH: document.getElementById('board').clientHeight, sizeH: size.h };
      const h = enemyFacingHandle(selected()), rect = cv.getBoundingClientRect();
      const opts = { bubbles: true, pointerId: 1, button: 0, clientX: rect.left + h[0], clientY: rect.top + h[1] };
      cv.dispatchEvent(new PointerEvent('pointerdown', opts)); cv.dispatchEvent(new PointerEvent('pointerup', opts));
      return { before, grown, facing: selected()?.facing, selected: !!selected() };
    });
    assert.notEqual(r.grown.boardH, r.before.boardH, 'selection changes the board height (precondition): ' + JSON.stringify(r));
    assert.equal(r.selected, true);
    assert.equal(r.facing, 'left', 'handle hit immediately: ' + JSON.stringify(r));
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
