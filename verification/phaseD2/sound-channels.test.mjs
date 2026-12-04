// D-2A-1: four sound channels (bgm / ambient / game sfx / ui) and the situation table.
// Fake WebAudio clock; no browser. The parent-page BGM path is checked in sound-browser.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../../web/current/js/audio/' + f, import.meta.url), 'utf8');
function rig() {
  const W = { window: {} }; W.window = W; vm.createContext(W);
  vm.runInContext(src('sound-mixer.js').replace("const mixer=create({autoVisibility:true});", "const mixer=create({registry:{sounds:{},events:{},legacySamples:{},minGapMs:35}});"), W);
  const base = { src: 'x', priority: 1, maxVoices: 4, cooldownMs: 0, pitch: [1, 1], rate: 1, volume: .5, spatial: null, quality: 'essential', status: 'approved', loop: false };
  const sounds = {
    'amb.loop': { ...base, id: 'amb.loop', src: 'a.ogg', bus: 'ambient', loop: true, quality: 'decor', priority: 0, maxVoices: 1 },
    'amb.drip': { ...base, id: 'amb.drip', src: 'd.ogg', bus: 'ambient', quality: 'decor', priority: 0 },
    'sfx.hit': { ...base, id: 'sfx.hit', src: 'h.ogg', bus: 'sfx' },
    'ui.ok': { ...base, id: 'ui.ok', src: 'u.ogg', bus: 'ui', priority: 3 }
  };
  const REG = { sounds, events: Object.fromEntries(Object.keys(sounds).map((k) => [k, { sound: k }])), legacySamples: {}, minGapMs: 35 };
  let t = 0; const started = [], stopped = [];
  const param = () => ({ value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {} });
  const ctx = { state: 'running', currentTime: 0, destination: {},
    createBufferSource() { const s = { buffer: null, loop: false, playbackRate: param(), connect: (g) => g, start(_, off) { s.offset = off; started.push(s); }, stop() { stopped.push(s); }, onended: null }; return s; },
    createGain() { return { gain: param(), connect: (x) => x }; },
    resume() { this.state = 'running'; return Promise.resolve(); }, suspend() { this.state = 'suspended'; return Promise.resolve(); } };
  const M = W.HOJA_SOUND.create({ registry: REG, backend: { context: () => ctx, master: () => ({}), buffer: () => ({ duration: 4 }), element: () => null, muted: () => false, now: () => t, random: () => .5 } });
  const bgm = []; M.onBgmState((b) => bgm.push(b));
  return { M, ctx, started, stopped, bgm, tick: (ms) => { t += ms; ctx.currentTime += ms / 1000; } };
}
const ch = (M) => JSON.parse(JSON.stringify(M.stats().channels));

test('play: every channel plays; BGM wanted', () => {
  const r = rig();
  for (const id of ['amb.loop', 'sfx.hit', 'ui.ok']) assert.equal(r.M.emit(id), true, id);
  assert.deepEqual([r.M.state, r.M.bgmState], ['play', 'play']);
  assert.deepEqual(Object.values(ch(r.M)).map((c) => c.active), [1, 1, 1, 0]); // sfx, ambient, ui, bgm order of busGain keys
});

test('pause: ambient parked, game SFX stopped and blocked, UI allowed, BGM pause; resume restarts the loop once at its position', () => {
  const r = rig();
  r.M.emit('amb.loop'); r.M.emit('sfx.hit'); r.tick(1500);
  r.M.setState('pause');
  let c = ch(r.M);
  assert.equal(c.ambient.active, 0); assert.equal(c.ambient.parked, 1); assert.equal(c.sfx.active, 0);
  assert.equal(r.M.emit('sfx.hit'), false, 'no game SFX while paused');
  assert.equal(r.M.emit('amb.drip'), false, 'no new ambient while paused');
  assert.equal(r.M.emit('ui.ok'), true, 'UI allowed');
  assert.deepEqual(r.bgm.slice(-1), ['pause']);
  r.tick(5000);
  r.M.setState('play');
  c = ch(r.M);
  assert.equal(c.ambient.active, 1); assert.equal(c.ambient.parked, 0);
  const restarted = r.started.at(-1);
  assert.equal(restarted.loop, true); assert.ok(Math.abs(restarted.offset - 1.5) < 1e-9, 'loop resumes at 1.5 s, not from the start');
  // Game SFX from before the pause are not replayed.
  assert.equal(r.started.filter((s) => s.offset === 0).length, 3, 'loop, hit, ui only');
  r.M.setState('pause'); r.M.setState('play'); r.M.setState('play');
  assert.equal(ch(r.M).ambient.active, 1, 'no duplicate loop after repeated pause/resume');
  assert.equal(r.M.emit('amb.loop'), true); assert.equal(ch(r.M).ambient.active, 1, 'maxVoices 1 keeps one loop');
});

test('quiz: BGM duck, ambient paused, game SFX stopped, UI allowed', () => {
  const r = rig();
  r.M.emit('amb.loop'); r.M.emit('sfx.hit');
  r.M.setState('quiz');
  const c = ch(r.M);
  assert.deepEqual([c.ambient.active, c.ambient.parked, c.sfx.active], [0, 1, 0]);
  assert.equal(r.M.emit('sfx.hit'), false); assert.equal(r.M.emit('ui.ok'), true);
  assert.deepEqual(r.bgm.slice(-1), ['duck']);
  r.M.setState('play'); assert.deepEqual(r.bgm.slice(-1), ['play']); assert.equal(ch(r.M).ambient.active, 1);
});

test('hidden overrides the game state: UI also stopped; return restores the game state', () => {
  const r = rig();
  r.M.emit('amb.loop'); r.M.emit('ui.ok'); r.M.setState('quiz');
  r.M.setHidden(true);
  let c = ch(r.M);
  assert.deepEqual([c.ambient.active, c.ui.active, c.sfx.active], [0, 0, 0]);
  assert.equal(r.M.emit('ui.ok'), false); assert.deepEqual(r.bgm.slice(-1), ['pause']);
  r.M.setHidden(false);
  assert.deepEqual(r.bgm.slice(-1), ['duck'], 'back to quiz');
  assert.equal(ch(r.M).ambient.active, 0, 'still in quiz: ambient stays paused');
  r.M.setState('play'); assert.equal(ch(r.M).ambient.active, 1);
});

test('transition (Maker map switch) and ended clear ambient + game SFX; UI allowed; next scene plays', () => {
  for (const st of ['transition', 'ended']) {
    const r = rig();
    r.M.setOwner('scene#1'); r.M.emit('amb.loop'); r.M.emit('sfx.hit'); r.M.setState('pause');
    r.M.setState(st);
    const c = ch(r.M);
    assert.deepEqual([c.ambient.active, c.ambient.parked, c.sfx.active], [0, 0, 0], st);
    assert.equal(r.M.emit('ui.ok'), true); assert.deepEqual(r.bgm.slice(-1), ['stop']);
    r.M.setOwner('scene#2'); r.M.setState('play');
    assert.equal(ch(r.M).ambient.active, 0, st + ': old loop not revived');
  }
});

test('owner cleanup removes one scene run only; channel volume, mute and stopAll', () => {
  const r = rig();
  r.M.setOwner('a'); r.M.emit('amb.loop'); r.M.setOwner('b'); r.M.emit('sfx.hit'); r.M.emit('ui.ok');
  assert.equal(r.M.cleanupOwner('a'), 1);
  assert.deepEqual(JSON.parse(JSON.stringify(r.M.stats().voices.map((v) => v.owner))), ['b', 'b']);
  r.M.setChannelVolume('sfx', .5); assert.equal(ch(r.M).sfx.volume, .5);
  assert.throws(() => r.M.setChannelVolume('nope', 1));
  r.M.muteChannel('ui', true); assert.equal(ch(r.M).ui.active, 0, 'mute stops UI voices'); assert.equal(r.M.emit('ui.ok'), false);
  r.M.muteChannel('ui', false); r.tick(20);
  assert.equal(r.M.emit('ui.ok'), true); assert.equal(ch(r.M).ui.active, 1);
  assert.equal(r.M.stopAll(), 2, 'sfx.hit + ui.ok'); assert.equal(r.M.stats().active, 0);
  assert.throws(() => r.M.setState('hidden')); assert.throws(() => r.M.setState('x'));
});
