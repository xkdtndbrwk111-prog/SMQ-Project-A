// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 Q17: Maker asset textures must not be reused across projects by
// list index. Loads project A then project B into the same game window.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { installGameHook, markScene, newScene } from './maker-scene-helpers.mjs';

const root = path.resolve(fileURLToPath(new URL('../../dist-current-restricted/', import.meta.url)));
test('Q17: a second project with a different asset shows its own picture', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await installGameHook(ctx); // D-2C: new-scene wait
    const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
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
    await markScene(game);
    await page.locator('#play').click();
    await newScene(game, '(t) => window.HOJA_V061_STATUS().project === t', 'proj-B');
    await ready('proj-B');
    const b = await game.evaluate(() => window.HOJA_TEST_PROBE.makerAssetImages());
    assert.equal(b.length, 1);
    assert.equal(b[0].path, 'Free/Background/Pink.png');
    assert.equal(b[0].match, true, `project B shows its own picture: ${JSON.stringify(b)}`);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});

// Supervisor D-1 review: A->B->A, A->A->B, same-path image change, animation
// rate per object, and no texture build-up across repeated loads.
test('Q17: repeated project loads show the right picture and do not accumulate textures', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const results = {};
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await installGameHook(ctx); // D-2C: new-scene wait
    const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && document.querySelectorAll('#catalog .asset-card').length > 0);
    await page.locator('#newProject').click();
    const BOX = 'Free/Items/Boxes/Box1/Idle.png', PINK = 'Free/Background/Pink.png', FIRE = 'Free/Traps/Fire/On (16x32).png';
    const PROJ = { A: [[BOX, 0]], B: [[PINK, 0]], F6: [[FIRE, 6]], F20: [[FIRE, 20]] };
    let seq = 0, game = null;
    const errors = [];
    async function load(name) {
      const title = `proj-${name}-${++seq}`;
      await page.evaluate(([t, list]) => { project.title = t; const m = map(); m.objects = m.objects.filter((o) => o.type !== 'asset'); list.forEach(([a, fps], i) => m.objects.push({ id: 'art' + i, type: 'asset', assetPath: a, x: 10 + i * 4, y: 20, w: 2, h: 2, ...(fps ? { animationFps: fps } : {}) })); refresh(); }, [title, PROJ[name]]);
      // D-2C: tag the running scene's objects and the Maker textures before loading.
      await markScene(game);
      if (game) await game.evaluate(() => { for (const k of window.__hojaGame.textures.getTextureKeys()) if (k.startsWith('v061MakerAsset:')) window.__hojaGame.textures.get(k).__hojaPrevLoad = true; });
      if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); game.on('pageerror', (e) => errors.push(e.message)); }
      else await page.locator('#play').click();
      // Wait for the NEW scene: the old one can still be live right after the status flips
      // (the game sets the new project before startStage() restarts the scene). Run 2's
      // intermittent failure read the old scene here when two projects share an asset path.
      await newScene(game, '(t) => window.HOJA_V061_STATUS().project === t', title);
      await game.waitForFunction(([t, want]) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && JSON.stringify(window.HOJA_TEST_PROBE.makerAssetImages().map((i) => i.path).sort()) === JSON.stringify(want), [title, PROJ[name].map(([a]) => a).sort()], { timeout: 60000 });
      const r = await game.evaluate(() => ({ img: window.HOJA_TEST_PROBE.makerAssetImages(), tex: window.HOJA_TEST_PROBE.makerTextures(), kept: window.__hojaGame.textures.getTextureKeys().filter((k) => k.startsWith('v061MakerAsset:') && window.__hojaGame.textures.get(k).__hojaPrevLoad).sort() }));
      const paths = PROJ[name].map(([a]) => a);
      for (const im of r.img) { assert.ok(im.match && im.same, `${title}: ${im.path} shows the project's picture ${JSON.stringify(im)}`); }
      assert.deepEqual(r.img.map((i) => i.path).sort(), [...paths].sort(), `${title}: asset objects`);
      const keyPaths = [...new Set(r.tex.keys.map((k) => k.slice('v061MakerAsset:'.length).replace(/_frames$/, '')))].sort();
      assert.deepEqual(keyPaths, [...new Set(paths)].sort(), `${title}: only this project's Maker textures remain (${r.tex.keys})`);
      return { title, ...r };
    }
    const seqs = { ABA: ['A', 'B', 'A'], AAB: ['A', 'A', 'B'] };
    for (const [k, names] of Object.entries(seqs)) { results[k] = []; for (const n of names) { const r = await load(n); results[k].push({ title: r.title, keys: r.tex.keys, total: r.tex.total, kept: r.kept }); } }
    // D-2C: the same picture under the same path is not regenerated on reload (A -> A keeps
    // the texture object); a different project's picture is (A -> B, B -> A: nothing kept).
    assert.deepEqual(results.AAB[1].kept, ['v061MakerAsset:' + BOX], `A -> A keeps the texture: ${JSON.stringify(results.AAB[1])}`);
    for (const r of [results.ABA[1], results.ABA[2], results.AAB[2]]) assert.deepEqual(r.kept, [], `${r.title}: another project's texture is not reused`);
    // Same path, new image (e.g. an asset pack reinstalled with a fixed picture).
    const before = (await load('B')).img[0];
    assert.ok(await game.evaluate(([p, q]) => window.HOJA_TEST_PROBE.setMakerAssetData(p, q), [PINK, 'Free/Background/Blue.png']));
    const afterLoad = await load('B'), after = afterLoad.img[0];
    assert.deepEqual(afterLoad.kept, [], 'same path, changed image: the texture is replaced, not kept');
    assert.notEqual(after.srcTail, before.srcTail, 'same path, changed image: the new picture is shown');
    results.samePathChange = { before: before.srcTail, after: after.srcTail, match: after.match };
    // Same animated asset, different frame rate per project.
    const f6 = (await load('F6')).img[0], f20 = (await load('F20')).img[0];
    assert.equal(f6.fps, 6); assert.equal(f20.fps, 20, `second project's animation runs at its own rate ${JSON.stringify(f20)}`);
    const f20tex = await game.evaluate(() => window.HOJA_TEST_PROBE.makerTextures());
    assert.deepEqual(f20tex.anims, ['v061MakerAsset:' + FIRE + '_frames_anim20'], 'old animation removed');
    results.anim = { f6: f6.fps, f20: f20.fps, anims: f20tex.anims };
    // Build-up: 12 alternating loads; total texture count must return to the same value.
    const totals = {};
    for (let i = 0; i < 12; i++) { const n = i % 2 ? 'B' : 'A'; const r = await load(n); (totals[n] ||= []).push(r.tex.total); }
    results.totals = totals;
    for (const [n, t] of Object.entries(totals)) assert.equal(new Set(t).size, 1, `${n}: texture count stable over repeated loads ${t}`);
    assert.deepEqual(errors, []);
  } finally {
    const { writeFile } = await import('node:fs/promises');
    await writeFile(new URL('./maker-texture-results.json', import.meta.url), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
