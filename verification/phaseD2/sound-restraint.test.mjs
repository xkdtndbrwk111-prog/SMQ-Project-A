// D-2 sound restraint (supervisor mid-review §4): the 64 canonical sounds stay;
// what is restrained is actual playback.
//  - an ambient loop already playing is kept (not restarted, not doubled);
//  - positioned loops start within maxDist at an attenuated gain and follow the
//    camera through update(); decorative one-shots off screen stay dropped;
//  - one blow = one impact sound: canonical hit/damage/impact of the SAME attack
//    (opts.blow) within IMPACT_MS; other attacks, boss, warnings and UI never;
//    legacy sounds are never collapsed;
//  - live tuning API (test / local panel): gain, min interval, voices, mute, channels;
//  - player.revive / reward.checkpoint consume no randomness.
// Fake WebAudio clock; no browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../../web/current/js/audio/' + f, import.meta.url), 'utf8');
function rig(extra = {}) {
  const W = { window: {} }; W.window = W; vm.createContext(W);
  vm.runInContext(src('sound-mixer.js').replace("const mixer=create({autoVisibility:true});", "const mixer=create({registry:{sounds:{},events:{},legacySamples:{},minGapMs:35}});"), W);
  const base = { src: 'x', priority: 2, maxVoices: 4, cooldownMs: 0, pitch: [1, 1], rate: 1, volume: .5, spatial: null, quality: 'essential', status: 'approved', loop: false, bus: 'sfx' };
  const sounds = {
    'env.waterfall.loop': { ...base, id: 'env.waterfall.loop', src: 'canon:SP011', bus: 'ambient', loop: true, quality: 'decor', priority: 0, maxVoices: 1, volume: .25, spatial: { maxDist: 500 } },
    'env.drip': { ...base, id: 'env.drip', src: 'canon:SP111D', bus: 'ambient', quality: 'decor', priority: 0, spatial: { maxDist: 500 } },
    'combat.hit.normal': { ...base, id: 'combat.hit.normal', src: 'canon:SP023' },
    'combat.damage.heavy': { ...base, id: 'combat.damage.heavy', src: 'canon:RT240' },
    'combat.damage.light': { ...base, id: 'combat.damage.light', src: 'canon:KI031' },
    'combat.explosion.large': { ...base, id: 'combat.explosion.large', src: 'canon:KS017', priority: 3 },
    'element.fire.impact': { ...base, id: 'element.fire.impact', src: 'canon:RT090', priority: 3 },
    'player.hurt': { ...base, id: 'player.hurt', src: 'legacy:sfx_playerhurt', priority: 3, maxVoices: 1 },
    'legacy.hit': { ...base, id: 'legacy.hit', src: 'legacy:sfx_hit' },
    ...extra
  };
  const REG = { sounds, events: Object.fromEntries(Object.keys(sounds).map((k) => [k, { sound: k }])), legacySamples: {}, minGapMs: 35 };
  let t = 0; const started = [], stopped = [], gains = [];
  const param = () => { const p = { value: 1, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime(v) { p.value = v; } }; return p; };
  const ctx = { state: 'running', currentTime: 0, destination: {},
    createBufferSource() { const s = { buffer: null, loop: false, playbackRate: param(), connect: (g) => g, start(_, off) { s.offset = off; started.push(s); }, stop() { stopped.push(s); }, onended: null }; return s; },
    createGain() { const g = { gain: param(), connect: (x) => x }; gains.push(g); return g; },
    resume() { return Promise.resolve(); }, suspend() { return Promise.resolve(); } };
  let rand = 0;
  const M = W.HOJA_SOUND.create({ registry: REG, backend: { context: () => ctx, master: () => ({}), buffer: () => ({ duration: 4 }), element: () => null, muted: () => false, now: () => t, random: () => { rand++; return .5; } } });
  let view = { x: 0, y: 0, width: 800, height: 600 };
  M.setCamera(() => view);
  return { M, started, stopped, gains, rand: () => rand, tick: (ms) => { t += ms; ctx.currentTime += ms / 1000; }, look: (v) => { view = v; } };
}

test('repeated loop request keeps the playing loop (no restart, no second voice)', () => {
  const r = rig();
  assert.equal(r.M.emit('env.waterfall.loop', { x: 100, y: 100 }), true);
  r.tick(1000);
  for (let i = 0; i < 5; i++) { assert.equal(r.M.emit('env.waterfall.loop', { x: 100, y: 100 }), true); r.tick(500); }
  const st = r.M.stats();
  assert.equal(r.started.length, 1, 'started once');
  assert.equal(r.stopped.length, 0, 'never restarted');
  assert.equal(st.voices.filter((v) => v.id === 'env.waterfall.loop').length, 1);
  assert.equal(st.loopKept, 5);
  assert.equal(st.byId['env.waterfall.loop'], 1);
});

test('positioned loop: starts attenuated inside maxDist, follows the camera, silent past maxDist', () => {
  const r = rig();
  // 250 px right of the view: inside maxDist 500 → starts at half gain (decor loop allowed).
  assert.equal(r.M.emit('env.waterfall.loop', { x: 1050, y: 300 }), true);
  assert.ok(Math.abs(r.gains[0].gain.value - .125) < 1e-9, 'gain .25 × (1 - 250/500)');
  r.look({ x: 600, y: 0, width: 800, height: 600 }); // now on screen
  assert.equal(r.M.update(), 1); assert.ok(Math.abs(r.gains[0].gain.value - .25) < 1e-9, 'full gain on screen');
  r.look({ x: -2000, y: 0, width: 800, height: 600 }); // far away
  r.M.update(); assert.equal(r.gains[0].gain.value, 0, 'silent past maxDist (voice kept, not restarted)');
  assert.equal(r.M.update(), 0, 'no change, no work');
  assert.equal(r.started.length, 1);
  // A loop requested beyond maxDist does not start; a decorative one-shot off screen stays dropped.
  r.M.stopAll(); r.tick(100); r.look({ x: 0, y: 0, width: 800, height: 600 });
  assert.equal(r.M.emit('env.waterfall.loop', { x: 1400, y: 300 }), false);
  assert.equal(r.M.emit('env.drip', { x: 900, y: 300 }), false);
  assert.equal(r.M.stats().offscreen, 2);
});

test('one blow, one impact: only impacts of the SAME attack (opts.blow) within IMPACT_MS collapse', () => {
  const r = rig({
    'boss.hit': { id: 'boss.hit', src: 'canon:SP138', bus: 'sfx', priority: 3, maxVoices: 4, cooldownMs: 0, pitch: [1, 1], rate: 1, volume: .5, spatial: null, quality: 'essential', status: 'approved', loop: false },
    'combat.warn.hazard': { id: 'combat.warn.hazard', src: 'canon:SP093A', bus: 'sfx', priority: 3, maxVoices: 2, cooldownMs: 0, pitch: [1, 1], rate: 1, volume: .5, spatial: null, quality: 'essential', status: 'approved', loop: false },
    'ui.correct': { id: 'ui.correct', src: 'legacy:sfx_correct', bus: 'ui', priority: 3, maxVoices: 2, cooldownMs: 0, pitch: [1, 1], rate: 1, volume: .5, spatial: null, quality: 'essential', status: 'approved', loop: false }
  });
  assert.equal(r.M.IMPACT_MS, 60);
  const by = (id) => r.M.stats().byId[id] || 0;
  // Same attack: hit + damage of blow 'a1' → one sound.
  r.M.emit('combat.hit.normal', { blow: 'a1' }); r.tick(20); r.M.emit('combat.damage.heavy', { blow: 'a1' });
  assert.equal(r.M.stats().impactCollapsed, 1); assert.equal(by('combat.damage.heavy'), 0);
  // Different attacks at the same moment are NOT collapsed (different keys, or no key).
  r.tick(5); r.M.emit('combat.damage.heavy', { blow: 'a2' }); r.tick(1); r.M.emit('element.fire.impact');
  assert.equal(r.M.stats().impactCollapsed, 1); assert.equal(by('combat.damage.heavy'), 1); assert.equal(by('element.fire.impact'), 1);
  // Same attack after the window plays again.
  r.tick(80); r.M.emit('combat.damage.heavy', { blow: 'a1' }); assert.equal(by('combat.damage.heavy'), 2);
  // Boss sounds, hazard warnings and learning feedback are never part of the rule, even with the same key.
  r.tick(200); r.M.emit('combat.hit.normal', { blow: 'b1' }); r.tick(5);
  for (const id of ['boss.hit', 'combat.warn.hazard', 'ui.correct']) assert.equal(r.M.emit(id, { blow: 'b1' }), true, id);
  assert.deepEqual([by('boss.hit'), by('combat.warn.hazard'), by('ui.correct')], [1, 1, 1]); assert.equal(r.M.stats().impactCollapsed, 1);
  // Legacy hurt carries 'hurt:player': a canonical damage sound of the same hit passes that key.
  r.tick(200); r.M.emit('player.hurt'); r.tick(10); r.M.emit('combat.damage.light', { blow: 'hurt:player' });
  assert.equal(r.M.stats().impactCollapsed, 2); assert.equal(by('player.hurt'), 1);
  // A canonical damage of ANOTHER attack right after the hurt still plays.
  r.tick(5); r.M.emit('combat.damage.heavy', { blow: 'a3' }); assert.equal(by('combat.damage.heavy'), 3);
  // Legacy sounds are never collapsed by the rule.
  r.tick(200); r.M.emit('combat.hit.normal', { blow: 'c' }); r.tick(5); assert.equal(r.M.emit('legacy.hit', { blow: 'c' }), true); assert.equal(by('legacy.hit'), 1);
});

test('live tuning: per-sound gain / min interval / voices / mute, channel volumes, reset, JSON round trip', () => {
  const r = rig();
  const plain = (o) => JSON.parse(JSON.stringify(o)); // objects from the vm realm
  const t0 = plain(r.M.getTuning()); assert.equal(t0.format, 'HOJA_SOUND_TUNING'); assert.deepEqual([t0.sounds, t0.channels], [{}, {}]);
  const res = r.M.setTuning({ format: 'HOJA_SOUND_TUNING', version: 1, channels: { sfx: .5, bgm: .3, nope: 1 },
    sounds: { 'combat.hit.normal': { gain: 1.5, minIntervalMs: 200, maxVoices: 1 }, 'combat.damage.heavy': { muted: true }, 'no.such': { gain: 1 }, 'legacy.hit': { gain: 9 } } });
  assert.deepEqual(plain(res.ignored).sort(), ['channel:nope', 'no.such']);
  assert.equal(r.M.getTuning().sounds['legacy.hit'].gain, 2, 'clamped to 0..2');
  assert.equal(r.M.channelVolume('bgm'), .3);
  // gain × registry volume × channel: .5 × 1.5 × .5
  r.M.emit('combat.hit.normal'); assert.ok(Math.abs(r.gains.at(-1).gain.value - .375) < 1e-9);
  // min interval 200 ms for that id
  r.tick(100); assert.equal(r.M.emit('combat.hit.normal'), true); assert.equal(r.M.stats().byId['combat.hit.normal'], 1);
  r.tick(150); r.M.emit('combat.hit.normal'); assert.equal(r.M.stats().byId['combat.hit.normal'], 2);
  // maxVoices 1: the second voice replaced the first (stolen)
  assert.equal(r.M.stats().voices.filter((v) => v.id === 'combat.hit.normal').length, 1);
  // muted: silent and counted
  assert.equal(r.M.emit('combat.damage.heavy'), false); assert.equal(r.M.stats().tuningMuted, 1);
  // Running loop: mute stops it, gain change reaches it.
  r.M.emit('env.waterfall.loop'); const g = r.gains.at(-1);
  r.M.setTuning({ ...r.M.getTuning(), sounds: { ...r.M.getTuning().sounds, 'env.waterfall.loop': { gain: .4 } } });
  assert.ok(Math.abs(g.gain.value - .25 * .4) < 1e-9, 'running loop takes the new gain');
  r.M.setTuning({ ...r.M.getTuning(), sounds: { ...r.M.getTuning().sounds, 'env.waterfall.loop': { muted: true } } });
  assert.equal(r.M.stats().voices.filter((v) => v.id === 'env.waterfall.loop').length, 0, 'muted loop stopped');
  // JSON round trip, then reset to defaults.
  const json = JSON.stringify(r.M.getTuning()); r.M.resetTuning();
  assert.deepEqual(plain([r.M.getTuning().sounds, r.M.getTuning().channels, r.M.channelVolume('sfx')]), [{}, {}, 1]);
  r.M.setTuning(JSON.parse(json)); assert.deepEqual(plain(r.M.getTuning()), JSON.parse(json));
  // Defaults list registry values (used by the panel and the export).
  assert.equal(r.M.tuningDefaults().sounds['combat.hit.normal'].volume, .5);
});

test('new canonical cues (player.revive, reward.checkpoint) consume no randomness', () => {
  const W = { window: {} }; vm.createContext(W);
  vm.runInContext(src('sound-registry.js'), W);
  const REG = W.window.HOJA_SOUND_REGISTRY;
  const r = rig({ 'player.revive': REG.sounds['player.revive'], 'reward.checkpoint': REG.sounds['reward.checkpoint'] });
  for (const id of ['player.revive', 'reward.checkpoint']) {
    assert.deepEqual([...REG.sounds[id].pitch], [1, 1]); assert.equal(REG.sounds[id].variants, undefined);
    assert.equal(REG.events[id].sound, id);
    r.M.emit(id); r.tick(1000);
  }
  assert.equal(r.rand(), 0, 'Math.random not consumed');
  assert.equal(r.M.stats().played, 2);
});
