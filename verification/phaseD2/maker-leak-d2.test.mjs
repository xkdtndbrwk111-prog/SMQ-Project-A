// Phase D-2F-3: repeated Maker switching WITH the D-2 assets and gimmicks, on
// the LOCAL restricted build (canonical house, VFX and audio really load).
// Same method and the same assertions as phaseD/maker-leak.test.mjs (kept and
// run separately); five projects per cycle x 5 cycles = 25 Play Test loads:
// normal surface, cave, water, weather+lights (winter, snow, street lamps),
// and new gimmicks + ambient sound (rotated spikes, canonical Goal house,
// ambient loops, VFX P17/P26, a death and checkpoint respawn with P29).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const root = path.join(repo, 'dist-current-restricted');
const installed = fs.existsSync(path.join(root, 'restricted/common')) && fs.existsSync(path.join(root, 'restricted/vfx')) && fs.existsSync(path.join(root, 'restricted/audio'));

test('Maker switching x25 with D-2 assets: no growth in listeners, timers, textures, objects, VFX pool, audio or heap', { skip: !installed && 'restricted packs not installed' }, async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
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
        m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'MARTIAN', x: 30, y: F - 3, w: 2, h: 2 }, { id: 'a1', type: 'asset', assetPath: 'Free/Background/Pink.png', x: 20, y: F - 4, w: 2, h: 2 }, { id: 'l1', type: 'maker_lamp', x: 40, y: F - 8, w: 2, h: 8 }]; },
      water: (F) => { const m = map(); m.theme = 'grassland'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }];
        m.objects = [{ id: 'w1', type: 'water', x: 14, y: F - 4, w: 20, h: 4 }, { id: 'e1', type: 'enemy', enemyType: 'OWL', x: 40, y: F - 8, w: 2, h: 2 }]; },
      weather: (F) => { const m = map(); m.theme = 'winter'; m.width = 160; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 160, h: 10, kind: 'ground' }];
        m.objects = [{ id: 'w1', type: 'water', x: 40, y: F - 3, w: 8, h: 3, waterType: 'swim' }, { id: 's1', type: 'spring', x: 20, y: F - 1, w: 1, h: 1 }, { id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 60, y: F - 3, w: 2, h: 2 },
          // Street lamps are placed by hand since 2026-12-08 (no automatic lamps in Maker maps).
          { id: 'l1', type: 'maker_lamp', x: 79, y: F - 8, w: 2, h: 8 }, { id: 'l2', type: 'maker_lamp', x: 119, y: F - 8, w: 2, h: 8 }]; },
      newgim: (F) => { const m = map(); m.theme = 'autumn'; m.width = 120; m.height = 40; m.spawn = { x: 10, y: F };
        m.terrain = [{ id: 'floor', x: 0, y: F, w: 120, h: 10, kind: 'ground' }];
        const S = 'Free/Traps/Spikes/Idle.png';
        m.objects = [{ id: 'k1', type: 'asset', assetPath: S, x: 30, y: F - 1, w: 1, h: 1, collision: 'hazard', spikeDirection: 'left' }, { id: 'k2', type: 'asset', assetPath: S, x: 34, y: F - 6, w: 1, h: 1, collision: 'hazard', spikeDirection: 'down' }, { id: 'k3', type: 'asset', assetPath: S, x: 38, y: F - 1, w: 1, h: 1, collision: 'hazard', spikeDirection: 'right' },
          { id: 'g1', type: 'gimmick', x: 50, y: F - 7, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 96, speed: 45, radius: 28, embedded: false } },
          { id: 'goal', type: 'maker_goal', x: 100, y: F - 1, w: 2, h: 1 }]; },
    };
    let game = null, seq = 0, cdp = null;
    const newgimChecks = [];
    const errors = [];
    const listeners = async () => {
      const out = {};
      for (const expr of ['window', 'document']) { const { result } = await cdp.send('Runtime.evaluate', { expression: expr }); const { listeners: l } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId }); out[expr] = l.length; await cdp.send('Runtime.releaseObject', { objectId: result.objectId }); }
      return out;
    };
    async function load(name) {
      const title = `leak-${name}-${++seq}`;
      await page.evaluate(([t, src, F]) => { project.title = t; (0, eval)('(' + src + ')')(F); refresh(); }, [title, PROJECTS[name].toString(), F]);
      if (!game) { [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]); game.on('pageerror', (e) => errors.push(e.message)); cdp = await game.context().newCDPSession(game); }
      else await page.locator('#play').click();
      await game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 800, title, { timeout: 60000 });
      // Gameplay SFX are muted until the host page sends its audio state (the real parent does, per start).
      await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
      await game.waitForTimeout(100);
      // Play: run right and jump (SFX, dust, landing, water splash, monsters).
      await game.keyboard.down('KeyD'); await game.keyboard.down('Period'); await game.waitForTimeout(300); await game.keyboard.up('Period');
      await game.waitForTimeout(900); await game.keyboard.down('Period'); await game.waitForTimeout(200); await game.keyboard.up('Period'); await game.keyboard.up('KeyD');
      if (name === 'newgim') {
        // Ambient loops, canonical VFX, then a death and checkpoint respawn (P29).
        await game.evaluate(() => { window.HOJA_SOUND.emit('env.waterfall', { x: 200, y: 200 }); window.HOJA_SOUND.emit('env.night'); window.HOJA_SOUND.emit('env.waterfall', { x: 200, y: 200 }); const st = window.HOJA_SOUND.stats(); window.__ambientCheck = { waterfallVoices: st.voices.filter((v) => v.id === 'env.waterfall.loop').length, loopKept: st.loopKept, revive: st.byId['player.revive'] || 0 }; const P = window.HOJA_TEST_PROBE; P.vfxPlay('vfx:P17'); P.vfxPlay('vfx:P26'); P.death(); });
        await game.waitForSelector('#hojaDeathOverlay.is-open', { timeout: 10000 });
        await game.keyboard.press('Enter');
        await game.waitForFunction(() => !window.HOJA_TEST_PROBE.spikeInfo().dying, null, { timeout: 10000 });
        newgimChecks.push(await game.evaluate(() => ({ house: window.HOJA_TEST_PROBE.decorInfo().houses.map((h) => h.asset), zones: window.HOJA_TEST_PROBE.spikeInfo().zones.length, vfx: window.HOJA_VFX.stats(), ambient: window.__ambientCheck, reviveAfter: window.HOJA_SOUND.stats().byId['player.revive'] || 0 })));
        await game.waitForTimeout(600);
      }
    }
    const snapshot = async () => {
      await game.waitForTimeout(1200); // let short effects finish
      await cdp.send('HeapProfiler.collectGarbage');
      const heap = +((await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576).toFixed(2);
      const g = await game.evaluate(() => ({ ...window.HOJA_TEST_PROBE.leakInfo(), audioContexts: window.__acCount, pending: window.__pendingTimers(), makerTextures: window.HOJA_TEST_PROBE.makerTextures().keys.length }));
      return { heap, ...g, listeners: await listeners() };
    };
    for (let cycle = 1; cycle <= 5; cycle++) {
      for (const n of ['surface', 'cave', 'weather', 'newgim', 'water']) await load(n);
      // Same last project each cycle (water), so per-scene counts are comparable.
      const s = await snapshot(); s.cycle = cycle; results.cycles.push(s);
    }
    const [c1, c2, c3, , c5] = results.cycles;
    // Exact: these do not depend on what short effect happens to be on screen.
    const same = ['scenes', 'timers', 'anims', 'makerTextures', 'gameListeners', 'sceneListeners', 'inputListeners', 'keyboardListeners', 'audioContexts'];
    for (const k of same) assert.equal(c5[k], c2[k], `${k}: cycle 2 ${c2[k]} vs cycle 5 ${c5[k]}`);
    // Textures: created lazily on first use, then flat.
    assert.equal(c5.textures, c3.textures, `textures flat after warm-up: cycle 3 ${c3.textures} vs cycle 5 ${c5.textures}`);
    // Display objects/tweens/voices vary by a transient effect or the idle sleep 'Z' at
    // snapshot time; they must stay inside the range of the first three cycles (no trend).
    for (const k of ['children', 'tweens', 'soundVoices']) assert.ok(c5[k] <= Math.max(c1[k], c2[k], c3[k]), `${k}: cycle 5 ${c5[k]} within cycles 1-3 ${[c1[k], c2[k], c3[k]]}`);
    assert.deepEqual(c5.listeners, c2.listeners, 'window/document listeners');
    assert.ok(c5.pending.intervals <= c2.pending.intervals, `setInterval: ${c2.pending.intervals} -> ${c5.pending.intervals}`);
    assert.ok(c5.pending.timeouts <= c2.pending.timeouts + 2, `pending setTimeout: ${c2.pending.timeouts} -> ${c5.pending.timeouts}`);
    assert.equal(c5.pool?.live ?? 0, 0, 'no pooled effect left live');
    // Two exist from the first load (Phaser's sound manager + audio.js); none may be added per load.
    assert.equal(c5.audioContexts, c1.audioContexts, `no new AudioContext per load (${c1.audioContexts} -> ${c5.audioContexts})`);
    assert.ok(c5.soundPlayed > c2.soundPlayed, 'sound actually played during the cycles');
    assert.ok(c5.heap - c2.heap < 3, `JS heap after GC: ${c2.heap} -> ${c5.heap} MB`);
    // The D-2 content really ran in every cycle.
    results.newgim = newgimChecks;
    assert.equal(newgimChecks.length, 5);
    for (const c of newgimChecks) { assert.equal(c.zones, 3); assert.deepEqual(c.house, ['common:c07/house/autumn']); }
    assert.ok(newgimChecks[4].vfx.played > newgimChecks[0].vfx.played, 'VFX played each cycle');
    assert.equal(newgimChecks[4].vfx.missingTexture, 0);
    // D-2 sound restraint: the repeated waterfall request keeps ONE loop (kept, not doubled),
    // and the checkpoint revive plays its canonical cue once per respawn.
    for (const c of newgimChecks) { assert.equal(c.ambient.waterfallVoices, 1, 'one waterfall loop'); assert.equal(c.reviveAfter, c.ambient.revive + 1, 'player.revive once per respawn'); }
    assert.ok(newgimChecks[4].ambient.loopKept > newgimChecks[0].ambient.loopKept, 'repeated loop requests kept');
    assert.deepEqual(errors, []);
  } finally {
    fs.writeFileSync(path.join(repo, 'verification/phaseD2/maker-leak-d2-results.json'), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
