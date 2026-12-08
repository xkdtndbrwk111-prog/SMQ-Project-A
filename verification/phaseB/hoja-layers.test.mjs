// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// Phase B: Hoja eyeless body + independent eye layer, lighting and Maker time of day.
// Real browser (Playwright, headless Chrome/SwiftShader) against dist-current-test.
// Oracle for daylight identity: HOJA-GAME-ASSETS original eyed sheets (and, for
// expressions, the approved verifier's own oracle overlays). Overlays are NEVER
// shipped or used by the game; they only serve as the reference here.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { decodePng } from '../../tools/assets/png.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const ASSETS = path.resolve(process.env.HOJA_ASSETS_DIR || path.join(repo, '../HOJA-GAME-ASSETS'));
const haveAssets = fs.existsSync(path.join(ASSETS, 'registry/hoja_eye_layers.json'));
const shots = path.join(repo, 'verification/phaseB/screenshots'); fs.mkdirSync(shots, { recursive: true });
const MOTIONS = { IDLE: 'idle', WALK: 'walk', RUN: 'run', JUMP: 'jump', SIT: 'sit', break: 'break' };
const EXPR = [null, 'straight face2', 'straight face copy', 'smile', 'angry', 'twinkle1', 'twinkle2', 'twinkle3', 'close eye', 'heart'];
const b64 = (s) => Buffer.from(s, 'base64');
// Known-good water/bank layout (maker-water-exit): left bank, pool, right bank.
// Approved Maker bottom rule (2026-12-08): the runtime map ends 3 tiles below the
// ground under the spawn. With the spawn on a Y 15 bank the 12-tile-deep pool was
// past the boundary (Y 18), the game refused the map and these tests silently ran
// on the popup's built-in boot stage. Hoja must start on land, so the land left of
// the pool is now low ground at the pool floor (Y 27 -> boundary 30) with a 2-tile
// bank wall holding the pool; pool, right bank and basin are unchanged. The spawn
// is at x 2: the game auto-placed a street lamp on the pool floor (bulb at 208,326)
// and at x 4 on the low ground Hoja would be 167 px from it (light radius 175), so
// the day/sunset/night comparison spot would no longer be unlit as it was before.
// Street lamps are placed by hand since 2026-12-08: the same lamp is now a maker_lamp
// at the same spot (centre x 208, ground 432 -> bulb 208,326), so the scene is unchanged.
const labMap = (id, theme, extra = {}) => ({ id, name: id, theme, hojaGroundStyle: 'seasonal', width: 64, height: 32, spawn: { x: 2, y: 27 },
  terrain: [{ id: 'l', kind: 'ground', x: 0, y: 27, w: 8, h: 5 }, { id: 'lb', kind: 'ground', x: 8, y: 15, w: 2, h: 17 }, { id: 'r', kind: 'ground', x: 20, y: 15, w: 44, h: 17 }, { id: 'b', kind: 'ground', x: 10, y: 27, w: 10, h: 5 }],
  objects: [{ id: 'pool', type: 'water', waterType: 'swim', x: 10, y: 15, w: 10, h: 12, collision: 'pass' }, ...(theme === 'cave' ? [] : [{ id: 'lamp', type: 'maker_lamp', x: 12, y: 19, w: 2, h: 8 }])], events: [], ...extra });
// The surface lab map uses a hand-placed street lamp, so the project is stamped 6105 with env:street_lamp (as the Maker saves it).
const project = { format: 'HOJA_MAKER_PROJECT', schemaVersion: 6105, requiredFeatures: ['env:street_lamp'], title: 'Hoja lab', maps: [labMap('lab', 'grassland'), labMap('labcave', 'cave')] };

async function start() {
  const root = path.join(repo, 'dist-current-restricted');
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  await p.locator('#newProject').click();
  const close = async () => { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { p, errors, close };
}
async function launch(p, proj, errors) {
  await p.evaluate((v) => { importJson(structuredClone(v)); }, proj);
  const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
  g.on('pageerror', (e) => errors.push('GAME ' + e.message));
  // The popup boots the built-in stage first; wait for the rebuilt Maker scene.
  await g.waitForFunction(() => { try { return HOJA_V061_STATUS().makerMode === true && HOJA_TEST_PROBE.stageReady() && !!HOJA_TEST_PROBE.hojaLayerState()?.eye; } catch { return false; } }, null, { timeout: 40000 });
  await bannerGone(g);
  await g.waitForTimeout(600);
  return g;
}
const settle = (g, ms = 350) => g.waitForTimeout(ms);
// The stage-name banner (screen space, ~1.75 s after each stage start) can cover
// Hoja's screen position; render samples are taken only after it has faded.
const bannerGone = (g) => g.waitForFunction(() => { try { return (HOJA_TEST_PROBE.sceneRef().stageBanner?.alpha ?? 0) === 0; } catch { return false; } }, null, { timeout: 10000 });
async function pose(g, cfg) { await g.evaluate((c) => HOJA_TEST_PROBE.hojaLab(c), cfg); await settle(g); return g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState()); }
async function comp(g, group, i, e) { const r = await g.evaluate(([a, b, c]) => HOJA_TEST_PROBE.hojaLayerComposite(a, b, c), [group, i, e]); return { rgba: b64(r.rgba), eye: r.eye && b64(r.eye) }; }

test('B-1 daylight: every motion x frame x expression equals the approved original exactly', { skip: haveAssets ? false : 'BLOCKED: HOJA-GAME-ASSETS checkout not found' }, async () => {
  const { p, errors, close } = await start();
  try {
    const g = await launch(p, project, errors);
    await pose(g, { freeze: true, timeOfDay: 'day', motion: 'IDLE', frame: 0 });
    const frames = await g.evaluate(() => HOJA_TEST_PROBE.hojaLabFrames());
    let combos = 0, bad = [];
    for (const [G, m] of Object.entries(MOTIONS)) {
      const base = decodePng(fs.readFileSync(path.join(ASSETS, `graphics/characters/hoja/${m}.png`)));
      assert.equal(base.width / 64, frames[G], `${G} frame count`);
      for (const e of EXPR) {
        const ov = e && decodePng(fs.readFileSync(path.join(ASSETS, `graphics/characters/hoja/eyes/overlays/${m}/${e.replace(/ /g, '_')}.png`)));
        for (let i = 0; i < frames[G]; i++) {
          const got = (await comp(g, G, i, e)).rgba; let diff = 0;
          for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
            const s = (y * base.width + i * 64 + x) * 4, o = (y * 64 + x) * 4;
            const src = ov && ov.rgba[s + 3] ? ov.rgba : base.rgba;
            for (let c = 0; c < 4; c++) if (got[o + c] !== src[s + c]) diff++;
          }
          combos++; if (diff) bad.push(`${G}[${i}] ${e || 'default'}: ${diff}`);
        }
      }
    }
    const sleep = decodePng(fs.readFileSync(path.join(ASSETS, 'graphics/characters/hoja/sleep.png')));
    for (let i = 0; i < frames.SLEEP; i++) {
      const got = (await comp(g, 'SLEEP', i, null)).rgba; let diff = 0;
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) for (let c = 0; c < 4; c++) if (got[(y * 64 + x) * 4 + c] !== sleep.rgba[(y * sleep.width + i * 64 + x) * 4 + c]) diff++;
      if (diff) bad.push(`SLEEP[${i}]: ${diff}`);
    }
    assert.equal(combos, 270);
    assert.deepEqual(bad, []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-2 sunset, night, cave: body and eyes receive the identical palette transform (canvas level)', async () => {
  const { p, errors, close } = await start();
  try {
    const g = await launch(p, project, errors);
    await pose(g, { freeze: true, timeOfDay: 'day', motion: 'WALK', frame: 2 });
    const samples = [...Object.keys(MOTIONS).map((G) => [G, 0, 'smile']), ...EXPR.map((e) => ['WALK', 2, e])];
    const day = {}; for (const [G, i, e] of samples) day[`${G}|${i}|${e}`] = await comp(g, G, i, e);
    const check = async (band, theme) => {
      let checked = 0, eyePx = 0;
      for (const [G, i, e] of samples) {
        const d = day[`${G}|${i}|${e}`], now = (await comp(g, G, i, e)).rgba, list = [];
        for (let k = 0; k < 4096; k++) if (d.rgba[k * 4 + 3]) list.push([d.rgba[k * 4], d.rgba[k * 4 + 1], d.rgba[k * 4 + 2]]);
        const mapped = await g.evaluate(([l, b, t]) => HOJA_TEST_PROBE.hojaPaletteMap(l, b, t), [list, band, theme]);
        let j = 0;
        for (let k = 0; k < 4096; k++) if (d.rgba[k * 4 + 3]) {
          const want = mapped[j++];
          assert.deepEqual([now[k * 4], now[k * 4 + 1], now[k * 4 + 2]], want, `${theme} band ${band} ${G}[${i}] ${e} pixel ${k}`);
          checked++; if (d.eye && d.eye[k * 4 + 3]) eyePx++;
        }
      }
      return { checked, eyePx };
    };
    let s = await pose(g, { timeOfDay: 'sunset' }); await g.waitForFunction(() => HOJA_TEST_PROBE.hojaLayerState().band === 8, null, { timeout: 8000 });
    const r8 = await check(8, 'grassland');
    s = await pose(g, { timeOfDay: 'night' }); await g.waitForFunction(() => HOJA_TEST_PROBE.hojaLayerState().band === 16, null, { timeout: 8000 });
    const r16 = await check(16, 'grassland');
    await g.evaluate((v) => window.HOJA_V061_IMPORT(v, null, 'labcave'), project);
    await g.waitForFunction(() => { try { return HOJA_TEST_PROBE.stageReady() && HOJA_TEST_PROBE.hojaLayerState().theme === 'cave'; } catch { return false; } }, null, { timeout: 30000 });
    await bannerGone(g);
    await pose(g, { freeze: true, motion: 'WALK', frame: 2 });
    const rc = await check(16, 'cave');
    assert.ok(r8.eyePx > 0 && r16.eyePx > 0 && rc.eyePx > 0, 'eye pixels included in the comparison');
    console.log('B-2 pixels checked', { sunset: r8, night: r16, cave: rc });
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-3 real WebGL render: day/sunset/night/lamp/cave/underwater, both facings', async () => {
  const { p, errors, close } = await start();
  try {
    const g = await launch(p, project, errors);
    const sample = async () => b64((await g.evaluate(() => HOJA_TEST_PROBE.hojaRenderSample())).rgba);
    const exact = (render, ref, label) => {
      let n = 0, bad = 0; const ex = []; for (let k = 0; k < 4096; k++) if (ref.rgba[k * 4 + 3] === 255) { n++; for (let c = 0; c < 3; c++) if (Math.abs(render[k * 4 + c] - ref.rgba[k * 4 + c]) > 2) { bad++; if (ex.length < 4) ex.push(`${k % 64},${k >> 6}: ${[...render.subarray(k * 4, k * 4 + 3)]} vs ${[...ref.rgba.subarray(k * 4, k * 4 + 3)]}`); break; } }
      if (bad) console.log(label, 'mismatch examples', ex.join(' | '));
      assert.ok(n > 1000, label + ' opaque texels'); assert.equal(bad, 0, `${label}: ${bad}/${n} texels differ`); return n;
    };
    const report = {};
    await pose(g, { freeze: true, timeOfDay: 'day', motion: 'WALK', frame: 2, expression: 'smile', facing: 'right' });
    const dayRef = await comp(g, 'WALK', 2, 'smile');
    for (const facing of ['right', 'left']) {
      for (const tod of ['day', 'sunset', 'night']) {
        const st = await pose(g, { timeOfDay: tod, facing });
        await g.waitForFunction((b) => HOJA_TEST_PROBE.hojaLayerState().band === b, { day: 0, sunset: 8, night: 16 }[tod], { timeout: 8000 });
        assert.equal(st.eye.flipX, st.body.flipX); assert.equal(st.eye.x, st.body.x); assert.equal(st.eye.y, st.body.y);
        report[`${tod}/${facing}`] = exact(await sample(), await comp(g, 'WALK', 2, 'smile'), `${tod} ${facing}`);
        await g.screenshot({ path: path.join(shots, `render-${tod}-${facing}.png`), clip: { x: 0, y: 200, width: 640, height: 400 } });
      }
    }
    // Street lamp at night: exact lerp(night composite, day composite, k) because the lamp copy is ONE composite layer.
    let st = await pose(g, { timeOfDay: 'night', facing: 'right', lamp: true });
    await g.waitForFunction(() => HOJA_TEST_PROBE.hojaLayerState().lamp?.visible, null, { timeout: 5000 });
    st = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
    assert.equal(st.lamp.key, 'hojaLamp_WALK'); assert.equal(st.lamp.frame, '2:smile');
    // The lamp copy keeps the world dusk tint it always had (existing behaviour).
    const k = st.lamp.alpha, tint = [(st.lamp.tint >> 16) & 255, (st.lamp.tint >> 8) & 255, st.lamp.tint & 255].map((v) => v / 255);
    const night = await comp(g, 'WALK', 2, 'smile'), lit = await sample();
    let bad = 0, n = 0;
    for (let i = 0; i < 4096; i++) if (night.rgba[i * 4 + 3] === 255) { n++; for (let c = 0; c < 3; c++) { const want = night.rgba[i * 4 + c] * (1 - k) + dayRef.rgba[i * 4 + c] * tint[c] * k; if (Math.abs(lit[i * 4 + c] - want) > 3) { bad++; break; } } }
    assert.ok(k > .5, 'lamp is strong next to Hoja'); assert.equal(bad, 0, `lamp blend: ${bad}/${n}`); report.lamp = { k, n };
    // Mid intensity (k ~ .5): two stacked translucent sprites would leak skin into the eyes here.
    await pose(g, { lampOffset: 107 }); await g.waitForTimeout(400);
    st = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
    const km = st.lamp.alpha, mid = await sample(); let badMid = 0;
    assert.ok(km > .3 && km < .7, 'mid lamp intensity ' + km);
    for (let i = 0; i < 4096; i++) if (night.rgba[i * 4 + 3] === 255) for (let c = 0; c < 3; c++) { const want = night.rgba[i * 4 + c] * (1 - km) + dayRef.rgba[i * 4 + c] * tint[c] * km; if (Math.abs(mid[i * 4 + c] - want) > 3) { badMid++; break; } }
    assert.equal(badMid, 0, `mid lamp blend: ${badMid}/${n}`); report.lampMid = { k: km };
    await pose(g, { lampOffset: 0 });
    await g.screenshot({ path: path.join(shots, 'render-night-lamp.png'), clip: { x: 0, y: 200, width: 640, height: 400 } });
    await pose(g, { lamp: false });
    // Underwater: water is drawn over Hoja; body and eye pixels must follow ONE colour model.
    for (const tod of ['day', 'night']) {
      await pose(g, { timeOfDay: tod });
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(240, 380)); await settle(g, 600);
      st = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
      assert.equal(st.swim, true, 'Hoja is inside the swim zone');
      assert.equal(st.ghost.key, 'hoja_comp_WALK'); assert.equal(st.ghost.frame, '2:smile');
      const ref = await comp(g, 'WALK', 2, 'smile'), r = await sample();
      const fit = (c) => { let sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0; for (let i = 0; i < 4096; i++) if (ref.rgba[i * 4 + 3] === 255 && !(ref.eye && ref.eye[i * 4 + 3])) { const x = ref.rgba[i * 4 + c], y = r[i * 4 + c]; sx += x; sy += y; sxx += x * x; sxy += x * y; m++; } const a = (m * sxy - sx * sy) / Math.max(1e-9, m * sxx - sx * sx); return [a, (sy - a * sx) / m]; };
      // Water is textured, so body pixels scatter around the fitted model too;
      // eyes must not deviate more than the body does (p99 of body residuals).
      const model = [0, 1, 2].map(fit); let worst = 0, eyes = 0; const bodyRes = [];
      for (let i = 0; i < 4096; i++) if (ref.rgba[i * 4 + 3] === 255) {
        const res = Math.max(...[0, 1, 2].map((c) => Math.abs(r[i * 4 + c] - (model[c][0] * ref.rgba[i * 4 + c] + model[c][1]))));
        if (ref.eye && ref.eye[i * 4 + 3]) { eyes++; worst = Math.max(worst, res); } else bodyRes.push(res);
      }
      bodyRes.sort((a, b) => a - b); const p99 = bodyRes[Math.floor(bodyRes.length * .99)];
      assert.ok(eyes > 0); assert.ok(worst <= Math.max(4, p99), `underwater ${tod}: eye residual ${worst.toFixed(2)} > body p99 ${p99.toFixed(2)}`);
      assert.equal(st.eye.tint, st.body.tint, 'eye sprite tint equals body tint');
      report[`underwater/${tod}`] = { model: model.map((v) => v.map((q) => +q.toFixed(3))), eyeWorst: +worst.toFixed(2), bodyP99: +p99.toFixed(2) };
      await g.screenshot({ path: path.join(shots, `render-underwater-${tod}.png`), clip: { x: 0, y: 200, width: 640, height: 400 } });
      await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(64, 230)); await settle(g);
    }
    // Cave (always dark) with and without a lantern.
    await g.evaluate((v) => window.HOJA_V061_IMPORT(v, null, 'labcave'), project);
    await g.waitForFunction(() => { try { return HOJA_TEST_PROBE.stageReady() && HOJA_TEST_PROBE.hojaLayerState().theme === 'cave'; } catch { return false; } }, null, { timeout: 30000 });
    await bannerGone(g);
    await pose(g, { freeze: true, motion: 'WALK', frame: 2, expression: 'smile', facing: 'right' });
    // B3 (approved 2026-12-08): a Maker cave with no lamp gets the minimal base light HOJA_MAKER_CAVE_BASE_LIGHT,
    // drawn through the same single lamp-copy layer, so the expected render is lerp(cave composite, day*tint, base).
    {
      const b3 = await g.evaluate(() => HOJA_TEST_PROBE.b3Info());
      assert.equal(b3.baseLight, 0.18, 'approved Maker cave base light');
      await g.waitForFunction(() => HOJA_TEST_PROBE.hojaLayerState().lamp?.visible, null, { timeout: 5000 });
      const cs = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
      assert.ok(Math.abs(cs.lamp.alpha - b3.baseLight) < 1e-6, `cave lamp copy alpha ${cs.lamp.alpha} equals base light`);
      const kc = cs.lamp.alpha, tc = [(cs.lamp.tint >> 16) & 255, (cs.lamp.tint >> 8) & 255, cs.lamp.tint & 255].map((v) => v / 255);
      const caveRef = await comp(g, 'WALK', 2, 'smile'), lit = await sample();
      let bad = 0, n = 0;
      for (let i = 0; i < 4096; i++) if (caveRef.rgba[i * 4 + 3] === 255) { n++; for (let c = 0; c < 3; c++) { const want = caveRef.rgba[i * 4 + c] * (1 - kc) + dayRef.rgba[i * 4 + c] * tc[c] * kc; if (Math.abs(lit[i * 4 + c] - want) > 3) { bad++; break; } } }
      assert.ok(n > 1000, 'cave opaque texels'); assert.equal(bad, 0, `cave base light: ${bad}/${n} texels differ from lerp(cave, day, ${kc})`);
      report.cave = n;
    }
    await g.screenshot({ path: path.join(shots, 'render-cave.png'), clip: { x: 0, y: 200, width: 640, height: 400 } });
    console.log('B-3', JSON.stringify(report));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-4 natural play: eye frame, facing, position and visibility follow the body every frame', async () => {
  const { p, errors, close } = await start();
  try {
    const g = await launch(p, project, errors);
    await g.bringToFront();
    await g.evaluate(() => { window.__rec = []; const f = () => { const s = HOJA_TEST_PROBE.hojaLayerState(); if (s) window.__rec.push(s); if (window.__rec.length < 2500) requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const press = async (k, ms) => { await g.keyboard.down(k); await g.waitForTimeout(ms); await g.keyboard.up(k); };
    // Game keys: A/D move, ',' run, '.' jump, S sit, W up.
    // idle -> sleep (5 s of game time; delta is capped per frame, so wait for the state itself)
    await g.waitForFunction(() => /^hoja_SLEEP_/.test(HOJA_TEST_PROBE.hojaLayerState()?.body?.key || ''), null, { timeout: 20000 }); await g.waitForTimeout(600);
    await press('s', 900);                                          // sit on the left bank
    await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(520, 200)); await g.waitForTimeout(700); // wide right bank
    await press('d', 700); await g.keyboard.down(','); await press('d', 900); await g.keyboard.up(',');
    await press('a', 500); await press('.', 150); await g.waitForTimeout(1200);
    await g.evaluate(() => HOJA_TEST_PROBE.moveVisual(240, 380)); await press('d', 500); await press('w', 400); // swim
    const rec = await g.evaluate(() => window.__rec);
    const groups = new Set(), bad = [];
    for (const s of rec) {
      const m = /^hoja_([A-Za-z]+)_(\d+)$/.exec(s.body.key || '');
      if (!m || !s.body.visible) continue;
      groups.add(m[1]);
      if (m[1] === 'SLEEP') { if (s.eye.visible) bad.push('eye visible while sleeping'); continue; }
      if (!s.eye.visible) { bad.push('eye hidden ' + s.body.key); continue; }
      const [fi, ex] = s.eye.frame.split(':');
      if (s.eye.key !== 'hoja_eyes_' + m[1] || fi !== m[2]) bad.push(`frame ${s.body.key} vs ${s.eye.key}/${s.eye.frame}`);
      if (s.eye.flipX !== s.body.flipX || s.eye.x !== s.body.x || s.eye.y !== s.body.y || s.eye.alpha !== s.body.alpha) bad.push('transform ' + s.body.key);
      if (s.eye.depth <= s.body.depth) bad.push('depth');
    }
    console.log('B-4 frames', rec.length, 'groups', [...groups].join(','));
    for (const G of ['IDLE', 'WALK', 'RUN', 'JUMP', 'SIT', 'SLEEP']) assert.ok(groups.has(G), 'covered ' + G);
    assert.deepEqual([...new Set(bad)].slice(0, 5), []);
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-5 pipe emergence crop clips the eyes exactly like the body', async () => {
  const { p, errors, close } = await start();
  try {
    const g = await launch(p, project, errors);
    await pose(g, { freeze: true, timeOfDay: 'day', motion: 'IDLE', frame: 0, expression: null, keepCrop: true, facing: 'right' });
    const full = await comp(g, 'IDLE', 0, null);
    const r = await g.evaluate(() => HOJA_TEST_PROBE.hojaLabCrop([0, 30, 64, 34])); await settle(g);
    assert.deepEqual(r, { body: true, eye: true });
    const st = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
    assert.equal(st.eye.cropped, true);
    const shot = b64((await g.evaluate(() => HOJA_TEST_PROBE.hojaRenderSample())).rgba);
    let leaked = 0, eyeAbove = 0;
    for (let v = 0; v < 30; v++) for (let u = 0; u < 64; u++) { const i = v * 64 + u; if (full.eye[i * 4 + 3]) { eyeAbove++; if ([0, 1, 2].every((c) => Math.abs(shot[i * 4 + c] - full.rgba[i * 4 + c]) <= 2)) leaked++; } }
    assert.ok(eyeAbove > 0, 'eye pixels lie above the crop line'); assert.equal(leaked, 0, 'no eye pixel drawn above the crop line');
    await g.evaluate(() => HOJA_TEST_PROBE.hojaLabCrop(null));
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-6 Maker time of day: UI, JSON round trip, game band, cave, unknown value', async () => {
  const { p, errors, close } = await start();
  try {
    await p.evaluate((v) => importJson(structuredClone(v)), project);
    const original = await p.evaluate(() => structuredClone(project));
    assert.deepEqual(await p.locator('#mtod option').allInnerTexts(), ['자동(시간 흐름)', '낮', '석양', '밤']);
    await p.locator('#mtod').selectOption('night');
    assert.equal(await p.evaluate(() => map().timeOfDay), 'night');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.locator('#save').click()]);
    const saved = JSON.parse(await readFile(await dl.path(), 'utf8'));
    assert.equal(saved.maps[0].timeOfDay, 'night');
    const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
    await g.waitForFunction(() => { try { return HOJA_TEST_PROBE.hojaLayerState().band === 16; } catch { return false; } }, null, { timeout: 40000 });
    assert.equal((await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState())).timeOfDay, 'night');
    await g.screenshot({ path: path.join(shots, 'maker-night.png') });
    await g.close();
    await p.locator('#mtod').selectOption('auto');
    assert.deepEqual(await p.evaluate(() => structuredClone(project)), original, '"auto" removes the field: JSON identical to before');
    await p.evaluate(() => { mapId = 'labcave'; refresh(); });
    assert.equal(await p.locator('#mtod').isDisabled(), true);
    const bad = structuredClone(original); bad.title = 'bad tod'; bad.maps[0].timeOfDay = 'midnight';
    await p.evaluate((v) => importJson(v), bad);
    assert.match(await p.locator('#availabilityBanner').innerText(), /midnight/);
    const [g2] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
    await p.waitForFunction(() => /불러오기 실패/.test(document.getElementById('status').textContent), null, { timeout: 40000 });
    assert.match(await p.locator('#status').innerText(), /지원하지 않는 시간대입니다: midnight/);
    await g2.close();
    assert.deepEqual(errors, []);
  } finally { await close(); }
});

test('B-7 retired cover method is gone; release build carries no lab code', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(repo, 'tools/assets/general-assets.lock.json'), 'utf8'));
  assert.equal(lock.files.length, 21);
  assert.ok(lock.files.every((f) => !/overlays/.test(f.src)), 'no retired overlay sheet is synced');
  assert.match(execFileSync(process.execPath, ['tools/assets/sync_general.mjs', 'check'], { cwd: repo, encoding: 'utf8' }), /PASS 21/);
  assert.ok(!fs.existsSync(path.join(repo, 'dist-current/hoja-lab.html')), 'lab page is test-build only');
  const arcade = fs.readFileSync(path.join(repo, 'web/current/arcade.html'), 'utf8');
  for (const s of ['attachHojaEyeOverlay', 'makeHojaEyeOverlayCanvas', 'makeHojaEyeFullCanvas', 'HOJA_EYE_PATTERNS', 'hojaEyeOverlay']) assert.ok(!arcade.includes(s), s);
  assert.ok(!fs.existsSync(path.join(repo, 'web/current/assets/hoja/eyes/overlays')));
  const rel = fs.readFileSync(path.join(repo, 'dist-current/arcade.html'), 'utf8');
  for (const s of ['hojaLabApply', 'hojaRenderSample', 'HOJA_TEST_PROBE']) assert.ok(!rel.includes(s), 'release contains ' + s);
});
