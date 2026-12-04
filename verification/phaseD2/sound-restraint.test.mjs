// D-2 sound restraint (supervisor mid-review §4): the 64 canonical sounds stay;
// what is restrained is actual playback.
//  - an ambient loop already playing is kept (not restarted, not doubled);
//  - positioned loops start within maxDist at an attenuated gain and follow the
//    camera through update(); decorative one-shots off screen stay dropped;
//  - one blow = one impact sound (canonical hit/damage/impact within IMPACT_MS,
//    or right after the legacy player hurt); legacy sounds are never collapsed;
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

test('one blow, one impact: canonical impacts within IMPACT_MS collapse; legacy never collapsed', () => {
  const r = rig();
  assert.equal(r.M.IMPACT_MS, 60);
  assert.equal(r.M.emit('combat.hit.normal'), true);
  r.tick(20); r.M.emit('combat.damage.heavy');            // same blow → collapsed
  r.tick(20); r.M.emit('element.fire.impact');           // higher priority → plays
  r.tick(70); r.M.emit('combat.hit.normal');             // 70 ms after fire impact (priority 3) → plays? 70 > 60 → plays
  let st = r.M.stats();
  assert.equal(st.impactCollapsed, 1);
  assert.deepEqual([st.byId['combat.hit.normal'], st.byId['combat.damage.heavy'], st.byId['element.fire.impact']], [2, undefined, 1]);
  // Non-impact canonical sounds are not part of the group.
  r.tick(5); assert.equal(r.M.emit('combat.explosion.large'), true); assert.equal(r.M.stats().byId['combat.explosion.large'], 1);
  // Legacy hurt then canonical damage in the same blow → the canonical one collapses.
  r.tick(200); r.M.emit('player.hurt'); r.tick(10); r.M.emit('combat.damage.heavy');
  st = r.M.stats(); assert.equal(st.impactCollapsed, 2); assert.equal(st.byId['player.hurt'], 1); assert.equal(st.byId['combat.damage.heavy'], undefined);
  // Legacy sounds are untouched by the rule even right after a canonical impact.
  r.tick(200); r.M.emit('combat.hit.normal'); r.tick(5); assert.equal(r.M.emit('legacy.hit'), true); assert.equal(r.M.stats().byId['legacy.hit'], 1);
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
