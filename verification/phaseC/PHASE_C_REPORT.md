# HOJA 2.0 Phase C 보고 — 일반 몬스터 공통 전투·AI·상태 관리 기반 (2026-12-02)

브랜치 `hoja2/phase-c` (develop `2f7fe7d`에서 분기, 에셋 `0edc43a`). develop 병합·Phase D·main·운영 배포 없음.
상태 표기: PASS / FAIL / NOT RUN. 자동 시험 = 실브라우저(Playwright, headless Chrome + SwiftShader).
감사·계획: `verification/phaseC/C1_AUDIT.md`.

## 1. 구현 요약

| 단계 | 내용 | 파일 |
|---|---|---|
| C-1 카탈로그 | 정본 41종(HP1 28·HP2 8·HP3 5 / 경량 18·표준 18·중량 5, Squished 10)의 HP·무게·이동형·성향·고유 면역·일반 방어·HP 상태·상태별 무게/넉백·사망 연출을 데이터로 등록. 미결 항목은 `pending`으로만 기록하고 행동으로 만들지 않음 | `js/enemies/catalog.js` |
| C-2 이동 AI | A(안전 순찰·낭떠러지/벽/범위 회전, 기존 `shouldTurnAround` 재사용), B(벽에서만 회전·낭떠러지 낙하), C(몸 전체가 설 수 있는 착지점이 있으면 탄도 도약, 없으면 회전), 비행, 호버(지면 위 일정 간격·등속 하강·물/구덩이 진입 금지), 수중(수영 구역 내부 유지), 고정; 성향 감지·도주(낭떠러지 존중, 도주 중 추락 허용 예외 지원) | `js/enemies/ai.js` |
| C-3 전투 판정 | 승인 순서 그대로: 사망/비전투 → 완전 무적(상태·피격 후 0.5초) → 고유 면역(방향·방식·속성·상태, **강력 공격도 관통 못 함**) → 일반 방어(일반 차단, **강력 관통**) → 피해 → 넉백·사망·상태 전환. 피해량과 강도 독립. 차단 시 피해 0·미세 넉백 1px(낭떠러지·벽이면 이동 생략, 뿌리 고정 0)·근접 공격자 반동. 유효타 넉백 = 기준 24px × 경량 1.5/표준 1/중량 0.5 × 상태 배율. 다중 피해 시 남은 HP 단계로 즉시 전환(중간 단계 생략) | `js/enemies/combat.js`, `arcade.html monsterHit()` |
| 게임 연결 | 밟기·스톰프 직격·충격파·회전 껍질·불꽃 발판이 모두 `monsterHit()` → 공통 판정을 거침. HERMIE 껍질 상태기계와 ROBOT 기절 단계는 정본(기존 소스 계승)대로 유지 | `arcade.html`, `system.js`, `gimmicks/runtime.js` |
| C-4 활성화 | 화면 밖 160px 이내 진입 시 재개(선행 활성화), 320px(세로 260px) 넘게 멀어지면 정지: AI·물리·애니메이션 멈춤, 위치·속도·HP·상태 보존. 낙하 중인 몸체는 세로 기준으로 정지하지 않음. 처치된 몬스터는 점수 여부와 무관하게 `mem.kills` 기록 → 재생성 없음. OWL 화면 밖 퇴장·월드 아래 추락·체크포인트 안전 구역은 기존 재배치 경로 유지 | `arcade.html updateEnemyStreaming()` |
| C-5 피격·사망 | 피격 시 승인 Hurt 포즈 + 무적 깜빡임, 사망 시 몸체 즉시 비활성(공격·충돌 제거), 보상 1회(`rewarded`). 사망 연출: Squished 10종은 최종 일반 밟기 + 조건일 때만, Robot·Circuit(·Gum Bot) 모니터 낙하 6프레임, 그 외는 Hurt(밟기) 또는 Hurt+날아감(기타)·고유 사망 | `arcade.html playEnemyDefeat()` |
| 에셋 | 승인 그래픽 27개를 해시 잠금으로 복사: 게임용 6개(Jumpy·Roach Squished, Robot·Circuit 모니터 사망, Circuit·Martian Hurt), 시험판 전용 21개(대표 몬스터) | `tools/assets/sync_monsters.mjs`, `monster-assets.lock.json` |
| 시험판 | `monster-lab.html` + 대표 몬스터 8종(시험 빌드 전용) | `tools/monster_lab/`, `tools/current-test-monster-lab.mjs` |

### 대표 몬스터 (시험 빌드 전용, 공통 기반 검증용 — 개별 최종 AI 아님)

| 몬스터 | 검증 대상 |
|---|---|
| Rolling Nero | B형, 승인 8방향 폭발 사망 |
| Grizzly | A형 공격 성향, HP2·중량, 승인 Hurt·사망 |
| Big Red | C형 도약 추적, HP3·중량, 2피해 단계 건너뛰기 |
| Daikon | 호버형(계단 등속 하강, 물 진입 금지) |
| Diver | 수중형(수영 구역 유지) |
| Wispy Fire | 고정형, HP2·경량, 화염 면역, HP 상태 전환 |
| Spikey Bub | 일반 밟기 고유 면역(스톰프 유효), 미세 넉백 추락 방지 |
| Blocky Bub | 일반 방어 3초 이동/2초 방어, 강력 관통 |
| (게임 기존) Jumpy·Roach·Owl·Blankey·Martian·Robot·Circuit·Hermie | C형·A형 회피·비행·부유·사망 연출·기존 계승 |

## 2. 실제 브라우저 시험 결과

명령: `node --test --test-concurrency=1 verification/phaseC/*.test.mjs` → **14/14 PASS** (원자료 `verification/phaseC/lab-results.json`, 화면 `screenshots/lab-hit.png`·`lab-mass.png`).

| 시험 | 결과 | 실측 |
|---|---|---|
| 규칙 단위 7개 (`combat-rules.test.mjs`) | PASS | 41종 HP 28/8/5·무게 18/18/5·Squished 10, J5·Robo Pumpkin·Percy 제외; 판정 순서; Spikey 밟기 면역·스톰프 유효; 잠복 Bushly 강타도 면역·충격파 유효; Blocky 방어 일반 차단·강타 관통; Fairy·Blankey 물리 면역·스톰프/충격파/마법/특수 유효; Mr. Chomps 입 벌림 전면만 면역; Angie HP3→1 공중 단계 생략·뿌리 넉백 0; Robo Totem 장갑 상실 경량; 사망 연출 선택 |
| C-2 이동 | PASS | A형 낭떠러지 앞 회전(최대 x 558.7 < 가장자리 576); B형 구덩이 추락 1회(처치 아님, 재배치); C형 48px 벽 도약 1회 후 윗지형 착지; 호버 48px 내리막 등속 하강(지면 간격 6~52px), 수영 웅덩이 진입 0(최대 x 1806.5 < 1824); 수중 x 1929.3~2064.7 (구역 1824~2080) |
| C-3 게임 내 판정 | PASS | 넉백 실이동 중량 11.25px(기준 12) / 경량 33.75px(기준 36); 연속 공격 무적; Wispy HP2→1 WEAK, 화염 면역; 방어 미세 넉백 1px; 낭떠러지 가장자리 Spikey 면역 6회 → 미세 넉백 6회 생략, 생존·지면 유지; Big Red 2피해 → HP1 |
| 실제 호자 밟기 | PASS | Spikey 면역 반동(호자 무사); Grizzly HP2→1 생존·호자 반동; Jumpy Squished; Circuit 모니터 낙하; Martian Hurt(납작 연출 아님); 점수 1회 |
| C-5 사망 확정 | PASS | 처치 후 강타·충격파 재공격 = 무시, 점수 +1 한 번, 멀리 갔다 돌아와도 재생성 없음 |
| C-4 정지·재개 | PASS | 멀어지면 정지(숨김), 정지 중 위치·프레임 동결, 재접근 시 같은 위치·HP1(피격 상태) 그대로 재개 |
| C-4 대량 200마리 ×3회 | PASS | 활성 51~67 / 정지 133~149, FPS 약 39~42(SwiftShader), 3회 반복 힙 54.4→51.9MB, 제거 후 잔여 0, 페이지 오류 0 |
| 기존 규칙 유지 | PASS | 보호 해제 시 살아 있는 몬스터와 측면 접촉 → 호자 사망(변경 없음) |
| 시험판 페이지 | PASS(수동) | 브라우저 패널에서 실제 로딩·배치·공격·판정 기록 동작 확인. 패널이 배경일 때 프레임이 줄어 수치 측정은 headless 시험으로 대체 |

### 개발 중 발견·수정한 결함
1. **C형 도약이 수직 점프로 끝남**: 도약 프레임에 이전 접지 상태가 남아 착지로 판정 → 수평 속도 0. 도약 직후 120ms 착지 판정 유예 + 벽 충돌로 잃는 수평 속도를 공중에서 유지.
2. **구덩이에 떨어진 몬스터가 공중에서 정지**: 화면 아래로 260px 넘게 떨어지면 정지 조건에 걸려 월드 아래 이탈선에 영영 도달하지 못함 → 낙하 중인 몸체는 세로 기준 정지 제외.
3. 착지점 판정을 점 하나가 아니라 몸 전체 폭으로 강화(벽 모서리 걸림 방지).

## 3. 기존 전체 회귀

같은 명령으로 develop 원본(별도 작업 트리 `2f7fe7d`)과 비교: `node --test --test-concurrency=2 verification/phase4e/*.test.mjs verification/phaseA/*.test.mjs verification/phaseB/*.test.mjs`

| 대상 | 시험 | PASS | FAIL | 건너뜀 |
|---|---:|---:|---:|---:|
| develop `2f7fe7d` (변경 없음) | 69 | 64 | 2 | 3 |
| hoja2/phase-c | 69 | **67** | 2 | 0 |

- 두 FAIL은 **양쪽 동일**: `enemy-facing`(병렬 실행 시 타이밍, 단독 실행 시 양쪽 PASS), `fragments-browser`(develop 원본도 단독 실행에서 `null.config` 시작 경쟁 또는 10초 대기 시간 초과로 실패). Phase C 회귀 아님. 이 시험 진행 중 `js/hoja/eye-layer.js`(Phase B, 미변경)에서 `setTexture` 오류가 관찰됨 — 별도 확인 필요(§6).
- Phase C 시험 14/14, Phase 1 기준 해시 11개 PASS, `legacy_split check` PASS, `check_web dist-current` ALL PASS, 승인 에셋 잠금 Phase B 21/21·Phase C 27/27 PASS.
- 정식 빌드(`dist-current`)에 `monster-lab`·대표 몬스터·프로브 문자열 0건, 시험 빌드에만 존재.
- 회귀 중 덮어쓴 Phase A/B 증적 스크린샷은 원본으로 복구(커밋 제외).

## 4. 성능 (변경 전후)

develop `2f7fe7d` 대 phase-c 시험 빌드, 교대로 각 3회, headless SwiftShader(학생 기기 FPS 아님). 원자료 `perf-results.jsonl`(Phase A 측정기 그대로), `perf-mass.jsonl`.

| 항목 | develop | phase-c | 판단 |
|---|---:|---:|---|
| Maker 로딩 | 6,066 ms | 6,077 ms | 차이 없음 |
| 첫 Play Test 준비 | 1,988 ms | 1,797 ms | 편차 범위(개선 주장 안 함) |
| 반복 Play 평균 | 232 ms | 234 ms | 차이 없음 |
| FPS / 프레임 p95 | 37.4 / 50 ms | 37.9 / 33 ms | 차이 없음~소폭 양호 |
| 게임 힙 1회→10회 / 증가 | 11.28→12.33 / 1.05 MB | 11.35→12.41 / 1.06 MB | +0.07 MB(모듈 3개), 누수 없음 |
| 요청 수 / 전송량 | 47 / 547 KB | 56 / 583 KB | +3 모듈, +6 승인 PNG(사망·Hurt) |
| 몬스터 160마리 맵 FPS / p95 / 힙 | 41.0 / 83 ms / 77.2 MB | 41.8 / 83 ms / 77.0 MB | 차이 없음 |

- 160마리 맵은 모두 화면 밖에서 시작: develop은 매 프레임 소멸·재생성 반복(상태 초기화), phase-c는 160마리 모두 1회 정지 후 보존(재개 0). 비용은 같고 정본의 상태 보존을 충족.
- 시험판 200마리(화면 근처 포함): 활성 51~67마리에서 약 40 FPS, 3회 반복 배치 힙 증가 1MB 미만.

## 5. 감독용 시험판

```
cd ~/Documents/Codex/2026-11-20/hoja-quiz-claude-code-codex-claude/work/hoja-quiz
git switch hoja2/phase-c
HOJA_TEST_PROBE=1 node tools/build_current.mjs
node tools/serve_dist.mjs dist-current-test 18220
```
http://127.0.0.1:18220/monster-lab.html — 실제 게임(시험 빌드)의 몬스터 시스템.
- 몬스터 선택(41종 목록, 구현된 종류만 배치 가능), 체력·무게·이동형·성향·면역·방어·HP 상태·미결 항목 표시
- 배치 위치: 평지 / 구덩이 앞 / 내리막 턱 / 오르막 벽 / 수영 웅덩이 / 먼 곳
- 공격 시험: 밟기·스톰프·충격파·껍질·근접·강타·물탄·화염·마법·특수·비살상, 피해량·강도·방향 지정, 상태 강제(GUARD·HIDDEN 등), 0.2초 간격 2회(무적 확인)
- 몬스터 표: HP 칸, 무게, 이동형, AI 상태, 남은 무적·넉백, 활성/정지/처치, 위치
- 판정 기록: 결과(무시·무적·고유 면역·방어·유효타·처치), 피해, HP 변화, 상태 전환, 넉백 px(미세 여부), 공격자 반동, 적용 규칙
- 대량 배치(10~400마리)와 FPS·힙·활성/정지 수·정지/재개 횟수
- 호자 보호(시험용): 접촉 피격을 기록만 하고 시험을 계속(끄면 실제 게임처럼 사망)
- 정식 빌드에는 시험판·대표 몬스터·프로브가 없음(검사 §3)

## 6. 미완료·감독 결정 필요

### 감독 결정 필요 (기존 확정 설계와 충돌 가능 — 기존 동작 유지, 임의 변경 안 함)
1. **Hermie 껍질이 Blankey를 처치**(5점): 정본 Blankey "일반 물리 면역"과 충돌하나 "Hermie 기존 소스 계승"이 우선이라 판단해 유지. 카탈로그에 예외로 명시.
2. **Robot 밟기 → 기절 → 다시 밟기 처치**: 정본 "HP1 평범한 순찰"과 다른 기존 구현. 유지.
3. **밟기 사망 연출 변경**: 정본(12/1) 대로 Squished 대상만 납작 포즈, 그 외(Martian·Owl 등)는 기존 스케일 납작 대신 승인 Hurt 포즈 → 연기. 승인 Hurt가 없는 종류(Hermie 등)는 기존 연출 유지. 시각 확인 필요.
4. **불꽃 발판(환경 화염)**: 기존 즉시 처치 → 공통 판정(화염·강력·피해 1). HP1은 동일하게 처치, HP2+는 접촉마다(무적 0.5초 간격) 1씩, Wispy Fire는 면역. 환경 위험 피해량 확정 필요.
5. 시험값: 넉백 기준 24px, 넉백 시간 160ms, 공격자 반동 18px, 활성화 160px/정지 320px(세로 120/260), Blocky 3초/2초(승인 초기값), 호버 높이 6px·하강 70px/s.

### 미완료 (후속)
- **개별 AI**: 게임 런타임이 있는 종류 16/41(기존 8 + 시험판 대표 8). 나머지 25종과 대표 8종의 최종 행동(공격 패턴·투사체·기믹)은 미구현. 대표 8종은 시험 빌드 전용이며 Maker 배치 불가(레지스트리 상태 변경 없음).
- 몬스터의 공격(투사체·근접 공격 판정), Snip Snap Crab 팔 히트박스, Bushly 잠복, Skeleton 재기상, Angie 3단계 행동, Geralt 지휘, Gum Bot 오브젝트 상태 등 정본 개별 기믹.
- 호자 측 공격 수단: 현재 게임의 실제 공격은 밟기·스톰프(직격·충격파)·껍질·불꽃 발판뿐. 근접·강타·물탄·마법·특수는 판정 엔진과 시험판에서만 검증(변신·물탄 구현은 범위 밖).
- 호자 체력·피격 넉백 없음(접촉 = 사망, 기존 유지). 몬스터 공격 판정 통합은 호자 피격 설계 확정 후.
- Squished 10종 중 게임 런타임이 있는 것은 Jumpy·Roach 2종(나머지는 해당 몬스터 구현 시 연결). Gum Bot 모니터 사망 에셋은 런타임 생성 시 연결.
- 카탈로그 `pending` 항목 전부(Pokey 측면 가시, Mr. Chomps 각도, Rocket Cherry 복귀, Big Red 방어 등).
- 발견 사항: `fragments-browser` 시험이 develop에서도 실패, 진행 중 `eye-layer.js` `setTexture` 오류 관찰(Phase B 영역, 미변경) — 별도 확인 권장.
- NOT RUN: 사람 육안 검수(시험판 제공), 교사 실기기.
- 시험판 대표 몬스터 표시 크기는 원본 셀 2배(기존 적과 같은 규칙)로 두었음. 16px·48px 셀 몬스터의 최종 표시 크기는 정본에 없어 감독 확인 필요.
