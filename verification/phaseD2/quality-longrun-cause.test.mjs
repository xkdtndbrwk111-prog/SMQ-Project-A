// D-1C-3: why the D-1 5-minute run stayed High at ~30 FPS.
// Cause (measured, verification/phaseD2/D1C3_QUALITY.md): Hoja died early and the
// death dialog stayed open for the whole run (hero x fixed in all 10 samples of both
// perf-longrun-before/after.json); the game reports those frames with reason 'death',
// so the controller never judged them. This pins that behaviour and proves the same
// 30 FPS input downgrades when frames count. No threshold is changed.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = (f) => readFileSync(new URL('../../web/current/js/perf/' + f, import.meta.url), 'utf8');
function load() { const ctx = { setTimeout }; vm.createContext(ctx); vm.runInContext(src('quality.js'), ctx); vm.runInContext(src('frame-monitor.js'), ctx); return ctx; }
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
function feed(ctx, ms, fps, reasonAt) {
  const q = ctx.HOJA_QUALITY_CREATE({ storage: mem() }), mon = ctx.HOJA_FRAME_MONITOR_CREATE(q), d = 1000 / fps;
  for (let t = d; t <= ms; t += d) mon.frame(d, t, reasonAt(t));
  return { q, mon };
}
const LOAD = 1500; // arcade.html grace after scene create

test('30 FPS for 5 minutes, dead after 1.5 s (D-1 long run): every later frame excluded as death, level stays high', () => {
  const { q, mon } = feed(load(), 300000, 30, (t) => (t < LOAD ? 'loading' : t < 1600 ? null : 'death'));
  assert.equal(q.level, 'high');
  assert.equal(q.stats().transitions, 0);
  const tot = mon.totals();
  assert.ok(tot.excludedBy.death > 8900, JSON.stringify(tot.excludedBy));
  assert.ok(tot.frames < 10);
});

test('same 30 FPS input with live gameplay frames: monitor and controller agree, downgrades (not a threshold issue)', () => {
  const { q, mon } = feed(load(), 60000, 30, (t) => (t < LOAD ? 'loading' : null));
  assert.notEqual(q.level, 'high');
  const h = q.stats().history;
  assert.ok(h.length >= 1);
  // First downgrade comes from the 40 FPS / 3 s fast path after the window fills (~1 s), not from loading frames.
  assert.equal(h[0].from, 'high'); assert.equal(h[0].reason, 'fps<40 3s');
  assert.ok(h[0].t >= LOAD + 3000 && h[0].t < LOAD + 5000, String(h[0].t));
  assert.ok(Math.abs(mon.summary().fps - 30) < 0.1);
});

test('respawn resumes judging: death 20 s then live play downgrades after the hold time', () => {
  const { q } = feed(load(), 40000, 30, (t) => (t < LOAD ? 'loading' : t < 20000 ? 'death' : null));
  const h = q.stats().history;
  assert.ok(h.length >= 1 && h[0].t >= 23000, JSON.stringify(h));
});
