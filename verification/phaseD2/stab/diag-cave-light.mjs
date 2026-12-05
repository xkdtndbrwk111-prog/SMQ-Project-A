// D-2C diagnostic only: hero path vs cave lantern light (lazy lit-hero textures)
// on the maker-leak cave map, with the original wall-clock input and with the
// position-driven input. Usage: node verification/phaseD2/stab/diag-cave-light.mjs
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../phase2/harness/node_modules/playwright/index.mjs';
import { installGameHook, markScene, newScene, holdUntil, settle } from '../../phaseD/maker-scene-helpers.mjs';
const repo = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const root = path.join(repo, 'dist-current-test');
const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const F = 30;
const cave = (F) => { const m = map(); m.theme = 'cave'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
  m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }, { id: 'wall', x: 60, y: 10, w: 2, h: 20, kind: 'ground' }];
  m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'MARTIAN', x: 30, y: F - 3, w: 2, h: 2 }, { id: 'a1', type: 'asset', assetPath: 'Free/Background/Pink.png', x: 20, y: F - 4, w: 2, h: 2 }]; };
for (const mode of ['wallclock', 'pos', 'wallclock', 'pos']) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } }); await installGameHook(ctx);
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
  await page.locator('#newProject').click();
  await page.evaluate(([src, F]) => { project.title = 'cave'; (0, eval)('(' + src + ')')(F); refresh(); }, [cave.toString(), F]);
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  await newScene(game, "() => window.HOJA_V061_STATUS().project === 'cave' && !!window.HOJA_TEST_PROBE.state()");
  const samples = []; let stop = false;
  const sampler = (async () => { while (!stop) { try { samples.push(await game.evaluate(() => { const s = window.__hojaGame.scene.getScenes(true)[0]; return { x: Math.round(s.playerBody.x), y: Math.round(s.playerBody.y), k: +(s.lampIntensity || 0).toFixed(3), lights: (s.caveLanterns || []).map((l) => [Math.round(l.x), Math.round(l.y)]), lit: window.__hojaGame.textures.getTextureKeys().filter((k) => k.endsWith('__caveDay')).length, tex: s.hoja.texture.key }; })); } catch {} await game.waitForTimeout(40); } })();
  if (mode === 'pos') { await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(300); await game.keyboard.up('Period'); await game.keyboard.up('KeyD'); await holdUntil(game, 'KeyD', 330); await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(200); await game.keyboard.up('Period'); await game.keyboard.up('KeyD'); await holdUntil(game, 'KeyD', 420); await settle(game); }
  else { await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(300); await game.keyboard.up('Period'); await game.waitForTimeout(900); await game.keyboard.down('Period'); await game.waitForTimeout(200); await game.keyboard.up('Period'); await game.keyboard.up('KeyD'); }
  await game.waitForTimeout(1200); stop = true; await sampler;
  const lit = samples.filter((s) => s.k > 0.005);
  console.log(mode, 'lights', JSON.stringify(samples[0]?.lights), 'x range', Math.min(...samples.map((s) => s.x)), '-', Math.max(...samples.map((s) => s.x)), 'y', Math.min(...samples.map((s) => s.y)), '-', Math.max(...samples.map((s) => s.y)), 'lit samples', lit.length, 'max k', Math.max(0, ...samples.map((s) => s.k)), 'litTex', samples.at(-1).lit, lit.length ? 'lit at x ' + lit[0].x + '..' + lit.at(-1).x : '');
  await ctx.close();
}
await browser.close(); server.closeAllConnections(); server.close();
