// 2026-12-08 supervisor decision: a Maker Play Test needs the canonical graphics (no fallback to older ones), so this runs on the local restricted build (superset of the test build).
// B-8: swim ghost clipped to the water by the Phaser 4 WebGL Mask filter.
// Root cause of the old defect: Phaser 4.2.1 setMask() is a no-op under WebGL
// (GeometryMask is Canvas-only and only logs a warning).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
// Approved Maker bottom rule (2026-12-08): the runtime map ends 3 tiles below the
// ground under the spawn. A spawn on the bank (Y 15 -> boundary 18) made the
// 12-tile-deep pool invalid and the game refused the map. The spawn now stands on
// the submerged floor (Y 27 -> boundary 30); terrain and pool are unchanged.
const map = (tod) => ({ id: 'lab', name: 'lab', theme: 'grassland', hojaGroundStyle: 'seasonal', width: 64, height: 32, spawn: { x: 15, y: 27 }, timeOfDay: tod,
  terrain: [{ id: 'l', kind: 'ground', x: 0, y: 15, w: 10, h: 17 }, { id: 'r', kind: 'ground', x: 20, y: 15, w: 44, h: 17 }, { id: 'b', kind: 'ground', x: 10, y: 27, w: 10, h: 5 }],
  objects: [{ id: 'pool', type: 'water', waterType: 'swim', x: 10, y: 15, w: 10, h: 12, collision: 'pass' }], events: [] });
const B = (s) => Buffer.from(s, 'base64');

test('B-8 swim ghost: clipped exactly at the water surface and pool edge; colour consistent; no mask warnings', async () => {
  const root = path.join(repo, 'dist-current-restricted');
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader'] });
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 800 } }); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
    await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`); await p.locator('#newProject').click();
    const report = {};
    for (const tod of ['day', 'night']) {
      await p.evaluate((v) => importJson(v), { format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 'mask ' + tod, maps: [map(tod)] });
      const [g] = await Promise.all([p.waitForEvent('popup'), p.locator('#play').click()]);
      g.on('pageerror', (e) => errors.push('GAME ' + e.message));
      g.on('console', (c) => { if (/setMask|not supported in WebGL/i.test(c.text())) errors.push('WARN ' + c.text()); });
      // The popup boots the built-in stage first; wait for the rebuilt Maker scene.
      await g.waitForFunction(() => { try { return HOJA_V061_STATUS().makerMode === true && HOJA_TEST_PROBE.stageReady() && !!HOJA_TEST_PROBE.hojaLayerState()?.eye; } catch { return false; } }, null, { timeout: 40000 });
      await g.waitForFunction(() => { try { return HOJA_TEST_PROBE.waterInfo().swim.length === 1; } catch { return false; } }, null, { timeout: 15000 });
      // The stage-name banner (screen space, ~1.75 s after stage start) crosses Hoja's
      // screen position on this map; sample only after it has faded.
      await g.waitForFunction(() => { try { return (HOJA_TEST_PROBE.sceneRef().stageBanner?.alpha ?? 0) === 0; } catch { return false; } }, null, { timeout: 10000 });
      // With the spawn on the pool floor the camera/parallax anchor is 12 tiles lower,
      // so drifting sky clouds (not hills as before) sit behind Hoja at the surface and
      // no two frames are ever equal. Stop the cloud drift (scenery only; Hoja, the
      // ghost, the water and every assertion are untouched) so frames can be bracketed.
      await g.evaluate(() => HOJA_TEST_PROBE.sceneRef().bgLayers.forEach((l) => { l.cloudDrift = 0; }));
      const zone = (await g.evaluate(() => HOJA_TEST_PROBE.waterInfo())).swim[0];
      await g.evaluate(() => HOJA_TEST_PROBE.hojaLab({ freeze: true, motion: 'WALK', frame: 2, expression: 'smile', facing: 'right' }));
      const cases = [
        { name: 'surface', at: [zone.x + zone.width / 2, zone.y + 2], inside: (wx, wy) => wy >= zone.y },
        { name: 'surface-shifted', at: [zone.x + zone.width / 2 + 40, zone.y + 8], inside: (wx, wy) => wy >= zone.y },
        { name: 'left-edge', at: [zone.x + 6, zone.y + 60], inside: (wx) => wx >= zone.x }
      ];
      for (const c of cases) {
        await g.evaluate(([x, y]) => HOJA_TEST_PROBE.moveVisual(x, y), c.at); await g.waitForTimeout(700);
        const st = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerState());
        assert.equal(st.ghost.visible, true, c.name + ': ghost shown'); assert.equal(st.ghost.key, 'hoja_comp_WALK');
        // Isolate the ghost: same frozen frame rendered without and with it.
        // Water animates on its own, so bracket the ghost-hidden shot between two
        // ghost-shown shots and only accept a sequence where the water did not change.
        const shot = async () => B((await g.evaluate(() => HOJA_TEST_PROBE.hojaRenderSample())).rgba);
        const same = (x, y) => { for (let i = 0; i < 4096; i++) if ([0, 1, 2].some((k) => Math.abs(x[i * 4 + k] - y[i * 4 + k]) > 2)) return false; return true; };
        let withG, without, tries = 0;
        for (;;) {
          await g.evaluate(() => HOJA_TEST_PROBE.hojaLab({ ghostHidden: false })); await g.waitForTimeout(60);
          const w1 = await shot();
          await g.evaluate(() => HOJA_TEST_PROBE.hojaLab({ ghostHidden: true })); await g.waitForTimeout(60);
          const wo = await shot();
          await g.evaluate(() => HOJA_TEST_PROBE.hojaLab({ ghostHidden: false })); await g.waitForTimeout(60);
          const w2 = await shot();
          tries++;
          if (same(w1, w2)) { withG = w1; without = wo; break; }
          assert.ok(tries < 12, c.name + ': could not capture a stable water frame');
        }
        const comp = await g.evaluate(() => HOJA_TEST_PROBE.hojaLayerComposite('WALK', 2, 'smile'));
        const ref = B(comp.rgba), eye = B(comp.eye);
        const left = st.body.x - 32, top = st.body.y - 61;
        let outN = 0, outLeak = 0, inN = 0, inGhost = 0, eyeWorst = 0, missing = 0, strip = 0; const bodyRes = [], samples = [];
        // Ghost contribution inside the water: withG = without*(1-a) + ghostColour*a, ghostColour = composite (x tint).
                for (let v = 0; v < 64; v++) for (let u = 0; u < 64; u++) {
          const i = v * 64 + u; if (ref[i * 4 + 3] !== 255) continue;
          const wx = left + (st.body.flipX ? 63 - u : u) + .5, wy = top + v + .5;
          const d = Math.max(...[0, 1, 2].map((k) => Math.abs(withG[i * 4 + k] - without[i * 4 + k])));
          if (!c.inside(wx, wy)) { if (Math.abs(wy - zone.y) < 1 || Math.abs(wx - zone.x) < 1) continue; outN++; if (d > 2) outLeak++; continue; }
          if (Math.abs(wy - zone.y) < 1 || Math.abs(wx - zone.x) < 1) continue;
          inN++;
          // The water's surface strip is drawn above the ghost: no ghost effect is
          // allowed only there (top 6 px under the surface); anywhere deeper is a miss.
          if (d <= 2) { if (wy - zone.y > 6) missing++; else strip++; continue; }
          inGhost++;
          samples.push({ i, eye: !!eye[i * 4 + 3] });
        }
        // Per channel fit: with = a*without + b*composite + c on BODY texels (covers the
        // ghost alpha, world tint and blend arithmetic); eyes must fit no worse than body.
        const solve3 = (M, v) => { const d = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]); const D = d(M) || 1e-9; return [0, 1, 2].map((c) => d(M.map((row, r) => row.map((x, k) => (k === c ? v[r] : x)))) / D); };
        const coef = [0, 1, 2].map((k) => {
          const body = samples.filter((t) => !t.eye), mean = body.reduce((q, t) => q + without[t.i * 4 + k], 0) / body.length;
          const varW = body.reduce((q, t) => q + (without[t.i * 4 + k] - mean) ** 2, 0) / body.length;
          if (varW < 1) { // uniform water behind: with = b*composite + c (a*without folds into c)
            let sx = 0, sy = 0, sxx = 0, sxy = 0; for (const t of body) { const x = ref[t.i * 4 + k], y = withG[t.i * 4 + k]; sx += x; sy += y; sxx += x * x; sxy += x * y; }
            const n = body.length, b = (n * sxy - sx * sy) / (n * sxx - sx * sx); return [0, b, (sy - b * sx) / n];
          }
          const M = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], v = [0, 0, 0];
          for (const t of body) { const f = [without[t.i * 4 + k], ref[t.i * 4 + k], 1]; for (let r = 0; r < 3; r++) { v[r] += f[r] * withG[t.i * 4 + k]; for (let q = 0; q < 3; q++) M[r][q] += f[r] * f[q]; } }
          return solve3(M, v);
        });
        assert.ok(coef.every((q) => q.every(Number.isFinite) && Math.abs(q[1]) < 2), `${c.name}: well-conditioned fit ${JSON.stringify(coef)}`);
        for (const t of samples) { const res = Math.max(...[0, 1, 2].map((k) => Math.abs(withG[t.i * 4 + k] - (coef[k][0] * without[t.i * 4 + k] + coef[k][1] * ref[t.i * 4 + k] + coef[k][2])))); if (t.eye) eyeWorst = Math.max(eyeWorst, res); else bodyRes.push(res); }
        bodyRes.sort((x, y) => x - y); const p99 = bodyRes[Math.floor(bodyRes.length * .99)] ?? 0;
        assert.ok(outN > 30 && inN > 30, `${c.name}: both parts sampled (${outN}/${inN})`);
        assert.equal(outLeak, 0, `${c.name}: ghost drawn at ${outLeak}/${outN} texels outside the water`);
        assert.ok(inGhost > 0, `${c.name}: ghost present under water`);
        assert.equal(missing, 0, `${c.name}: ${missing} submerged texels below the surface strip lack the ghost`);
        assert.ok(eyeWorst <= Math.max(4, p99), `${c.name}: eyes fit the ghost blend no worse than the body (eye ${eyeWorst.toFixed(2)}, body p99 ${p99.toFixed(2)})`);
        report[`${tod}/${c.name}`] = { outside: outN, outsideLeak: outLeak, inside: inN, ghostTexels: inGhost, surfaceStrip: strip, eyeWorst: +eyeWorst.toFixed(2), bodyP99: +p99.toFixed(2), fit: coef.map((q) => q.map((x) => +x.toFixed(3))) };
      }
      await g.close();
    }
    console.log('B-8', JSON.stringify(report));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
