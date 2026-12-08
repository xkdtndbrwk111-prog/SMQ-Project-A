// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 (supervisor review §4): repeated Maker switching must not leak.
// 15 Play Test loads into one game window, cycling three different projects
// (surface with monsters/gimmicks/assets, cave, water), each played for ~1.5 s
// so SFX, dust/VFX pools, timers and tweens are exercised. After each cycle:
// window/document listeners (CDP), scene timers/tweens/anims/emitter
// listeners, textures, display objects, pool, sound voices, AudioContexts,
// pending setTimeout/setInterval, JS heap after GC. Counts must not grow
// cycle over cycle once warm (cycle 2 vs cycle 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { installGameHook, markScene, newScene, runRight } from './maker-scene-helpers.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const root = path.join(repo, 'dist-current-restricted');

test('Maker switching x15: no growth in listeners, timers, textures, objects, VFX pool, audio or heap', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const results = { cycles: [] };
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    // Test-only instrumentation: count AudioContexts and pending timers.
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
    await installGameHook(ctx); // D-2C: new-scene wait and object census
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
    let game = null, seq = 0, cdp = null;
    const errors = [];
    const listeners = async () => {
      const out = {};
      for (const expr of ['window', 'document']) { const { result } = await cdp.send('Runtime.evaluate', { expression: expr }); const { listeners: l } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId }); out[expr] = l.length; await cdp.send('Runtime.releaseObject', { objectId: result.objectId }); }
      return out;
    };
    async function load(name) {
      const title = `leak-${name}-${++seq}`;
      await page.evaluate(([t, src, F]) => { project.title = t; (0, eval)('(' + src + ')')(F); refresh(); }, [title, PROJECTS[name].toString(), F]);
      await markScene(game);
      if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); game.on('pageerror', (e) => errors.push(e.message)); cdp = await game.context().newCDPSession(game); }
      else await page.locator('#play').click();
      await game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 800, title, { timeout: 60000 });
      // D-2C: the status names the new project before startStage() restarts the scene;
      // wait for the new scene itself, or input can start in the old one.
      await newScene(game, '(t) => window.HOJA_V061_STATUS().project === t && !!window.HOJA_TEST_PROBE.state()', title);
      // Gameplay SFX are muted until the host page sends its audio state (the real parent does, per start).
      await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
      await game.waitForTimeout(100);
      // Play: run right and jump (SFX, dust, landing, water splash, monsters).
      // D-2C: driven by the hero's map position, not by wall-clock key holds. Holding keys
      // for fixed times made the hero stop anywhere in x 487-543, across the water map
      // owl's wake distance (|dx| < 150 from x 656 -> hero x > 506): the owl woke in some
      // cycles only, and its telegraph objects were on screen at the snapshot. The water
      // map (where the snapshot is taken) must reach its stop position.
      const r = await runRight(game, { jumps: [{ atX: null, holdMs: 300 }, { atX: 330, holdMs: 200 }], stopX: 420, strict: name === 'water' });
      stops.push({ name, ...r });
    }
    const stops = [];
    const snapshot = async () => {
      await game.waitForTimeout(1200); // let short effects finish
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(2);
      const g = await game.evaluate(() => ({ ...window.HOJA_TEST_PROBE.leakInfo(), audioContexts: window.__acCount, pending: window.__pendingTimers(), makerTextures: window.HOJA_TEST_PROBE.makerTextures().keys.length }));
      // D-2C: object and texture census by lifecycle (see the assertions below).
      Object.assign(g, await game.evaluate(() => {
        const s = window.__hojaGame.scene.getScenes(true)[0], tm = window.__hojaGame.textures, keys = tm.getTextureKeys();
        const pooledFree = s.children.list.filter((o) => o.__hojaPoolKey && !o.active).length;
        const ps = window.HOJA_POOL.stats(s), pools = Object.values(ps.pools || {});
        const lit = keys.filter((k) => /__caveDay$/.test(k)).sort(), heroFrames = keys.filter((k) => /^hoja_(IDLE|WALK|RUN|JUMP|SIT|break)_\d+$/.test(k));
        return { hero: window.HOJA_TEST_PROBE.state(), nonPooled: s.children.list.length - s.children.list.filter((o) => o.__hojaPoolKey).length, pooledFree,
          poolFree: pools.reduce((n, p) => n + p.free, 0), poolCap: pools.reduce((n, p) => n + p.cap, 0),
          litCache: lit, heroFrames: heroFrames.length, texturesExceptLitCache: keys.length - lit.length };
      }));
      return { heap, ...g, listeners: await listeners() };
    };
    for (let cycle = 1; cycle <= 5; cycle++) {
      for (const n of ['surface', 'cave', 'water']) await load(n);
      // Same last project each cycle (water), so per-scene counts are comparable.
      const s = await snapshot(); s.cycle = cycle; results.cycles.push(s);
    }
    results.stops = stops;
    const [c1, c2, c3, c4, c5] = results.cycles;
    // Exact: these do not depend on what short effect happens to be on screen.
    const same = ['scenes', 'timers', 'anims', 'makerTextures', 'gameListeners', 'sceneListeners', 'inputListeners', 'keyboardListeners', 'audioContexts'];
    for (const k of same) assert.equal(c5[k], c2[k], `${k}: cycle 2 ${c2[k]} vs cycle 5 ${c5[k]}`);
    // Textures: created lazily on first use, then flat.
    // D-2C: the cave lantern lit-hero frames ('hoja_<frame>__caveDay') are a lazy cache,
    // one per hero frame, created when that frame is first shown inside lantern light. In a
    // Maker cave the lanterns come from the boot-time random cave (finding, not changed
    // here), so which frames get lit, and in which cycle, is random. That cache is checked
    // exactly against its bound; every other texture keeps the original warm-up check.
    assert.equal(c5.texturesExceptLitCache, c3.texturesExceptLitCache, `textures (except the lit-hero cache) flat after warm-up: cycle 3 ${c3.texturesExceptLitCache} vs cycle 5 ${c5.texturesExceptLitCache}`);
    for (const c of results.cycles) {
      assert.ok(c.litCache.length <= c.heroFrames, `lit-hero cache within one per hero frame: ${c.litCache.length} <= ${c.heroFrames}`);
      assert.ok(c.litCache.every((k) => /^hoja_(IDLE|WALK|RUN|JUMP|SIT|break)_\d+__caveDay$/.test(k)), `lit-hero cache keys: ${c.litCache}`);
    }
    for (let i = 1; i < results.cycles.length; i++) assert.ok(results.cycles[i - 1].litCache.every((k) => results.cycles[i].litCache.includes(k)), 'lit-hero cache entries are kept, never re-created');
    // Display objects. D-2C: the original check (children within cycles 1-3) counted the
    // dust pool's idle objects, which stay hidden in the display list for reuse: their
    // number is the scene's peak of simultaneous dust (7 or 10 in identical runs), and the
    // pool is dropped with the scene. Objects outside the pool must now be EXACTLY equal
    // in cycles 2-5; idle pool objects must be the pool's own free list, within its cap.
    for (const c of [c3, c4, c5]) assert.equal(c.nonPooled, c2.nonPooled, `display objects outside the pool: cycle 2 ${c2.nonPooled} vs cycle ${c.cycle} ${c.nonPooled}`);
    for (const c of results.cycles) { assert.equal(c.pooledFree, c.poolFree, `cycle ${c.cycle}: hidden pool objects are the pool's free list`); assert.ok(c.poolFree <= c.poolCap, `cycle ${c.cycle}: pool within cap`); }
    // Tweens/voices vary by a transient effect or the idle sleep 'Z' at snapshot time;
    // they must stay inside the range of the first three cycles (no trend).
    for (const k of ['tweens', 'soundVoices']) assert.ok(c5[k] <= Math.max(c1[k], c2[k], c3[k]), `${k}: cycle 5 ${c5[k]} within cycles 1-3 ${[c1[k], c2[k], c3[k]]}`);
    assert.deepEqual(c5.listeners, c2.listeners, 'window/document listeners');
    assert.ok(c5.pending.intervals <= c2.pending.intervals, `setInterval: ${c2.pending.intervals} -> ${c5.pending.intervals}`);
    assert.ok(c5.pending.timeouts <= c2.pending.timeouts + 2, `pending setTimeout: ${c2.pending.timeouts} -> ${c5.pending.timeouts}`);
    assert.equal(c5.pool?.live ?? 0, 0, 'no pooled effect left live');
    // Two exist from the first load (Phaser's sound manager + audio.js); none may be added per load.
    assert.equal(c5.audioContexts, c1.audioContexts, `no new AudioContext per load (${c1.audioContexts} -> ${c5.audioContexts})`);
    assert.ok(c5.soundPlayed > c2.soundPlayed, 'sound actually played during the cycles');
    assert.ok(c5.heap - c2.heap < 3, `JS heap after GC: ${c2.heap} -> ${c5.heap} MB`);
    assert.deepEqual(errors, []);
  } finally {
    fs.writeFileSync(path.join(repo, 'verification/phaseD/maker-leak-results.json'), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
