# HOJA 2.0 공통 레지스트리 규격 (Phase A)

정본 파일: `web/current/js/registry/hoja-registry.js` → `window.HOJA_REGISTRY` (deep-frozen).
게임(`arcade.html`)과 Maker(`tools/maker_compat/maker.html`)가 **같은 파일**을 `<script>`로 읽는다. 빌드는 이 파일을 `dist-current*/js/registry/`에 내용 주소(`?v=`)로 복사한다.

## 1. 무엇의 정본인가 / 아닌가

| 정보 | 정본 위치 | 레지스트리의 역할 |
|---|---|---|
| Maker 배치 가능 적 종류·썸네일·편집 속성 | 레지스트리 `enemies` | 단일 기준 |
| 적 AI·물리 몸체 | `js/enemies/<type>.js` | ID로 참조, `validate()`가 대응 확인 |
| 기믹 값 범위·대체 기본값 | `js/gimmicks/model.js` `normalize` | 복제 금지. 프리셋은 `normalize` 통과 필수 |
| 기믹 배치 프리셋(라벨·크기·이미지·초기값) | 레지스트리 `gimmicks` | Maker 팔레트의 단일 기준 |
| 맵 테마(라벨·엔진 기반·스킨·배포 정책) | 레지스트리 `themes` | 게임·Maker 공통 |
| 제한 팩 라이선스·배포 상태·텍스처 소스 | 레지스트리 `packs` | 단일 기준 |
| 그래픽만 등록된 요소(보스·신규 적·아이템…) | 레지스트리 `pending` | 상태·목표 Phase 표시, 팔레트 비노출 |

## 2. 상태 어휘

`implemented`(게임 실행 + Maker 배치, 브라우저 시험 통과) · `graphics_only`(승인 그래픽만) · `planned`(설계만) · `local_dev`(제한 팩 로컬 설치 시에만). `pending`은 `implemented`가 될 수 없고(검증기 차단), 구현이 끝나면 해당 분류(`enemies`/`gimmicks`…)로 옮긴다.

## 3. 에셋 ID와 텍스처 경로 분리

- 저장 JSON·스킨·팔레트는 **논리 에셋 ID**만 쓴다: `industrial:props/toolbox`, `industrial:terrain/rust_tl`.
- 파일 경로는 `packs.<id>.textureSources[textureSource].path(localId)` 한 곳에서만 결정된다.
- 그래픽을 HOJA 자체 제작본으로 바꾸려면 새 소스(예: `hoja_remake`, `distribution:'release'`)를 추가하고 `textureSource`만 바꾼다. 엔진·Maker 코드와 기존 프로젝트 JSON은 바뀌지 않는다.
- 크기(`size`), 충돌(`collision`), 기준점(`anchor`)은 그래픽 파일이 아니라 레지스트리 항목에 있다. 지면 연결은 모든 테마가 같은 오토타일을 쓰고 스킨은 272×112 시트만 공급한다(`docs/AUTOTILE_SPEC.md`).

## 4. 6101 호환

- 와이어 형식은 그대로 `HOJA_MAKER_PROJECT` / `schemaVersion 6101`. 추가 필드: 맵 `industrialTerrainSet`(선택), `asset` 객체의 `assetPath`에 논리 ID. 미지 필드는 기존과 같이 보존.
- `theme` 없음 → `grassland`, `enemyType` 없음 → `JUMPY`(V0.61 기본값 유지).
- **변경점:** 등록되지 않은 `theme`/`enemyType` 문자열은 기존처럼 조용히 초원/JUMPY로 바뀌지 않고 명확한 오류가 된다. V0.61 원본 편집기는 등록된 5개 테마·9개 적만 저장하므로 정상 프로젝트에는 영향이 없다(참고 원본 `verification/phase4e/reference/` 확인).

## 5. 제한 팩 (industrial)

- `window.HOJA_RESTRICTED_LOCAL`은 `HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1` 빌드의 `restricted/industrial-local.js`만 정의한다. 다른 빌드에는 존재할 수 없다(빌드 가드).
- 미설치 환경: 테마 옵션은 `(에셋 미설치)`로 비활성, "공장" 탭은 사용 불가 안내, 해당 프로젝트를 열면 경고 배너 + 데이터 무변경 보존, 게임은 명확한 오류로 실행 거부.

## 6. 검증

- `node tools/registry/check_registry.mjs` — 구조, model.js 프리셋, 적 모듈 대응, 게임 내장 텍스처 = 정본 바이트(21건), Maker/게임 하드코딩 중복 탐지, 공장 ID → 감사된 16×16 PNG.
- 게임 부팅 시 `validate()` 실패면 기존 모듈 누락 화면으로 중단. Maker도 시작 시 검증.

## 7. 새 요소 추가 절차 (Phase B~G)

1. 동작 구현(`js/enemies/x.js`, `model.js` 등) → 2. 레지스트리 항목 추가/`pending`에서 이동(`status:'implemented'`, 편집 속성 `makerProps`) → 3. `check_registry` → 4. 브라우저 시험(배치→저장→불러오기→Play Test) 통과 후 커밋.
