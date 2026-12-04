// Phase D-1B: common sound registry + mixer + Sound Lab.
// Node part: registry validation, legacy coverage, exact parity with the
// pre-registry audio.js, mixer rules with a fake AudioContext.
// Browser part: sound-lab.html on the test build (dist-current-test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const src = (f) => fs.readFileSync(path.join(repo, 'web/current', f), 'utf8');
const REGISTRY = src('js/audio/sound-registry.js'), MIXER = src('js/audio/sound-mixer.js'), AUDIO = src('js/audio.js');
// The audio.js that shipped before the registry (Phase D-0 baseline commit).
const ORIGINAL_AUDIO = execFileSync('git', ['show', 'fb699ee:web/current/js/audio.js'], { cwd: repo, encoding: 'utf8' });
const LEGACY_36 = ['step_grass1', 'step_grass2', 'step_wood1', 'step_wood2', 'step_sand1', 'step_sand2', 'step_snow1', 'step_snow2', 'sleep', 'collect', 'alert', 'glitch', 'blankey', 'bonk', 'clear', 'correct', 'hop', 'jump', 'jumpy', 'land', 'owldash', 'owlrise', 'playerhurt', 'quiz', 'roach', 'shell1', 'shell2', 'shellkick', 'stagestart', 'stomp1', 'stomp2', 'stone1', 'stone2', 'strong', 'strongstart', 'wrong'];

function loadRegistry() { const ctx = { window: {} }; vm.createContext(ctx); vm.runInContext(REGISTRY, ctx); return ctx.window.HOJA_SOUND_REGISTRY; }
function loadMixer() { const ctx = { window: {}, performance: { now: () => 0 } }; vm.createContext(ctx); vm.runInContext(REGISTRY + '\n;\n' + MIXER, ctx); return ctx.window; }

// A fake page: deterministic Math.random sequence, manual clock, fallback
// <audio> elements (no AudioContext) that record what was played.
function fakePage(code) {
  const handlers = {}, played = [];
  let seed = 12345, randomCalls = 0, now = 1000;
  const math = Object.create(Math);
  math.random = () => { randomCalls++; seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const document = { getElementById(id) {
    if (id === 'hojaBgm') return { volume: 1, pause() {} };
    if (id === 'soundBtn') return {};
    if (!id.startsWith('sfx_')) return null;
    return { cloneNode() { return { duration: .05, play() { played.push({ id, rate: this.playbackRate, volume: this.volume, at: now }); }, addEventListener() {} }; } };
  } };
  const window = { addEventListener(type, h) { handlers[type] = h; } };
  vm.runInNewContext(code, { window, document, performance: { now: () => now }, Math: math, setTimeout: () => 1, clearTimeout() {} });
  const audio = window.HOJA_CREATE_AUDIO({ activeScene: () => null, remainingMs: () => 600000 });
  handlers.message({ data: { type: 'HOJA_PARENT_AUDIO_STATE_V053', sfxOn: true } });
  return { audio, played, window, advance: (ms) => { now += ms; }, get randomCalls() { return randomCalls; } };
}

test('registry validates, is deep-frozen and loads via node:vm', () => {
  const R = loadRegistry();
  assert.deepEqual([...R.validate()], []);
  assert.ok(Object.isFrozen(R) && Object.isFrozen(R.sounds) && Object.isFrozen(R.sounds['move.jump']) && Object.isFrozen(R.sounds['move.jump'].pitch) && Object.isFrozen(R.events['player.step.grass'].by.loud));
  for (const s of Object.values(R.sounds)) {
    for (const k of ['id', 'src', 'bus', 'priority', 'maxVoices', 'cooldownMs', 'pitch', 'rate', 'volume', 'spatial', 'loop', 'quality', 'status', 'license']) assert.ok(k in s, s.id + ' has ' + k);
    if (s.status === 'temp') assert.fail('no temporary test sounds in the committed registry: ' + s.id);
  }
  // Percy and J5 share the fire element sounds.
  assert.equal(R.events['enemy.percy.fire'].sound, 'element.fire.launch');
  assert.equal(R.events['enemy.j5.fire'].sound, 'element.fire.launch');
  assert.equal(R.events['enemy.percy.fire.impact'].sound, R.events['enemy.j5.fire.impact'].sound);
  for (const c of ['move', 'combat', 'death', 'element.fire', 'element.ice', 'element.magic', 'element.electric', 'element.laser', 'env', 'gimmick', 'machine', 'reward', 'boss', 'ui'])
    assert.ok(Object.keys(R.sounds).some((id) => id.startsWith(c + '.')), 'candidate category ' + c);
});

test('all 36 legacy samples are mapped and match the arcade <audio> tags', () => {
  const R = loadRegistry();
  assert.deepEqual(Object.keys(R.legacySamples).sort(), [...LEGACY_36].sort());
  const tags = [...src('arcade.html').matchAll(/<audio id="sfx_([a-z0-9_]+)"/g)].map((m) => m[1]).sort();
  assert.deepEqual(tags, [...LEGACY_36].sort());
  const usedByEvent = new Set();
  for (const ev of Object.values(R.events)) { const s = R.sounds[ev.sound]; if (ev.legacy || ev.direct) for (const v of s.variants || [s.src]) usedByEvent.add(R.legacyKey(v)); }
  for (const k of LEGACY_36) assert.ok(usedByEvent.has(k), 'sample used by a legacy event: ' + k);
  assert.equal(R.sounds['env.water.splash'].src, 'synth:waterSplash');
});

test('every SFX.* method in audio.js emits registered (non-silent) events', () => {
  const R = loadRegistry();
  const block = AUDIO.slice(AUDIO.indexOf('const SFX={'), AUDIO.indexOf('function toggleSound'));
  const methods = [...block.matchAll(/^ {4}([a-zA-Z]+)\(/gm)].map((m) => m[1]);
  const originalBlock = ORIGINAL_AUDIO.slice(ORIGINAL_AUDIO.indexOf('const SFX={'), ORIGINAL_AUDIO.indexOf('function toggleSound'));
  assert.deepEqual(methods, [...originalBlock.matchAll(/^ {4}([a-zA-Z]+)\(/gm)].map((m) => m[1]), 'same SFX method names as before');
  assert.equal(methods.length, 42);
  assert.deepEqual(Object.keys(R.legacyMethods).sort(), [...methods].sort());
  // Call each method and record emitted events.
  const p = fakePage(REGISTRY + '\n;\n' + MIXER + '\n;\n' + AUDIO);
  const emitted = {}, emit = p.window.HOJA_SOUND.emit;
  for (const m of methods) {
    p.window.HOJA_SOUND.emit = (name, o) => { (emitted[m] ||= []).push(name); return emit(name, o); };
    const args = m === 'step' ? ['grass'] : m === 'stomp' ? [3] : m === 'comboCue' ? [3] : [];
    p.audio.SFX[m](...args); p.advance(2000);
  }
  for (const m of methods) for (const name of emitted[m]) {
    assert.ok(R.events[name], m + ' → ' + name + ' registered');
    assert.notEqual(R.soundFor(name).src, null, m + ' → ' + name + ' has a source');
    assert.ok(R.legacyMethods[m].includes(name), m + ' declares ' + name);
  }
  assert.deepEqual(Object.keys(p.window.HOJA_SOUND.stats().unregistered), []);
});

test('exact parity with the pre-registry audio.js: same samples, rates, volumes, gaps and randomness', () => {
  const methods = ['jump', 'sleep', 'stomp', 'shellHit', 'comboCue', 'raftWarning', 'crumbleWarning', 'bonk', 'skid', 'strongStart', 'strongImpact', 'stoneCrack', 'stoneBreak', 'land', 'quiz', 'correct', 'wrong', 'death', 'clear', 'hop', 'stageStart', 'enemyJump', 'owlWake', 'owlDash', 'roachAlert', 'ghostAlert', 'hermieWake', 'martianAlert', 'martianCharge', 'robotStun', 'robotReboot', 'circuitAlert', 'gimmickSaw', 'gimmickPendulum', 'gimmickFan', 'gimmickFlame', 'gimmickBlocks', 'waterSplash', 'spring', 'collect', 'crumble', 'step'];
  // Steps >= one frame (8 ms) apart; the same-frame rule is the only intended difference.
  const steps = [10, 20, 30, 45, 70, 130, 300, 900, 1500];
  const script = []; let s = 7;
  const r = () => { s = (s * 48271) % 2147483647; return s / 2147483647; };
  for (let i = 0; i < 1500; i++) {
    const m = methods[Math.floor(r() * methods.length)];
    const args = m === 'step' ? [['grass', 'wood', 'sand', 'snow'][Math.floor(r() * 4)], r() < .5] : m === 'stomp' ? [1 + Math.floor(r() * 9)] : m === 'comboCue' ? [1 + Math.floor(r() * 4)] : [];
    script.push([m, args, steps[Math.floor(r() * steps.length)]]);
  }
  const run = (code) => {
    const p = fakePage(code);
    p.audio.setVolume(.8);
    for (const [m, args, dt] of script) { p.audio.SFX[m](...args); p.advance(dt); }
    p.audio.playSampleSfx('hop', .42, 1.5, 0);
    return { played: p.played, random: p.randomCalls };
  };
  const before = run(ORIGINAL_AUDIO), after = run(REGISTRY + '\n;\n' + MIXER + '\n;\n' + AUDIO);
  assert.ok(before.played.length > 500, 'script exercises many sounds: ' + before.played.length);
  assert.equal(after.random, before.random, 'same number of Math.random calls');
  assert.deepEqual(after.played, before.played);
});

test('unregistered events are silent and counted; unknown events too', () => {
  const p = fakePage(REGISTRY + '\n;\n' + MIXER + '\n;\n' + AUDIO);
  const M = p.window.HOJA_SOUND;
  // D-2A-2: enemy.death.robot / element.fire.launch now have canonical sounds (RT030 / SP081);
  // without the local restricted audio pack they are silent and counted as unavailable.
  assert.equal(M.emit('enemy.death.robot', { weight: 'heavy' }), false);
  assert.equal(M.emit('enemy.death.robot'), false);
  assert.equal(M.emit('element.fire.launch'), false);
  assert.equal(M.emit('env.wind'), false);
  assert.equal(M.emit('enemy.death.spirit'), false);
  assert.equal(M.emit('no.such.event'), false);
  assert.equal(M.play('boss.roar'), false);
  assert.equal(p.played.length, 0);
  const st = M.stats();
  assert.equal(st.unavailable, 3);
  assert.equal(st.unregistered['enemy.death.robot'], undefined);
  assert.equal(st.unregistered['env.wind'], 1);
  assert.equal(st.unregistered['enemy.death.spirit'], 1);
  assert.equal(st.unregistered['no.such.event'], 1);
  assert.equal(st.unknown['no.such.event'], 1);
  assert.equal(st.unregistered['#boss.roar'], 1);
});

// Fake WebAudio for mixer rule tests.
function fakeMixer({ cap = 16, quality } = {}) {
  const W = loadMixer();
  let t = 0; const started = [], stopped = [];
  const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} });
  const ctx = { state: 'running', currentTime: 0, destination: {},
    createBufferSource() { const s = { buffer: null, playbackRate: param(), connect: (g) => g, start() { started.push(s); }, stop() { stopped.push(s); }, onended: null }; return s; },
    createGain() { return { gain: param(), connect: (x) => x }; },
    createOscillator() { return { type: '', frequency: param(), connect: (x) => x, start() {}, stop() {}, onended: null }; },
    resume() { this.state = 'running'; return Promise.resolve(); }, suspend() { this.state = 'suspended'; return Promise.resolve(); } };
  const M = W.HOJA_SOUND.create({ quality, backend: { context: () => ctx, master: () => ({}), buffer: () => ({ duration: .5 }), element: () => null, muted: () => false, now: () => t, random: () => .5 } });
  M.setVoiceCap(cap);
  return { M, ctx, started, stopped, tick: (ms) => { t += ms; }, R: W.HOJA_SOUND_REGISTRY };
}

test('mixer: global voice cap, per-id maxVoices, once per frame, cooldown', () => {
  const f = fakeMixer({ cap: 4 });
  const ids = ['move.jump', 'move.bonk', 'combat.hit.strong', 'ui.correct', 'ui.wrong', 'ui.quiz.open'];
  for (const id of ids) f.M.play(id);
  let st = f.M.stats();
  assert.equal(st.active, 4, 'capped at 4');
  assert.ok(st.stolen + st.dropped >= 2);
  f.M.stopAll(); f.M.resetStats();
  assert.equal(f.M.stats().active, 0);
  // per-id: ui.correct maxVoices 2 → the third steals the oldest of the same id
  const g = fakeMixer();
  for (let i = 0; i < 3; i++) { g.M.play('ui.correct'); g.tick(50); }
  st = g.M.stats();
  assert.equal(st.byId['ui.correct'], 3); assert.equal(st.voices.filter((v) => v.id === 'ui.correct').length, 2); assert.equal(st.stolen, 1);
  // once per frame: combo note has a 0 ms gap, the same id twice in one frame collapses
  assert.equal(g.M.emit('combat.stomp.combo', { level: 1 }), true);
  assert.equal(g.M.emit('combat.stomp.combo', { level: 2 }), true);
  assert.equal(g.M.stats().byId['combat.stomp.combo'], 1);
  g.tick(16); g.M.emit('combat.stomp.combo', { level: 3 });
  assert.equal(g.M.stats().byId['combat.stomp.combo'], 2);
  // cooldown: gimmick saw 900 ms
  g.M.emit('gimmick.saw'); g.tick(500); g.M.emit('gimmick.saw');
  assert.equal(g.M.stats().byId['gimmick.saw'], 1);
  g.tick(400); g.M.emit('gimmick.saw');
  assert.equal(g.M.stats().byId['gimmick.saw'], 2);
  // event group cooldown: shell hits 60 ms
  g.M.emit('combat.shell.hit'); g.tick(30); g.M.emit('combat.shell.hit');
  assert.equal(g.M.stats().byId['combat.hit.shell'], 1);
  // ladder: combo level raises the rate
  const h = fakeMixer(); h.M.emit('combat.stomp.combo', { level: 3 });
  assert.equal(h.started[0].playbackRate.value, Math.min(2, 1 + 3 * .12));
  // weight variation on a by-map (pitch range centre)
  assert.ok(h.R.events['enemy.death.normal'].by.weight.heavy.pitch[1] < 1);
});

test('mixer: priority stealing (decor first, decor never steals), quality factor, distance, suspend, stopAll', () => {
  const f = fakeMixer({ cap: 4 });
  f.M.emit('player.step.grass'); f.tick(10); f.M.emit('player.step.wood'); f.tick(10);
  f.M.emit('ui.correct'); f.M.emit('ui.wrong');
  assert.equal(f.M.stats().active, 4);
  f.tick(10); f.M.emit('ui.quiz.open'); // essential priority 3 steals a decor step first
  let st = f.M.stats();
  assert.equal(st.stolen, 1); assert.equal(st.voices.filter((v) => v.decor).length, 1);
  f.tick(10); f.M.emit('ui.stage.clear'); // steals the remaining step
  st = f.M.stats(); assert.equal(st.stolen, 2); assert.equal(st.voices.filter((v) => v.decor).length, 0);
  f.tick(10); f.M.emit('player.step.sand'); // decor never steals
  f.tick(10); f.M.emit('player.land'); // priority 1 cannot steal priority 3 UI
  st = f.M.stats(); assert.equal(st.dropped, 2); assert.equal(st.active, 4);
  assert.deepEqual([...st.voices.map((v) => v.id)].sort(), ['ui.correct', 'ui.quiz.open', 'ui.stage.clear', 'ui.wrong']);
  // quality factor 0 → decor/ambient silent; essential unaffected
  const q = fakeMixer({ quality: () => 0 });
  assert.equal(q.M.emit('gimmick.saw'), false); assert.equal(q.M.emit('player.jump'), true);
  assert.equal(q.M.stats().qualityFactor, 0);
  // distance: camera view 0..640 x 0..360
  const d = fakeMixer(); d.M.setCamera(() => ({ x: 0, y: 0, width: 640, height: 360 }));
  assert.equal(d.M.emit('gimmick.saw', { x: 900, y: 100 }), false, 'off-screen decor skipped');
  assert.equal(d.M.emit('enemy.roach.alert', { x: 640 + 360, y: 100 }), true, 'essential within maxDist plays');
  const g = d.started.at(-1); assert.ok(g, 'started');
  assert.equal(d.M.emit('enemy.ghost.alert', { x: 640 + 5000, y: 100 }), false, 'beyond maxDist');
  assert.equal(d.M.stats().offscreen, 2);
  // suspend / resume
  d.tick(1000); d.M.suspend('pause'); assert.equal(d.M.emit('player.jump'), false); assert.equal(d.M.stats().suspended, 1);
  d.M.resume('pause'); assert.equal(d.M.emit('player.jump'), true);
  assert.ok(d.M.stats().active > 0); d.M.stopAll(); assert.equal(d.M.stats().active, 0);
  // synth splash uses oscillators, no buffer
  assert.equal(d.M.emit('env.water.splash'), true);
});

test('browser: sound-lab.html plays every legacy sample from the test build, counts unregistered, caps a 50-event burst', async () => {
  const root = path.join(repo, 'dist-current-test');
  assert.ok(fs.existsSync(path.join(root, 'sound-lab.html')), 'run HOJA_TEST_PROBE=1 node tools/build_current.mjs first');
  assert.ok(!fs.existsSync(path.join(repo, 'dist-current/sound-lab.html')), 'release build has no Sound Lab');
  const { chromium } = await import('../phase2/harness/node_modules/playwright/index.mjs');
  const server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info', '--autoplay-policy=no-user-gesture-required'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/sound-lab.html`);
    await page.waitForFunction(() => window.SOUND_LAB_READY === true, null, { timeout: 60000 });
    await page.click('#mute');
    const r = await page.evaluate(async () => {
      const L = window.SOUND_LAB; let starts = 0;
      const orig = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...a) { starts++; return orig.apply(this, a); };
      const perSample = {};
      for (const k of L.samples) { const before = starts; const ok = L.playSample(k); await new Promise((res) => setTimeout(res, 15)); perSample[k] = ok && starts === before + 1; }
      L.playSample('synth:waterSplash');
      L.mixer.stopAll(); await new Promise((res) => setTimeout(res, 30));
      L.mixer.emit('enemy.death.robot'); L.mixer.emit('enemy.death.robot'); L.mixer.emit('boss.intro'); L.mixer.emit('enemy.death.spirit');
      await new Promise((res) => setTimeout(res, 30));
      const burst = L.burst(50);
      const st = L.mixer.stats();
      return { unavailable: st.unavailable, muted: L.audio.muted, decoded: L.audio.loadedSamples(), samples: L.samples.length, perSample, burst, unreg: st.unregistered, active: st.active, cap: st.voiceCap, validate: L.registry.validate().length,
        rows: document.querySelectorAll('#samples tr').length, events: document.querySelectorAll('#events tr').length };
    });
    assert.equal(r.muted, false);
    assert.equal(r.samples, 36); assert.equal(r.decoded, 36, 'all 36 embedded samples decode');
    assert.deepEqual(Object.entries(r.perSample).filter(([, ok]) => !ok), [], 'every sample starts a buffer source');
    assert.equal(r.rows, 37, '36 samples + synth splash listed');
    assert.ok(r.events > 90);
    assert.equal(r.validate, 0);
    // D-2A-2 (R5): enemy.death.robot now has a canonical sound (RT030). The test build does not
    // serve the restricted audio pack, so it is silent and counted as unavailable (same change
    // as the unit test above); boss.intro / enemy.death.spirit are still unregistered.
    assert.ok(r.unavailable >= 2 && r.unreg['enemy.death.robot'] === undefined, JSON.stringify({ unavailable: r.unavailable, unreg: r.unreg }));
    assert.ok(r.unreg['boss.intro'] >= 1 && r.unreg['enemy.death.spirit'] >= 1, JSON.stringify(r.unreg));
    assert.ok(r.active <= r.cap && r.burst.active <= 16, 'voice cap holds: ' + JSON.stringify(r.burst));
    assert.ok(r.burst.dropped + r.burst.stolen + r.burst.collapsed > 0, JSON.stringify(r.burst));
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); }
});
