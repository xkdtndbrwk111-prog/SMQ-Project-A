// Phase D-1 (supervisor K3): Maker project compatibility contract.
// Simulates an old (6101-only) client and a newer client with a synthetic
// essential feature, since no post-6101 gimmick exists yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = {}; vm.createContext(ctx);
vm.runInContext(readFileSync(new URL('../../web/current/js/registry/hoja-compat.js', import.meta.url), 'utf8'), ctx);
const C = ctx.HOJA_COMPAT;
const NEW = { 'obj:stalactite': { since: 6102, essential: true, objectType: 'stalactite', label: '종유석' }, 'obj:seaweed': { since: 6102, essential: false, objectType: 'seaweed', label: '해초' }, 'gimmick:icicle': { since: 6103, essential: true, gimmickKind: 'icicle' } };
const project = (objects, extra = {}) => ({ format: 'HOJA_MAKER_PROJECT', schemaVersion: 6101, title: 't', maps: [{ id: 'm', width: 64, height: 32, terrain: [], objects }], ...extra });
const saw = { id: 's', type: 'saw', x: 1, y: 1, w: 2, h: 2 };

test('this build: base schema 6101, every Phase C object type and gimmick kind is known', () => {
  assert.equal(C.BASE_SCHEMA, 6101);
  // D-2: the first post-6101 feature (C06-2 spike direction) raised this build's maximum.
  // Later features: 6103 coin/fruit/spring strength, 6104 canonical T01 tile (Codex,
  // the table had outgrown this assertion), 6105 B3 decoration light and fake wall.
  assert.equal(C.SCHEMA_MAX, 6105);
  assert.deepEqual(Object.keys(C.FEATURES).sort(), ['decor:light', 'env:street_lamp', 'pickup:coin', 'pickup:fruit', 'prop:spike_direction', 'spring:strength', 'terrain:recovery_tile', 'terrain:secret']);
  const all = C.OBJECT_TYPES.map((type, i) => ({ id: 'o' + i, type, x: 1, y: 1, w: 1, h: 1, ...(type === 'gimmick' ? { gimmick: { kind: 'saw' } } : {}) }));
  const r = C.check(project(all));
  assert.equal(r.ok, true); assert.deepEqual([...r.warnings], []);
});

test('existing 6101 projects: stamping changes nothing (byte-identical save)', () => {
  const p = project([saw]); const before = JSON.stringify(p);
  assert.equal(JSON.stringify(C.stamp(p)), before);
  assert.equal(JSON.stringify(C.stamp(p, NEW)), before, 'a newer engine still saves old maps as 6101');
});

test('unknown, non-required object types are kept and only warned about', () => {
  const p = project([saw, { id: 'f', type: 'future_thing', x: 2, y: 2, w: 1, h: 1, extra: { a: 1 } }]);
  const r = C.check(p);
  assert.equal(r.ok, true);
  assert.equal(r.unknownTypes.future_thing, 1);
  assert.match(r.warnings[0], /future_thing/);
  assert.equal(JSON.stringify(C.stamp(structuredClone(p))), JSON.stringify(p), 'stamp keeps the unknown object');
});

test('a project using a new essential feature is stamped; old clients refuse it with a notice', () => {
  const p = C.stamp(project([saw, { id: 'st', type: 'stalactite', x: 3, y: 0, w: 1, h: 2 }, { id: 'sw', type: 'seaweed', x: 5, y: 9, w: 1, h: 3 }]), NEW);
  assert.equal(p.schemaVersion, 6102);
  assert.deepEqual([...p.requiredFeatures], ['obj:stalactite'], 'decorative seaweed is not required');
  // New client (knows the feature): ok.
  assert.equal(C.check(p, { features: NEW }).ok, true);
  // Old client of this design (no features): precise refusal.
  const old = C.check(p, { features: {} });
  assert.equal(old.ok, false);
  assert.ok(old.errors.some((e) => /6102/.test(e)));
  assert.ok(old.errors.some((e) => /obj:stalactite/.test(e)));
  // Already-deployed 6101 clients compare schemaVersion exactly: 6102 is refused there too.
  assert.notEqual(p.schemaVersion, 6101);
});

test('decorative-only new types keep 6101: old clients still play the map, skipping the decoration', () => {
  const p = C.stamp(project([saw, { id: 'sw', type: 'seaweed', x: 5, y: 9, w: 1, h: 3 }]), NEW);
  assert.equal(p.schemaVersion, 6101);
  assert.equal('requiredFeatures' in p, false);
  const old = C.check(p);
  assert.equal(old.ok, true);
  assert.match(old.warnings[0], /seaweed/);
});

test('new gimmick kinds: stamped by kind; unknown kinds are an error, never silently dropped', () => {
  const p = C.stamp(project([{ id: 'i', type: 'gimmick', x: 1, y: 1, w: 1, h: 1, gimmick: { kind: 'icicle' } }]), NEW);
  assert.equal(p.schemaVersion, 6103);
  assert.deepEqual([...p.requiredFeatures], ['gimmick:icicle']);
  const unstamped = project([{ id: 'i', type: 'gimmick', x: 1, y: 1, w: 1, h: 1, gimmick: { kind: 'icicle' } }]);
  const r = C.check(unstamped);
  assert.equal(r.ok, false);
  assert.match(r.errors.join(), /icicle/);
});

test('malformed input is refused', () => {
  assert.equal(C.check(null).ok, false);
  assert.equal(C.check({ format: 'X' }).ok, false);
  assert.equal(C.check(project([], { schemaVersion: 6000 })).ok, false);
  assert.equal(C.check(project([], { schemaVersion: '6101' })).ok, false);
  assert.equal(C.check(project([], { requiredFeatures: 'obj:x' })).ok, false);
});
