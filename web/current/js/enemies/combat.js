'use strict';
// HOJA 2.0 Phase C — common combat resolution for general monsters.
// Pure: no Phaser, no scene. resolve() decides, commit() mutates the target.
// Approved order (02. 게임 시스템 최종 설계 / 03. 공격 면역·방어 통합 승인):
//   1 dead / non-combat → 2 full invulnerability (state or post-hit) →
//   3 intrinsic immunity (direction·method·element·state; strong does NOT pierce) →
//   4 active guard (normal blocked, strong pierces) → 5 damage / status →
//   6 knockback · death · HP state transition.
// Blocked (3,4): damage 0, ~1px micro knockback (never off a ledge), melee attacker recoils more.
// Invulnerable (1,2): no damage and no knockback at all.
(function (root) {
  const CONFIG = {
    invulnMs: 500,                 // 일반 적 생존 피격 무적 초기값
    knockbackPx: 24,               // 유효타 넉백 기준 거리(표준 100%) — 시험값
    knockbackMs: 160,
    microKnockbackPx: 1,           // 면역·방어 미세 넉백
    weightFactor: { light: 1.5, standard: 1, heavy: 0.5, superheavy: 0.2 },
    attackerRecoilPx: 18           // 차단된 근접 공격자의 반동(몬스터 1px보다 큼) — 시험값
  };

  // Attack presets. direction: 'above' | 'below' | 'side' | 'area'. strength 'normal' | 'strong'.
  // damage and strength are independent (일반 1, 강력 1~2, 비살상 0).
  const ATTACKS = {
    stomp:        { method: 'stomp',      direction: 'above', element: 'physical', strength: 'normal', damage: 1, melee: true,  label: '밟기' },
    strong_stomp: { method: 'strong_stomp', direction: 'above', element: 'physical', strength: 'strong', damage: 1, melee: true, label: '스톰프(강하 직격)' },
    shockwave:    { method: 'shockwave',  direction: 'area',  element: 'physical', strength: 'strong', damage: 1, melee: false, label: '스톰프 충격파' },
    shell:        { method: 'shell',      direction: 'side',  element: 'physical', strength: 'strong', damage: 1, melee: false, label: '회전 껍질' },
    melee:        { method: 'melee',      direction: 'side',  element: 'physical', strength: 'normal', damage: 1, melee: true,  label: '근접 공격' },
    heavy:        { method: 'heavy',      direction: 'side',  element: 'physical', strength: 'strong', damage: 2, melee: true,  label: '강타' },
    projectile:   { method: 'projectile', direction: 'side',  element: 'water',    strength: 'normal', damage: 1, melee: false, label: '물탄(투사체)' },
    fire:         { method: 'projectile', direction: 'side',  element: 'fire',     strength: 'normal', damage: 1, melee: false, label: '화염탄' },
    magic:        { method: 'magic',      direction: 'side',  element: 'magic',    strength: 'normal', damage: 1, melee: false, label: '마법' },
    special:      { method: 'special',    direction: 'side',  element: 'special',  strength: 'strong', damage: 1, melee: false, label: '특수 공격' },
    hazard:       { method: 'hazard',     direction: 'area',  element: 'fire',     strength: 'strong', damage: 1, melee: false, label: '환경 화염(불꽃 발판)' },
    stun:         { method: 'special',    direction: 'side',  element: 'special',  strength: 'normal', damage: 0, melee: false, label: '비살상(마비)' }
  };

  function attack(name, over) {
    const base = ATTACKS[name];
    if (!base) throw Error('unknown attack: ' + name);
    return Object.assign({ name }, base, over || {});
  }

  const has = (arr, v) => !arr || arr.includes(v);

  // Attack direction relative to the target's facing: 'front' / 'back' / 'above' / 'below' / 'area'.
  function relativeDirection(target, atk) {
    if (atk.direction !== 'side') return atk.direction;
    if (atk.fromX === undefined || target.x === undefined) return 'front';
    const from = atk.fromX < target.x ? -1 : 1;
    return from === (target.faceDir || 1) ? 'front' : 'back';
  }

  function ruleMatches(rule, target, atk, rel) {
    if (rule.pendingRule) return false;
    const w = rule.when || {};
    if (w.state && !w.state.includes(target.state)) return false;
    if (w.method && !w.method.includes(atk.method)) return false;
    if (w.element && !w.element.includes(atk.element)) return false;
    if (w.direction && !w.direction.includes(rel)) return false;
    if (w.strength && w.strength !== atk.strength) return false;
    if (rule.except && rule.except.method && rule.except.method.includes(atk.method)) return false;
    return true;
  }

  function weightOf(target, spec, state) {
    return (spec.weightByState && spec.weightByState[state]) || target.weightOverride || spec.weight || 'standard';
  }
  function knockbackScale(spec, state) {
    if (spec.knockbackByState && state in spec.knockbackByState) return spec.knockbackByState[state];
    return 1;
  }

  /**
   * target: {alive, nonCombat, hp, maxHp, state, faceDir, x, invulnUntil, spec}
   * returns {outcome, rule, damage, hpBefore, hpAfter, state, knockback:{px, dir, micro}, recoilPx, invulnUntil}
   */
  function resolve(target, atk, now) {
    const spec = target.spec || {};
    const out = { outcome: 'ignored', rule: '', damage: 0, hpBefore: target.hp, hpAfter: target.hp, state: null,
      knockback: null, recoilPx: 0, invulnUntil: target.invulnUntil || 0, attack: atk.name || atk.method };
    const dir = atk.fromX === undefined || target.x === undefined ? 0 : (atk.fromX < target.x ? 1 : -1);
    // 1. dead / non-combat
    if (!target.alive || target.dying) { out.rule = '사망 상태'; return out; }
    if (target.nonCombat) { out.rule = '비전투 상태'; return out; }
    // 2. full invulnerability (state or post-hit window)
    if (spec.invulnStates && spec.invulnStates.includes(target.state)) { out.outcome = 'invulnerable'; out.rule = '완전 무적 상태: ' + target.state; return out; }
    if (now < (target.invulnUntil || 0)) { out.outcome = 'invulnerable'; out.rule = '피격 무적 시간'; return out; }
    const rel = relativeDirection(target, atk);
    const rootedScale = knockbackScale(spec, target.state);
    const micro = rootedScale === 0 ? 0 : CONFIG.microKnockbackPx;
    // 3. intrinsic immunity — never pierced by strength
    for (const rule of spec.immune || []) {
      if (ruleMatches(rule, target, atk, rel)) {
        out.outcome = 'immune'; out.rule = '고유 면역: ' + (rule.note || '');
        out.knockback = { px: micro, dir, micro: true };
        out.recoilPx = atk.melee ? CONFIG.attackerRecoilPx : 0;
        return out;
      }
    }
    // 4. active guard — strong pierces
    const g = spec.guard;
    if (g && g.states.includes(target.state) && has(g.directions, rel)) {
      if (atk.strength !== 'strong') {
        out.outcome = 'blocked'; out.rule = '일반 방어(' + target.state + ')';
        out.knockback = { px: micro, dir, micro: true };
        out.recoilPx = atk.melee ? CONFIG.attackerRecoilPx : 0;
        return out;
      }
      out.rule = '강력 공격 방어 관통 · ';
    }
    // 5. damage
    const dmg = Math.max(0, atk.damage | 0);
    out.damage = dmg;
    out.hpAfter = Math.max(0, target.hp - dmg);
    if (dmg === 0) { out.outcome = 'no_damage'; out.rule += '비살상(피해 0)'; return out; }
    // 6. death / state transition / knockback
    if (out.hpAfter <= 0) { out.outcome = 'killed'; out.rule += '처치'; return out; }
    out.outcome = 'damaged'; out.rule += '유효타';
    const nextState = spec.hpStates ? spec.hpStates[out.hpAfter] : null;
    if (nextState && nextState !== target.state) out.state = nextState;
    const after = out.state || target.state;
    const w = weightOf(target, spec, after);
    const scale = knockbackScale(spec, after);
    out.knockback = { px: CONFIG.knockbackPx * (CONFIG.weightFactor[w] ?? 1) * scale, dir, micro: false, weight: w };
    out.invulnUntil = now + CONFIG.invulnMs;
    return out;
  }

  function commit(target, r) {
    if (r.outcome === 'damaged' || r.outcome === 'killed') target.hp = r.hpAfter;
    if (r.outcome === 'damaged') { target.invulnUntil = r.invulnUntil; if (r.state) target.state = r.state; }
    if (r.outcome === 'killed') target.dying = true;
    return target;
  }

  // Death presentation choice (approved 12/1): squished only for the listed
  // 10 on a final valid normal stomp under its condition; robots monitor death; else Hurt/own.
  function deathKind(spec, cause, ctx) {
    const d = (spec && spec.death) || {};
    if (d.monitor) return 'monitor';
    if (d.burst) return 'burst';
    if (cause === 'stomp' && d.squished) {
      const c = d.squished.condition;
      const ok = c === 'any' || (c === 'grounded' && ctx.grounded) || (c === 'exposed' && !ctx.hidden) || (c === 'unarmored' && ctx.state === 'UNARMORED');
      if (ok) return 'squished';
    }
    if (d.own) return 'own';
    return 'hurt';
  }

  const api = Object.freeze({ CONFIG, ATTACKS, attack, resolve, commit, deathKind, relativeDirection });
  root.HOJA_COMBAT = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
