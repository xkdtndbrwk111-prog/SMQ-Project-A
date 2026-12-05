// D-2A-3: sound system in a real browser.
//  A. Restricted local build (canonical audio pack installed), Maker Play Test window:
//     host audio message, autoplay unlock by gesture, canonical decode+play, pause/resume
//     (real HOJA_HELP_PAUSE), quiz, tab hidden, map switch, game end, loop de-duplication,
//     many simultaneous hits (cap 16), AudioContext count.
//  B. Parent page (play.html, release build): game BGM messages pause / duck / stop the
//     parent's music; messages from anything but the game frame are ignored; tab hidden.
// Prerequisites: HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs
//   (with node tools/restricted/audio-local.mjs install <HOJA-GAME-ASSETS>), node tools/build_current.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const TYPES = { '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp3': 'audio/mpeg' };
function serve(root, extra = {}) {
  const server = createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (extra[p]) { res.setHeader('Content-Type', 'text/html'); return res.end(extra[p]); }
    try { const f = path.resolve(root, '.' + p); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', TYPES[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); }
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
const launch = () => chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const RESTRICTED = path.join(repo, 'dist-current-restricted');
const restrictedReady = (() => { try { const b = JSON.parse(fs.readFileSync(path.join(RESTRICTED, 'BUILD.json'), 'utf8')); return b.testProbe && b.restrictedPacks?.audio?.installed; } catch { return false; } })();
const results = {};

test('A. game: canonical sounds and the situation table in the real game', { skip: restrictedReady ? false : 'BLOCKED: restricted test build with the audio pack not present' }, async () => {
  const server = await serve(RESTRICTED), browser = await launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(() => { const AC = window.AudioContext; window.__acCount = 0; if (AC) { const W = class extends AC { constructor(...a) { super(...a); window.__acCount++; } }; window.AudioContext = W; } });
    const page = await ctx.newPage(); page.on('dialog', (d) => d.accept());
    await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
    await page.waitForFunction(() => document.querySelectorAll('#catalog .asset-card').length > 0 && typeof map === 'function');
    await page.locator('#newProject').click();
    const load = async (title, theme) => {
      await page.evaluate(([t, th]) => { project.title = t; const m = map(); m.theme = th; m.width = 100; m.height = 40; m.spawn = { x: 10, y: 30 }; m.terrain = [{ id: 'floor', x: 0, y: 30, w: 100, h: 10, kind: 'ground' }]; m.objects = []; refresh(); }, [title, theme]);
    };
    await load('snd-1', 'grassland');
    const [game] = await Promise.all([page.waitForEvent('popup'), page.locator('#play').click()]);
    const errors = []; game.on('pageerror', (e) => errors.push(e.message));
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().project === 'snd-1' && !!window.HOJA_TEST_PROBE?.state?.() && window.HOJA_TEST_PROBE.gameNow() > 600, null, { timeout: 60000 });
    const S = (fn, arg) => game.evaluate(fn, arg);
    // Muted until the host says sfxOn (existing contract).
    assert.equal(await S(() => window.HOJA_SOUND.emit('combat.hit')), false, 'muted before host message');
    await S(() => window.postMessage({ type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true }, '*'));
    await game.keyboard.press('KeyX'); // gesture: unlock + decode
    await game.waitForFunction(() => window.HOJA_SOUND.emit('combat.hit', { x: 0, y: 0 }) === true, null, { timeout: 15000, polling: 200 });
    // D-2 restraint: the unlock emit above is itself a canonical impact (combat.hit → SP023);
    // let the 60 ms impact group pass so the next impact is a separate blow.
    await game.waitForTimeout(150);
    const canon = await S(() => { const M = window.HOJA_SOUND; M.resetStats(); const r = { hit: M.emit('element.electric.impact'), lava: M.emit('env.lava'), slime: M.emit('enemy.slime') }; return { r, st: M.stats() }; });
    // Decoding is asynchronous per file: retry each until decoded, then record.
    await game.waitForFunction(() => ['element.electric.impact', 'env.lava', 'enemy.slime'].every((e) => { const M = window.HOJA_SOUND; return M.stats().channels && (M.stats().byId[window.HOJA_SOUND_REGISTRY.events[e].sound] || M.emit(e)); }), null, { timeout: 15000, polling: 250 });
    let st = await S(() => window.HOJA_SOUND.stats());
    results.canonical = { first: canon.r, byId: st.byId, unavailable: st.unavailable, failed: st.failed };
    assert.ok(st.byId['element.electric.impact'] >= 1 && st.byId['env.lava.loop'] >= 1 && st.byId['enemy.slime'] >= 1, JSON.stringify(st.byId));
    assert.equal(st.unavailable, 0, 'canonical files served by the restricted build');
    // One blow, one impact (real game, decoded canonical files; supervisor 2026-12-05): a second
    // canonical impact of the SAME attack (opts.blow) inside IMPACT_MS collapses; another attack
    // at the same moment plays; the same attack after the window plays again.
    await game.waitForTimeout(150);
    const blow = await S(async () => { const M = window.HOJA_SOUND, b0 = M.stats(), e = (st) => (st.byId['element.electric.impact'] || 0) - (b0.byId['element.electric.impact'] || 0);
      M.emit('combat.hit', { x: 0, y: 0, blow: 'atk1' }); M.emit('element.electric.impact', { blow: 'atk1' });
      const same = M.stats(); M.emit('element.electric.impact', { blow: 'atk2' }); const other = M.stats();
      await new Promise((r) => setTimeout(r, 120)); M.emit('element.electric.impact', { blow: 'atk1' }); const end = M.stats();
      return { collapsed: same.impactCollapsed - b0.impactCollapsed, sameAttack: e(same), otherAttack: e(other), afterWindow: e(end), collapsedTotal: end.impactCollapsed - b0.impactCollapsed }; });
    results.impactGroup = blow;
    assert.deepEqual(blow, { collapsed: 1, sameAttack: 0, otherAttack: 1, afterWindow: 2, collapsedTotal: 1 });
    assert.equal(st.channels.ambient.active, 1, 'one lava loop');
    for (let i = 0; i < 5; i++) await S(() => window.HOJA_SOUND.emit('env.lava'));
    assert.equal((await S(() => window.HOJA_SOUND.stats())).channels.ambient.active, 1, 'loop never duplicated');
    // Pause through the real game API.
    await S(() => window.HOJA_HELP_PAUSE.pause()); await game.waitForTimeout(150);
    st = await S(() => window.HOJA_SOUND.stats());
    results.pause = { state: st.state, bgm: st.bgmState, ch: st.channels };
    assert.deepEqual([st.state, st.bgmState, st.channels.ambient.active, st.channels.ambient.parked, st.channels.sfx.active], ['pause', 'pause', 0, 1, 0]);
    assert.equal(await S(() => window.HOJA_SOUND.emit('combat.hit')), false, 'no game SFX in pause');
    assert.equal(await S(() => window.HOJA_SOUND.emit('ui.correct')), true, 'UI SFX in pause');
    await S(() => window.HOJA_HELP_PAUSE.resume()); await game.waitForTimeout(150);
    st = await S(() => window.HOJA_SOUND.stats());
    assert.deepEqual([st.state, st.channels.ambient.active, st.channels.ambient.parked], ['play', 1, 0], 'lava loop back once');
    // Quiz: the scene's quizActive flag (test probe; showQuiz sets the same flag).
    await S(() => window.HOJA_TEST_PROBE.setQuizFlag(true)); await game.waitForTimeout(150);
    st = await S(() => window.HOJA_SOUND.stats());
    results.quiz = { state: st.state, bgm: st.bgmState };
    assert.deepEqual([st.state, st.bgmState, st.channels.ambient.active], ['quiz', 'duck', 0]);
    await S(() => window.HOJA_TEST_PROBE.setQuizFlag(false)); await game.waitForTimeout(150);
    // Tab hidden / visible (visibility emulated: headless pages stay visible).
    const vis = (h) => S((h) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await vis(true);
    st = await S(() => window.HOJA_SOUND.stats());
    results.hidden = { hidden: st.hidden, bgm: st.bgmState, ch: st.channels };
    assert.deepEqual([st.hidden, st.bgmState, st.channels.ambient.active, st.channels.ui.active, st.channels.sfx.active], [true, 'pause', 0, 0, 0]);
    await vis(false); await game.waitForTimeout(200);
    st = await S(() => window.HOJA_SOUND.stats());
    assert.deepEqual([st.hidden, st.state, st.channels.ambient.active], [false, 'play', 1]);
    // Many monsters hitting at once: global cap 16 holds.
    st = await S(() => { const M = window.HOJA_SOUND; const ids = ['combat.hit', 'combat.damage.light', 'combat.damage.heavy', 'combat.hit.ranged', 'element.fire.impact', 'element.ice.impact', 'element.magic.impact', 'combat.explosion.small']; for (let i = 0; i < 60; i++) M.emit(ids[i % ids.length]); return M.stats(); });
    results.burst = { active: st.active, peak: st.peak, dropped: st.dropped, stolen: st.stolen, collapsed: st.collapsed };
    assert.ok(st.peak <= 16 && st.active <= 16, JSON.stringify(results.burst));
    // Maker map switch: previous run's loop cleared, not revived.
    await load('snd-2', 'cave'); await page.locator('#play').click();
    await game.waitForFunction(() => window.HOJA_V061_STATUS?.().project === 'snd-2' && window.HOJA_TEST_PROBE.gameNow() > 300, null, { timeout: 60000 });
    await game.waitForTimeout(200);
    st = await S(() => window.HOJA_SOUND.stats());
    results.switch = { state: st.state, ch: st.channels };
    assert.deepEqual([st.state, st.channels.ambient.active, st.channels.ambient.parked], ['play', 0, 0]);
    // Game end (time up).
    await S(() => window.HOJA_SOUND.emit('env.lava')); await S(() => window.HOJA_TEST_PROBE.setTime(0.05)); await game.waitForTimeout(600);
    st = await S(() => window.HOJA_SOUND.stats());
    results.ended = { state: st.state, bgm: st.bgmState, ch: st.channels };
    assert.deepEqual([st.state, st.bgmState, st.channels.ambient.active, st.channels.sfx.active], ['ended', 'stop', 0, 0]);
    results.audioContexts = await S(() => window.__acCount);
    assert.ok(results.audioContexts <= 2, 'AudioContexts ' + results.audioContexts);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

test('B. parent page: game BGM state pauses / ducks / stops the parent music; foreign messages ignored', { skip: fs.existsSync(path.join(repo, 'dist-current/play.html')) ? false : 'NOT RUN: build dist-current' }, async () => {
  // Stand-in game frame: relays what the test asks to the parent, like js/audio.js does.
  const FAKE = '<!doctype html><script>addEventListener("message",e=>{if(e.data&&e.data.relay)parent.postMessage(Object.assign({type:"HOJA_GAME_AUDIO_STATE_V1",bgm:e.data.relay},e.data.gain!=null?{bgmGain:e.data.gain}:{}),"*")})</script>';
  const server = await serve(path.join(repo, 'dist-current'), { '/__fake_game.html': FAKE }), browser = await launch();
  try {
    const page = await browser.newPage();
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/play.html`);
    await page.waitForFunction(() => !!window.HOJA_AUDIO_CONTROL);
    await page.evaluate(() => new Promise((r) => { const f = document.getElementById('hqArcadeFrame'); f.addEventListener('load', r, { once: true }); f.src = '/__fake_game.html'; }));
    await page.evaluate(() => window.HOJA_AUDIO_CONTROL.unlockFromGesture());
    await page.waitForFunction(() => !window.HOJA_AUDIO_CONTROL.bgm.paused, null, { timeout: 10000 });
    const send = async (bgm, gain) => { await page.evaluate(([b, g]) => document.getElementById('hqArcadeFrame').contentWindow.postMessage({ relay: b, gain: g }, '*'), [bgm, gain ?? null]); await page.waitForTimeout(150); return page.evaluate(() => ({ paused: window.HOJA_AUDIO_CONTROL.bgm.paused, volume: +window.HOJA_AUDIO_CONTROL.bgm.volume.toFixed(3), t: window.HOJA_AUDIO_CONTROL.bgm.currentTime })); };
    const r = { duck: await send('duck'), play: await send('play'), pause: await send('pause'), resume: await send('play'), stop: await send('stop') };
    // D-2 live tuning: the BGM channel volume (bgmGain, sent only by the test/local tuning panel)
    // scales the parent's music; absent = unchanged; back to 1 restores it.
    r.gain = await send('play', 0.5); r.gainDuck = await send('duck'); r.gainBack = await send('play', 1);
    // A message from the parent itself (not the game frame) is ignored.
    await send('play');
    await page.evaluate(() => window.postMessage({ type: 'HOJA_GAME_AUDIO_STATE_V1', bgm: 'pause' }, '*')); await page.waitForTimeout(150);
    r.foreign = await page.evaluate(() => ({ paused: window.HOJA_AUDIO_CONTROL.bgm.paused }));
    // Tab hidden pauses, visible resumes.
    const vis = (h) => page.evaluate((h) => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => h }); document.dispatchEvent(new Event('visibilitychange')); }, h);
    await vis(true); r.hidden = await page.evaluate(() => ({ paused: window.HOJA_AUDIO_CONTROL.bgm.paused }));
    await vis(false); await page.waitForTimeout(150); r.visible = await page.evaluate(() => ({ paused: window.HOJA_AUDIO_CONTROL.bgm.paused }));
    // Music off stays off whatever the game says.
    await page.evaluate(() => window.HOJA_AUDIO_CONTROL.setMusic(false)); r.musicOff = await send('play');
    results.parent = r;
    assert.deepEqual([r.duck.paused, r.duck.volume], [false, 0.096]);
    assert.deepEqual([r.play.paused, r.play.volume], [false, 0.24]);
    assert.equal(r.pause.paused, true); assert.equal(r.resume.paused, false);
    assert.deepEqual([r.gain.volume, r.gainDuck.volume, r.gainBack.volume], [0.12, 0.048, 0.24], 'BGM channel volume from the tuning panel');
    assert.equal(r.stop.paused, true); assert.ok(r.stop.t < 0.05, 'stop rewinds');
    assert.equal(r.foreign.paused, false, 'foreign message ignored');
    assert.equal(r.hidden.paused, true); assert.equal(r.visible.paused, false);
    assert.equal(r.musicOff.paused, true);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});

test.after(() => { if (Object.keys(results).length) fs.writeFileSync(path.join(repo, 'verification/phaseD2/sound-browser-results.json'), JSON.stringify(results, null, 1) + '\n'); });
