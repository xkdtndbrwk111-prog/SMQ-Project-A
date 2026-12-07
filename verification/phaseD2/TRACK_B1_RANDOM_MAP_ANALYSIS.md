# Track B1 — 랜덤 맵 코드와 공유 엔진의 의존 관계 조사 (읽기 전용)

- 기준 커밋: `0f4a2d0` (develop 기준 작업 브랜치 `claude/track-b1-randommap-444994`)
- 범위: `web/current/arcade.html`, `web/current/js/**`, `verification/**`, `tools/**`
- 제품 코드는 고치지 않았다. 지운 것도 없다. 브라우저 실행은 하지 않았다(모든 결론은 정적 분석).
- 줄 번호는 위 커밋 기준이다. 다시 뽑으려면: `node verification/phaseD2/track-b1/xref.mjs` (읽기 전용 교차 참조 도구, 파일을 쓰지 않음).
- 감독 결정(2026-12-05): 2.0 정식 게임은 손으로 만든 직선형 스테이지를 쓰고 랜덤 생성은 쓰지 않는다. 지형·적 초기 배치·조명 좌표·장애물·기믹·체크포인트·골인은 Maker 맵 데이터에서 온다. 이 문서는 무엇을 지울지 **제안**만 한다. 실제 제거(B2)는 별도 승인 뒤에 한다.

## 0. 요약

1. **정식(비 Maker) 경로는 지금 매 판 랜덤이다.** 시작할 때 `RUN.seed`를 `Math.random`으로 뽑고(`arcade.html:2669`), 지상 4개 맵은 손으로 만든 템플릿을 구간별로 잘라 섞고 뒤집어 다시 조립한다(`surface-generator.js:264`). 동굴은 `HojaCave44` 생성기로 새로 만들고, 실패하면 고정 동굴로 돌아간다(`arcade.html:2085`).
2. **"고정 맵" 데이터는 이미 엔진 안에 있다.** `surface-templates.js`(지상 4개)와 `CAVE_STAGE`(`arcade.html:1794`, 고정 동굴)는 결정적이고 손으로 만든 데이터다. 랜덤 생성 코드가 아니다. `USE_FIXED_MAPS=true`(`arcade.html:2651`)로 실행하면 생성기를 거치지 않고 이 데이터를 그대로 쓴다. 지금은 시험 도구만 이 값을 켠다.
3. **랜덤 생성 전용 코드**(제거 후보): `cave-layout.js`(HojaCave43), `cave-variation.js`(HojaCave44), `surface-generator.js`의 조립과 검증 부분, `arcade.html`의 `hojaFastCaveTopology`, `hojaMakeRandomCave`, `hojaChooseCaveStage`의 랜덤 분기, `CAVE_EXPERIMENT_*`, `CAVE_FIXED_*`, `hojaRestoreFixedCave`, `RUN.seed` 추첨.
4. **얽힌 곳**: 부팅 필수 모듈 검사(`arcade.html:1393-1411`)가 HojaCave43/44와 생성기를 요구한다. `surface-generator.js`가 공유 함수 `capSurfaceQuestions`와 `mulberry32`도 함께 내보낸다. `RUN.seed`는 지상 장식 배치(`arcade.html:3701`), 시험 도구, 교사 리뷰 재현에도 쓰인다. 여러 도구가 `arcade.html` 본문 문자열(`let PENDING_SEED=null;` 등)을 기준점으로 삼아 코드를 끼워 넣는다.
5. **Maker 동굴 조명 결함은 코드에서 확인됐다**(정적 분석). 부팅할 때 비 Maker 판이 한 번 시작되면서 `CAVE_LAMPS`와 `CAVE_SECRET_WALLS`가 랜덤 동굴 값으로 바뀐다. Maker 경로는 이 값을 되돌리지 않는다. 그 뒤 `createCaveTerrain()`이 Maker 동굴에서도 이 값을 그대로 그린다. D-2C 문서에서 "확인 안 됨"으로 남겼던 **가짜 벽도 같은 경로로 Maker 동굴에 그려진다.** 고정 동굴 전용 장식(생물군 색 사각형, 수정, 비계)도 Maker 동굴에 그려진다(§4).
6. `Math.random` 52곳 가운데 맵 생성에 관련된 것은 **1곳**(`arcade.html:2669`, `RUN.seed`)뿐이다. 나머지는 효과, 퀴즈 섞기, 소리, 식별자다(§1.4). 맵 생성 난수는 모두 시드 기반 PRNG(`mulberry32`, `rng`)를 쓴다.

---

## 1. 목록

분류: **제거(나중)** = 랜덤 생성에만 쓰여 B2에서 지울 후보. **보존(공유)** = Maker와 정식 경로가 함께 쓰거나 생성과 무관. **분리 후 보존** = 공유 부분과 생성 부분이 한 덩어리라 나눈 뒤 공유 부분만 남김. **내장 데이터(결정 필요)** = 랜덤은 아니지만 Maker 고정 스테이지가 생기면 필요 없어질 수 있는 손 제작 데이터.

사용처 약어: **R** = 정식(비 Maker) 판, **M** = Maker Play Test, **T** = 시험·도구만.

### 1.1 `web/current/arcade.html`

| 함수·심볼 (정의 줄) | 하는 일 | 호출하는 곳 / 호출하는 대상 | 사용처 | 분류 | 근거 |
|---|---|---|---|---|---|
| `requiredModules` (1393-1411) | 부팅 필수 모듈 검사. 없으면 오류 화면 | 최상위 / `HojaCave43`, `HojaCave44`, `HOJA_CREATE_SURFACE_TEMPLATES`, `HOJA_CREATE_SURFACE_GENERATOR` 등 | R, M | **분리 후 보존** | 1394, 1396-1397, 1409에서 생성기 모듈을 요구한다. 모듈을 지우기 전에 이 항목부터 빼야 한다 |
| `CAVE_SIDE` (1706) | 내장 동굴 한 변 128×16px | 1795, 2966, 3091, 3349, 3435, 5178, 6767, 7755 | R, M(3435/3349에서 Maker면 다른 값) | 내장 데이터 | 내장 동굴 크기. Maker 동굴은 `STAGE.makerHeight`, `WORLD_W`를 쓴다 |
| `CAVE_PORTALS` (1707) | 내장 동굴의 지상 연결 토관 4개 | 1863, 1872, 1965, 1980, 1987, 2094(랜덤이 덮어씀), 3739, 3744, 4900, 5178, 5204 | R | 내장 데이터 + 랜덤이 바꿈 | 랜덤 동굴이 `splice`로 바꾼다(2094). Maker는 `makerObjects`의 pipe를 쓴다(4890-4898) |
| `STAGES` (1719) | `surface-templates.js`의 지상 4개 + 1976에서 `CAVE_STAGE` 추가 = 5개 | 1486(시험 probe `stageCount`), 1722, 1976, 2278, 2325, 2367, 2672 | R, T | 내장 데이터 | 생성기의 입력이자 `USE_FIXED_MAPS` 경로의 출력. `TOTAL_QUESTIONS=5*STAGES.length`(2367) |
| `generateRunStages, capSurfaceQuestions, mulberry32` 구조분해 (1721) | 지상 생성기 생성 | 최상위 / `HOJA_CREATE_SURFACE_GENERATOR` | R | **분리 후 보존** | `generateRunStages`는 제거 후보. `capSurfaceQuestions`(2672 고정 경로)와 `mulberry32`(3527 동굴 비계 장식)는 다른 곳에서도 쓴다 |
| `caveLed/caveRock/caveBalloon`, `buildExpeditionCaveSolids` (1727-1783) | 고정 동굴 지형 손 제작 | 1797 | R | 내장 데이터 | 결정적. `Math.random`이나 시드 없음 |
| `CAVE_SECRET_WALLS` (1785) | 고정 동굴의 가짜 벽 1개(시각 전용) | 1982, 1989, 2096(랜덤이 덮어씀), **3508**(그리기), 3741(체크포인트 배치 회피) | R, **M(결함)** | **분리 후 보존** | Maker 동굴에서도 3508에서 그린다(§4) |
| `CAVE_LAMPS` (1791) | 고정 동굴 등불 7개(타일 단위) | 1981, 1988, 2095(랜덤이 덮어씀), **3516**(그리기) | R, **M(결함)** | **분리 후 보존** | Maker 동굴에서도 3516에서 그린다(§4) |
| `CAVE_STAGE` (1794) | 고정 동굴 스테이지 객체 | 1839, 1863, 1871-1918, 1931, 1976, 1991, 2672 | R | 내장 데이터 | 손 제작. 랜덤 동굴이 실패하면 돌아오는 곳 |
| `clearSpringTakeoff` (1822), `caveSplitLedgesOutsideRects` (1844) | 고정 동굴 후처리(스프링 위, 토관 주변 발판 자르기) | 1839, 1863 | R | 내장 데이터 | 부팅 때 `CAVE_STAGE`에 한 번만 실행 |
| `caveRectOverlap` (1867), `caveBlockedItem` (1868), `caveHasWalkableSupport` (1875), `caveNormalizeCollectibles` (1881) | 고정 동굴 수집품과 풍선 위치 보정 | 1871-1925, 1937 | R | 내장 데이터 | 결정적 보정. `caveRectOverlap`은 `caveConnectivityAudit`도 쓴다 |
| `caveConnectivityAudit` (1931) | 128² 동굴 몸통 통과 검사(flood fill) | 1972, 1991 | R | 내장 데이터 | **1974에서 실패하면 부팅이 throw된다.** 고정 동굴을 고치면 부팅이 깨질 수 있다 |
| `STAGES.push(CAVE_STAGE)` (1976) | 5번째 스테이지 = 동굴 | — | R | 내장 데이터 | 지상 토관이 4번으로 가는 것(4904), 동굴 토관이 0-3으로 가는 것이 이 순서에 기대고 있다 |
| `CAVE_FIXED_PORTALS/LAMPS/SECRETS` (1980-1982) | 랜덤 동굴이 덮어쓴 전역을 되돌리기 위한 사본 | 1987-1989, 2062 | R | **제거(나중)** | 랜덤 동굴이 전역을 바꾸기 때문에만 필요하다 |
| `CAVE_EXPERIMENT_ENABLED` (1983) | 랜덤 동굴 켜기(기본 true) | 2087-2088. 시험: `current-test-actions.mjs:15`, `current-test-probe.mjs:87` | R, T | **제거(나중)** | 정식 판에는 바꾸는 UI가 없다(`check_web.mjs:96`이 `caveRandomBtn`이 없음을 검사) |
| `CAVE_EXPERIMENT_RESULT` (1984) | 랜덤 동굴 상태 | 2088, 2099, 2106, 2675(맵 코드 표시) | R | **제거(나중)** | 표시와 진단용 |
| `CAVE_EXPERIMENT_SPAWN_OFFSETS` (1985) | 동굴 토관별 등장 x 오프셋 | 1990, 2097, 3739, 3745, 5178 | R | **분리 후 보존** | 고정 동굴은 `[64,64,64,64]`. 랜덤만 바꾼다. 이름만 실험용이고 등장 위치 계산(5178), 체크포인트(3739)가 쓴다 |
| `hojaRestoreFixedCave` (1986) | 전역을 고정 동굴 값으로 되돌림 | 2086, 2105 | R | **제거(나중)** (B3에서 재사용 가능) | 랜덤이 사라지면 되돌릴 값이 없다. B3에서 "스테이지마다 조명 원본을 정하는 함수"로 바꿔 쓸 수도 있다 |
| `hojaFastCaveTopology` (1996) | 생성된 128² 격자 몸통 통과 검사 | 2076 | R | **제거(나중)** | 랜덤 동굴 전용 |
| `hojaMakeRandomCave` (2042) | `HojaCave44.buildValidated` → `exportStage` → Phaser 스테이지 변환과 검증 | 2092 / `HojaCave44`, `MotionBaseline.collide`, `hojaFastCaveTopology` | R | **제거(나중)** | 랜덤 동굴 전용 |
| `hojaChooseCaveStage` (2085) | 판마다 동굴을 랜덤 후보로 바꾸고, 실패하면 고정 | 2673 / `hojaRestoreFixedCave`, `hojaMakeRandomCave` | R | **제거(나중)** | 호출하는 곳은 `startStage` 하나 |
| `hojaMakerValidateProject` (2125) | Maker 프로젝트 검증 | 2255 | M | 보존(공유) | 생성과 무관 |
| `hojaMakerCustomTerrain` (2170) | 사용자 지정 지형 판정. `t.secret`을 이미 인식한다 | 2147, 2186, 2197 | M | 보존(공유) | B3에서 가짜 벽 형식 후보(§4.4) |
| `hojaMakerToStage` (2174) | Maker 맵 → 엔진 스테이지 객체 | 2265, 2671 | M | 보존(공유) | 고정 스테이지 공급의 핵심 변환기(§2) |
| `hojaMakerImport` (2253) | 프로젝트 불러오기 → `RUN_STAGES` 교체 → `startStage(fresh)` | 2286(`HOJA_V061_IMPORT`), 2301(postMessage), 2320(파일) | M | 보존(공유) | |
| `hojaMakerReturnBase` (2274) | Maker 종료 → `RUN_STAGES=STAGES` → 새 판 | 2322 | M | 보존(공유) | 새 판이 시작되면서 랜덤 동굴이 다시 뽑힌다 |
| `RUN_STAGES` (2325) | 이번 판의 스테이지 배열 | 2265, 2278, 2338-2339, 2671-2673, 2689, 7472 | R, M | 보존(공유) | |
| `applyStage` (2337) | `RUN_STAGES[i]` → 전역(`SOLIDS`, `ENEMY_SPAWNS` …) | 2358, 2678 | R, M | 보존(공유) | 생성기 결과와 Maker 결과를 같은 모양으로 받는다 |
| `stageQuestionCount` (2363) | ? 수 = 풍선 + 숨은 퀴즈 돌 + `secrets` | 1489, 1722(생성기에 주입), 3148, 7472, `surface-generator.js:192` | R, M | 보존(공유) | |
| `TOTAL_QUESTIONS` (2367) | `5*STAGES.length` = 25 | 1488, 6577, 7557-7558, 8025, 8042, 8945 | R | 보존(5스테이지 구조에 묶임) | Maker 판에서도 이 상수를 쓴다(결과 화면). 고정 스테이지 개수가 달라지면 결정 필요(§6) |
| `PENDING_SEED` (2650) | 다음 판 시드 지정 | 2669-2670. 도구: `build_web.mjs:104`, `current-test-probe.mjs:37,152`, `teacher_review/arcade.mjs:4-10` | T | **분리 후 보존** | 도구들이 `let PENDING_SEED=null;` 문자열을 기준점으로 고쳐 쓴다 |
| `USE_FIXED_MAPS` (2651) | true면 손 제작 5개를 그대로 사용 | 2087, 2672, 2675. 도구: `current-test-probe.mjs:152` | T | **분리 후 보존** | B2 이후 정식 경로가 될 후보(§3.3) |
| `startStage` (2652) | 새 판이면 시간, 점수 초기화 → 시드 → 스테이지 조립 → `applyStage` → 장면 재시작 | 2268, 2280, 2690, 5016, 5028, 5113, 5127, 6594, 8638(부팅), 8961 / `generateRunStages`, `capSurfaceQuestions`, `hojaChooseCaveStage`, `hojaMakerToStage`, `applyStage` | R, M | **분리 후 보존** | 2669-2673의 조립 분기만 생성 코드다 |
| 맵 코드 표시 (2674-2675) | `맵 #시드 · 동굴: 랜덤 실험/안전 폴백/고정` | — | R | **분리 후 보존** | 랜덤 상태 문구를 없애야 한다 |
| `createStageDecorAndCheckpoint` (3677) | 지상 장식 배치와 중간 체크포인트 | 2989(`!HOJA_MAKER_MODE && theme!=='cave'`) / `HOJA_STAGE_DECOR.checkpoint`, `.plan(seed:RUN.seed^STAGE_INDEX)` | R | 보존(내장 지상 전용) | 장식은 시드에 따라 달라진다(3701). 시드를 없애면 장식 배치가 바뀐다 |
| `createMakerCheckpoints` (3714) | Maker 체크포인트(동굴이면 등불 빛 추가) | 2999 | M | 보존(공유) | 조명 데이터가 Maker에서 오는 유일한 예 |
| `createCheckpointMachine` (3721) | 자판기 체크포인트 그림 | 3708, 3716, 3748 | R, M | 보존(공유) | `HOJA_STAGE_DECOR.item('street:vending-machine')` 사용 |
| `createCaveCheckpoint` (3736) | 내장 동굴 체크포인트 2개 | 3003(`!HOJA_MAKER_MODE && cave`) / `HOJA_CAVE_CHECKPOINTS.choosePair`(`CAVE_PORTALS`, `CAVE_EXPERIMENT_SPAWN_OFFSETS`, `CAVE_SECRET_WALLS`) | R | 내장 데이터 | 4×4 방 구조인 128² 동굴 전용 |
| `createTerrain` (3779) | 테마별 지형 생성 분기 | 2973 | R, M | 보존(공유) | 동굴 테마면 Maker든 아니든 `createCaveTerrain` |
| `createCaveTerrain` (3426) | 동굴 충돌체 + 그림 + 가짜 벽 + 등불 + 장식 | 3780 | R, M | **분리 후 보존** | 충돌, 렌더 부분은 공유. 3497-3506(생물군 사각형, 수정), 3507-3514(가짜 벽), 3515-3526(등불), 3527-3534(비계)는 내장 동굴 좌표다(§4) |
| `createPipes` 동굴 분기 (4899-4900) | 내장 동굴 토관 4개 | `CAVE_PORTALS` | R | 내장 데이터 | |
| 지상 토관 (4902-4906) | 지상 → 동굴(인덱스 4) | — | R | 내장 데이터 | 5스테이지 허브 구조 |
| `spawnX`/`createPlayer` 동굴 분기 (5176-5179, 5202-5205) | 동굴 등장 위치 | `CAVE_PORTALS`, `CAVE_EXPERIMENT_SPAWN_OFFSETS` | R | 내장 데이터 | |
| 문 이동 (5124-5127), 클리어 후 다음 (6594) | `STAGE_INDEX±1` | `startStage` | R | 보존(공유) | |
| `updateCaveLanternLight` (8196) | 등불 거리로 영웅, 적 밝기 계산, 가짜 벽 투명화 | 6131, 6137, 6154, 6163, 6176, 6373 / `this.caveLanterns`, `this.caveFalseWalls` | R, M | 보존(공유) | 입력 배열만 바르게 주면 된다 |
| `boot` (8632) → `startStage(0,true,…)` (8638) | 첫 판 시작 | — | R, **M**(Maker도 이 부팅을 거친다) | 보존(공유) | 결함의 출발점(§4) |

### 1.2 `web/current/js/world/`

| 파일·함수 | 하는 일 | 호출하는 곳 | 사용처 | 분류 | 근거 |
|---|---|---|---|---|---|
| `cave-layout.js` (`HojaCave43`: `build`, `buildValidated`, `validate`, `toStageGeometry`, `collide`, `nodeGraph`, `reachable`, `room`, 시드 `rng`) | 4×4 방 그래프 기반 절차적 동굴 생성과 검증 | `cave-variation.js:6`, `arcade.html:1394,1409`(존재 검사만) | R(간접), T | **제거(나중)** | 파일 머리말: "independent procedural cave generator … NOT integrated with game". 실제로는 `HojaCave44`를 거쳐 쓰인다 |
| `cave-variation.js` (`HojaCave44`: `build`, `buildValidated`, `validate`, `exportStage`, `MotionBaseline`) | HojaCave43 위에 방 변형을 더한 생성기 | `arcade.html:2043-2045`(`hojaMakeRandomCave`), 1394, 1409 | R, T | **제거(나중)** | 랜덤 동굴 전용 |
| `cave-checkpoints.js` (`HOJA_CAVE_CHECKPOINTS.choosePair`, `nearby`) | 128² 4×4 방 동굴의 5번, 10번 방에 자판기 위치 계산 | `arcade.html:3737`(`createCaveCheckpoint`), 3763(`nearby`) | R | 내장 데이터 | 생성기를 쓰지는 않지만 내장 동굴(고정이든 랜덤이든) 구조를 전제한다(`SIDE=128`, `portals.length===4`, 방 5/10). 내장 동굴을 없앨 때 함께 제거 |
| `surface-templates.js` (`HOJA_CREATE_SURFACE_TEMPLATES`, `insertColumns`) | 손 제작 지상 4개(초원, 가을, 열대, 겨울) | `arcade.html:1719` | R, T | 내장 데이터 | 결정적 데이터. 랜덤 아님 |
| `surface-generator.js` — `checkStage`, `_reach`, `_crossesCut`, `findCuts`, `extractSegment`, `segmentStage`, `STAGE_SEGMENTS`(187, 부팅 때 계산), `placeSegment`, `assembleStage`, `generateRunStages`, `WALKER_TYPES`, `decorWidthTiles` | 지상 구간 섞기, 뒤집기, 걷는 적 재배정, 숨은 퀴즈 재배정, 검증 | `arcade.html:2672` | R, T | **제거(나중)** | 파일 머리말 "V0.26 RANDOM MAPS" |
| `surface-generator.js` — `capSurfaceQuestions` (191) | 지상 맵의 ?를 정확히 5개로 맞춤(넘치면 앞에서부터 제거) | `arcade.html:2672`(고정 경로), 생성기 내부 | R, T | **분리 후 보존** | 고정 경로도 쓴다. 손 제작 템플릿의 ?가 5개를 넘는지는 이 함수가 정한다 |
| `surface-generator.js` — `mulberry32` (15) | 시드 PRNG | `arcade.html:3527`(동굴 비계 장식, 시드 `0xCAFE2345` 고정) | R, M | **분리 후 보존** | 맵 생성은 아니지만 생성기 파일에서 꺼내 쓴다 |
| `stage-decor.js` (`HOJA_STAGE_DECOR`: `ATLASES`, `atlasList`, `item`, `ground`, `checkpoint`, `crossed`, `plan`) | 지상 장식 자동 배치, 중간 체크포인트 위치, 아틀라스 | `arcade.html:2914-2916`(텍스처 로드), 3678-3708, 3721(`item`), 7725(`crossed`) | R, M(`item`만) | 보존(공유) / `plan`, `checkpoint`는 내장 지상 전용 | `plan`은 시드 해시로 고르지만 랜덤 맵 생성은 아니다. Maker 맵에는 자동 장식이 없다 |
| `ground-autotile.js` (`HOJA_GROUND_AUTOTILE`) | 연결 지면 오토타일(좌표 해시로 흙 변형) | `arcade.html:3558-3564, 3627, 4079, 4246`, `tools/maker_compat/maker.html` | R, M | 보존(공유) | 결정적, 좌표 기반 |
| `themes.js` (`HOJA_CREATE_THEMES`) | 테마 정의 | `arcade.html:1395, 1637` | R, M | 보존(공유) | (다른 트랙 작업 중. 이 트랙은 읽기만 함) |
| `theme-decor.js` (`HOJA_THEME_DECOR`) | 테마 골인 집 등 레지스트리 텍스처 | `arcade.html:5062` | R, M | 보존(공유) | 생성과 무관 |

### 1.3 생성된 구조를 읽는 그 밖의 모듈 (`web/current/js/**`)

| 모듈 | 읽는 것 | 생성 의존 | 비고 |
|---|---|---|---|
| `springs.js`, `moving-platforms.js`, `rafts.js`, `crumbles.js`, `gimmicks/*` | `SPRINGS`, `MOVING_PLATFORMS`, `RAFTS`, `CRUMBLES`, `STAGE.gimmicks` (`applyStage` 전역) | 없음 | 스테이지 객체 모양만 맞으면 된다 |
| `enemies/*` | `ENEMY_SPAWNS`({type,x,y,min,max}, Maker는 `maker*` 추가) | 없음 | 걷는 적 종류 재배정은 생성기(`assembleStage`)에서 한다 |
| `hud.js` | `state.flowerCount`, ? 수 | 없음 | `stageQuestionCount` 결과를 받음 |
| `settlement.js` | `RUN.stages[*].flowers` | 없음 | |
| `run-record.js`, `review.js` | 기록 행 | 없음(`RUN.seed`를 읽지 않음) | `RUN.seed`는 `tools/teacher_review/arcade.mjs`가 끼워 넣는 코드만 읽는다 |
| `perf/quality.js` | `countRandom`(효과 수 조절) | 없음 | |
| `intro-shared.js:301` | 자체 `CAVE_SIDE` | 없음 | 인트로 화면의 별도 사본. `arcade.html` 전역이 아님 |

### 1.4 `Math.random` 분류 (52곳, `xref.mjs` 출력)

| 위치 | 용도 | 분류 |
|---|---|---|
| `arcade.html:2669` | `RUN.seed` 추첨 → 지상 조립, 랜덤 동굴, 지상 장식 시드 | **맵 생성** (유일) |
| `arcade.html:2586` | 퀴즈 덱 섞기 | 게임 진행 난수 |
| `arcade.html:2441`, `intro-shared.js:148` | 눈 표정 | 연출 |
| `arcade.html:3952-3953` | 숨은 블록 반짝임 | 연출 |
| `arcade.html:5297-5333` | 날씨 입자 | 연출 |
| `arcade.html:5750-5754, 5791-5792, 5816-5820, 5959-5967, 6023, 6562, 7626-7670`, `crumbles.js:50`, `intro-shared.js:430-488` | 입자 효과 | 연출 |
| `arcade.html:9123`, `class.js:34` | 실행 식별자 | 식별자 |
| `audio.js:164, 244`, `audio/sound-mixer.js:68` | 소리 변형 | 연출 |
| `parent-gameplay.js:31-54` | 퀴즈 보기 섞기 | 게임 진행 난수 |
| `intro-shared.js:14` | 인트로 선택 | 연출 |

시드 PRNG: `surface-generator.js:15 mulberry32`(맵 생성 + 3527 장식), `cave-layout.js:16 rng`, `cave-variation.js:12 rng`(맵 생성), `stage-decor.js hash`(장식 배치), `ground-autotile.js hash`(타일 변형, 좌표 기반).

### 1.5 시험과 도구의 의존

| 파일 | 의존 내용 | B2에서 할 일 |
|---|---|---|
| `verification/phase2c/world.test.mjs` | 생성기 5개 파일을 직접 실행. 시드별 체크섬(지상, 동굴) | 제거하거나 고정 데이터 체크섬으로 교체 |
| `verification/phase4b/placement.test.mjs` | 시드 18개의 생성 지상에서 장식과 체크포인트 검사 | 생성 부분 제거, 고정 템플릿 기준으로 교체 |
| `verification/phase4b_cave/geometry.test.mjs` | 랜덤 동굴 500개 이상에 `choosePair` 검사 | 고정 동굴 1개 기준으로 교체(내장 동굴을 남기는 동안) |
| `tools/check_module_order.mjs` | 모듈 로드 순서 목록에 생성기 파일 포함 | 목록 수정 |
| `tools/build_web.mjs:104,119` | `let PENDING_SEED=null;` 문자열 치환, 진단에 `RUN.seed` | 기준 문자열 유지 또는 함께 수정 |
| `tools/current-test-probe.mjs:37,87,151-152,187` | `PENDING_SEED`, `CAVE_EXPERIMENT_ENABLED`, `USE_FIXED_MAPS`, `RUN.seed` | 함께 수정 |
| `tools/current-test-actions.mjs:13-19` | 시험용 `caveRandomBtn`(랜덤 동굴 켜고 끄기) | 제거 |
| `tools/teacher_review/arcade.mjs:4-10,26` | `PENDING_SEED`를 리뷰 설정 시드로 바꿈. 스냅숏에 `seed` | **교사 리뷰 재현이 시드로 같은 맵을 다시 만드는 데 기대고 있다.** 고정 맵이 되면 시드가 필요 없어지지만 기준 문자열이 사라지면 빌드가 깨진다 |
| `verification/phase2c/cave-cover.test.mjs:87-101` | `caveRandomBtn`, `caveRandom()` | 제거 |
| `HOJA_TEST_SEED=314159`를 쓰는 브라우저 시험 18개 (`phase2/harness/regression.mjs`, `phase2c/{cave-cover,production-cave}`, `phase4a/{browser,comparison,goal}`, `phase4b/{browser,checkpoint-line}`, `phase4b_cave/browser`, `phase4c/{inventory,natural-smoke,parallax-water,raft-seeds,raft-visual,season-regression}`, `phase4d/browser`, `phase4e/maker-seasonal`) | 시드 314159로 만든 랜덤 배치를 전제로 한 좌표나 기대값이 있을 수 있다 | 생성 제거 뒤 기대값을 다시 확인해야 한다(하나씩) |
| `verification/phaseD2/stab/diag-cave-light.mjs`, `tools/current-test-cave-render.mjs`, `tools/current-test-hoja-lab.mjs` | `caveLanterns`를 읽음 | B3에서 배열 원본이 바뀌어도 이름이 같으면 유지 |
| `legacy/decoded/*`, `verification/phase4e/reference/HOJA_Client_V0.61.html`, `verification/phase2d/*.json` | 옛 사본, 크기 기록 | 제품 아님. 건드리지 않음 |

---

## 2. 스테이지 객체: 생성기가 만드는 필드와 그것을 읽는 공유 시스템

`applyStage`(2337-2356)가 `RUN_STAGES[i]`에서 읽는 필드가 엔진의 스테이지 인터페이스다. 생성기, 고정 데이터, Maker 변환기가 모두 이 모양을 만든다.

| 필드 | 단위·모양 | 만드는 곳 | 읽는 곳(전역 → 시스템) | Maker 변환(`hojaMakerToStage`) |
|---|---|---|---|---|
| `id` | 정수 | 모두 | 거의 없음 | `i+1` |
| `theme` | 엔진 테마 id | 모두 | `THEME`, 지형, 배경, 팔레트, 날씨, 분기 71곳(`STAGE.theme`) | 레지스트리 `engine` |
| `worldW` | 타일 | 모두 | `WORLD_W`, 물리 경계, 카메라 | `m.width` |
| `worldH` | px | 동굴, Maker | 동굴 크기 | `m.height*16` |
| `goal`, `start` | 타일 | 모두 | `GOAL_X`, `START_X`, 문 위치(`hojaDoorX`) | `maker_goal` 중심, `spawn.x` |
| `checkpoints` | 타일 배열 | 생성기(구간 이음매마다), 고정 | `CHECKPOINTS` | `[spawn.x]` (실제 체크포인트는 `makerObjects`의 `maker_checkpoint`) |
| `solids` | `{x,y,w,h px, kind:'ground'|'platform', ice?, thin?, slab?, cave?, hojaGroundStyle?}` | 모두 | `SOLIDS` → 충돌, 지형 렌더, `groundTopAt`, 장식, 체크포인트, 동굴 비계 | terrain → `kind`, `hojaGroundStyle` |
| `moving` | `{x,y,w,h,axis,min,max,speed}` | 모두 | `MOVING_PLATFORMS` → `moving-platforms.js` | + `waypoints`, `pathMode`, `makerSink` … |
| `bricks` | `{type,x,y,hiddenQuiz}` | 모두(생성기가 `hiddenQuiz` 재배정) | `BREAKABLE_BLOCKS`, ? 수 | `hiddenQuiz:false` 고정 |
| `enemies` | `{type,x,y,min,max}` | 모두(생성기가 걷는 적 종류 재배정) | `ENEMY_SPAWNS` → `enemies/*`. `BALLOONEY` = ? | + `makerMode`, `makerSpeed`, `makerFacing` |
| `water` | 지상: `[a,b]` 타일. Maker: `[x0,x1,y,h,type]` | 모두 | `WATER_SPANS` | 5요소 |
| `crumbles`, `rafts`, `springs` | px | 모두 | 각 시스템 | crumble, spring만. rafts 없음 |
| `flowers` | `{x,y}` px | 지상, 고정 동굴(`caveNormalizeCollectibles`), 랜덤 동굴 | `FLOWERS`, 정산 | **없음(`[]`)** |
| `secrets` | 보이지 않는 ? 블록 `{x,y}` px | 지상 | `SECRETS`, ? 수 | **없음(`[]`)**. ⚠ 동굴 가짜 벽 `CAVE_SECRET_WALLS`와 이름만 비슷하고 다른 것 |
| `caves` | `[a,b]` 타일(지상 안 굴) | 지상 | `CAVES` | `[]` |
| `decor` | `[x타일, kind, variant]` | 지상 | `DECOR` | `[]` |
| `segmentOrder` | 진단 | 생성기만 | 없음(읽는 곳 없음) | — |
| `gimmicks`, `makerObjects`, `makerEvents`, `makerTerrainCustom`, `makerHeight`, `makerSpawnY`, `makerSkin`, `makerThemeId`, `makerTimeOfDay`, `makerParallaxAnchorY`, `makerCave`, `makerId`, `makerName` | — | Maker만 | Maker 전용 분기 | — |

**스테이지 객체 밖, 전역으로 전달되는 내장 동굴 데이터** (Maker 데이터 기반 스테이지에 이 부분이 빠져 있다):

| 전역 | 내용 | 읽는 곳 |
|---|---|---|
| `CAVE_PORTALS` | 지상 연결 토관 4개 `{x,groundY,target,name}` | 토관, 등장 위치, 체크포인트 |
| `CAVE_EXPERIMENT_SPAWN_OFFSETS` | 토관별 등장 x 오프셋 | 등장 위치, 체크포인트 |
| `CAVE_LAMPS` | 등불 `{x,y}` 타일 | `createCaveTerrain` → `this.caveLanterns` |
| `CAVE_SECRET_WALLS` | 가짜 벽 `{x,y,w,h}` 타일 | `createCaveTerrain` → `this.caveFalseWalls`, 체크포인트 배치 회피 |
| `CAVE_NAV_AUDIT` | 통과 검사 결과 | 진단 |

**Maker 데이터 기반 정식 스테이지가 갖춰야 할 인터페이스** (제안이며 형식 결정은 §6):
- 위 표의 공통 필드 전부(`hojaMakerToStage`가 이미 만든다).
- 조명(등불)과 가짜 벽: 지금은 전역으로만 들어온다. 스테이지 객체 필드로 옮겨야 한다(B3).
- 수집품(과일, `flowers`)과 보이지 않는 ? 블록(`secrets`): Maker 형식에 해당 객체가 없다. 정식 판 점수 규칙(과일 보너스, 맵당 ? 5개, 전체 25개)이 이것에 기대고 있다 → 결정 필요.
- 맵 사이 연결: 정식 경로는 "지상 4개 + 동굴 허브" 고정 순서(지상 토관 → 인덱스 4, 동굴 토관 → 0~3, 문 → ±1)를 쓴다. Maker는 `targetMapId`와 `targetPortalId`로 연결한다. 직선형 스테이지로 가면 Maker 방식이 맞을 수 있다 → 결정 필요.

---

## 3. 지금의 정식(비 Maker) 실행 경로

### 3.1 단계

1. **스크립트 로드** (`arcade.html:1330-1337`): `cave-layout` → `cave-variation` → `themes` → `surface-templates` → `surface-generator` → `ground-autotile` → `stage-decor` → `cave-checkpoints` (순서는 `tools/check_module_order.mjs`가 검사).
2. **필수 모듈 검사** (1393-1411): HojaCave43/44, 템플릿, 생성기가 없으면 오류.
3. **부팅 시 데이터 준비**: `STAGES=템플릿 4개`(1719) → 생성기 생성, 이때 `STAGE_SEGMENTS` 계산(1721, `surface-generator.js:187`) → 고정 동굴 조립과 후처리(1794-1925) → `caveConnectivityAudit`, 실패하면 throw(1972-1974) → `STAGES.push(CAVE_STAGE)`(1976) → `RUN_STAGES=STAGES`(2325) → `applyStage(0)`(2358) → `TOTAL_QUESTIONS=25`(2367).
4. **`boot()` → `startStage(0,true,…)`** (8638):
   1. `RUN.seed = PENDING_SEED ?? 1000+random*90000` (2669).
   2. 지상: `generateRunStages(seed)` — 템플릿마다 구간을 섞고 뒤집어 최대 30번 조립하고 `checkStage`로 검증한다. 실패하면 템플릿 그대로. 끝으로 `capSurfaceQuestions` (2672).
   3. 동굴: `hojaChooseCaveStage(seed, stages)` — 고정 값으로 되돌린 뒤 `hojaMakeRandomCave`를 시도한다. 성공하면 `stages[4]`와 전역 `CAVE_PORTALS/LAMPS/SECRET_WALLS/SPAWN_OFFSETS/NAV_AUDIT`을 바꾼다. 실패하면 고정 동굴(2673, 2085-2108).
   4. 맵 코드 표시(2675) → `applyStage(index)` → 장면 재시작.
5. **장면 생성** (2960-3005): 배경 → `createTerrain`(동굴이면 `createCaveTerrain`: 등불, 가짜 벽, 장식) → 이동 발판, 블록, 스프링, 과일, 물 → `createStageDecorAndCheckpoint`(지상: 장식 `plan(seed^stage)`과 중간 체크포인트) → 문 → 플레이어(`spawnX`: 동굴이면 `CAVE_PORTALS + OFFSETS`) → 토관(지상은 동굴로, 동굴은 지상 4곳으로) → `createCaveCheckpoint`(동굴) → 가로등, 적, 기믹, HUD.
6. **이동**: 문(5124-5127, `STAGE_INDEX±1`), 토관(5016/5028, 대상 인덱스), 클리어 후 다음(6594). 이 이동은 `fresh=false`라서 다시 생성하지 않는다. 한 판 안에서는 같은 배치가 유지된다.
7. **결과**: `MAP x/5` 배너(7472), `물음표 n/25`(6577, 8025), 학급 결과 `QUIZ_25`(8945 부근).

### 3.2 고정 스테이지가 생길 때까지 남아 있어야 하는 것

- `STAGES`(템플릿 4개 + `CAVE_STAGE`)와 이를 만드는 코드: `surface-templates.js`, `buildExpeditionCaveSolids`, 후처리 4개, `caveConnectivityAudit`(부팅 검사).
- `CAVE_PORTALS`, `CAVE_LAMPS`, `CAVE_SECRET_WALLS`, 등장 오프셋(값 `[64,64,64,64]`), `cave-checkpoints.js`, `createCaveCheckpoint`, 동굴 토관과 등장 분기.
- `capSurfaceQuestions`(템플릿의 ?를 5개로 맞춤), `mulberry32`(동굴 비계 장식), `stage-decor.js`(지상 장식, 체크포인트).
- `startStage`, `applyStage`, 5스테이지 허브 이동, `TOTAL_QUESTIONS`.
- 시험과 리뷰 도구의 기준 문자열(`let PENDING_SEED=null;`)과 시험 probe가 쓰는 전역 이름. 바꾸면 도구도 같은 변경에서 고쳐야 한다.

### 3.3 랜덤 생성을 빼도 판이 돌아가는 경로가 이미 있다

`USE_FIXED_MAPS=true` 분기(2672): `[...STAGES.slice(0,4).map(깊은 복사 + capSurfaceQuestions), CAVE_STAGE]`. `hojaChooseCaveStage`도 이 값이면 고정 동굴을 쓴다(2087). 시험 probe `caveFixedStart()`(`current-test-probe.mjs:152`)가 이 경로를 쓴다. 따라서 B2는 "생성기를 빼고 고정 경로를 정식으로 만들기"로 시작할 수 있다. 다만 **정식 판이 매 판 다른 맵에서 항상 같은 맵으로 바뀌는 것은 게임 규칙 변경**이므로 감독 결정이 필요하다(§6 D1).

참고: 지상 장식 `plan`은 `RUN.seed`를 쓴다. 시드를 상수로 두면 장식 배치도 고정된다. 시드를 계속 뽑으면 맵은 같고 장식만 판마다 달라진다.

---

## 4. Maker 동굴 조명 결함

### 4.1 코드 경로 (정적 확인)

1. 게임 페이지를 열면 Maker Play Test로 열었더라도 `boot()`가 먼저 정식 판을 시작한다: `startStage(0,true,…)` (`arcade.html:8638`). 이때 `HOJA_MAKER_MODE=false`.
2. 비 Maker 분기 → `hojaChooseCaveStage(RUN.seed, …)` (2673) → 랜덤 후보가 성공하면 `CAVE_LAMPS`와 `CAVE_SECRET_WALLS`를 랜덤 동굴의 `map.lanterns`와 `map.secretFacades`로 덮어쓴다(2095-2096, 원본은 2078-2079). 실패하면 고정 동굴 값(등불 7개, 가짜 벽 1개)이 된다.
3. Maker가 `HOJA_V061_LOAD`를 보낸다 → `hojaMakerDrainQueue` → `hojaMakerImport` (2301 → 2253) → `HOJA_MAKER_MODE=true`, `RUN_STAGES=maker` → `startStage(startIndex,true)` (2268).
4. `startStage`의 Maker 분기(2671)는 `hojaChooseCaveStage`와 `hojaRestoreFixedCave`를 부르지 않는다. **전역 두 개는 2단계 값 그대로 남는다.**
5. Maker 맵의 엔진 테마가 `cave`면 `createTerrain` (3780) → `createCaveTerrain` (3426). 이 함수에서 Maker 모드로 갈라지는 곳은 배경 크기(3435)와 아래쪽 시각 연장(3447)뿐이다. 나머지는 그대로 실행된다:
   - 3497-3500: 128² 동굴 기준 생물군 색 사각형 4개(고정 좌표)
   - 3501-3506: 수정 장식 19개(고정 좌표)
   - **3507-3514: `CAVE_SECRET_WALLS` → 가짜 벽 tileSprite(depth 8, 충돌 없음)**
   - **3515-3526: `CAVE_LAMPS` → `this.caveLanterns`(빛 이미지, depth 16, ADD) + 등불 사각형**
   - 3527-3534: `mulberry32(0xCAFE2345)` 비계 150개(124×118 타일 범위, `SOLIDS`와 겹치면 건너뜀)
6. 매 프레임 `updateCaveLanternLight` (8196): 동굴이면 `active=1`. `this.caveLanterns`와의 거리로 영웅 밝기, 적 색을 계산하고(8204-8233), `this.caveFalseWalls` 근처에서 벽을 투명하게 한다(8235-8239).
7. 정상 데이터: `createMakerCheckpoints`(3716)는 Maker 체크포인트마다 빛을 `caveLanterns`에 더한다. 이 빛만 Maker 데이터에서 온다.

결과: Maker 동굴에 맵과 상관없는 등불과 가짜 벽이 그려지고, 조명 계산에도 들어간다. 등불 좌표는 부팅 때마다 바뀐다(같은 부팅 안에서는 같음). 128² 기준 좌표라 작은 Maker 맵에서는 대부분 맵 밖에 놓인다. 가짜 벽은 충돌이 없지만 depth 8 그림이라 Maker 지형이나 오브젝트를 가릴 수 있다. D-2C 보고서(`STABILIZATION_D2C.md` §1.3)에서 "가짜 벽은 확인 안 함"으로 남겼던 항목은 **코드상 같은 경로로 그려진다**. 브라우저로 화면을 확인하지는 않았다.

부수 경로: Maker에서 "기존 스테이지로" 버튼(`hojaMakerReturnBase`, 2274)을 누르면 새 비 Maker 판이 시작된다. 그러면 전역이 다시 뽑히고, 다음 Maker 불러오기에서는 그 값이 쓰인다.

### 4.2 B3가 바꿔야 할 곳 (제안이며 구현하지 않음)

| 위치 | 변경 |
|---|---|
| `hojaMakerToStage` (2174) | Maker 맵의 등불과 가짜 벽 데이터를 스테이지 필드(예: `lamps`, `falseWalls`, 단위는 기존 전역과 같은 타일)로 변환 |
| `hojaMakerValidateProject` (2125) | 새 데이터 검증(맵 안, 개수 상한, 숫자) |
| `createCaveTerrain` (3426) | 등불, 가짜 벽의 원본을 `HOJA_MAKER_MODE ? STAGE.* : 내장 전역`으로 고름. 내장 동굴 전용 장식(3497-3506 생물군과 수정, 3527-3534 비계)을 Maker 모드에서 어떻게 할지 결정에 따라 분기 |
| 내장 전역의 원본 | 랜덤 동굴이 남아 있는 동안 비 Maker 판은 지금처럼 전역을 쓴다. 랜덤 동굴이 제거되면(B2) 전역은 상수가 되고, `hojaRestoreFixedCave`는 필요 없어진다 |
| `js/registry/hoja-compat.js` `FEATURES` | 새 필드나 객체를 기능으로 등록(`since`, `essential`). 옛 엔진이 이 맵을 거절할지 결정(K3 규칙) |
| Maker 편집기 | 등불과 가짜 벽을 놓는 UI. 이 저장소에는 `tools/maker_compat/maker.html`(호환 사본)만 있다. 실제 편집기 위치와 소유는 확인 필요 |
| 시험 | Maker 동굴 맵(등불 0개, n개, 가짜 벽 포함)을 두 번 부팅해 `caveLanterns` 좌표가 맵 데이터와 같고 부팅 시드와 무관한지 확인. 비 Maker 동굴은 변화 없음 |

B3가 B2보다 먼저 가도 된다. 위 변경은 `createCaveTerrain`과 Maker 변환기 안에 들어가고, 생성기 제거와 겹치는 곳은 `hojaChooseCaveStage` 주변뿐이다. 다만 둘 다 `arcade.html`의 같은 부분을 고치므로 **같은 시기에 진행하지 말고 차례로 합쳐야 한다**.

### 4.3 형식에 관한 열린 질문 (감독 결정 필요)

1. 등불은 새 객체 타입(예: `type:'light'`)인가, 기존 `asset` 객체(레지스트리 `lights/wall_lamp`, `factory:scene/lamp` 등)에 "빛을 냄" 속성을 붙이는 것인가?
2. 등불에 반지름, 색, 세기를 둘 것인가? 지금 엔진은 반지름 175px, 기울기 135px, 빛 이미지 292px, 색 하나로 고정되어 있다(8213, 3521).
3. 동굴 밖(밤 지상, 공장 정전 등)에서도 Maker 등불을 쓸 것인가? 지금 지상은 가로등(`surfaceStreetLamps`)을 따로 쓴다.
4. 가짜 벽은 이미 인식만 하는 지형 플래그 `t.secret`(`hojaMakerCustomTerrain`, 2172. 지금은 동작 없음)으로 할 것인가, 별도 객체로 할 것인가? 가까이 가면 투명해지는 동작(8235-8239)과 충돌 없음(`collision:'pass'`)을 묶을 것인가?
5. 등불이 없는 Maker 동굴 맵의 기본값: 완전히 어둡게(Maker 체크포인트 빛만), 엔진 기본 등불 자동 배치, 둘 중 무엇인가?
6. 이미 저장된 Maker 동굴 맵: 지금은 우연한 등불이 보인다. B3 뒤에는 데이터가 없으니 등불이 사라진다. 이 변화를 허용할 것인가?
7. 생물군 색 사각형, 수정, 비계 같은 내장 동굴 장식을 Maker 동굴에서 끌 것인가, Maker 데이터로 옮길 것인가?
8. `schemaVersion`과 `requiredFeatures`: 등불과 가짜 벽은 필수(essential, 옛 엔진 거절) 기능인가, 장식(무시 가능) 기능인가?

---

## 5. 위험, B2 제거 순서 제안, B2 집중 시험

### 5.1 얽힘 위험

| # | 위험 | 근거 |
|---|---|---|
| R1 | 생성기 모듈을 지우면 부팅이 멈춘다 | `requiredModules` (1394, 1396-1397, 1409) |
| R2 | `surface-generator.js`를 통째로 지우면 고정 경로와 동굴 장식이 깨진다 | `capSurfaceQuestions`(2672), `mulberry32`(3527) |
| R3 | `RUN.seed`를 없애면 지상 장식 배치가 바뀌고, 교사 리뷰와 시험 빌드가 깨진다 | 3701. `build_web.mjs:104`, `teacher_review/arcade.mjs:4-10`, `current-test-probe.mjs:37` (문자열 기준점) |
| R4 | `createCaveTerrain`이 내장 동굴과 Maker 동굴에 함께 쓰인다 | §4. 내장 장식을 떼어 낼 때 Maker 동굴 화면도 바뀐다 |
| R5 | 5스테이지 허브 가정이 여러 곳에 흩어져 있다 | `TOTAL_QUESTIONS=5*STAGES.length`(2367), `MAP x/5`(7472), 지상 토관 대상 4(4904), 동굴 토관 0-3, `QUIZ_25`, `stageCount` probe(1486) |
| R6 | 고정 동굴의 부팅 검사가 실패하면 부팅이 throw된다 | 1974 |
| R7 | `secrets`(보이지 않는 ? 블록)와 `CAVE_SECRET_WALLS`(가짜 벽)의 이름이 헷갈린다 | §2 |
| R8 | 시드 314159에 맞춘 브라우저 시험 18개의 기대값이 랜덤 배치에 묶여 있을 수 있다 | §1.5 |
| R9 | `CAVE_EXPERIMENT_SPAWN_OFFSETS`는 이름이 실험용인데 고정 동굴 등장 위치에도 쓰인다 | 3739, 5178. 이름만 보고 지우면 안 된다 |
| R10 | 다른 트랙과 같은 파일을 고친다 | C 트랙(`arcade.html` 이미지와 렌더링, `themes.js`), B3(`createCaveTerrain`) |
| R11 | `legacy/decoded`와 `phase4e/reference`에 옛 사본이 있다 | 검색 결과에 섞인다. 제품이 아니므로 건드리지 않는다 |

### 5.2 B2 제거 순서 제안 (단계마다 따로 커밋하고 집중 시험)

0. **선행 결정**: 고정 스테이지가 준비될 때까지 정식 판이 무엇을 공급할지(§6 D1).
1. **시험과 도구 정리**: `caveRandomBtn` 시험 동작과 `cave-cover` 시험의 해당 부분을 없앤다. 생성기 단위 시험(`phase2c/world`, `phase4b/placement`의 생성 부분, `phase4b_cave/geometry`)은 고정 데이터 기준으로 바꾼다. 문자열 기준점(`let PENDING_SEED=null;`)을 남길지 정한다.
2. **랜덤 동굴 제거**: `hojaMakeRandomCave`, `hojaFastCaveTopology`, `hojaChooseCaveStage`(호출 포함), `CAVE_EXPERIMENT_ENABLED/RESULT`, `CAVE_FIXED_*`, `hojaRestoreFixedCave`를 지운다. 맵 코드 문구를 고친다. `requiredModules`와 스크립트 태그에서 HojaCave43/44를 빼고 `cave-layout.js`, `cave-variation.js`를 지운다. `check_module_order.mjs`를 고친다. `CAVE_EXPERIMENT_SPAWN_OFFSETS`는 상수 `[64,64,64,64]`로 남긴다(이름 변경은 선택).
3. **지상 생성기 제거**: `capSurfaceQuestions`와 `mulberry32`를 남길 곳으로 옮긴다(예: 템플릿 쪽이나 작은 공유 유틸. 위치는 B2 판단). `generateRunStages`와 조립, 검증 함수, `STAGE_SEGMENTS`, `surface-generator.js`를 지운다. `requiredModules`와 스크립트 태그를 고친다. `startStage`는 고정 경로만 남긴다. `RUN.seed` 처리는 §6 D3 결정을 따른다.
4. **(나중, Maker 고정 스테이지가 생기고 별도 승인 뒤)** 내장 콘텐츠 퇴역: `surface-templates.js`, `CAVE_STAGE`와 후처리 함수들, `caveConnectivityAudit`, `cave-checkpoints.js`, `CAVE_PORTALS`와 동굴 분기, `stage-decor.plan`과 `checkpoint`, 5스테이지 허브 가정. B2 범위에 넣을지는 감독이 정한다.

B3(§4.2)는 1-3단계와 별개로 할 수 있지만 `arcade.html`을 함께 고치므로 차례로 합친다.

### 5.3 B2가 돌릴 집중 시험 (전체 회귀와 장시간 실행은 하지 않음)

- 정적: `node tools/check_module_order.mjs`, `node tools/check_web.mjs`, 제거한 심볼 `git grep`(제품 코드에서 0건), `node verification/phaseD2/track-b1/xref.mjs`로 남은 참조 확인.
- 단위(node): `phase4a/ground.test.mjs`, `phase4b/placement.test.mjs`(남긴 부분), `phase4b/checkpoint-line.test.mjs`, `phaseD2/theme-decor.test.mjs`, `phase4e/compatibility.test.mjs`, 교체한 고정 데이터 체크섬 시험.
- 브라우저(짧게): 부팅에서 콘솔 오류와 `missingModules`가 없음. 새 판을 두 번 시작해 스테이지 도형이 같음(결정성). 지상 → 지상 토관 → 동굴 → 동굴 토관 → 지상 이동. 동굴 체크포인트 2개가 생성됨. ? 합계 25, 맵당 5. 문 ±1 이동과 클리어 뒤 다음 스테이지.
- Maker: Play Test 불러오기(지상 맵 1개, 동굴 맵 1개, 여러 맵 연결), 저장/불러오기와 기존 맵 호환(`phase4e/compatibility`, `maker-current-map`, `maker-features`), "기존 스테이지로" 복귀.
- 도구: `tools/build_web.mjs` 시험 빌드와 `tools/teacher_review/arcade.mjs` 빌드가 기준 문자열을 찾는지.
- 공통: `node tools/restricted/privacy.mjs`, `node tools/restricted/scan_history.mjs origin/develop..HEAD`.

---

## 6. 감독 결정 필요 (이 문서는 결정하지 않음)

| # | 결정할 것 | 선택지(예시) | 관련 |
|---|---|---|---|
| D1 | Maker 고정 스테이지가 준비되기 전, 정식 판의 맵 공급 | (a) 지금처럼 랜덤 유지하고 B2를 미룸 (b) 손 제작 고정 5개(`USE_FIXED_MAPS` 경로)로 바꾸고 생성기 제거 (c) 고정 스테이지가 생길 때 한 번에 교체 | §3.3, B2 시작 조건 |
| D2 | 내장 콘텐츠(지상 템플릿 4개, 고정 동굴)를 B2에서 지울 것인가, Maker 고정 스테이지 도입 때 지울 것인가 | — | §5.2 4단계 |
| D3 | `RUN.seed`의 앞날 | 없앰 / 장식 배치용으로만 유지 / 상수 | R3, 지상 장식, 교사 리뷰 재현 |
| D4 | 정식 판 구조: 지상 4개 + 동굴 허브(토관 연결)를 유지할지, 직선형 스테이지 순서로 바꿀지 | — | R5, `TOTAL_QUESTIONS=25`, `QUIZ_25` |
| D5 | 과일(`flowers`)과 보이지 않는 ? 블록(`secrets`)을 Maker 형식에 넣을지 | — | §2. 과일 보너스와 맵당 ? 5개 규칙 |
| D6 | 지상 자동 장식(`stage-decor.plan`)을 Maker 고정 스테이지에도 쓸지, 장식은 모두 Maker 데이터로 할지 | — | §1.2 |
| D7 | B3 형식 질문 8개 | — | §4.3 |
| D8 | B2와 B3의 순서(같은 `arcade.html` 구역) | B3 먼저 / B2 먼저 | §4.2, R10 |
| D9 | 랜덤 생성기 시험(체크섬, 다중 시드)을 지울지, 기록으로 보관할지(예: `legacy/`) | — | §1.5 |

---

## 부록: 이 트랙에서 만든 것

- `verification/phaseD2/track-b1/xref.mjs`: 읽기 전용 교차 참조. 심볼의 정의, 참조 줄과 `Math.random` 위치를 둘러싼 함수와 함께 출력한다. `--json` 옵션이 있다. 파일을 쓰지 않는다.
