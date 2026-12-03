# HOJA 2.0 Phase D — D-0 기준 소스·정본 전수 감사 (2026-12-04)

브랜치 `hoja2/phase-d` (develop `c5a01fc5229f2129ca19c92408ae43c274feb22d`에서 분기, 코드 변경 없음).
에셋 정본 HOJA-GAME-ASSETS main `de8b65a343388056f697c0003c64e4d6500196e5` (로컬 0edc43a → fast-forward, 작업 트리 깨끗).
상태 표기: **PASS / FAIL / NOT RUN**. 확인 방법 표기: [코드] 소스 직접 확인, [정본] Notion/매니페스트 원문, [추정] 해석상 추정·미검증.
읽은 정본: Notion 현행 정본 ROOT·01~06, VFX 대장, Phase A·B, 보스·변신 기획서(전문). GitHub 보고서 Phase A/B/C, C1_AUDIT, PIPE_OVERLAY_SPEC.

> 이 문서는 **감사·설계**다. D-1 이후 구현은 하나도 하지 않았다. 아래 "구현" 표기는 모두 *현재 develop의 상태*를 뜻한다.

---

## 0. 요약 — 감독 판단 필요 사항 (먼저 읽을 것)

| # | 항목 | 왜 결정이 필요한가 | 제안 |
|---|---|---|---|
| **K1** | **C01~C07·공장 그래픽의 배포 분류** | `common_manifest.json` scope: "not integration or distribution approval", license_policy: "public distribution classification pending". SMQ-Project-A는 **공개 저장소**. 현 누출 가드(`tools/restricted/guard.mjs`)는 공장 팩 해시만 검사 → C01~C07을 공개 저장소·정식 빌드에 넣을 근거가 없음 | 분류 확정 전까지 C01~C07도 공장과 같은 **`.local-restricted/` → `dist-current-restricted/` 경로로만** 통합하고, 가드에 common 224 해시 추가. 정식 빌드(`dist-current`)는 기존 그래픽 유지. 분류가 "공개 가능"으로 나오면 같은 논리 ID로 공개 동기화로 전환(코드 변경 없음) |
| **K2** | 내부 렌더링 해상도 하향 vs V0.6.6 규칙 | `computeRenderScale()`은 V0.6.6에서 "CSS:백버퍼 1:1, 축소 버퍼 금지(64×64 픽셀 정사각 유지)"로 고정(arcade.html:1474). 기존 `RENDER_SCALE_CAP`·`QUALITY_MODES`는 **어디에서도 읽히지 않는 죽은 코드**. 지시서 5-3 "낮음·최소: 내부 해상도 감소"와 충돌 | **정수 배율로만** 축소(RS≥2일 때 RS/2, 브라우저 `image-rendering: pixelated` 확대) → 픽셀은 정사각 유지. 소수 배율 축소는 금지 유지. 승인 시 '낮음/최소'에만 적용 |
| **K3** | 새 기믹 데이터의 구버전 호환 | 새 `gimmick.kind`는 구버전 게임에서 `normalize()`가 예외 → **프로젝트 전체 로드 실패**(model.js:9). 새 object `type`은 조용히 무시, 기존 kind의 새 필드는 버려짐 | 신규 기믹(용암·급류·뗏목·횃불·공장 기계)은 **새 object `type`**으로 추가(구버전은 무시, Maker는 보존 — PIPE_OVERLAY_SPEC §2와 동일 규칙). 기존 kind 확장(톱날 프레임, 가시 방향)은 **필드 추가**(구버전은 기존 동작). `schemaVersion` 6101 유지 |
| K4 | 용암 피해·충돌 규칙 | 04: "용암 피해·충돌·면역·물리 규칙 확정 및 실게임 검증" 미완. 엔진에 용암 없음 | 그래픽·Maker 배치만 먼저, 피해는 **불투명 물과 같은 '빠지면 사망'을 기본 후보**로 두되 결정 전까지 시험 빌드 한정 |
| K5 | 뗏목 재시작·재진입 복원, 적 탑승 발동 | 04 C01 "미확정" 명시 | 제안 기본값: 체크포인트 부활·맵 재진입 시 **복원**(초기 위치), 적 탑승은 **발동 안 함**(사용자 승인 범위 = 호자 최초 탑승) |
| K6 | 테마 환경 기믹(종유석·지하 물방울·고드름·해초·멸치떼·모래·열대/수중 모래) | 정본(01~06·VFX·보스)에 규칙 없음, 에셋 저장소에 그래픽 없음(코코넛만 `graphics/objects/coconut`). 04: "기존 6개 테마 전수 검토 진행 중(포레스트부터)", VFX 대장이 언급하는 "포레스트·가을숲 패럴랙스 v0.3·지하 배경 v0.4·종유석·수정 장식 v0.5"는 **승인 기록 없음** | 지시서 원칙대로 **유사 이미지 임의 제작 금지** → D-3에서 해당 항목은 **정본 대기(BLOCKED)**. 공통 런타임 계약(주기 낙하물·장식 파티클)만 준비 |
| K7 | 공장 전력 상태 데이터 모델 | 에셋에 normal/emergency/blackout enum 없음(발광 레이어·비상등·powerPanel on/off만). 05·PA: "정확한 시간·주기·보스별 연출 미확정" | 맵 필드 `factoryPower: {initial:'normal'|'emergency'|'blackout'}` + 제어판 이벤트로 전환. 시간·주기는 시험값으로 Maker 속성화 |
| K8 | 가로등 → 횃불 대체 범위 | 02·Phase B의 가로등 자동 배치(`createStreetLamps`, 최대 7개)와 C07-1 "기존 가로등 대신 횃불·산호등"이 충돌 | 신규 Maker 배치형 횃불을 추가하고, **기존 자동 가로등은 기존 맵에서 그대로 유지**(맵 필드 없을 때). 자동 가로등을 횃불로 교체할지는 감독 결정 |
| K9 | 톱날 이중 구현 | 레거시 waypoint `saw` 오브젝트와 `g_saw` 기믹이 공존, 둘 다 8프레임 | 두 경로 모두 같은 32프레임 공용 렌더러로 교체(데이터·충돌은 각자 유지). 통합(하나로 합치기)은 기존 맵 호환 위험이 있어 **하지 않음** |
| K10 | 기존 SFX 36종·BGM 3곡 권리 | 출처 기록 없음(SFX), BGM "rights review pending"(audio/README). 이미 공개 저장소에 존재 | 삭제·교체하지 않고 목록화만. 권리 판정은 감독 측 |
| — | 이미 결정된 사항(재질문 안 함) | J5·Robo Retro 비로봇형, Geralt 사망 분류 미확정(임의 결정 금지), P43_ground 2초 시험값, 공장 배율 호자 1×/나머지 2×, 뗏목 일회 낙하, 자판기 사망 후 재고 복구, 폐기 관문 미사용 | 정본 그대로 적용 |

**D-1 착수 가능 여부**: K1·K2·K3는 D-1 설계(로더·품질·데이터 확장)의 전제다. 감독 판단 전에도 **제안 기본값으로 D-1을 진행할 수 있다**(K1 제안 = 가장 보수적, K3 제안 = 기존 규칙 재사용). K2는 승인 전까지 해상도 단계만 비활성으로 구현한다. 그 외 중대한 차단 요인은 없다.

---

## 1. 저장소 상태 확인

| 항목 | 결과 |
|---|---|
| SMQ-Project-A 원격 develop | `c5a01fc` = 지시서 기준과 일치. 로컬 develop 동일, 미커밋 작업 없음 |
| `hoja2/phase-d` 원격 | 없음 → 로컬에서 develop 기준 신규 생성 |
| HOJA-GAME-ASSETS | 원격 main `de8b65a` = 지시서 기준. 로컬 `0edc43a`(작업 트리 깨끗) → fast-forward |
| 다른 로컬 사본 | `~/Documents/GitHub/SMQ-Project-A`는 `work/post-merge-40-6bb-20261124`(main 계열, 89커밋 뒤) — HOJA 2.0과 무관, 손대지 않음 |
| 에셋 해시 | `verify_graphics.py` **PASS 891**, common 224/224, factory 301/301(sha256·bytes·git blob), VFX 90/90, BGM 3/3 — 실패 0, 누락 0 |

---

## 2. 기존 회귀 시험 (기준 develop c5a01fc)

명령(Phase C 기준과 동일): `node tools/build_current.mjs && HOJA_TEST_PROBE=1 node tools/build_current.mjs`, `node --test --test-concurrency=2 verification/phase4e/*.test.mjs verification/phaseA/*.test.mjs verification/phaseB/*.test.mjs verification/phaseC/*.test.mjs`

| 회차 | 조건 | 결과 |
|---|---|---|
| 빌드 | 정식 `dist-current`(시험 훅 없음, 게임 버전 43df869092) / 시험 `dist-current-test`(a64b40833d) | PASS |
| 1차 전체 회귀 | 동시 2개, **다른 부하와 겹침**(load avg 8~12 / 10코어, 43분) | **80/88** — FAIL 8, 모두 phase4e |
| FAIL 8건 단독 재실행 | 동시 1개, 부하 해소 후 | **8/8 PASS**(moving-platform-rider, path-handles, reactive-platforms, reference-editor, saw-death-ghost, spawn-marker(2), spring-sinking-platform, terrain-boundary-play) |

판단: 8건은 모두 실시간 고정 대기(`waitForFunction` 10~30초, 실시간 키 유지)가 부하로 시간 초과한 것으로, 단독 실행에서 전부 통과 → **기능 회귀 아님**. 다만 이것은 Phase C의 "동시 4개 부하 시험 미해결 2건"과 **같은 계열의 시험 취약성이 phase4e 전반에 남아 있다**는 증거다. 88/88 기준은 "동시 2개·무부하"에서만 재현된다(Phase C 기록과 일치). 미해결 2건은 그대로 **미해결(PASS 아님)** 로 추적한다.
- 조치 제안(D-1 범위 밖, 별도 과제): phase4e 대기를 C-9 방식(게임 시계 `gameNow` 기준·이벤트 기준)으로 바꾸기. **임계값·단언 완화 없이**.
- 회귀 중 덮어쓴 증적 스크린샷·`lab-results.json`은 원본으로 복구(커밋 제외).

---

## 3. 기준 성능 (변경 전, c5a01fc)

측정기: Phase A `verification/phaseA/perf.mjs`(일반 Maker 맵), Phase C `verification/phaseC/perf-mass.mjs`(몬스터 160마리) — **변경 없이 그대로** 사용, 대상 `dist-current-test`. Headless Chrome + SwiftShader(소프트웨어 GL), 1440×900, 무부하 상태에서 연속 실행. 원자료 `verification/phaseD/perf-d0-baseline.jsonl`.
**이 수치는 변경 전후 비교용 기준값이며 학생 기기 FPS가 아니다.**

| 항목 | r1 | r2 | r3 | 평균 | Phase C C-10 기록(참고) |
|---|---:|---:|---:|---:|---:|
| Maker 로딩 | 6,094 ms | 6,134 | 6,189 | **6,139 ms** | 6,103 |
| 첫 Play Test 준비 | 1,856 ms | 1,810 | 1,791 | **1,819 ms** | 1,889 |
| 반복 Play 평균(min~max) | 245 (18~477) | 261 (24~487) | 244 (18~490) | **250 ms** | 230 |
| 평균 FPS | 38.4 | 38.6 | 37.9 | **38.3** | 36.3 |
| 프레임 p95 | 33.4 ms | 33.4 | 33.4 | **33.4 ms** | 33 |
| 게임 힙 1회 → 10회(강제 GC) | 11.35→12.46 | 11.67→12.79 | 11.43→12.42 | **+1.07 MB** | +1.09 |
| 요청 수 / 전송량 | 56 / 582 KB | 63 / 593 KB | 56 / 582 KB | 56~63 / 582~593 KB | 56 / 582 KB |
| 몬스터 160마리 맵 FPS / p95 / 힙 | 41.9 / 83.3 / 65.4 MB | 41.9 / 83.3 / 65.2 MB | — | **41.9 / 83.3 ms** | 38.8 |
| 160마리 맵 활성/정지, 페이지 오류 | 0 / 160, 0 | 0 / 160, 0 | — | — | — |

- Phase C 기록과 같은 범위 → 기준 develop은 Phase C 종료 상태와 동일(성능 회귀 없음).
- 요청 수 r2의 63(+7)은 한 회차만의 차이(전송 +10.6KB), 원인 미조사 — D-1 측정기 확장 시 요청 목록을 함께 기록하도록 한다.
- 160마리 맵의 p95 83ms는 몬스터가 모두 화면 밖(정지)인 상태 — 렌더·전체 순회 비용의 기준값.

**NOT RUN (D-1에서 측정 도구 확장 후 수행)**: 프레임 p99·장시간 저하 지속 시간(현 측정기에 없음), 동시 파티클·투사체 수, 텍스처 수·GPU 메모리, WebGL 오류 수집, 오디오 동시 재생 수, 30분 연속 실행, CPU 4×/6× 스로틀, 실 GPU(하드웨어) 크롬, 물·용암 중심 맵·공장 밀집 맵(해당 기능 미구현), 학교 실기기·4GB 크롬북.

---

## 4. Phase D 구현 대상 전수 목록 + 계승·수정·신규 구분표

분류: **계승**(기존 동작 유지, 그림·레지스트리 연결만) / **수정**(기존 구현 변경) / **신규** / **BLOCKED**(정본 없음·미확정).
"엔진·Maker" 열: 현재 develop 기준.

### D-1 공통 기반
| 대상 | 현재 | 분류 | 근거 |
|---|---|---|---|
| 공용 레지스트리(논리 ID·테마·적·기믹 프리셋) | `hoja-registry.js` 369줄, 게임·Maker 공용, `validate()` 부팅 검사 | 계승+확장 | [코드] arcade.html:1360, maker.html:44 |
| 에셋 메타데이터(경로·프레임·ms·앵커·배율·반전·레이어·발광·품질 등급·필수 여부·라이선스·해시) | 없음. 그래픽 약 70개가 base64 `<img>`로 HTML 내장, **테마 무관 전부 등록**(`registerEmbeddedTextures` :3138–3206) | 신규 | 지시서 D-1 |
| 테마별 로딩 | Phaser loader는 호자 아틀라스·사망 시트·스프링·현재 테마 장식만 | 수정 | [코드] preload :2865–2881 |
| 텍스처 아틀라스 | 호자 레이어 1장(Phase B)뿐 | 확장 | — |
| 테마 엔진 키 | `validate`가 engine을 grassland/autumn/tropics/winter/cave 5종으로 고정 | 수정(수중 추가) | [코드] hoja-registry.js:328 |
| 적응형 품질(Adaptive Quality) | `QUALITY_MODES`·FPS<38×6회 자동 '성능' 전환이 있으나 **`RENDER_SCALE_CAP` 미사용 → 효과 없음**, `#qualityBtn` 없음, 저장 없음 | 신규(죽은 코드 대체) | [코드] :1446–1455, :1474–1478, :6519–6526 |
| 성능 측정 도구 | 시험 빌드 `current-test-fps.mjs`(F9), `current-test-profiler.mjs`, `phaseA/perf.mjs`, `phaseC/perf-mass.mjs` | 계승+확장(p99·장시간 저하·품질 전환 수·GPU/CPU 분리) | — |
| 오브젝트 풀 | **없음**. 모든 VFX가 `add.rectangle/circle/image` → tween → destroy | 신규 | [코드] emitDust :7494 등 |
| 공통 애니메이션 시계 | 물 190ms 타이머 토글 등 개별 타이머 | 신규 | [코드] :4227 |
| 사운드 레지스트리 | `audio.js` 이벤트 메서드 직접 호출 | 신규(기존 래핑) | §8 |

### D-2 공통 지형·기믹 (C01~C07)
| 코드 | 대상 | 현재 엔진·Maker | 분류 | 주요 작업 |
|---|---|---|---|---|
| C01 | 수영 물 | Maker `water/swim`, 2프레임 190ms 토글, 거품 사각형 | 수정 | 8프레임 125ms 수면·내부·접점, P08 기포(수면 도달 시 P12), P15 반짝임, W09 물결, P09/P10 입수 물보라 |
| C01 | 불투명 급류(폭포) | 불투명 물 = 색 채움, 흐름 없음 | 신규(그래픽)·계승(판정) | rapid_surface 256px 파형, 수면 접촉 즉사 금지·화면 아래 추락 판정 **유지** |
| C01 | 완전 잠수 화면 | 없음 | 신규 | 잠수 시 화면 처리(설계 §6-4, 마스크 대신 오버레이) |
| C01 | 낙하형 뗏목 | `rafts.js` 침몰+자동 복귀, **내장 열대 전용, Maker 변환 `rafts:[]` 고정** | 수정(동작 교체) | 일회 낙하(16→64px/s 0.8s, 수면 아래 32px부터 추가 가속, 최대 224), 폭포 앞 레이어, 화면 밖 제거. 기존 내장 열대 스테이지는? → **§12 Q3** |
| C02 | 용암 | 없음 | 신규 + **K4** | 8프레임 순환, 256×128 내부, 기포, 자체 발광 |
| C03 | 이동·상승·하강 발판 | `moving-platforms.js`, PA1 8px 바·애니 | 수정(그림) | 13px 몸체 6테마 타일, 1px 경로선, 화살표·구동 파티클 없음. **충돌 높이(현 8px) 유지** — 그림만 교체(04 "충돌 차이 임의 변경 금지") |
| C03 | 무너지는 발판 | `crumbles.js`, 520/460/3200/260ms **정본과 동일** | 계승(그림) | 3단계 균열·파편 6테마 |
| C04 | 파괴 블록 | 2타 파괴·비복구·상태 보존 **정본과 동일** | 계승(그림) | 테마 질감, 돌 파편 6개 |
| C05 | 토관 | 4방향·4~128칸·마지막 행 반복 **정본과 동일** | 계승(그림) | 테마 색 head/body |
| C05 | 스프링 | 28×28 8프레임 20fps 400ms, 560px/s **정본과 동일** | 계승(그림) | 테마별 금속 코일 |
| C06 | 톱날 | 레거시 `saw`(8f 12fps) + `g_saw`(8f ≈11fps) | 수정 + **K9** | 32프레임 40fps 1.25rps, 회전·왕복 속도 분리, 반매립 crop 38×19 |
| C06 | 고정 가시 | `asset` 오브젝트 + `collision:'hazard'`, 16×8 위쪽 고정, **방향 필드 없음** | 수정 | `direction` up/down/left/right(기본 up), 방향별 히트박스 up[0,8,16,8]·right[0,0,8,16]·down[0,0,16,8]·left[8,0,8,16] — 에셋은 "candidate" 표기, 04는 4방향 확정 → 04 우선 |
| C06 | 낙하형 바위 | `g_spike_head`(감지→500ms→낙하→대기→복귀→2s) | 계승(그림 v0.5) | 54×52 6테마 바위 |
| C06 | 진자 | `pendulum` 기본값 정본과 동일 | 계승(그림) | 28×28 바위 + 8×8 고리 |
| C07 | 횃불·산호등 | 배치형 없음(가로등 자동 배치, 동굴 랜턴 고정 좌표) | 신규 + **K8** | 긴 16×64·짧은 16×32, 6f 10fps(수중 5fps), 발광 분리, light_y −110/−46 |
| C07 | 자판기 체크포인트 | `street:vending-machine` 32×32 + 표시등 | 수정 | 32×48(표시 64×96), full/empty/saved, 충전 6f 600ms, 재고 계약(§12) — 필살기 시스템은 미구현이므로 **계약만** |
| C07 | 종착점 집 | `hojaGoalHouse` 112×96 | 계승(그림) | 6테마 변형 |

### D-3 기존 6테마
| 테마 | 엔진 키 | 현재 | 분류 |
|---|---|---|---|
| 포레스트 | `grassland` | 구현, 패럴랙스 5층 | 계승 (정본 검토 진행 중 — 신규 승인 그래픽 없음) |
| 가을숲 | `autumn` | 구현, 낙엽 26개 | 계승 + P50 반딧불(야간) |
| 열대 | `tropics` | 구현, 모래 발소리만 | 계승, 코코넛 낙하는 **에셋 있음·규칙 미정**(주기·범위·재생성·Maker 속성 미정) → BLOCKED(규칙) |
| 겨울 | `winter` | 구현, 얼음 미끄럼 **내장 스테이지 전용**(Maker 지형에 ice 필드 없음) | 수정(Maker 노출) 검토 — 정본 규칙 없음 |
| 지하 | `cave` | 구현, FOV 어둠(DOM 캔버스, **128×128 타일 고정**) | 계승 + P56. 종유석·물방울 **BLOCKED**(K6) |
| 수중 | 없음 | 수영 물 오브젝트만 | **신규 엔진 테마** — C01~C07은 underwater 행을 제공하지만 배경·지형 시트·해초·멸치떼 정본 없음 → 부분 BLOCKED |

### D-4 공장 (v0.39) — 모두 신규(엔진·Maker 미연동, factory_manifest `engine_maker_integration:false`)
지형 4종(기존 `pieces()` 사용, 공장 2배), 장식 배관(`PIPE_OVERLAY_SPEC`), 녹·덕트, 컨베이어(32f), 환풍기(24f), 피스톤(0.8/0.12/0.7/1.8/6s 시험값), 톱니(96f), 증기(P25/P53), 전기 방전(60f), 철문·셔터, 승강기, 수평 크레인(80×16), 전력 제어판, 용광로·냉각(51단계, 1224프레임 시트), 밸브·압력계, 정상·비상 조명, 배경 4종(3층 패럴랙스 .15/.35/.62), 발광 몬스터 7종 레이어(124 PNG), 투척 3종(중량·경량·회전). 전력 상태 **K7**. 현재 공장은 `industrial` 테마 = grassland 엔진 + 스킨(지형 재질 4종·장식 25종)까지만 구현(Phase A).

### D-5 VFX (39항목)
| 구분 | 내용 |
|---|---|
| 엔진의 기존 효과 | 이동 먼지(사각형 2~3px), 버스트, 낙엽, 얼음 조각, 펑, 파편, 반짝임, 충격파, 날씨, 수영 거품, 적 사망(Phase C 승인 PNG), 호자 사망 — **모두 절차 생성**, P-시리즈 0건 |
| 폐기 11경로 참조 | **엔진·Maker·도구 어디에도 참조 없음**[코드 grep] → 제거 작업 불필요. 재도입 방지 가드만 추가 |
| 승인 37+W09+P43_ground | 전부 **신규 연결**. 트리거가 존재하는 것: P08~P15·W09(물), P17(펀치·킥 — **호자 근접 공격 없음**, 시험 경로만), P19(호자 피격 — **호자 체력 없음, 접촉 = 사망**), P26/P27(획득), P29/P30(체크포인트), P20(Robot·Circuit 사망), P50·P56(환경), P25/P52/P53/P54(공장). 트리거가 없는 것(보스·변신 미구현): P23, P24, P34~P39, P40, P41, P42~P48, P43_ground → **공통 재생 계약 + VFX Lab 시험만**, 실제 트리거는 후속 |
| 이동 먼지 v0.3 | 정본은 8×8 6프레임 시트(5테마) + 달리기 ×0.75 + 수명 0.35부터 smoothstep. 현재 엔진은 사각형 → **수정(그림 교체)**. movement 11종 **출처·라이선스 필드 없음**(§11) |

### D-6 사운드 — §8

---

## 5. 정본 에셋 ↔ 실제 소스 참조 대응표

| 정본(에셋 저장소) | 해시 검증 | 현재 엔진 참조 | 대응 엔진 위치 | 통합 경로 제안 |
|---|---|---|---|---|
| `graphics/characters/hoja/*` + 눈 레이어 21 PNG | PASS(별도 매니페스트) | `assets/hoja/hoja-layers.png`(빌드 아틀라스) | eye-layer.js | 계승 |
| `graphics/tilesets|backgrounds|objects` GrafxKid 4계절 | PASS | HTML 내장 base64 + `assets/ground/*.png` | registerEmbeddedTextures | 계승(테마별 로딩만 개선) |
| Phase C 몬스터 27 PNG | 잠금 27/27 | `assets/monsters/*` | enemies/system.js | 계승 |
| `restricted/industrial/hoja_factory_v039` 301 | PASS | 없음(Phase A 공장 재질 4종·장식 25종은 `.local-restricted` 별도) | — | `.local-restricted/industrial/v039/` → 시험 제한 빌드 |
| `restricted/common/approved_20261203` C01~C07 199 | PASS | 없음 | — | **K1**: `.local-restricted/common/` → 제한 빌드 |
| `graphics/effects/hoja_vfx_20261203` 90 | PASS | 없음 | — | CC0 → 공개 동기화 가능(§11), MIT 고지 동반. movement 11은 라이선스 확인 전 제한 |
| `audio/bgm` 3 OGG | git blob 일치 | `web/current/assets/audio/*.ogg` (부모 index/play.html) | 동일 파일 | 계승 |
| `audio/sfx`, `audio/voice` | README만 | 엔진 내장 36 SFX(정본 미등록) | audio.js | 정본 등록은 감독 측 |
| 폐기 11경로 | 아카이브 존재 확인 | **참조 0** | — | 빌드 가드에 금지 경로 추가 |

테마 ID 불일치: 에셋은 `tropics`(대부분)·`tropical`(C07 house, movement dust)·`grassland` 행(C03 platform)·`forest`(나머지)를 섞어 씀. 엔진 키는 `grassland/autumn/tropics/winter/cave`. → 레지스트리에 **에셋 테마명 → 엔진 키 정규화 표**를 두고 파일명은 바꾸지 않는다.

---

## 6. 통합 순서와 의존성 (D-1 ~ D-5)

```
D-1 공통 기반 ──┬─> D-2 공통 기믹(C01→C06→C03/C04/C05→C07→C02)
 (로더·메타·품질·  ├─> D-5 VFX(물 계열은 C01과 함께, 나머지는 재생 계약+Lab)
  풀·시계·사운드)  ├─> D-4 공장(지형·배관 → 기계 → 전력 상태·암전 → 발광 몬스터 → 투척)
                 └─> D-3 6테마(정본 있는 것만, 수중 엔진 테마는 C01 이후)
```
- **C01을 D-2의 첫 항목**으로: 물 렌더·뗏목·물 VFX(P08~P15·W09)·완전 잠수가 수중 테마(D-3)와 용암(C02, 같은 수면 형상)의 전제.
- C06(톱날 32f·가시 방향)은 데이터 확장 규칙(K3)의 첫 적용 사례로 이른 단계에 둔다.
- C07 자판기는 체크포인트 계약을 바꾸므로 D-2 후반, 공장 기계보다 먼저.
- C02 용암은 K4 결정 후 판정 연결(그래픽·Maker는 먼저).
- 공장 암전(D-4)은 D-1 레이어/발광 메타데이터와 B-8 제약(마스크 불가)에 의존.
- 각 항목은 지시서 §8의 10단계(데이터→에셋→팔레트→속성→저장→Play Test→게임→렌더 비교→호환→회귀·성능)를 한 단위로 끝낸다.

---

## 7. 적응형 품질 조절 및 최적화 설계

### 7-1. 현 구조에서 확인된 사실 [코드]
- Phaser `AUTO`, `pixelArt`, `roundPixels`, Arcade **`fixedStep:true, fps:60`**(:8528) → 물리는 고정 스텝. 기믹 모델은 경과 ms 기반 결정론(model.js 주석). 렌더 FPS와 게임 시간 분리의 기반은 이미 있음. 단 30Hz에서 한 프레임에 2스텝 처리되는지와 tween·타이머 기반 연출(뗏목 `dt=1/60` 상수 등, rafts.js:44)은 **시험으로 확인 필요**.
- 해상도: 캔버스 = 논리 뷰 × `RS = cssW/VIEW_W`, DPR 미반영(고DPI에서 과도 해상도는 이미 없음).
- 화면 밖: 정적 배경·지형 155ms 주기 컬링, 적 dormant/wake(Phase C), 기믹은 **그리기만 생략·상태 계산은 매 프레임 전체**, 이동 발판·뗏목·스프링·무너지는 발판 컬링 없음.
- 매 프레임 할당: 기믹 `model.state()` 새 객체·스프레드, 톱날 스윕 최대 256샘플, 모든 VFX 생성/파괴, 동굴 마스크 rgba 문자열.
- 전수 조회: `g_spike_head`·하강 발판이 고체 그룹 5~6개 전체, `isOnIce`·수영 벽 보정이 `SOLIDS` 전체.
- 지형: 타일맵이 아니라 고체별 사전 렌더 캔버스(최대 1024px 분할) → 이미 "정적 지형 묶음 렌더링" 상태.
- 시간대 전환: 밴드 변경 시 `children.list` 전체 순회·팔레트 텍스처 생성 → 전환 프레임 순간 부하.

### 7-2. 모듈 구성 (D-1에서 구현)
| 모듈 | 역할 |
|---|---|
| `js/perf/frame-monitor.js` | 유일한 FPS 감시자. Phaser `game.loop.delta`를 링버퍼(Float32Array, 할당 없음)에 기록. 1초 버킷 FPS·p95·p99·장시간 저하 카운터. **제외 구간**: `document.hidden`, 문제 팝업, 로딩, 일시정지, 장면 전환 후 1.5초, 품질 전환 직후 2초 |
| `js/perf/quality.js` | 상태기계 high/medium/low/minimal + auto/manual. 개별 기능은 `HOJA_QUALITY.level`·`HOJA_QUALITY.factor('ambientParticles')`만 읽고 직접 FPS를 보지 않음(지시서 D-1) |
| `js/perf/pool.js` | 키별 스프라이트·이미지 풀(사전 할당 상한, 초과 시 가장 오래된 장식 재사용, 필수 효과는 상한 예외) |
| `js/perf/anim-clock.js` | 물·용암·배경 반복 애니메이션의 공통 시계(프레임 인덱스를 한 번 계산해 공유) |
| 레지스트리 `quality` 필드 | 에셋·효과마다 `tier: essential | gameplay | decor-high | decor-low` |

### 7-3. 전환 정책 (지시서 5-4 초기 시험값 그대로)
- 주사율 판별: 부팅 후 첫 2초 rAF 간격 중앙값 → 30/60/90/120/144Hz. 60Hz 이상 = 60FPS 프로파일, 그 외 30FPS 프로파일. 고주사율 기기는 60 목표로 판정(120Hz에서 70FPS를 '저하'로 보지 않음).
- 60 프로파일: <50FPS 5초 → −1단계, <40FPS 3초 → −1단계(빠른 경로), <25FPS 2초 → 최소 검토(한 번에 −2단계 이내), ≥58FPS 30초 → +1단계.
- 30 프로파일: <27 5초 → −1, <22 3초 → −1, ≥29.5 30초 → +1(초기 시험값, 측정 후 조정).
- 반복 방지: 하향 후 10초 동안 추가 하향 금지(심각 경로 제외), 상향 후 실패하면 그 단계 상향 금지 시간을 2배(최대 8분), 1분에 전환 3회 초과 시 자동 고정 + 기록.
- 최소에서도 60 불가 → 30FPS 프로파일로 전환(렌더 목표만, 물리는 그대로 60Hz 고정 스텝).
- 저장: `localStorage['hoja.quality.v1'] = {mode, stableLevel, profileHz, ts}` — 개인정보 없음, 서버 없음. 다음 실행은 저장된 안정 단계에서 시작.
- 전환 비용: 품질 단계는 **생성 수·밀도·갱신 주기·표시 여부만** 바꾼다. 텍스처 재생성·재로딩 금지(K2 해상도 변경만 캔버스 크기 변경 → 승인 시 '낮음' 진입 때 1회).

### 7-4. 품질 단계 매핑 (지시서 5-3 표 → 구현 대상)
| 요소 | 현재 엔진 | high | medium | low | minimal |
|---|---|---|---|---|---|
| P50 반딧불·P56 먼지 | 없음(신규) | 100% | 60% | 30% | 0 |
| 낙엽·눈 | 26·46개 고정 | 100% | 70% | 40% | 15% |
| 배경 장식 애니 | 개별 타이머 | 전체 | 유지 | 갱신 1/2 | 정지 |
| 배경 광륜(공장 bg_lamp_glow) | 없음 | 전체 | 깜빡임 생략 | 생략 | 생략 |
| 패럴랙스 | 테마 3~6층 | 전체 | 유지 | 원경 정지 | 최소 2층 |
| 물보라·기포(장식) | 12개·8개 | 100% | 70% | 40% | 20% |
| 이동 먼지 | 2~3개/회 | 100% | 70% | 50% | 25% |
| 내부 해상도 | RS | RS | RS | **K2** | **K2** |
| 필수(공격·피격·위험·예고·투사체·잔류 불꽃·HUD·풍선·체크포인트·암전 눈·지정 발광) | — | 유지 | 유지 | 유지 | 유지 |
| 물리·충돌·AI·피해·점수 | — | 동일 | 동일 | 동일 | 동일 |

### 7-5. 최적화 우선순위 (측정 후 적용, 측정 없이 구조 도입 안 함)
1. 테마별 로딩: 내장 base64 중 현재 테마가 아닌 시트의 텍스처 등록 지연(원본 PNG 불변).
2. VFX·물보라·투사체 풀링(GC 감소).
3. 기믹 상태 갱신 화면 밖 생략(상태 보존 규칙은 Phase C 활성화 규칙 재사용) — **판정 결과가 같아야** 하므로 시간 기반 모델은 경과 ms로 재개.
4. 고체 전수 조회 → 정적 공간 격자(고체는 정적이므로 1회 구축).
5. 기믹 `state()` 할당 제거(출력 객체 재사용).
6. 공통 애니메이션 시계.
7. 시간대 전환 일괄 순회 분산.
8. CPU/GPU 판별: 시험 빌드 패널에서 `update` JS 시간(프로파일러)과 프레임 시간 차이로 GPU 대기 추정 + `--disable-gpu`/SwiftShader/CPU 4×·6× throttle 비교.

---

## 8. 기존 사운드 감사 + 공통 사운드 레지스트리 설계

### 8-1. 기존 사운드 (전수) [코드]
| 종류 | 위치 | 내용 |
|---|---|---|
| 내장 SFX 36종 | arcade.html `<audio id="sfx_*" preload="none">` data URI (base64 약 224KB), MP3 35 + WAV 1(`sfx_sleep`) | step_grass1/2, step_wood1/2, step_sand1/2, step_snow1/2, sleep, collect, alert, glitch, blankey, bonk, clear, correct, hop, jump, jumpy, land, owldash, owlrise, playerhurt, quiz, roach, shell1/2, shellkick, stagestart, stomp1/2, stone1/2, strong, strongstart, wrong |
| 디코드·재생 | audio.js:147–235 | 부팅 시 36개 전부 `decodeAudioData` 1회 → BufferSource+Gain → master. 키별 최소 간격 35ms. WebAudio 불가 시 `<audio>` 복제 |
| 합성음 | audio.js:300–311 | `waterSplash` 1개(사인 3음) |
| 이벤트 API | audio.js:246–319 | jump, sleep, stomp(콤보 피치), shellHit, comboCue, raftWarning, crumbleWarning, bonk, skid, strongStart, strongImpact, stoneCrack, stoneBreak, land, quiz, correct, wrong, death, clear, hop, stageStart, enemyJump, owlWake, owlDash, roachAlert, ghostAlert, hermieWake, martianAlert, martianCharge, robotStun(호출처 확인 필요 — C-7에서 Robot 기절 폐기), robotReboot, circuitAlert, gimmickSaw/Pendulum/Fan/Flame/Blocks(기존 샘플 피치 재사용), waterSplash, spring, collect, crumble, step(재질×2) |
| 기믹 소리 | gimmicks/runtime.js:121–133 | 520px 이내·화면 안, 1.8초 간격 |
| 음소거 | audio.js:13 | `AUDIO_MUTED=true` 초기값, 부모 `postMessage(HOJA_PARENT_AUDIO_STATE_V053)`로 해제. 단독·Maker 시험창은 `#soundBtn` 전까지 무음[추정] |
| 자동재생 | audio.js:161–166 | 첫 keydown/pointerdown에서 resume |
| BGM | index.html·play.html:664–760 | OGG 3곡(약 1.7MB) 부모 소유, 판마다 무작위 1곡, 볼륨 .24. 게임 내 `startBgm()`은 즉시 return. 덕킹은 iframe의 음소거된 `#hojaBgm`만 조정 → **실제 부모 BGM에 효과 없음**[추정] |
| 설정 저장 | — | 없음 |

이미 "공용 음원 + 피치 변화" 원칙이 부분 적용돼 있음(기믹 5종이 기존 샘플 재사용). 삭제·교체 대상 없음.

### 8-2. 공통 사운드 레지스트리 (D-1에서 골격, 음원은 감독 측)
- `js/audio/sound-registry.js`(게임·Maker·Sound Lab 공용, 레지스트리와 같은 동결 객체).
- 항목: `id`(논리 ID, 예 `combat.hit.normal`), `src`(`legacy:sfx_stomp1` | 정본 경로 | `null`=미등록 → **무음 + 카운터**), `bus`(sfx/ambient/ui/bgm), `priority`(0 장식 ~ 3 위험·공격 예고), `maxVoices`, `cooldownMs`, `pitch:[min,max]`, `rate`, `volume`, `spatial:{maxDist}`, `loop`, `quality:'essential'|'decor'`, `status:'legacy'|'approved'|'temp'|'unregistered'`, `license`.
- 이벤트 → ID 매핑을 데이터로 분리(`events: {'enemy.death.robot': 'death.mechanical'}`) → 몬스터·기믹 코드는 `HOJA_SOUND.emit('enemy.death.robot', {x, weight})`만 호출. 음원 교체 = 레지스트리 한 줄.
- 기존 `SFX.*` 메서드는 **그대로 유지**하고 내부를 레지스트리 경유로 바꾼다(외부 호출부 무변경). 1차 매핑 표는 §8-1의 36 샘플 → 약 40개 논리 ID.
- 믹서: 전체 동시 재생 상한(초기 16), ID별 `maxVoices`, 같은 프레임 같은 ID 1회, 우선순위 낮은 장식부터 강탈, 화면 밖 장식 생략, 거리 볼륨, 환경 루프 1개 공유, 탭 비활성·일시정지 시 suspend, 스테이지 종료 시 모든 소스 stop.
- 임시 시험음은 `status:'temp'`로만, 정식 빌드에서 temp 항목이 있으면 빌드 실패.
- Sound Lab(`sound-lab.html`, 시험 빌드 전용): 36 샘플·합성음 개별/반복 재생, 피치·볼륨 조절, 이벤트 ID 목록, 동시 재생 수 표시.
- 후보 분류(지시서 7-3)는 데이터 구조만 준비, 미등록 = 무음.

---

## 9. 단계별 시험 및 승인 조건

공통(모든 D 단계 종료 시):
1. 기존 88개 회귀 동시 2개 무부하 **88/88 PASS** + 신규 시험 PASS. 임계값·단언 완화 금지.
2. 동시 4개 부하 시험 미해결 2건 상태 별도 기재(숨기지 않음).
3. 정식 빌드: 시험판·프로브·제한 해시 0건(`check_web`, guard), Phase 1 기준 해시 11개, 에셋 잠금 PASS.
4. Maker A→A→B 반복 Play Test PASS, 기존 맵 JSON 왕복 무손실(미지 필드 보존).
5. 성능: 동일 시험 맵·조건 교대 3회, 기준 대비 FPS·p95·p99·힙 증가·요청 수 표기. 회귀 시 원인 설명.

| 단계 | 추가 승인 조건 |
|---|---|
| D-1 | 레지스트리 메타 검증기 PASS(모든 논리 ID의 경로·해시·프레임·앵커 존재); 품질 상태기계 단위 시험(짧은 저하 유지, 하향·복원, 반복 방지, 비활성 제외); 실브라우저 CPU 스로틀로 단계 하향→해소 후 복원; 30Hz·60Hz 렌더에서 같은 입력의 이동 결과 일치(게임 시계 기준); 미등록 사운드 무음 |
| D-2 | 항목별: Maker 배치·속성·저장·불러오기·Play Test·실게임 렌더 비교 스크린샷, 좌우 반전·앵커·충돌체 오버레이 일치(발 기준선 0px), 기존 맵 호환(구 JSON 기본값), 물·용암 중심 맵 성능 |
| D-3 | 6테마 렌더 비교, 정본 없는 항목은 BLOCKED로 표기 |
| D-4 | 공장 밀집 맵 성능, 정상·비상·정전 전환에서 필수 발광·눈 반짝임·HUD 유지, 정전 중 판정 불변, 공장 2배 배율·충돌 실측 |
| D-5 | VFX Lab에서 39항목 개별·반복 재생, 프레임 수·ms·앵커 매니페스트 일치, 폐기 경로 참조 0, 품질 단계별 필수 효과 유지 |
| 최종 | 감독용 시험판(Maker·Hoja Lab·Monster Lab·VFX/Sound/Quality 패널), 30분 연속 실행 메모리 추이, 반복 Play Test·맵 전환 잔여 객체 |

NOT RUN으로 남을 항목: 학교 실기기, 4GB 크롬북 실측, 사람 육안 승인, 운영 배포.

---

## 10. 기존 VFX 교체·폐기 참조 목록

| 폐기 경로(에셋 저장소) | 대체 | 엔진 참조 | 조치 |
|---|---|---|---|
| graphics/effects/armand/rocket_impact.png | P23 | 0 | 가드 등록 |
| graphics/effects/armand/rocket_impact_r1_reference.png | P23 | 0 | 가드 등록 |
| graphics/effects/armand/jet_down.png | P39 | 0 | 가드 등록 |
| graphics/effects/penguin/freeze_break.png | P34 | 0 | 가드 등록 |
| graphics/effects/penguin/ice_shard_16dir.png | P35(16dir 아틀라스) | 0 | 가드 등록 |
| graphics/effects/robo_retro/laser_body.png | P45 | 0 | 가드 등록 |
| graphics/effects/robo_retro/laser_impact.png | P46 | 0 | 가드 등록 |
| graphics/characters/percy/Fireball_Projectile (16 x 16).png | P43 | 0 | 가드 등록 |
| graphics/characters/robot_j5/Fire_Breath (32 x 16).png | P42 | 0 | 가드 등록 |
| graphics/characters/robot_j5/Fire_Projectile (16 x 16).png | P43 | 0 | 가드 등록 |
| graphics/characters/robot_j5/Fire_Burning (32 x 32).png | P43_ground v0.4 | 0 | 가드 등록 |

유지(교체 아님): freeze_grow·freeze_idle, Armand 실드·파장 r3·섬광·로켓 비행 8방향, Robo Retro charge·muzzle·tip, C01 수면 원본 5개.
활성 금지: P16·P18·P28(미확정, 파일 없음), P31(보관), P29/P30/P36/P48 바닥 원형 원본, P34 수정 전본, P02~P05·P07, P21·P22·P32·P14.
엔진 레지스트리 `pending`이 디렉터리 접두사(`graphics/effects`)만 가리키는 항목(Armand shield 등)은 D-5에서 효과 ID로 구체화.

Percy/J5 화염(정본 그대로 적용 예정, 공격 판정은 미연동):
- Percy: P43 직선, 입 출구 = Shooting_Fireball 0-based 4번 프레임 원본 (27,19), 기준점 (16,32), 오프셋 (+11,−13) × 표시 배율, 좌우 반전 시 x 부호 반전, 초기 잔상 입 뒤 클리핑.
- J5: P42 화염 방사(.47), P43 포물선(.56, 탄도 방향 회전), P44 충돌(앞 5프레임 제외, .7), 지면 착탄 P43_ground(52×72, 6f×70ms, 앵커 26,63, 2초·마지막 250ms 페이드 시험값, 지면 아래 클리핑). **피해 범위는 기존·별도 판정, 시각 크기로 확대 금지**.
- 클리핑은 B-8 때문에 마스크가 아니라 crop(`setCrop`)으로 구현.

---

## 11. 라이선스·공개 범위

| 분류 | 대상 | 근거 | 공개 저장소·정식 빌드 |
|---|---|---|---|
| 공개 가능 | GrafxKid CC0 캐릭터·4계절 타일·배경(기존) | licenses/grafxkid CC0 1.0 | 가능(현행) |
| 공개 가능 | VFX P-시리즈 PVFX 파생 36 + W09(HOJA 원본) + P43_ground(GrafxKid 파생) | PVFX Foundry CC0, pixelfx MIT 고지 | 가능 — `THIRD_PARTY_NOTICES` 동반 |
| 제한(확정) | 제3자 ZIP 2개(`[FREE] Industrial Tileset`, `Pixel_Platformer_Factory_and_Industrial_Tileset_v1.0`) | 재배포·수정본 재배포 금지 | 불가 |
| 제한(정책) | C01~C07 199 PNG | "public distribution classification pending" | **K1** — 분류 전 불가 |
| 제한(정책) | 공장 v0.39 301 PNG | scene "check redistribution rights before final integration"; 제3자 팩 파생 여부 기록 없음 | 불가 |
| 미결 | 이동 먼지·낙엽·눈 11종(VFX01 v0.3) | 출처·라이선스 필드 없음 | 확인 전 제한 |
| 미결 | BGM 3곡, 내장 SFX 36종 | 권리 검토 미완(BGM), 출처 기록 없음(SFX). 이미 공개 저장소에 존재 | 현 상태 유지, 신규 확산 없음 |
| 확인 | "Atomic" 팩 | 에셋 저장소 전체에 문자열 없음 | 지시서·05의 "Factory/Atomic" 언급과 대응 자료 없음 → 감독 확인 |

보안: `.local-restricted/`·`dist-current-restricted/` gitignore 확인(17–18행). 누출 가드 확장 대상 = common 224 + factory v039 301 해시 + 폐기 11경로. 제한 에셋 스크린샷은 `verification/phaseD/screenshots-restricted/`(gitignore)로 분리 제안. 이번 D-0에서 커밋하는 파일은 이 보고서뿐.

---

## 12. 미확정 사항 (정본 확인 결과, 임의 확정하지 않음)

| # | 항목 | 출처 | Phase D 처리 |
|---|---|---|---|
| Q1 | 뗏목 재시작·재진입 복원, 적 탑승 발동 | 04 C01 | K5 제안값으로 구현, 시험값 표기 |
| Q2 | 용암 피해·충돌·면역 | 04 C02 | K4 |
| Q3 | 기존 내장 열대 스테이지의 침몰형 뗏목을 일회 낙하로 바꿀지 | 04는 "rafts.js 대체" 명시, 내장 스테이지 언급 없음 | **질문**: 내장 스테이지도 교체(정본 문구 그대로)로 진행 예정. 이의 있으면 알려 주기 |
| Q4 | 고정 가시 4방향 히트박스 | 04 확정, 에셋 "candidate" | 04 우선 적용 |
| Q5 | 진자 천장 고정부 | 04 | 기존 렌더 유지 |
| Q6 | 횃불 짧은형 안내 아이템 위치, 동굴/수중 배치 정책 | 04 C07-1 | Maker 배치형만, 자동 배치 없음 |
| Q7 | 자판기 부활 시 게이지 처리, 필살기 연동 | 04 C07-2 | 재고 계약만(`charge(lifeId)`, `restoreOnRespawn`), 게이지는 후속 |
| Q8 | 종착점 자동 입장·변신 해제 | 04 C07-3 | 기존 동작 유지 |
| Q9 | 공장 정전 시간·주기·보스 연출 | PA·04 | K7, 시험값 |
| Q10 | Geralt 로봇형 사망 분류 | VFX 대장 | P24 연결 안 함 |
| Q11 | P41 불투명도 0.4, P43_ground 2초, P36 피해·범위, P17/P19 우선순위 | VFX 대장 | 시험값 그대로, P36 판정 없음 |
| Q12 | 호자 sleep 앵커(공장 액터) | factory actors `sleep_anchor_review=true` | 기존 앵커 유지 |
| Q13 | 테마 환경 기믹 정본 부재 | K6 | BLOCKED |
| Q14 | 수중 테마 배경·지형 시트 | 에셋 없음 | 수중 엔진 키·C01~C07 underwater 행만 |
| Q15 | 겨울 얼음의 Maker 노출 | 정본 없음 | 기존 내장 전용 유지 |
| Q16 | 동굴 FOV 128×128 고정 vs Maker 최대 512×256 | [추정] | D-1 시험으로 확인 후 보고 |
| Q17 | Maker 텍스처 키 `v061MakerAsset_<index>` 재사용 | [추정] 다른 프로젝트 연속 불러오기 시 그림 혼동 가능 | D-1 시험으로 확인, 결함이면 수정 |
| Q18 | 정본 문서 충돌 | 05·06의 기준 커밋이 Phase B 시점(2f7fe7d/0edc43a)에 머묾, 06 내 Phase C 미병합/병합 행 공존, 넉백 표기(24×배율 vs 실측 11.25/37.5) — 최신(01·VFX 12-03) 우선 적용 | Notion 갱신은 감독 측 |

---

## 13. 다음 작업 (D-1 착수 범위)

1. 레지스트리 에셋 메타데이터 스키마 + 검증기, 에셋 테마명 정규화 표, 폐기 경로·제한 해시 가드 확장(K1 제안값).
2. 제한 빌드 동기화: C01~C07·공장 v039·VFX를 논리 ID로 `.local-restricted/`에 설치하는 스크립트(해시 검증).
3. `js/perf/*`(frame-monitor, quality, pool, anim-clock) + 시험 빌드 성능 패널, 품질 상태기계 단위 시험.
4. 사운드 레지스트리 골격 + 기존 36 샘플 매핑 + Sound Lab.
5. Q16·Q17 확인 시험.
6. 30Hz/60Hz 게임 시간 일치 시험(현 구조 검증용, 변경 전 기준값).
