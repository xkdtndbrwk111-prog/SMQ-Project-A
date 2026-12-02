# Phase C-1 — 기존 몬스터 시스템 감사 및 구현 계획 (2026-12-02)

기준: develop `2f7fe7d`, 에셋 `0edc43a`, Notion 현행 정본 01·02·03·04·05·06 (12-01/12-02 판).

## 1. 기존 구조 (변경 전)

| 단계 | 위치 | 동작 |
|---|---|---|
| 생성 | `js/enemies/system.js` `spawn()` | Maker/스테이지 `ENEMY_SPAWNS` → 투명 사각형 물리 몸체 + 스프라이트(원점 하단, 2배). `mem.kills`에 있으면 생성 안 함 |
| AI | 종류별 `js/enemies/<type>.js` `update()` | JUMPY·OWL·HERMIE·ROACH·BLANKEY·MARTIAN·ROBOT·CIRCUIT (+BALLOONEY 문제 풍선) 9종, 각자 속도·상태 직접 설정 |
| 지형 판단 | `arcade.html` `ledgeAhead()`·`shouldTurnAround()` | 벽·범위·낭떠러지에서 방향 전환(A형에 해당) — **재사용** |
| 접촉·피격 | `handlePlayerEnemyCollisions()` | 밟기 → 즉시 처치, 측면 → 호자 사망. HERMIE(껍질)·ROBOT(기절)·BLANKEY(밟기 반동) 예외 하드코딩 |
| 강력 공격 | `strongShockwave()`·강하 직격 | 범위 내 모든 적 즉시 처치(HERMIE 예외) |
| 투사체 | HERMIE 회전 껍질 (`system.js`) | 겹치는 모든 적 즉시 처치 |
| 환경 | 불꽃 발판 (`gimmicks/runtime.js`) | 겹치는 적 즉시 처치 |
| 사망 | `killEnemy()`·`playEnemyDefeat()` | 몸체 비활성, 점수 1회, 밟기=스케일 납작 / 그 외=뒤집혀 날아감 |
| 활성화 | `updateEnemyStreaming()` | 화면 ±220px 밖이면 `despawnEnemy` → 스폰 지점이 화면 밖이면 즉시 `respawnEnemy`(스폰 위치·상태 초기화). 즉 멀리 있는 적은 매 프레임 소멸/재생성을 반복하며 **상태가 보존되지 않음** |

### 정본과의 차이 (Phase C 대상)

1. HP·무게·넉백·피격 무적 개념 없음 — 모든 적 1타 처치.
2. 고유 면역(방향·방식·속성·상태)과 일반 방어 구분 없음 — BLANKEY 밟기 반동만 하드코딩.
3. 면역·방어 시 미세 넉백, 공격자 반동 없음.
4. 화면 밖 상태 보존 없음(소멸·재생성), 선행 활성화 없음.
5. 사망 연출이 승인 에셋(Squished 10종, 로봇 모니터 낙하, Hurt) 기준이 아님.
6. B형(무조건 전진)·C형(착지 가능 시 능동 점프)·호버·수중 공통 이동 없음.

## 2. 재사용 / 신규 분리

| 재사용(변경 없음) | 신규 공통 모듈 |
|---|---|
| 9종 개별 AI 이동 코드, `ledgeAhead`·`shouldTurnAround`, HERMIE 껍질 전체(정본: 기존 소스 계승), ROBOT 기절 단계, OWL 퇴장 후 재배치, 체크포인트 안전 구역, 점수 규칙 | `catalog.js` 41종 데이터(HP·무게·이동형·성향·면역·방어·HP 상태·사망 연출, 미결은 `pending`), `combat.js` 판정(순수 함수), `ai.js` 이동 기본형, 장면의 `monsterHit`·넉백·미세 넉백·피격 포즈·정지/재개 |

## 3. 41종 공통 규칙과 개별 예외

- 공통: HP1/2/3, 경량 150%·표준 100%·중량 50% 넉백, 피격 무적 0.5초, 판정 순서(사망→완전 무적→고유 면역→일반 방어→피해→넉백·사망·전환), 차단 시 피해 0·약 1px·추락 금지, 근접 공격자 반동, 사망 후 공격·충돌 제거, 보상 1회, 처치 상태 유지.
- 개별 예외(데이터로 표현): Spikey(밟기 면역), Bushly(잠복 중 충격파만), Fairy·Blankey(일반 물리 면역), Rocket Cherry(상승 중 밟기 면역), Mr. Chomps(입 벌림 전면), Wispy Fire(화염 면역, HP 상태), Blocky(방어 상태: 일반 차단·강력 관통), Skeleton(재기상 완전 무적), Angie(HP 상태 3단계, 공중 경량, 뿌리 고정 넉백 0), Robo Totem(장갑 상실 후 경량), Orc(HP1 도주), Toggle(Half Health), Hermie(기존 소스 계승).
- 미결은 행동으로 만들지 않음: 카탈로그 `pending` 및 보고서 §미완료.

## 4. 시험 항목 (모두 실제 게임 경로)

| ID | 내용 | 파일 |
|---|---|---|
| R | 정본 규칙 단위 시험 7개 (41종 집계, 순서, 면역 vs 방어, 미세 넉백, HP 단계 건너뛰기, 무게 넉백, 사망 연출 선택) | `combat-rules.test.mjs` |
| M | A 낭떠러지 회전, B 추락, C 벽 도약, 호버 하강·물 회피, 수중 구역 유지 | `monster-lab.test.mjs` C-2 |
| K | 넉백 무게 비율, 무적, 화염 면역, 방어/관통, 미세 넉백 낭떠러지 차단, 2피해 단계 건너뛰기 | C-3 |
| S | 실제 호자 밟기: 면역 반동, HP2 생존, Squished/모니터/Hurt 사망 | C-3/C-5 |
| D | 사망 후 재공격 무시, 보상 1회, 복귀 시 재생성 없음 | C-5 |
| A | 정지 시 상태·위치 보존, 정지 중 동결, 재접근 재개 | C-4 |
| P | 200마리 대량 배치, 활성 수 제한, 반복 배치 힙 안정, 오류 0 | C-4 |
| G | 기존 전체 회귀 (Phase 4E·A·B) | 기존 시험 |
