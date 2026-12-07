# Track B2·B3 실행 계획 (초안, 2026-12-07 — 감독 승인 전, 코드 변경 없음)

근거:
- `TRACK_B1_RANDOM_MAP_ANALYSIS.md`(B1, 커밋 `0b26f74`)
- 스테이지 설계 확정(2026-12-05): 직접 설계형 선형 스테이지를 쓰고, 랜덤 맵 생성은 사용하지 않는다.
- 감독 재개 지시(2026-12-07)

**실제 코드 제거와 변경은 감독 승인 후에만 한다.** 기존 공유 엔진 코드와 시험 도구는 보존한다.

## 0. 착수 조건
1. 감독 결정이 필요하다.
   - B1 §6의 D1–D9. 특히 D1(고정 스테이지 전까지 정식 판의 맵 공급), D3(`RUN.seed`), D8(B2·B3 순서).
   - B1 §4.3의 B3 형식 질문 8개.
2. **Codex Maker 브랜치와 순서를 정해야 한다.**
   - 감독과 Codex의 독립 Maker 브랜치 `codex/maker-editor-20261205`(로컬 전용, 9커밋, 기반 `0f4a2d0`)가 `arcade.html`의 같은 구역을 고친다.
   - 그 구역은 Maker 변환기와 검증(`hojaMakerValidateProject`, `hojaMakerToStage`, `hojaMakerImport` 부근, 2124–2265줄), `startStage`(2603·2656줄), 동굴 지형(3375·3436줄 부근)이다.
   - B2·B3는 이 브랜치가 공통 기반에 합쳐진 뒤 그 위에서 시작한다. 또는 감독이 정한 순서를 따른다.
   - Codex 브랜치는 수정하지 않는다.
3. 그래픽 개편 원칙을 따른다(2026-12-07).
   - 정본이 없을 때 구형 그래픽을 자동으로 불러오지 않는다.
   - B3에서 등불과 가짜 벽 그림은 정본 에셋만 쓴다. 없으면 표시하지 않고 보고한다.

## 1. B3 — Maker 동굴 조명·가짜 벽의 맵 데이터화 (B2보다 먼저 제안)
이유: 사용자가 겪는 결함(맵과 상관없는 등불과 가짜 벽)을 바로 없앤다. 생성기 제거와 겹치는 곳이 적다(B1 §4.2).

| 단계 | 변경 | 집중 시험 |
|---|---|---|
| B3-1 | 형식 확정(§4.3 결정 반영). `hoja-compat.js` `FEATURES`에 기능을 등록하고(`since`, `essential` 여부), 스키마 문서를 작성한다 | 호환 계약 단위 시험: 새 필드가 없는 맵은 그대로, 새 필드가 있는 맵은 옛 엔진에서 정해진 메시지로 거절 |
| B3-2 | `hojaMakerValidateProject`, `hojaMakerToStage`: 등불과 가짜 벽을 스테이지 필드로 변환하고 검증한다(맵 범위, 개수 상한, 숫자) | 단위: 변환·검증, 잘못된 값 거절 |
| B3-3 | `createCaveTerrain`, `updateCaveLanternLight`: Maker 모드에서는 `STAGE` 필드만 쓰고 내장 전역(`CAVE_LAMPS`, `CAVE_SECRET_WALLS`)은 읽지 않는다. 내장 동굴 장식(생물군, 수정, 비계)은 결정(Q7)에 따라 Maker 모드에서 끄거나 데이터로 옮긴다 | 브라우저: Maker 동굴 맵(등불 0개, n개, 가짜 벽 포함)을 **부팅 2회**. `caveLanterns`와 `caveFalseWalls` 좌표가 맵 데이터와 같고 부팅 시드와 무관한지 확인. 비 Maker 동굴은 그대로인지 확인(도형, 등불 좌표) |
| B3-4 | Maker 편집 UI: Codex Maker 브랜치 소유 영역이므로 감독이 정한 담당이 한다. 이 계획은 데이터 계약만 제공한다 | 저장/불러오기 왕복 |

## 2. B2 — 랜덤 맵 생성 코드 제거 (B1 §5.2 순서)
단계마다 따로 커밋하고 집중 시험을 한다. 전체 회귀와 장시간 시험은 하지 않는다. 통합 마일스톤에서만 감독 지시에 따라 한다.

| 단계 | 내용 | 보존(제거 금지) | 집중 시험(B1 §5.3) |
|---|---|---|---|
| B2-0 | D1 결정 반영. 예: `USE_FIXED_MAPS` 경로를 정식 경로로. **정식 판이 항상 같은 맵이 되는 것은 규칙 변경이므로 결정 후에만** | 기존 플레이 경로(5스테이지 허브, 25문항) | 부팅, 새 판 2회 결정성, 토관·문 이동, ? 25개(맵당 5개) |
| B2-1 | 시험·도구 정리. 생성기 전용 시험은 **삭제하지 않고** 기록용으로 보관(D9 결정에 따라 `legacy/` 등). 고정 데이터 기준 시험을 추가 | 시험 도구, 문자열 기준점(`let PENDING_SEED=null;`)과 의존 도구(`build_web.mjs`, `teacher_review/arcade.mjs`, `current-test-probe.mjs`) | 도구 빌드가 기준 문자열을 찾는지 |
| B2-2 | 랜덤 동굴 제거: `hojaMakeRandomCave`, `hojaFastCaveTopology`, `hojaChooseCaveStage`의 랜덤 분기, `CAVE_EXPERIMENT_ENABLED/RESULT`, `CAVE_FIXED_*`, `hojaRestoreFixedCave`, `cave-layout.js`, `cave-variation.js`, `requiredModules`와 스크립트 태그, `check_module_order.mjs` | `CAVE_STAGE`, `caveConnectivityAudit`, `CAVE_PORTALS/LAMPS/SECRET_WALLS`(상수가 됨), `CAVE_EXPERIMENT_SPAWN_OFFSETS`(값 `[64,64,64,64]`, R9), `cave-checkpoints.js` | 정적(module order, `git grep` 0건, `xref.mjs`), 동굴 진입과 체크포인트 2개, Maker 동굴 Play Test |
| B2-3 | 지상 생성기 제거: `generateRunStages`, 조립과 검증 함수, `STAGE_SEGMENTS`, `surface-generator.js`. `capSurfaceQuestions`와 `mulberry32`는 공유 위치로 옮겨 보존(R2). `RUN.seed`는 D3에 따름 | `surface-templates.js`, `stage-decor.js`, `ground-autotile.js`, `themes.js`, `theme-decor.js` | 지상 4맵 도형 결정성, 장식 배치(D3 결과대로), `phase4a/ground`, `phase4b/placement`(남긴 부분), `theme-decor` |
| B2-4 | (나중, 별도 승인) 내장 콘텐츠 퇴역: Maker 고정 스테이지가 생긴 뒤 | — | — |

## 3. 병렬화와 파일 충돌
- B3과 B2는 둘 다 `arcade.html`을 고치므로 **차례로**(B3 → B2) 진행한다. C 트랙(테마 그래픽 교체)과 Codex Maker 브랜치도 `arcade.html`을 고치므로 병합 순서를 감독이 정한다.
- 병렬로 할 수 있는 것: B3-1(형식과 호환 계약 문서·단위 시험)은 코드 구역이 겹치지 않아 미리 진행할 수 있다(승인 후). B2-1(시험 보관 계획)도 마찬가지다.

## 4. 완료 기준
- B3: Maker 동굴의 등불과 가짜 벽이 맵 데이터에서만 오고, 부팅 시드와 무관하다. 비 Maker 판은 그대로다.
- B2: 제거한 심볼이 제품 코드에서 0건이고, 정식 판은 D1 결정대로 동작한다. 공유 엔진과 시험 도구는 보존한다. 집중 시험이 PASS한다.
- 모든 단계: 작업 브랜치 push만 한다. develop/main 병합과 운영 배포는 하지 않는다.
