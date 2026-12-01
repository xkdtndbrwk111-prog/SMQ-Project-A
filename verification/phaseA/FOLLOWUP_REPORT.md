# Phase A 감독 검토 후속 작업 보고 (2026-12-01)

Phase B 미착수. develop 병합·운영 배포 없음.

## 1. GitHub 등록

- 푸시 전 전체 커밋 이력 검사 `node tools/restricted/scan_history.mjs 8ec69bc..HEAD`: 범위 안에서 새로 생기거나 바뀐 **모든 blob**(작업 트리가 아니라 각 커밋)을 대상으로 제한 팩 파일 해시(ZIP 2 + 내부 파일 471), 압축 파일, 로컬 전용·빌드 출력 경로, 인증정보 형식(GitHub 토큰, 개인키, AWS·Slack·Google 키)을 검사. **문제 0건**. 새 이미지 4개(CC0 초원 가이드·미리보기, 초원 게임 화면 2장)는 육안으로도 확인.
- V0.61 참고 원본 `verification/phase4e/reference/HOJA_Client_V0.61.html`에서 처음 'Google API 키 형식'으로 검출된 문자열은 **오탐**으로 확인: 파일에 내장된 base64 OGG 오디오 데이터(`data:audio/ogg;base64,…`) 안 약 1.3MB 지점에서 우연히 같은 형태가 된 바이트열이며, 파일 전체에 Firebase 설정·SDK·`firebase`/`googleapis` 문자열이 없다. 실제 키가 아니므로 보안 위험 없음. 키 형식 문자열 원문은 어떤 보고서에도 적지 않았다. 검사 도구는 base64 내장 미디어를 인증정보 검사에서 제외하도록 보완하고, 해당 커밋(42122df)과 이번 범위를 다시 검사해 문제 0건.
- 푸시: `origin/hoja2/phase-a-registry` (첫 푸시 a1450bc, 이후 후속 커밋 추가 푸시). develop·main 변경 없음.

## 2. 그래픽 제작 지원 ZIP

`work/deliverables/HOJA_Ground_Atlas_Kit_20261201.zip` (빌드: `node tools/autotile/build_kit.mjs ../deliverables`, 저장소 밖에 생성·커밋 안 함)

| 요청 | 파일 |
|---|---|
| AUTOTILE_SPEC.md | `docs/AUTOTILE_SPEC.md` |
| 필수 21셀 좌표·용도 | `docs/autotile/ATLAS_TABLES.md` §1, `atlas-spec.json` |
| 사분면 연결 규격 | `AUTOTILE_SPEC.md` §2 |
| 256조합 대응표 | `ATLAS_TABLES.md` §2(64행 축약) + `atlas-spec.json` `neighbourhoods`(256행) |
| 좌표 표시 PNG 템플릿 | `atlas-template-coords-4x.png`(+ SVG) |
| 투명 배경 PNG 템플릿 | `atlas-transparent-272x112.png`, 가이드 레이어 `atlas-guide-272x112.png` |
| CC0 아틀라스 예제 | `examples/cc0-grafxkid/` 4장 + LICENSE(GrafxKid CC0 1.0) |
| 검증 도구·실행 파일 | `tools/autotile/atlas.mjs`, `pipe-mask.mjs`, `tools/assets/png.mjs`, `web/current/js/world/ground-autotile.js`, `web/current/js/registry/hoja-registry.js` (Node.js만 필요) |
| 신규 그래픽 교체 방법 | `README.md`, `AUTOTILE_SPEC.md` §4 |
| (추가) 배관 규격·템플릿 | `docs/PIPE_OVERLAY_SPEC.md`, `pipe-template-coords-10x.png`, `pipe-transparent-64x64.png`, `pipe-guide-64x64.png` |

검증: ZIP 빌드 시 키트 안에서 도구 자체 시험 PASS, 키트 전체 파일 제한 에셋 해시 검사 PASS. 새 폴더에 압축 해제 후 `node tools/autotile/atlas.mjs check examples/cc0-grafxkid/winter.png p.png` → ok, 빈 투명 템플릿은 빈 사분면으로 정확히 실패(지면 50, 배관 16). 제한 에셋 미포함.

## 3. 공장 배관 연결 — 설계 (`docs/PIPE_OVERLAY_SPEC.md`)

요청 구조 8항목 모두 **지원 가능**. 21셀 아틀라스·`pieces()`·충돌을 바꾸지 않고, 배관을 별도 장식 레이어(4방향 마스크 16가지: 직선·곡선·T·십자·끝·단독)로 처리. 일반 철판과 배관 철판은 같은 지형(같은 외곽 연결), 배관은 그 위에 겹치는 레이어. 레이어 `world`(지형 위, depth 1) / `backdrop`(지형 뒤, depth −40), 둘 다 충돌 없음. 데이터는 6101에 `deco_pipe` 오브젝트를 추가하는 방식이며, **현 Maker는 저장 시 그대로 보존하고 현 게임은 오류 없이 무시함을 실브라우저로 확인**. 참조 구현·템플릿·검증 도구(`check-pipe`) 제공. 엔진·Maker 연결은 승인 후.

## 4. 기존 결함

### maker-water-exit — **실제 동작 오류**(시험 타이밍 문제 아님), 수정
- 진단(`verification/phaseA/diag-water-left-wall.mjs`, 매 프레임 기록): 수영 중 **왼쪽** 벽에 밀면 x가 181~184까지 들어갔다가 188~191로 튕겨 나오기를 3~6회(약 0.5~1초) 반복 후 186에 정착. 오른쪽 벽은 안정. 시험은 접촉 300ms 뒤를 재므로 진동 구간에 걸리면 실패.
- 원인: 수영 벽 보정(`arcade.html`)이 게임 오브젝트 x(`setX`)와 물리 바디 위치를 **둘 다** 옮겨, Arcade postUpdate가 바디 이동량을 한 번 더 더함 → 보정량만큼 바깥으로 과보정. 측정값과 정확히 일치(183.81→186 보정 +2.19 → 188.19).
- 수정: 물리 바디만 옮김(한 줄). 시각 반폭 26px·차단 판정·속도 0 등 승인된 수영 규칙은 그대로.
- 결과: 진단 6회 모두 186에 정착·반동 없음, **시험 10회 연속 PASS**(시험 무변경), 수영·물·토관·이동 발판 시험 PASS, 회귀 시험 `swim-wall-stability.test.mjs` 추가.

### reference-editor — **시험 동기화 문제**, 수정(판정 무변경)
- 계측 결과 두 원인: (A) 가져온 맵의 장면이 뜨기 전 이전 스테이지의 토관 정보를 읽는 경쟁 상태, (B) Maker 토관 도착 시 승인된 등장 연출 900ms + 재진입 대기 500ms(5d77a2f) 동안 S를 눌러 입력이 무시됨.
- 이분 탐색이 가리킨 6dc7858은 Maker UI만 바꾼 커밋이며 게임 코드가 동일 — 타이밍 의존 실패 때문에 생긴 잘못된 경계로 판단.
- 수정: (A) 가져온 맵의 토관(x=464)이 장면에 나타날 때까지 대기, (B) 게임이 토관 진입을 받는 상태(`pipeEntryReady` 읽기 전용 프로브)가 된 뒤 S 입력. 단언문은 그대로. **5회 연속 PASS**.

## 5. 에셋 저장소 정리 (HOJA-GAME-ASSETS)

브랜치 `fix/registry-paths-20261201`(main 미병합), 커밋 2개:
1. `6a80969` animation_registry `additional_settings` 구형 경로 12개 → `group_paths.json`의 `registry/groups/<group>/animation.json`(12개 모두 실존 확인).
2. `0edc43a` 매니페스트 해시 갱신: `licenses/local_only.json`(05e0292의 공장 팩 정보 추가 — 0bee117 대비 변경 내용 확인) 978→1666 B, `animation_registry.json` 175227→175094 B.
- 저장소 자체 검증기 `registry/verify_graphics.py`: 수정 전 FAIL(local_only.json) → **PASS 785/785**. 이쪽 감사 도구도 785/785, 문제 0.
- 그래픽 원본·승인 상태·상태 문구 변경 없음. 워크플로는 해당 경로에 반응하지 않음(확인).

## 6. 최종 회귀

최종 코드(수영 벽 수정·시험 동기화 포함)로 세 빌드를 다시 만든 뒤 실행:

| 범위 | 결과 |
|---|---|
| Phase 4E 실브라우저 시험 32개 | **32 PASS** (reference-editor, maker-water-exit 포함) |
| Phase A 시험 3개 파일(통합 5, 레지스트리·가드 7, 수영 벽 안정성 1) | **PASS** |
| maker-import-repro (A→A→B) | PASS |
| Phase 1 기준판 해시 11개 / check_web(정식) | PASS / ALL PASS |
| 제한 에셋 혼입 검사: 정식·개발·로컬 빌드 + 저장소 | PASS ×4 |
| 레지스트리 검증기 | 오류 0 |
| 전체 이력 검사(8ec69bc..HEAD, 14커밋) | 문제 0 |

추가 확인:
- 신규 읽기 전용 프로브(`pipeEntryReady`, `groundPieces`, `registryInfo`)와 `HOJA_TEST_PROBE` 전체가 정식 빌드 `dist-current`의 어떤 파일에도 없음(0개 파일), `BUILD.json testProbe:false`.
- 에셋 저장소 수정 브랜치와 main의 차이: 2개 파일만(경로 12줄, 매니페스트 2항목), 저장소 검증기 785/785 PASS.
- NOT RUN: 사람 육안 검수, 교사 직접 시험, 실기기.

