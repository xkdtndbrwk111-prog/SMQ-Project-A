// Phase D-2F-2: gameplay identity at every quality level WITH the D-2
// decoration and gimmicks active. Same method as phaseD/quality-invariance
// (synthetic 60 Hz timeline from a fixed clock, frame-by-frame traces), on the
// LOCAL restricted build so the canonical theme house, P29 respawn VFX and
// canonical sounds are really loaded, with the new rotated spikes on the route.
// Any difference in Hoja/monster traces, bodies, colliders, deaths or HUD
// between levels is a FAIL.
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
const installed = fs.existsSync(path.join(root, 'restricted/common')) && fs.existsSync(path.join(root, 'restricted/vfx'));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
const results = {};

test('runtime (restricted build, D-2 features): identical gameplay at high/medium/low/minimal', { skip: !installed && 'restricted packs not installed' }, async () => {
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } }); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function');
    await page.locator('#newProject').click();
    const F = 30;
    await page.evaluate((F) => { const m = map(); m.theme = 'winter'; m.height = 40; m.width = 200; m.spawn = { x: 20, y: F };
      m.terrain = [{ id: 'floor', x: 0, y: F, w: 200, h: 10, kind: 'ground' }, { id: 'wall', x: 120, y: 10, w: 4, h: F - 10, kind: 'ground' }];
      const S = 'Free/Traps/Spikes/Idle.png';
      m.objects = [{ id: 'e1', type: 'enemy', enemyType: 'JUMPY', x: 34, y: F - 3, w: 2, h: 2 }, { id: 'e2', type: 'enemy', enemyType: 'ROACH', x: 40, y: F - 3, w: 2, h: 2 }, { id: 'e3', type: 'enemy', enemyType: 'MARTIAN', x: 48, y: F - 3, w: 2, h: 2 }, { id: 'e4', type: 'enemy', enemyType: 'ROBOT', x: 56, y: F - 3, w: 2, h: 2 },
        { id: 'g1', type: 'gimmick', x: 70, y: F - 6, w: 4, h: 4, gimmick: { kind: 'saw', axis: 'x', distance: 96, speed: 45, radius: 28, embedded: false } },
        { id: 'g2', type: 'gimmick', x: 90, y: F - 3, w: 2, h: 2, gimmick: { kind: 'flame' } },
        { id: 'sp', type: 'asset', assetPath: S, x: 100, y: F - 1, w: 1, h: 1, collision: 'hazard' },
        { id: 'spL', type: 'asset', assetPath: S, x: 27, y: F - 1, w: 1, h: 1, collision: 'hazard', spikeDirection: 'left' },
        { id: 'spD', type: 'asset', assetPath: S, x: 30, y: F - 5, w: 1, h: 1, collision: 'hazard', spikeDirection: 'down' },
        { id: 'spR', type: 'asset', assetPath: S, x: 119, y: F - 1, w: 1, h: 1, collision: 'hazard', spikeDirection: 'right' },
        mkObj('maker_goal', 150, F - 1)];
      refresh(); }, F);
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 2500, null, { timeout: 60000 });
    const out = {};
    let seq = 0;
    for (const lvl of ['high', 'high', 'medium', 'low', 'minimal']) {
      const title = `inv2-${lvl}-${++seq}`;
      await page.evaluate((t) => { project.title = t; refresh(); }, title);
      await page.locator('#play').click();
      await game.waitForFunction((t) => window.HOJA_V061_STATUS?.().project === t && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.worldInfo().deaths === 0, title, { timeout: 60000 });
      await game.evaluate((l) => window.HOJA_QUALITY.setManual(l), lvl);
      const run = await game.evaluate(() => window.HOJA_TEST_PROBE.driveScript(1000 / 60, 6500, [{ t: 2500, type: 'down', key: 'right' }, { t: 2900, type: 'down', key: 'jump' }, { t: 3400, type: 'up', key: 'jump' }, { t: 4100, type: 'down', key: 'jump' }, { t: 4600, type: 'up', key: 'jump' }, { t: 6490, type: 'up', key: 'right' }], { restart: true, t0: 1e9, warmMs: 0, enemies: true }));
      const world = await game.evaluate(() => { const W = window.HOJA_TEST_PROBE.worldInfo();
        const hud = document.getElementById('scoreHud'), cs = hud && getComputedStyle(hud);
        return { level: window.HOJA_QUALITY.level, bodies: W.bodies, staticBodies: W.staticBodies, colliders: W.colliders, enemies: W.enemies, deaths: W.deaths,
          hud: !!hud && cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0 && hud.getBoundingClientRect().height > 0,
          spikes: window.HOJA_TEST_PROBE.spikeInfo(), decor: window.HOJA_TEST_PROBE.decorInfo() }; });
      out[out[lvl] ? lvl + seq : lvl] = { ...world, ai: run.trace.map((s) => s.en), heroTrace: run.trace.map((s) => [s.x, s.y, s.gr]) };
    }
    const ref = out.high;
    const diffAt = (a, b) => { for (let i = 0; i < Math.max(a.length, b.length); i++) if (JSON.stringify(a[i]) !== JSON.stringify(b[i])) return i; return -1; };
    results.levels = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, { level: v.level, bodies: v.bodies, staticBodies: v.staticBodies, colliders: v.colliders, enemies: v.enemies, deaths: v.deaths, hud: v.hud,
      frames: v.ai.length, heroEnd: v.heroTrace.at(-1), aiDiffFromHigh: diffAt(v.ai, ref.ai), heroDiffFromHigh: diffAt(v.heroTrace, ref.heroTrace),
      spikeZones: v.spikes.zones.length, houses: v.decor.houses.map((h) => h.asset), vfx: v.decor.vfx }]));
    assert.ok(ref.ai.length > 300 && ref.ai[0].length === 4, 'four monsters traced');
    assert.ok(ref.deaths >= 1, 'the route reaches a hazard (collision live)');
    assert.equal(ref.spikes.zones.length, 3, 'three rotated spike hazards present');
    assert.equal(ref.decor.houses[0].asset, 'common:c07/house/winter', 'canonical decoration really active');
    for (const [k, o] of Object.entries(out)) {
      assert.equal(o.level, k.replace(/\d+$/, ''), `${k}: level applied`);
      assert.ok(o.hud, `${k}: HUD visible`);
      for (const f of ['bodies', 'staticBodies', 'colliders', 'enemies', 'deaths']) assert.equal(o[f], ref[f], `${k}: ${f} same as high`);
      assert.deepEqual(o.spikes.zones, ref.spikes.zones, `${k}: spike hazards same as high`);
      assert.deepEqual(o.ai, ref.ai, `${k}: monster positions identical to high every frame`);
      assert.deepEqual(o.heroTrace, ref.heroTrace, `${k}: Hoja movement and collisions identical to high every frame`);
    }
    assert.deepEqual(errors, []);
    await game.evaluate(() => window.HOJA_QUALITY.setManual(null));
  } finally {
    fs.writeFileSync(path.join(repo, 'verification/phaseD2/quality-invariance-d2-results.json'), JSON.stringify(results, null, 1) + '\n');
    await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r));
  }
});
