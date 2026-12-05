// D-2C stabilisation, diagnostic only (not a test). Repeats the maker-leak.test.mjs
// procedure (same projects, same input, same snapshot timing) and records a census of
// every display object at each snapshot, to tell a real leak from an object that only
// exists at that moment. Usage: node verification/phaseD2/stab/diag-maker-leak.mjs [runs] [build]
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../../phase2/harness/node_modules/playwright/index.mjs';
import { markScene, newScene, holdUntil, settle } from '../../phaseD/maker-scene-helpers.mjs';
const MODE = process.env.DIAG_MODE || 'wallclock'; // 'wallclock' = the original test input, 'pos' = position-driven + new-scene wait

const repo = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const RUNS = +(process.argv[2] || 5);
const root = path.resolve(repo, process.argv[3] || 'dist-current-test');
const OUT = process.env.DIAG_OUT || path.join(repo, '.local-evidence/stab/diag-maker-leak.jsonl');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const CENSUS = `(() => { const s = window.__hojaGame.scene.getScenes(true)[0]; return s.children.list.map((o) => ({ type: o.type, key: o.texture ? o.texture.key : null, frame: o.frame ? String(o.frame.name) : null,
  name: o.name || null, x: Math.round(o.x), y: Math.round(o.y), depth: o.depth, visible: o.visible, alpha: +(o.alpha ?? 1).toFixed(2), active: o.active,
  text: o.type === 'Text' ? String(o.text).slice(0, 20) : null, anim: o.anims?.currentAnim?.key || null, tags: Object.keys(o).filter((k) => k.startsWith('__hoja') || k.startsWith('hoja')).slice(0, 6) })); })()`;

const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const launch = () => chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
for (let run = 1; run <= RUNS; run++) {
  const browser = await launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => {
      const AC = window.AudioContext || window.webkitAudioContext; window.__acCount = 0;
      if (AC) { const W = class extends AC { constructor(...a) { super(...a); window.__acCount++; } }; window.AudioContext = W; window.webkitAudioContext = W; }
      const live = new Set(), st = window.setTimeout, ct = window.clearTimeout, si = window.setInterval, ci = window.clearInterval;
      window.setTimeout = function (fn, ms, ...a) { const id = st.call(window, (...b) => { live.delete('t' + id); return typeof fn === 'function' ? fn(...b) : undefined; }, ms, ...a); live.add('t' + id); return id; };
      window.clearTimeout = function (id) { live.delete('t' + id); return ct.call(window, id); };
      window.setInterval = function (...a) { const id = si.apply(window, a); live.add('i' + id); return id; };
      window.clearInterval = function (id) { live.delete('i' + id); return ci.call(window, id); };
      window.__pendingTimers = () => { let t = 0, i = 0; for (const k of live) k[0] === 't' ? t++ : i++; return { timeouts: t, intervals: i }; };
    });
  await ctx.addInitScript(() => { let P; Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => { P = v; try { const st = v.Game.prototype.step; v.Game.prototype.step = function (...a) { window.__hojaGame = this; return st.apply(this, a); }; } catch {} } }); });
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
  await page.locator('#newProject').click();
  const F = 30;
    const PROJECTS = {
      surface: (F) => { const m = map(); m.theme = 'grassland'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }];
        m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 24, y: F - 3, w: 2, h: 2 }, { id: 'e2', type: 'enemy', enemyType: 'ROACH', x: 30, y: F - 3, w: 2, h: 2 },
          { id: 'g1', type: 'gimmick', x: 40, y: F - 7, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 96, speed: 45, radius: 28, embedded: false } },
          { id: 'a1', type: 'asset', assetPath: 'Free/Items/Boxes/Box1/Idle.png', x: 16, y: F - 2, w: 2, h: 2 }, { id: 'a2', type: 'asset', assetPath: 'Free/Traps/Fire/On (16x32).png', x: 50, y: F - 2, w: 1, h: 2, animationFps: 10 }, { id: 's1', type: 'spring', x: 14, y: F - 1, w: 1, h: 1 }]; },
      cave: (F) => { const m = map(); m.theme = 'cave'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }, { id: 'wall', x: 60, y: 10, w: 2, h: 20, kind: 'ground' }];
        m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'MARTIAN', x: 30, y: F - 3, w: 2, h: 2 }, { id: 'a1', type: 'asset', assetPath: 'Free/Background/Pink.png', x: 20, y: F - 4, w: 2, h: 2 }]; },
      water: (F) => { const m = map(); m.theme = 'grassland'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }];
        m.objects = [{ id: 'w1', type: 'water', x: 14, y: F - 4, w: 20, h: 4 }, { id: 'e1', type: 'enemy', enemyType: 'OWL', x: 40, y: F - 8, w: 2, h: 2 }]; },
    };
  let game = null, seq = 0;
  async function load(name) {
    const title = `leak-${name}-${++seq}`;
    await page.evaluate(([t, src, F]) => { project.title = t; (0, eval)('(' + src + ')')(F); refresh(); }, [title, PROJECTS[name].toString(), F]);
    if (MODE === 'pos') await markScene(game);
    if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); }
    else await page.locator('#play').click();
    await game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 800, title, { timeout: 60000 });
    if (MODE === 'pos') await newScene(game, '(t) => window.HOJA_V061_STATUS().project === t && !!window.HOJA_TEST_PROBE.state()', title);
    await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
    await game.waitForTimeout(100);
    if (MODE === 'pos') {
      await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(300); await game.keyboard.up('Period');
      await game.keyboard.up('KeyD');
      try {
      await holdUntil(game, 'KeyD', 330); await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(200); await game.keyboard.up('Period'); await game.keyboard.up('KeyD');
      await holdUntil(game, 'KeyD', 440);
      stops.push((await settle(game)).x);
      } catch (e) { const st = await game.evaluate(() => ({ status: window.HOJA_V061_STATUS(), state: window.HOJA_TEST_PROBE.state(), leak: window.HOJA_TEST_PROBE.leakInfo().children })); await game.screenshot({ path: OUT.replace(/\.jsonl$/, '') + '-stuck-' + name + '.png' }); throw Error(name + ': ' + e.message + ' ' + JSON.stringify(st)); }
      return;
    }
    await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(300); await game.keyboard.up('Period');
    await game.waitForTimeout(900); await game.keyboard.down('Period'); await game.waitForTimeout(200); await game.keyboard.up('Period'); await game.keyboard.up('KeyD');
  }
  const stops = [];
  const cycles = [];
  for (let cycle = 1; cycle <= 5; cycle++) {
    for (const n of ['surface', 'cave', 'water']) await load(n);
    await game.waitForTimeout(1200);
    const at = await game.evaluate(`({ gameNow: window.HOJA_TEST_PROBE.gameNow(), hero: window.HOJA_TEST_PROBE.state(), leak: window.HOJA_TEST_PROBE.leakInfo(), texKeys: window.__hojaGame.textures.getTextureKeys().sort(), census: ${CENSUS} })`);
    // Same census again 1.5 s later: an object that is gone by then was transient.
    await game.waitForTimeout(1500);
    const later = await game.evaluate(`({ texCount: window.__hojaGame.textures.getTextureKeys().length, gameNow: window.HOJA_TEST_PROBE.gameNow(), children: window.__hojaGame.scene.getScenes(true)[0].children.list.length, census: ${CENSUS} })`);
    if (at.census.length !== at.leak.children) throw Error(`census ${at.census.length} != leakInfo ${at.leak.children}`);
    cycles.push({ cycle, texKeys: at.texKeys, children: at.leak.children, tweens: at.leak.tweens, textures: at.leak.textures, hero: at.hero, census: at.census, later });
  }
  const sig = (o) => [o.type, o.key, o.text, o.anim].join('|');
  const count = (list) => list.reduce((m, o) => (m[sig(o)] = (m[sig(o)] || 0) + 1, m), {});
  const base = count(cycles[1].census);
  const diffs = cycles.map((c) => { const m = count(c.census); const d = {}; for (const k of new Set([...Object.keys(m), ...Object.keys(base)])) if ((m[k] || 0) !== (base[k] || 0)) d[k] = (m[k] || 0) - (base[k] || 0); return { cycle: c.cycle, children: c.children, later: c.later.children, textures: c.textures, diffVsCycle2: d }; });
  const [c1, c2, c3, , c5] = cycles;
  const fail = c5.children > Math.max(c1.children, c2.children, c3.children) || c5.textures !== c3.textures;
  fs.appendFileSync(OUT, JSON.stringify({ run, mode: MODE, stops, root: path.relative(repo, root), fail, diffs, cycles }) + '\n');
  console.log(`run ${run} [${MODE}] stops ${stops.join(',')}: children ${cycles.map((c) => c.children).join(',')} later ${cycles.map((c) => c.later.children).join(',')} textures ${cycles.map((c) => c.textures).join(',')}${fail ? '  <-- mismatch' : ''}`);
  for (const d of diffs) if (Object.keys(d.diffVsCycle2).length) console.log('   cycle', d.cycle, JSON.stringify(d.diffVsCycle2));
  await browser.close();
}
 server.closeAllConnections(); server.close();
