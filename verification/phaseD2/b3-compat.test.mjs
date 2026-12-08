// B3 (supervisor 2026-12-08): decoration light property and fake-wall terrain flag.
// Compatibility contract only (node:vm, no browser, no assets).
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const ctx = vm.createContext({});
vm.runInContext(readFileSync(new URL('../../web/current/js/registry/hoja-compat.js', import.meta.url), 'utf8'), ctx);
const C = ctx.HOJA_COMPAT;
const torch = (extra = {}) => ({ id: 'torch', type: 'asset', assetPath: 'recovery:t04-cave/crystal-cluster', x: 4, y: 4, w: 2, h: 2, collision: 'pass', ...extra });
const project = (objects = [], terrain = [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 64, h: 3 }]) =>
  ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 't', maps: [{ id: 'm', name: 'm', theme: 'cave', width: 64, height: 32, spawn: { x: 2, y: 29 }, terrain, objects }] });
const plain = (x) => JSON.parse(JSON.stringify(x));

test('maps without lights or fake walls are stamped exactly as before (6101, no requiredFeatures)', () => {
  const p = project([torch()]);
  const before = JSON.stringify(p);
  C.stamp(p);
  assert.equal(JSON.stringify(p), before, 'byte-identical');
  assert.deepEqual(plain(C.featuresUsed(p)), []);
  assert.equal(C.check(p).ok, true);
});

test('only maps that use a light or a fake wall require the B3 features', () => {
  const lit = C.stamp(project([torch({ light: { radius: 200, color: '#FFAA00', intensity: 0.5 } })]));
  assert.equal(lit.schemaVersion, 6105);
  assert.deepEqual(plain(lit.requiredFeatures), ['decor:light']);
  const secret = C.stamp(project([], [{ id: 'floor', kind: 'ground', x: 0, y: 29, w: 64, h: 3 }, { id: 'fake', kind: 'ground', x: 10, y: 20, w: 2, h: 9, secret: true }]));
  assert.equal(secret.schemaVersion, 6105);
  assert.deepEqual(plain(secret.requiredFeatures), ['terrain:secret']);
  const both = C.stamp(project([torch({ light: {} })], [{ id: 'fake', kind: 'ground', x: 10, y: 20, w: 2, h: 9, secret: true }]));
  assert.deepEqual(plain(both.requiredFeatures), ['decor:light', 'terrain:secret']);
  assert.equal(C.check(both).ok, true);
  // secret:false is not a fake wall and requires nothing.
  assert.deepEqual(plain(C.featuresUsed(project([], [{ id: 'w', kind: 'ground', x: 0, y: 0, w: 1, h: 1, secret: false }]))), []);
});

test('an older engine (without the B3 features) refuses a map that uses them', () => {
  // The engine before 6105: none of the 6105 features (lights, fake walls, hand-placed street lamps).
  const old = Object.fromEntries(Object.entries(C.FEATURES).filter(([, f]) => f.since < 6105));
  const lit = C.stamp(project([torch({ light: {} })]));
  const r = C.check(lit, { features: old });
  assert.equal(r.ok, false);
  assert.match(r.errors.join(' '), /더 새로운 HOJA 버전\(규격 6105\)/);
  const lamp = C.stamp(project([{ id: 'l1', type: 'maker_lamp', x: 4, y: 20, w: 2, h: 8 }]));
  assert.equal(JSON.stringify([lamp.schemaVersion, lamp.requiredFeatures]), JSON.stringify([6105, ['env:street_lamp']]));
  assert.match(C.check(lamp, { features: old }).errors.join(' '), /더 새로운 HOJA 버전\(규격 6105\)/, 'hand-placed street lamp needs 6105');
  // The same old engine still plays a map that uses neither.
  assert.equal(C.check(C.stamp(project([torch()])), { features: old }).ok, true);
});

test('light defaults, limits and owner', () => {
  assert.deepEqual(plain(C.lightOf(torch({ light: {} }))), { radius: 175, intensity: 1, color: '#ffd689' });
  assert.deepEqual(plain(C.lightOf(torch({ light: { radius: 32, intensity: 0, color: '#A0B0C0' } }))), { radius: 32, intensity: 0, color: '#a0b0c0' });
  assert.equal(C.lightOf(torch()), null);
  for (const bad of [{ radius: 31 }, { radius: 481 }, { radius: 100.5 }, { intensity: 1.01 }, { intensity: -0.1 }, { intensity: '1' }, { color: 'red' }, { color: '#fff' }]) {
    assert.throws(() => C.lightOf(torch({ light: bad })), undefined, JSON.stringify(bad));
    assert.equal(C.check(project([torch({ light: bad })])).ok, false, JSON.stringify(bad));
  }
  assert.throws(() => C.lightOf({ id: 'sp', type: 'spring', x: 1, y: 1, w: 2, h: 1, light: {} }), /장식 객체/);
  assert.equal(C.check(project([{ id: 'sp', type: 'spring', x: 1, y: 1, w: 2, h: 1, light: {} }])).ok, false);
  const many = Array.from({ length: 65 }, (_, i) => torch({ id: 't' + i, light: {} }));
  assert.match(C.check(project(many)).errors.join(' '), /맵당 64개/);
  assert.equal(C.check(project(many.slice(0, 64))).ok, true);
});

test('fake wall: ground terrain only, boolean flag', () => {
  assert.match(C.check(project([], [{ id: 'p', kind: 'platform', x: 0, y: 0, w: 2, h: 1, secret: true }])).errors.join(' '), /가짜 벽은 땅 지형만/);
  assert.match(C.check(project([], [{ id: 'g', kind: 'ground', x: 0, y: 0, w: 2, h: 1, secret: 'yes' }])).errors.join(' '), /가짜 벽 값 오류/);
});
