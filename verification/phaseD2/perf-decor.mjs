// Phase D-2F-1: decoration-load scene, one run per process (one browser at a time).
//   HOJA_PERF_QUALITY=high|medium|low|minimal (unset = Auto) node verification/phaseD2/perf-decor.mjs <build> [label] [theme]
// Scene: Maker map 200x40, weather theme (default winter: snow particles),
// 12 saws (top row, out of reach), 10 springs, 4 water pools, 8 rotated/plain spikes, Goal house
// (canonical C07-3 in the restricted build), Hoja walking right/left across it,
// plus a sustained decorative load every 100 ms (move dust x3, leaves x3,
// sparkle, burst), canonical VFX P17/P26 every 300 ms and ambient loops (waterfall,
// night; wind has no approved sound and is counted unregistered), re-requested every 3 s.
// Headless Chrome + SwiftShader (software GL): NOT student-device FPS; for
// same-condition comparison between quality levels only.
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2]);
const label = process.argv[3] || path.basename(root);
const theme = process.argv[4] || 'winter';
const quality = process.env.HOJA_PERF_QUALITY || null;
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info', '--js-flags=--expose-gc', '--autoplay-policy=no-user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
if (quality) await ctx.addInitScript((lvl) => { try { localStorage.setItem('hoja.quality.v1', JSON.stringify({ v: 1, mode: 'manual', manualLevel: lvl, stableLevel: lvl, profile: 60 })); } catch {} }, quality);
const heap = async (p) => { const c = await p.context().newCDPSession(p); await c.send('HeapProfiler.collectGarbage'); const h = await c.send('Runtime.getHeapUsage'); await c.detach(); return +(h.usedSize / 1048576).toFixed(2); };
try {
  const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
  await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  await page.waitForFunction(() => typeof map === 'function' && typeof mkObj === 'function');
  await page.locator('#newProject').click();
  await page.evaluate((theme) => {
    const m = map(), F = 30, S = 'Free/Traps/Spikes/Idle.png', o = [];
    m.theme = theme; m.width = 200; m.height = 40; m.spawn = { x: 10, y: F };
    m.terrain = [{ id: 'floor', x: 0, y: F, w: 200, h: 10, kind: 'ground' }, { id: 'ceil', x: 60, y: 18, w: 40, h: 2, kind: 'ground' }];
    for (let i = 0; i < 12; i++) o.push({ id: 'saw' + i, type: 'gimmick', x: 20 + i * 14, y: 4, w: 3, h: 3, gimmick: { kind: 'saw', axis: i % 2 ? 'y' : 'x', distance: 32, speed: 60, radius: 20, embedded: false } });
    for (let i = 0; i < 10; i++) { const s = mkObj('spring', 25 + i * 16, F - 1); o.push(s); }
    for (let i = 0; i < 4; i++) o.push({ ...mkObj('water', 40 + i * 40, F - 3), w: 6, h: 3, waterType: i % 2 ? 'swim' : 'opaque' });
    ['up', 'down', 'left', 'right'].forEach((d, i) => { o.push({ id: 'sk' + i, type: 'asset', assetPath: S, x: 62 + i * 8, y: d === 'down' ? 20 : F - 1, w: 1, h: 1, collision: 'pass', ...(d === 'up' ? {} : { spikeDirection: d }) }); o.push({ id: 'sk2' + i, type: 'asset', assetPath: S, x: 140 + i * 2, y: F - 1, w: 1, h: 1, collision: 'pass' }); });
    o.push(mkObj('maker_goal', 190, F - 1));
    m.objects = o; refresh();
  }, theme);
  const t0 = Date.now();
  const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
  const errors = []; game.on('pageerror', (e) => errors.push(e.message));
  await game.waitForFunction(() => window.HOJA_V061_STATUS?.().makerMode === true && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 1500, null, { timeout: 60000 });
  const loadMs = Date.now() - t0;
  await game.mouse.click(720, 450).catch(() => {});
  // SFX on, as the parent screen does (V0.5.3 message); Maker popups start muted.
  await game.evaluate(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
  await game.waitForTimeout(300);
  // Sustained decorative load + walking, all inside the page.
  await game.evaluate(() => {
    const P = window.HOJA_TEST_PROBE, key = (code, k, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: k, bubbles: true }));
    const amb = () => { try { window.HOJA_SOUND.emit('env.waterfall', { x: 1600, y: 400 }); window.HOJA_SOUND.emit('env.night'); window.HOJA_SOUND.emit('env.wind'); } catch {} }; amb();
    let n = 0, dir = 1; key('KeyD', 'd', true);
    window.__decorLoad = setInterval(() => {
      n++;
      try { P.perfFx('dust', 3); P.perfFx('leaf', 3); P.perfFx('sparkle', 1); P.perfFx('burst', 1); } catch {}
      if (n % 3 === 0) { try { P.vfxPlay('vfx:P17'); P.vfxPlay('vfx:P26'); } catch {} }
      if (n % 30 === 0) { key(dir > 0 ? 'KeyD' : 'KeyA', dir > 0 ? 'd' : 'a', false); dir = -dir; key(dir > 0 ? 'KeyD' : 'KeyA', dir > 0 ? 'd' : 'a', true); }
      if (n % 30 === 15) amb(); // repeated ambient requests: kept, never doubled
      if (n % 7 === 0) { key('Period', '.', true); setTimeout(() => key('Period', '.', false), 120); }
    }, 100);
  });
  await game.waitForTimeout(2000);
  await game.evaluate(() => window.HOJA_FRAME_MONITOR.reset());
  const frames = await game.evaluate(() => new Promise((res) => { const t = []; let last = performance.now(); const end = last + 8000; const f = (now) => { t.push(now - last); last = now; if (now < end) requestAnimationFrame(f); else res(t); }; requestAnimationFrame(f); }));
  frames.sort((a, b) => a - b);
  const q = (p) => +frames[Math.min(frames.length - 1, Math.floor(p * (frames.length - 1)))].toFixed(1);
  const snap = await game.evaluate(() => {
    const P = window.HOJA_TEST_PROBE;
    return { perf: P.perfInfo(), leak: P.leakInfo(), monitor: window.HOJA_FRAME_MONITOR.summary(), totals: window.HOJA_FRAME_MONITOR.totals(), quality: window.HOJA_QUALITY.stats(), sound: window.HOJA_SOUND.stats(), decor: P.decorInfo() };
  });
  const visibleObjects = await game.evaluate(() => window.HOJA_TEST_PROBE.childKinds());
  await game.evaluate(() => clearInterval(window.__decorLoad));
  const heapMb = await heap(game);
  const line = {
    label, theme, quality: quality || 'auto', loadMs,
    fps: +(1000 / (frames.reduce((a, b) => a + b, 0) / frames.length)).toFixed(1), frameP50Ms: q(0.5), frameP95Ms: q(0.95), frameP99Ms: q(0.99), maxMs: +frames.at(-1).toFixed(1),
    stalls: { over50: frames.filter((d) => d > 50).length, over100: frames.filter((d) => d > 100).length, over250: frames.filter((d) => d > 250).length },
    monitor: snap.monitor, excludedBy: snap.totals.excludedBy, level: snap.quality.level ?? snap.perf.quality.level, transitions: snap.quality.transitions ?? null, qualityHistory: snap.quality.history ?? null,
    children: snap.perf.children, weather: snap.perf.weather, tweens: snap.perf.tweens, textures: snap.perf.textures, pool: snap.perf.pool, vfx: snap.perf.vfx,
    soundVoices: snap.leak.soundVoices, sound: { played: snap.sound.played, dropped: snap.sound.dropped, suspended: snap.sound.suspended, voices: snap.sound.voices?.length ?? null, ambientActive: snap.sound.channels?.ambient?.active ?? null, loopKept: snap.sound.loopKept ?? null, loopUpdates: snap.sound.loopUpdates ?? null, unavailable: snap.sound.unavailable },
    objects: { total: Object.values(visibleObjects).reduce((a, b) => a + b, 0), visible: Object.entries(visibleObjects).filter(([k]) => !k.endsWith(':hidden')).reduce((a, [, b]) => a + b, 0) }, heapMb, houses: snap.decor.houses.map((h) => h.asset), errors,
  };
  console.log(JSON.stringify(line));
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
