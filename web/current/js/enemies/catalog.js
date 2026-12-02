'use strict';
// HOJA 2.0 Phase C — general monster catalog (data only).
// Source of truth: Notion "03. 몬스터·보스·변신 정본" (HP·무게 통합 확정 2026-11-30,
// 공격 면역·방어 통합 승인 2026-11-30) and "02. 게임 시스템 최종 설계" (공통 전투).
// Approved values are plain fields. Anything still under review is listed in
// `pending` (text) and NOT turned into behaviour.
//
// Field reference
//   hp          approved max HP (1..3)
//   weight      'light' | 'standard' | 'heavy'  (knockback factor in combat.js)
//   move        'A' safe patrol | 'B' always forward | 'C' active leap | 'fly' | 'hover' | 'swim' | 'fixed' | 'float'
//   disposition 'indifferent' | 'aggressive' | 'evasive' | 'chase'
//   immune      intrinsic immunities: [{when:{state?,method?,element?,direction?}, except?:{method?}, note}]
//               NOT pierced by strong attacks (only active guard is).
//   guard       active guard: {states:[...], directions?:['front'|'back']} — blocks strength 'normal', strong pierces
//   invulnStates  full invulnerability (no damage, no knockback)
//   hpStates    remaining HP -> state entered immediately (intermediate states skipped)
//   weightByState / knockbackByState  approved per-state weight / knockback scale overrides
//   death       {squished?:{condition}, monitor?:true, burst?:true, own?:true}
//   runtime     existing in-game module id (HOJA_ENEMIES.types) or null
window.HOJA_MONSTER_CATALOG = (() => {
  const PHYSICAL = ['stomp', 'melee', 'heavy', 'projectile', 'shell'];
  const list = [
    // ---- HP1 light (16)
    { id: 'JUMPY', name: 'Jumpy', hp: 1, weight: 'light', move: 'C', disposition: 'indifferent', runtime: 'JUMPY', death: { squished: { condition: 'any' } }, note: '보행 없이 항상 점프 이동' },
    { id: 'BUSHLY', name: 'Bushly', hp: 1, weight: 'light', move: 'C', disposition: 'evasive', death: { squished: { condition: 'exposed' } },
      immune: [{ when: { state: ['HIDDEN'] }, except: { method: ['shockwave'] }, note: '잠복 중 충격파만 유효(충격파 이외 강력 공격도 무효, 승인)' }],
      pending: ['체류 시간·재잠복 거리·유효 충격파 수직 범위'] },
    { id: 'CHI_CHI', name: 'Chi Chi', hp: 1, weight: 'light', move: 'fly', disposition: 'aggressive', pending: ['공격 거리·속도·재공격 간격'] },
    { id: 'OWL', name: 'Owl', hp: 1, weight: 'light', move: 'fly', disposition: 'aggressive', runtime: 'OWL', exitRespawn: true, note: '화면 밖 퇴장은 처치 아님 — 재방문 시 재배치' },
    { id: 'SQUIRMY_WORMY', name: 'Squirmy Wormy', hp: 1, weight: 'light', move: 'A', disposition: 'indifferent', death: { squished: { condition: 'grounded' } } },
    { id: 'DAIKON', name: 'Daikon', hp: 1, weight: 'light', move: 'hover', disposition: 'indifferent', pending: ['호버 높이·하강 속도 확정값'] },
    { id: 'ROACH', name: 'Roach', hp: 1, weight: 'light', move: 'A', disposition: 'evasive', runtime: 'ROACH', fleeMayFall: true, death: { squished: { condition: 'grounded' } } },
    { id: 'BARRY_CHERRY', name: 'Barry Cherry', hp: 1, weight: 'light', move: 'C', disposition: 'chase', death: { squished: { condition: 'grounded' } }, pending: ['단방향 발판 내부 등반·관통(전용 기믹)'] },
    { id: 'MOE_SCOTTY', name: 'Moe Scotty', hp: 1, weight: 'light', move: 'fly', disposition: 'aggressive' },
    { id: 'OCTI', name: 'Octi', hp: 1, weight: 'light', move: 'swim', disposition: 'indifferent' },
    { id: 'MR_MOCHI', name: 'Mr. Mochi', hp: 1, weight: 'light', move: 'C', disposition: 'chase', death: { squished: { condition: 'grounded' } }, pending: ['하향 발판 이동 방식'] },
    { id: 'BLANKEY', name: 'Blankey', hp: 1, weight: 'light', move: 'float', disposition: 'chase', runtime: 'BLANKEY',
      immune: [{ when: { method: PHYSICAL }, except: { method: ['shell'] }, note: '일반 물리 면역. 껍질 처치는 기존 게임 소스 계승(감독 검토 항목)' },
        { when: { element: ['fire'], strength: 'normal' }, note: '일반 화염 — 미결(Fairy 규칙 준용 후보)', pendingRule: true }],
      pending: ['시선 추적 세부', '일반 화염 판정'] },
    { id: 'BUMPY', name: 'Bumpy', hp: 1, weight: 'light', move: 'C', disposition: 'indifferent', death: { squished: { condition: 'grounded' } }, pending: ['얼음 블록 충돌·수명'] },
    { id: 'DEVO', name: 'Devo', hp: 1, weight: 'light', move: 'C', disposition: 'chase', death: { squished: { condition: 'grounded' } } },
    { id: 'GLOPPY_SLIME', name: 'Gloppy Slime', hp: 1, weight: 'light', move: 'fixed', disposition: 'aggressive', death: { squished: { condition: 'exposed' } }, pending: ['잠복 중 피격·접촉 판정'] },
    { id: 'ROCKET_CHERRY', name: 'Rocket Cherry', hp: 1, weight: 'light', move: 'fixed', disposition: 'aggressive',
      immune: [{ when: { state: ['ASCEND'], method: ['stomp'] }, note: '수직 상승 중 일반 밟기 면역' }], pending: ['상승 후 복귀 경로·재공격 조건'] },
    // ---- HP1 standard (12)
    { id: 'POKEY_BUB', name: 'Pokey Bub', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', pending: ['측면 가시 방어 범위·반동'] },
    { id: 'SPIKEY_BUB', name: 'Spikey Bub', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent',
      immune: [{ when: { method: ['stomp'] }, note: '일반 밟기 면역, 스톰프 유효' }] },
    { id: 'BLOCKY_BUB', name: 'Blocky Bub', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', guard: { states: ['GUARD'] }, cycle: { moveMs: 3000, guardMs: 2000 },
      pending: ['비살상 효과 처리·방어 반동'] },
    { id: 'MR_CHOMPS', name: 'Mr. Chomps', hp: 1, weight: 'standard', move: 'A', disposition: 'aggressive',
      immune: [{ when: { state: ['MOUTH_OPEN'], direction: ['front'] }, note: '입 벌린 상태 전면 무적' }], pending: ['전면 판정 각도·스톰프/마법/강력 예외'] },
    { id: 'DIVER', name: 'Diver', hp: 1, weight: 'standard', move: 'swim', disposition: 'indifferent' },
    { id: 'HERMIE', name: 'Hermie', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', runtime: 'HERMIE', legacy: true, note: '기존 게임 소스 계승(밟기→껍질→회전). 신규 HP 규칙으로 덮어쓰지 않음' },
    { id: 'SNIP_SNAP_CRAB', name: 'Snip Snap Crab', hp: 1, weight: 'standard', move: 'A', disposition: 'aggressive', note: '팔은 공격 전용 히트박스, 피격은 몸체 고정' },
    { id: 'ROLLING_NERO', name: 'Rolling Nero', hp: 1, weight: 'standard', move: 'B', disposition: 'indifferent', death: { burst: true } },
    { id: 'MARTIAN', name: 'Martian', hp: 1, weight: 'standard', move: 'A', disposition: 'evasive', runtime: 'MARTIAN' },
    { id: 'ROBOT', name: 'Robot', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', runtime: 'ROBOT', death: { monitor: true }, note: '기존 밟기→기절→밟기 처치 계승(감독 검토 항목)' },
    { id: 'CIRCUIT', name: 'Circuit', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', runtime: 'CIRCUIT', death: { monitor: true } },
    { id: 'GUM_BOT', name: 'Gum Bot', hp: 1, weight: 'standard', move: 'A', disposition: 'indifferent', death: { monitor: true }, pending: ['꺼진 오브젝트 상태 피해·충돌'] },
    // ---- HP2 (8)
    { id: 'FAIRY', name: 'Fairy', hp: 2, weight: 'light', move: 'fly', disposition: 'aggressive',
      immune: [{ when: { method: PHYSICAL }, note: '일반 물리 면역' }, { when: { element: ['fire', 'water'], strength: 'normal' }, note: '일반 화염·기본 물방울 면역' }],
      pending: ['상태 이상·피해 없는 기술'] },
    { id: 'WISPY_FIRE', name: 'Wispy Fire', hp: 2, weight: 'light', move: 'fixed', disposition: 'indifferent', hpStates: { 2: 'FLICKER', 1: 'WEAK' }, death: { own: true },
      immune: [{ when: { element: ['fire'] }, note: '화염 면역' }], pending: ['일반 밟기 유효 여부(기본 유효 적용)'] },
    { id: 'ONION_LAD', name: 'Onion Lad', hp: 2, weight: 'standard', move: 'C', disposition: 'aggressive' },
    { id: 'ORANGE', name: 'Orange', hp: 2, weight: 'standard', move: 'C', disposition: 'aggressive' },
    { id: 'SKELETON', name: 'Skeleton', hp: 2, weight: 'standard', move: 'C', disposition: 'aggressive', invulnStates: ['REVIVE'], note: '생존 피격 → 뼈더미 → 즉시 재기상(재기상 전체 무적), HP0 재기상 없음' },
    { id: 'ORC', name: 'Orc', hp: 2, weight: 'standard', move: 'A', disposition: 'aggressive', hpStates: { 2: 'ATTACK', 1: 'FLEE' } },
    { id: 'ROBO_TOTEM', name: 'Robo Totem', hp: 2, weight: 'heavy', move: 'A', disposition: 'aggressive', hpStates: { 2: 'ARMORED', 1: 'UNARMORED' }, weightByState: { UNARMORED: 'light' },
      death: { squished: { condition: 'unarmored' } }, pending: ['장갑 면역 부여 여부·충돌 크기 변경'] },
    { id: 'GRIZZLY', name: 'Grizzly', hp: 2, weight: 'heavy', move: 'A', disposition: 'aggressive', death: { own: true } },
    // ---- HP3 (5)
    { id: 'ANGIE', name: 'Angie', hp: 3, weight: 'standard', move: 'A', disposition: 'aggressive', hpStates: { 3: 'GROUND', 2: 'AIR', 1: 'ROOTED' },
      weightByState: { AIR: 'light' }, knockbackByState: { ROOTED: 0 }, note: 'HP3→1 직접 전환 시 공중 단계 생략, 뿌리 고정 넉백 0%(미세 넉백 포함)' },
    { id: 'TOGGLE', name: 'Toggle', hp: 3, weight: 'standard', move: 'C', disposition: 'aggressive', hpStates: { 3: 'FULL', 2: 'HALF', 1: 'HALF' }, death: { own: true } },
    { id: 'BIG_RED', name: 'Big Red', hp: 3, weight: 'heavy', move: 'C', disposition: 'aggressive', pending: ['정면 방어·강력 관통(검토안)', '포위 시 양면 방어'] },
    { id: 'GERALT', name: 'Geralt', hp: 3, weight: 'heavy', move: 'C', disposition: 'aggressive', pending: ['지휘 범위·지속·해제'] },
    { id: 'COMRADE_CHEESE_PUFF', name: 'Comrade Cheese Puff', hp: 3, weight: 'heavy', move: 'A', disposition: 'aggressive', death: { own: true }, note: 'HP0 전차 파괴, 운전자 비살상 도주(처치 대상 아님)' }
  ];
  const byId = Object.create(null);
  for (const m of list) {
    m.immune = m.immune || [];
    m.pending = m.pending || [];
    m.death = m.death || {};
    byId[m.id] = Object.freeze(m);
  }
  const byRuntime = Object.create(null);
  for (const m of list) if (m.runtime) byRuntime[m.runtime] = m;
  function counts() {
    const c = { total: list.length, hp: { 1: 0, 2: 0, 3: 0 }, weight: { light: 0, standard: 0, heavy: 0 }, squished: 0 };
    for (const m of list) { c.hp[m.hp]++; c.weight[m.weight]++; if (m.death.squished) c.squished++; }
    return c;
  }
  return Object.freeze({ list: Object.freeze(list), byId, byRuntime, get: (id) => byId[id] || byRuntime[id] || null, counts });
})();
