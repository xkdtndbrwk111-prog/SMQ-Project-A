// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase D-1 (supervisor review §2): every Adaptive Quality level keeps
// collision, hazards, attack telegraphs, Hoja and monster behaviour and the HUD.
//
// 1. Static audit: only decorative call sites read HOJA_QUALITY; no gameplay
//    module (enemies, gimmicks, physics, input, HUD) reads it.
// 2. Runtime: at each level one synthetic-timestamp 60 Hz timeline (probe
//    driveScript with restart and a FIXED start clock) gives frame-by-frame
//    IDENTICAL Hoja and monster traces, the same physics bodies/colliders,
//    monsters and hazard deaths, and a visible HUD. High runs twice first to
//    show the timeline is deterministic. (With a real-time start, runs differ
//    by a frame phase even at the same level; the fixed start removes that.)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const web = path.join(repo, 'web/current');
const root = path.join(repo, 'dist-current-restricted');
const LEVELS = ['high', 'medium', 'low', 'minimal'];
const results = {};

test('static audit: HOJA_QUALITY is read only by decorative code', () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else if (/\.(js|html)$/.test(e.name)) files.push(f); } };
  walk(web);
  const readers = files.filter((f) => !f.endsWith(path.join('js', 'perf', 'quality.js')) && /HOJA_QUALITY\s*[.?]/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(web, f)).sort();
  results.readers = readers;
  // frame-monitor feeds it; sound-mixer reads ambientSound (decorative ambience only); arcade.html decorative sites.
  assert.deepEqual(readers, ['arcade.html', 'js/audio/sound-mixer.js']);
  const html = fs.readFileSync(path.join(web, 'arcade.html'), 'utf8');
  const names = [...html.matchAll(/HOJA_QUALITY\.(?:count|countRandom|factor)\('([a-zA-Z]+)'/g)].map((m) => m[1]);
  results.arcadeNames = [...new Set(names)].sort();
  assert.deepEqual(results.arcadeNames, ['bgAnimation', 'decorParticles', 'moveDust', 'splash']);
  // applyDecorQuality reads weather + halo through a local alias.
  const decor = html.match(/applyDecorQuality\(\)\{[\s\S]*?\n {2}\}/)[0];
  assert.deepEqual([...decor.matchAll(/Q\.(?:count|factor)\('([a-zA-Z]+)'/g)].map((m) => m[1]).sort(), ['halo', 'weather']);
  const mixer = fs.readFileSync(path.join(web, 'js/audio/sound-mixer.js'), 'utf8');
  assert.deepEqual([...new Set([...mixer.matchAll(/factor\('([a-zA-Z]+)'\)/g)].map((m) => m[1]))], ['ambientSound']);
  // Gameplay modules never read it.
  for (const f of files.filter((f) => /[\\/]js[\\/](enemies|gimmicks|physics|input|keyboard|hud|moving|crumbles)/.test(f))) assert.ok(!/HOJA_QUALITY/.test(fs.readFileSync(f, 'utf8')), f);
});

test('runtime: identical gameplay, hazards and HUD at high/medium/low/minimal', async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
    await page.locator('#newProject').click();
    const F = 30;
    await page.evaluate((F) => { const m = map(); m.theme = 'grassland'; m.height = 40; m.width = 200; m.spawn = { x: 20, y: F };
      m.terrain = [{ id: 'floor', x: 0, y: F, w: 200, h: 10, kind: 'ground' }, { id: 'wall', x: 120, y: 10, w: 4, h: F - 10, kind: 'ground' }];
      m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 34, y: F - 3, w: 2, h: 2 }, { id: 'e2', type: 'enemy', enemyType: 'ROACH', x: 40, y: F - 3, w: 2, h: 2 }, { id: 'e3', type: 'enemy', enemyType: 'MARTIAN', x: 48, y: F - 3, w: 2, h: 2 }, { id: 'e4', type: 'enemy', enemyType: 'ROBOT', x: 56, y: F - 3, w: 2, h: 2 },
        { id: 'g1', type: 'gimmick', x: 70, y: F - 6, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 96, speed: 45, radius: 28, embedded: false } },
        { id: 'g2', type: 'gimmick', x: 90, y: F - 3, w: 2, h: 2, gimmick: { kind: 'flame' } },
        { id: 'sp', type: 'asset', assetPath: 'Free/Traps/Spikes/Idle.png', x: 100, y: F - 1, w: 1, h: 1, collision: 'hazard' }];
      refresh(); }, F);
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 2500, null, { timeout: 60000 });
    const out = {};
    let seq = 0;
    const SEQ = process.env.HOJA_QI_SEQ ? process.env.HOJA_QI_SEQ.split(',') : ['high', 'high', 'medium', 'low', 'minimal'];
    for (const lvl of SEQ) {
      // Fresh import each run: a restart inside one project keeps defeated monsters.
      const title = `inv-${lvl}-${++seq}`;
      await page.evaluate((t) => { project.title = t; refresh(); }, title);
      await page.locator('#play').click();
      await game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.worldInfo().deaths === 0, title, { timeout: 60000 });
      await game.evaluate((l) => window.HOJA_QUALITY.setManual(l), lvl);
      // One synthetic timeline from a FIXED clock value: restart the scene, let
      // monsters run 2.5 s with Hoja idle, then Hoja runs right through the
      // monsters and hazards, jumping. The fixed start removes the frame-phase
      // difference a real-time start would add.
      const run = await game.evaluate(() => window.HOJA_TEST_PROBE.driveScript(1000 / 60, 6500, [{ t: 2500, type: 'down', key: 'right' }, { t: 2900, type: 'down', key: 'jump' }, { t: 3400, type: 'up', key: 'jump' }, { t: 4100, type: 'down', key: 'jump' }, { t: 4600, type: 'up', key: 'jump' }, { t: 6490, type: 'up', key: 'right' }], { restart: true, t0: 1e9, warmMs: 0, enemies: true }));
      const world = await game.evaluate(() => { const W = window.HOJA_TEST_PROBE.worldInfo();
        const hud = document.getElementById('scoreHud'), cs = hud && getComputedStyle(hud);
        return { level: window.HOJA_QUALITY.level, bodies: W.bodies, staticBodies: W.staticBodies, colliders: W.colliders, enemies: W.enemies,
          hud: !!hud && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0 && hud.getBoundingClientRect().height > 0 }; });
      const ai = { trace: run.trace }, hero = run;
      const st = await game.evaluate(() => window.HOJA_TEST_PROBE.worldInfo());
      const key = out[lvl] ? lvl + seq : lvl;
      out[key] = { ...world, ai: ai.trace.map((s) => s.en), heroTrace: hero.trace.map((s) => [s.x, s.y, s.gr]), deaths: st.deaths, dying: st.dying };
    }
    const sum = (o) => ({ level: o.level, bodies: o.bodies, staticBodies: o.staticBodies, colliders: o.colliders, enemies: o.enemies, hud: o.hud, aiFrames: o.ai.length, heroEnd: o.heroTrace.at(-1), deaths: o.deaths });
    const first = Object.values(out)[0];
    const diffAt = (a, b) => { const n = Math.max(a.length, b.length); for (let i = 0; i < n; i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return i; return -1; };
    // Largest per-frame position gap to another run (frames aligned from the start).
    const gap = (a, b, f) => { let m = 0; for (let i = 0; i < Math.min(a.length, b.length); i++) m = Math.max(m, f(a[i], b[i])); return +m.toFixed(1); };
    const heroGap = (a, b) => gap(a, b, (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]));
    const aiGap = (a, b) => gap(a, b, (p, q) => Math.max(...p.map((e, k) => q[k] ? Math.hypot(e[0] - q[k][0], e[1] - q[k][1]) : Infinity)));
    results.levels = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { ...sum(v), aiDiffFrom1st: diffAt(v.ai, first.ai), heroDiffFrom1st: diffAt(v.heroTrace, first.heroTrace), heroGapPx: heroGap(v.heroTrace, first.heroTrace), aiGapPx: aiGap(v.ai, first.ai), aiEnd: v.ai.at(-1) }]));
    if (process.env.HOJA_QI_SEQ) return;
    const ref = out.high;
    assert.ok(ref.ai.length > 300 && ref.ai[0].length === 4, 'four monsters traced');
    assert.ok(ref.deaths >= 1, 'the script really reaches a monster/hazard (collision live)');
    for (const [k, o] of Object.entries(out)) {
      assert.equal(o.level, k.replace(/\d+$/, ''), `${k}: level applied`);
      assert.ok(o.hud, `${k}: HUD visible`);
      for (const f of ['bodies', 'staticBodies', 'colliders', 'enemies', 'deaths']) assert.equal(o[f], ref[f], `${k}: ${f} same as high`);
      assert.deepEqual(o.ai, ref.ai, `${k}: monster positions identical to high every frame`);
      assert.deepEqual(o.heroTrace, ref.heroTrace, `${k}: Hoja movement and collisions identical to high every frame`);
    }
    for (const l of LEVELS) assert.ok(out[l], `level ${l} was run`);
    assert.deepEqual(errors, []);
    await game.evaluate(() => window.HOJA_QUALITY.setManual(null));
  } finally {
    fs.writeFileSync(path.join(repo, 'verification/phaseD/quality-invariance-results.json'), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
