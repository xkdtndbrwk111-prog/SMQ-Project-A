// Phase D-1: Adaptive Quality controller — deterministic unit tests with
// synthetic frame times (no browser). Thresholds are the directive's initial
// test values; these tests pin the policy, not final balance.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../../web/current/js/perf/' + f, import.meta.url), 'utf8');
function load() {
  const ctx = { setTimeout };
  vm.createContext(ctx);
  vm.runInContext(src('quality.js'), ctx);
  vm.runInContext(src('frame-monitor.js'), ctx);
  vm.runInContext(src('anim-clock.js'), ctx);
  return ctx;
}
function memStorage() { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m }; }
/** Run `ms` of frames at `fps`; returns the end time. */
function run(q, t, ms, fps, excluded = false) {
  const d = 1000 / fps; const end = t + ms;
  for (; t < end; t += d) q.sample(d, t + d, excluded);
  return end;
}

test('steady 60 FPS keeps high; brief drops do not change level', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 20000, 60);
  assert.equal(q.level, 'high');
  // 1.5 s at 20 FPS (shorter than every hold time), then recovery.
  t = run(q, t, 1500, 20); t = run(q, t, 10000, 60);
  assert.equal(q.level, 'high');
  assert.equal(q.stats().transitions, 0);
});

test('below 50 FPS for 5 s steps down one level; not earlier', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 3000, 60);
  t = run(q, t, 5000, 45);           // window needs ~1 s to fill, so 5 s total isn't quite enough
  assert.equal(q.level, 'high');
  t = run(q, t, 1500, 45);
  assert.equal(q.level, 'medium');
  assert.match(q.stats().history[0].reason, /fps<50 5s/);
});

test('below 40 FPS for 3 s takes the fast path; below 25 for 2 s drops two levels', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  t = run(q, t, 4300, 35);
  assert.equal(q.level, 'medium');
  const q2 = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  t = run(q2, 0, 2000, 60);
  t = run(q2, t, 3200, 20);
  assert.equal(q2.level, 'low');
  assert.match(q2.stats().history[0].reason, /fps<25 2s/);
});

test('downgrade cooldown: after a step, the normal path waits 10 s', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  t = run(q, t, 6500, 45);
  assert.equal(q.level, 'medium');
  t = run(q, t, 7000, 45);            // 5 s hold satisfied but inside cooldown
  assert.equal(q.level, 'medium');
  t = run(q, t, 5000, 45);
  assert.equal(q.level, 'low');
});

test('upgrade needs 30 s at >= 58 FPS', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  t = run(q, t, 6500, 45);
  assert.equal(q.level, 'medium');
  t = run(q, t, 29000, 60);
  assert.equal(q.level, 'medium');
  t = run(q, t, 5000, 60);
  assert.equal(q.level, 'high');
});

test('excluded frames (hidden, quiz, pause, loading) never cause a change and reset the window', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  t = run(q, t, 60000, 10, true);     // a minute of terrible frames while excluded
  assert.equal(q.level, 'high');
  assert.equal(q.stats().transitions, 0);
  // Long stall (tab switch) is ignored too.
  q.sample(5000, t + 5000, false); t += 5000;
  t = run(q, t, 3000, 60);
  assert.equal(q.level, 'high');
});

test('flapping is prevented: failed upgrade is blocked with backoff; >3 changes/min locks', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  t = run(q, t, 6500, 45);            // high -> medium
  t = run(q, t, 33000, 60);           // medium -> high
  assert.equal(q.level, 'high');
  t = run(q, t, 6500, 45);            // fails quickly: high -> medium, upgrade to high blocked
  assert.equal(q.level, 'medium');
  const blocked = q.stats().upBlockedUntil[0];
  assert.ok(blocked > t, 'upgrade to high is blocked');
  t = run(q, t, 40000, 60);           // good frames but still blocked
  assert.equal(q.level, 'medium');
  t = run(q, t, blocked - t + 31000, 60);
  assert.equal(q.level, 'high');
});

test('minimal and still under 60-profile thresholds switches to the 30 FPS profile; it can return', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  let t = run(q, 0, 2000, 60);
  for (let i = 0; i < 12 && q.level !== 'minimal'; i++) t = run(q, t, 11000, 35);
  assert.equal(q.level, 'minimal');
  t = run(q, t, 15000, 35);
  assert.equal(q.profile, 30);
  // 35 FPS is fine under the 30 profile: it climbs back over time.
  for (let i = 0; i < 6; i++) t = run(q, t, 34000, 35);
  assert.equal(q.level, 'high');
  assert.equal(q.profile, 30);
  t = run(q, t, 34000, 60);
  assert.equal(q.profile, 60);
});

test('manual mode pins the level; auto resumes; stable level is stored and restored', () => {
  const ctx = load(); const st = memStorage();
  const q = ctx.HOJA_QUALITY_CREATE({ storage: st });
  q.setManual('low');
  let t = run(q, 0, 40000, 20);
  assert.equal(q.level, 'low');
  assert.equal(q.mode, 'manual');
  const q2 = ctx.HOJA_QUALITY_CREATE({ storage: st });
  assert.equal(q2.level, 'low'); assert.equal(q2.mode, 'manual');
  q2.setManual(null);
  assert.equal(q2.level, 'low');      // auto resumes from the pinned level
  t = run(q2, 0, 70000, 55);          // 50..58 FPS: no change; held long enough to save as stable
  assert.equal(q2.level, 'low');
  const saved = JSON.parse(st.getItem('hoja.quality.v1'));
  assert.equal(saved.mode, 'auto');
  assert.equal(saved.stableLevel, q2.level);
  const q3 = ctx.HOJA_QUALITY_CREATE({ storage: st });
  assert.equal(q3.level, q2.level);
});

test('factors: essential classes do not exist; decor factors are monotonic and bounded', () => {
  const q = load().HOJA_QUALITY_CREATE({ storage: memStorage() });
  for (const [name, f] of Object.entries(q.FACTORS)) {
    assert.equal(f.length, 4, name);
    for (let i = 0; i < 4; i++) { assert.ok(f[i] >= 0 && f[i] <= 1, name); if (i) assert.ok(f[i] <= f[i - 1], name + ' monotonic'); }
    assert.equal(f[0], 1, name + ' high shows everything');
  }
  assert.throws(() => q.factor('hazards'), /unknown quality factor/);
  assert.equal(q.count('weather', 46), 46);
  q.setManual('minimal');
  assert.equal(q.count('weather', 46), 7);
  assert.equal(q.count('ambientParticles', 40), 0);
});

test('frame monitor feeds quality, excludes reasons and computes percentiles', () => {
  const ctx = load();
  const q = ctx.HOJA_QUALITY_CREATE({ storage: memStorage() });
  const m = ctx.HOJA_FRAME_MONITOR_CREATE(q);
  let t = 0;
  for (let i = 0; i < 100; i++) { const d = i % 10 === 9 ? 60 : 16; t += d; m.frame(d, t, null); }
  for (let i = 0; i < 20; i++) { t += 16; m.frame(16, t, 'quiz'); }
  const s = m.summary(), tot = m.totals();
  assert.equal(s.frames, 100);
  assert.equal(s.p50Ms, 16);
  assert.equal(s.p95Ms, 60);
  assert.equal(tot.stalls50, 10);
  assert.equal(tot.excludedBy.quiz, 20);
  assert.equal(q.stats().excludedFrames >= 20, true);
});

test('animation clock: frame index is a pure function; decor rate 0 freezes decor loops only', () => {
  const C = load().HOJA_ANIM_CLOCK;
  assert.equal(C.frameAt(0, 125, 8), 0);
  assert.equal(C.frameAt(1000, 125, 8), 0);
  assert.equal(C.frameAt(1125, 125, 8), 1);
  C.reset(); for (let t = 0; t <= 500; t += 100) C.tick(t, 1);
  assert.equal(C.frame(125, 8), 4);
  for (let t = 600; t <= 1000; t += 100) C.tick(t, 0);
  assert.equal(C.frame(125, 8), 0);            // gameplay loop keeps time
  assert.equal(C.frame(125, 8, 0, true), 4);   // decor loop frozen at 500 ms
  C.reset(); C.tick(0, 1); C.tick(5000, 1);    // a stall advances decor time by at most 250 ms
  assert.equal(C.decorNow, 250);
});
