// Phase C: common combat rules (pure) against the Notion-approved cases.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const ctx = { window: {} }; ctx.globalThis = ctx; vm.createContext(ctx);
for (const f of ['catalog.js', 'combat.js']) vm.runInContext(fs.readFileSync(path.join(repo, 'web/current/js/enemies', f), 'utf8'), ctx);
const CAT = ctx.window.HOJA_MONSTER_CATALOG, C = ctx.window.HOJA_COMBAT;
const mk = (id, over = {}) => { const spec = CAT.get(id); return { alive: true, hp: spec.hp, maxHp: spec.hp, state: over.state ?? (spec.hpStates ? spec.hpStates[spec.hp] : 'IDLE'), faceDir: 1, x: 100, invulnUntil: 0, spec, ...over }; };
const hit = (t, name, over = {}, now = 1000) => C.resolve(t, C.attack(name, { fromX: 80, ...over }), now);

test('catalog: 41 general monsters, HP 28/8/5, weight 18/18/5, squished 10', () => {
  const c = CAT.counts();
  assert.equal(c.total, 41);
  assert.deepEqual({ ...c.hp }, { 1: 28, 2: 8, 3: 5 });
  assert.deepEqual({ ...c.weight }, { light: 18, standard: 18, heavy: 5 });
  assert.equal(c.squished, 10);
  for (const ex of ['ROBOT_J5', 'ROBO_PUMPKIN', 'PERCY']) assert.equal(CAT.get(ex), null, ex + ' is not a general monster');
});

test('order: dead → invulnerable → immune → guard → damage', () => {
  assert.equal(hit(mk('JUMPY', { alive: false }), 'stomp').outcome, 'ignored');
  const t = mk('GRIZZLY', { invulnUntil: 2000 });
  assert.equal(hit(t, 'heavy').outcome, 'invulnerable');
  assert.equal(hit(t, 'heavy').knockback, null, 'no knockback while invulnerable');
  assert.equal(hit(mk('SKELETON', { state: 'REVIVE' }), 'special').outcome, 'invulnerable', 'Skeleton revive is full invulnerability');
});

test('intrinsic immunity is not pierced by strong; active guard is', () => {
  assert.equal(hit(mk('SPIKEY_BUB'), 'stomp').outcome, 'immune');
  assert.equal(hit(mk('SPIKEY_BUB'), 'strong_stomp').outcome, 'killed', 'stomp (strong) is effective');
  assert.equal(hit(mk('BUSHLY', { state: 'HIDDEN' }), 'heavy').outcome, 'immune', 'hidden Bushly blocks other strong attacks');
  assert.equal(hit(mk('BUSHLY', { state: 'HIDDEN' }), 'shockwave').outcome, 'killed');
  assert.equal(hit(mk('BLOCKY_BUB', { state: 'GUARD' }), 'stomp').outcome, 'blocked');
  assert.equal(hit(mk('BLOCKY_BUB', { state: 'GUARD' }), 'heavy').outcome, 'killed', 'strong pierces normal guard');
  assert.equal(hit(mk('BLOCKY_BUB', { state: 'MOVE' }), 'stomp').outcome, 'killed');
  assert.equal(hit(mk('ROCKET_CHERRY', { state: 'ASCEND' }), 'stomp').outcome, 'immune');
  assert.equal(hit(mk('ROCKET_CHERRY', { state: 'HOP' }), 'stomp').outcome, 'killed');
  for (const id of ['FAIRY', 'BLANKEY']) {
    assert.equal(hit(mk(id), 'stomp').outcome, 'immune', id + ' physical');
    assert.equal(hit(mk(id), 'melee').outcome, 'immune');
    assert.notEqual(hit(mk(id), 'strong_stomp').outcome, 'immune', id + ' stomp effective');
    assert.notEqual(hit(mk(id), 'shockwave').outcome, 'immune');
    assert.notEqual(hit(mk(id), 'magic').outcome, 'immune');
    assert.notEqual(hit(mk(id), 'special').outcome, 'immune');
  }
  assert.equal(hit(mk('FAIRY'), 'fire').outcome, 'immune', 'Fairy normal fire');
  assert.equal(hit(mk('WISPY_FIRE'), 'fire').outcome, 'immune');
  assert.equal(hit(mk('WISPY_FIRE'), 'hazard').outcome, 'immune', 'fire hazard');
  assert.equal(hit(mk('WISPY_FIRE'), 'strong_stomp').outcome, 'damaged');
  // Mr. Chomps open mouth: front only
  assert.equal(hit(mk('MR_CHOMPS', { state: 'MOUTH_OPEN', faceDir: -1 }), 'melee', { fromX: 80 }).outcome, 'immune', 'front');
  assert.equal(hit(mk('MR_CHOMPS', { state: 'MOUTH_OPEN', faceDir: 1 }), 'melee', { fromX: 80 }).outcome, 'killed', 'back');
});

test('blocked: 0 damage, ~1px micro knockback, melee attacker recoil > monster', () => {
  const r = hit(mk('SPIKEY_BUB'), 'stomp');
  assert.equal(r.damage, 0); assert.equal(r.knockback.px, 1); assert.equal(r.knockback.micro, true);
  assert.ok(r.recoilPx > r.knockback.px);
  assert.equal(hit(mk('FAIRY'), 'projectile').recoilPx, 0, 'ranged attacker no recoil');
});

test('damage and strength independent; HP thresholds; skipping intermediate states', () => {
  const g = mk('GRIZZLY'); const r = hit(g, 'stomp');
  assert.equal(r.outcome, 'damaged'); assert.equal(r.hpAfter, 1); assert.equal(r.invulnUntil, 1000 + C.CONFIG.invulnMs);
  C.commit(g, r); assert.equal(g.hp, 1);
  assert.equal(hit(g, 'stomp', {}, 1200).outcome, 'invulnerable');
  assert.equal(hit(g, 'stomp', {}, 1600).outcome, 'killed');
  // Angie HP3 → 2 enters AIR, HP3 -2 → 1 goes straight to ROOTED (no AIR), HP3 -3 → dead
  const a = mk('ANGIE');
  assert.equal(hit(a, 'stomp').state, 'AIR');
  const two = hit(a, 'heavy'); assert.equal(two.hpAfter, 1); assert.equal(two.state, 'ROOTED');
  assert.equal(hit(a, 'heavy', { damage: 3 }).outcome, 'killed');
  assert.equal(hit(a, 'stun').outcome, 'no_damage', 'non-lethal 0 damage');
  assert.equal(hit(mk('WISPY_FIRE'), 'stomp').state, 'WEAK');
  assert.equal(hit(mk('ORC'), 'stomp').state, 'FLEE');
});

test('knockback scales with weight and approved state overrides', () => {
  const px = (id, st) => hit(mk(id, st ? { state: st } : {}), 'melee', { damage: 1 }).knockback?.px;
  const base = C.CONFIG.knockbackPx;
  assert.equal(px('ORANGE'), base);            // HP2 standard
  assert.equal(px('FAIRY'), C.CONFIG.microKnockbackPx, 'immune melee → micro only');
  assert.equal(hit(mk('WISPY_FIRE'), 'strong_stomp').knockback.px, base * 1.5, 'light 150%');
  assert.equal(px('GRIZZLY'), base * 0.5, 'heavy 50%');
  const t = mk('ROBO_TOTEM'); assert.equal(hit(t, 'melee').knockback.px, base * 1.5, 'armor lost → light');
  // Angie rooted: valid hit knockback 0 (strong included) and no micro knockback
  const root = mk('ANGIE', { hp: 2, state: 'ROOTED' });
  const r = hit(root, 'heavy', { damage: 1 }); assert.equal(r.outcome, 'damaged'); assert.equal(r.knockback.px, 0);
  assert.equal(hit(mk('ANGIE', { hp: 3, state: 'GROUND' }), 'stomp').knockback.px, base * 1.5, 'HP2 air → light');
});

test('death presentation: squished only for listed types on final normal stomp', () => {
  assert.equal(C.deathKind(CAT.get('JUMPY'), 'stomp', { grounded: false }), 'squished');
  assert.equal(C.deathKind(CAT.get('ROACH'), 'stomp', { grounded: true }), 'squished');
  assert.equal(C.deathKind(CAT.get('ROACH'), 'stomp', { grounded: false }), 'hurt', 'airborne roach');
  assert.equal(C.deathKind(CAT.get('ROACH'), 'strong', { grounded: true }), 'hurt', 'other attacks use Hurt');
  assert.equal(C.deathKind(CAT.get('MARTIAN'), 'stomp', { grounded: true }), 'hurt');
  assert.equal(C.deathKind(CAT.get('ROBOT'), 'stomp', {}), 'monitor');
  assert.equal(C.deathKind(CAT.get('ROLLING_NERO'), 'strong', {}), 'burst');
  assert.equal(C.deathKind(CAT.get('ROBO_TOTEM'), 'stomp', { state: 'UNARMORED' }), 'squished');
  assert.equal(C.deathKind(CAT.get('ROBO_TOTEM'), 'stomp', { state: 'ARMORED' }), 'hurt');
});
