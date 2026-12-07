# 트랙 A: 복구 환경 그래픽 레지스트리 등록 (2026-12-05)

감독 승인 범위(2026-12-05)에 따라 복구 그래픽을 에셋 레지스트리에 등록했다. **엔진·Maker 연동은 하지 않았다.** `web/current/arcade.html`, `web/current/js/world/themes.js` 등 엔진·테마 렌더링 파일은 고치지 않았다.

- 원본: `HOJA-GAME-ASSETS` main `ecee9f11af8805df847330f857c90d997257c436`, `restricted/themes/hoja_theme_recovery_20261205/` (`manifest.json`, `README.md`)
- 인수 대조: `RECOVERY_INTAKE.md` (57/57 일치, 이번에 다시 실행하지 않음)

## 1. 등록 결과

| 구분 | 매니페스트 상태 | 개수 | 처리 |
|---|---|---|---|
| T01 지형 v0.2 | `approved_current` | 6 | 등록 |
| T02 지하·수중 배경 v0.4 | `approved_current` | 8 | 등록 |
| T04 지하 장식 v0.5 | `approved_current` | 11 | 등록 |
| T04 수중 장식 v0.3 | `approved_current` | 14 | 등록 |
| 지상 4테마 배경 원본 | `retained_surface_original_reference` | 18 | **등록하지 않음.** 참조 목록만 기록(2절) |
| T02 세로 확장 v0.3, `caveBg.png` | `excluded` | 27 | 반입하지 않음(3절) |

- 새 팩 `recovery` (`tools/registry/asset-packs.mjs`의 `PACKS`)
  - 에셋 루트: `restricted/themes/hoja_theme_recovery_20261205/`
  - `manifestFiles('recovery')`는 `approved_current` 39개만 돌려준다.
  - 따라서 레지스트리 범위 검사, 제한 인벤토리, 로컬 설치, 제한 빌드 복사가 모두 이 39개만 다룬다.
- 라이선스 규칙 `recovery-20261205` (`tools/registry/asset-licenses.json`)
  - class `unknown`, distribution `restricted_local`.
  - 매니페스트 `license_status: source_license_review_required`를 그대로 따른다.
  - 공개 승인(`public_approved`) 항목은 없다.
- 레지스트리 항목 39개 (전체 504 → 543개, 파일 581 → 620개)
  - `recovery:t01/terrain/<forest|autumn|tropical|winter|cave|underwater>`
  - `recovery:t02/<cave|underwater>/<base|far|middle|near>`
  - `recovery:t04-cave/<이름>` (11), `recovery:t04-underwater/<이름>` (14)
  - 제공 경로: `recovery/<폴더>/<파일>`. 제한 로컬 빌드에서는 `restricted/recovery/…`로 제공된다.
- 테마 키 대응(기존 `THEME_ALIASES` 그대로): forest→grassland, autumn→autumn, tropical→tropics, winter→winter, cave→cave, underwater→underwater.
  - underwater는 레지스트리 테마 키일 뿐 엔진 테마가 아니다(엔진 테마 등록은 트랙 D).
- 분류 규칙(`build_asset_meta.mjs`의 `RECOVERY_RULES`). 레지스트리 분류일 뿐이며 엔진은 아직 이 항목을 쓰지 않는다.

  | 폴더 | kind / quality / layer / flip | 근거 |
  |---|---|---|
  | T01 | terrain / gameplay / terrain / none | 기존 factory 지형 타일 규칙과 같음 |
  | T02 | background / decor / background / none | 기존 factory 패럴랙스 배경 규칙과 같음 |
  | T04 지하(정지 장식) | object / decor / object / none | 매니페스트 `collision: false` |
  | T04 지하 `drip-frames`, `drip-splash` | particle / decor / fx / none | 매니페스트 `damage: false` |
  | T04 수중 | object / decor / object / none | 매니페스트 `collision: false` |
  | T04 수중 멸치떼 3종 | object / decor / ambient / none | 매니페스트 `layer: ambient-water` |

  - 배경을 `decor`(저품질에서 줄일 수 있음)로 둔 것은 기존 factory 규칙을 따른 것이다. 동굴 기본 배경(`base`)을 저품질에서 어떻게 다룰지는 정하지 않았다. 트랙 C/D 연동 때 감독 확인이 필요하다.

## 2. 지상 배경 원본 18개: 참조로만 기록

- 레지스트리 항목, 제한 인벤토리의 보호 대상 파일 목록, 로컬 설치, 제한 빌드 어디에도 넣지 않았다.
- 대신 두 곳에 참조 목록으로 기록했다:
  - 전체 레지스트리(도구 전용) `tools/registry/hoja-assets-full.js`의 `packs.recovery.surfaceReferences`
    - 항목마다 엔진 이미지 이름, 엔진 테마 키, 레이어 순서, 기존 원본 경로
  - 제한 인벤토리 `tools/registry/restricted-inventory.json`의 `packs.recovery.surfaceReferences`
    - 위 정보에 SHA-256과 복구 폴더 경로를 더한다
    - `files`가 아니므로 유출 검사(guard) 대상이 아니다. 이미 공개된 엔진 내장 이미지와 같은 바이트이기 때문이다.
- 실행용 레지스트리(`web/current/js/registry/hoja-assets.js`)에는 참조 목록이 없다. `packs.recovery`는 `publicBase`만 가진다.
- 생성기가 확인하는 것: 18개 각각의 SHA-256·바이트 수가 매니페스트와 같고, `existing_identical_path`가 있는 17개는 그 파일과 바이트가 같다.
- 시험이 확인하는 것: 18개 모두 `web/current/arcade.html`에 내장된 같은 이름의 이미지(`sgSky`, `thAutRow2` 등)와 바이트가 같다.
- `thAutRow2`는 매니페스트에 기존 경로가 없다(`existingOriginal: null`). 엔진 내장 이미지와는 바이트가 같다.

## 3. 제외 27개

- T02 세로 확장 v0.3 26개와 `caveBg.png`는 레지스트리, 인벤토리, 로컬 설치, 빌드 어디에도 없다.
- 생성기는 매니페스트의 개수(39/18/27)가 맞지 않거나, 제외 목록의 파일이 `approved_current`로 나오면 실패한다.
- 제외 파일은 에셋 폴더에도 없다(시험으로 확인).

## 4. 매니페스트에 없는 값 (비워 둠)

매니페스트에 없는 값은 만들지 않았다. 검토판의 시험값은 `canon`에 참고로만 남겼다. 실행용 레지스트리에는 `canon`이 없다.

| 항목 | 레지스트리 값 | 비고 |
|---|---|---|
| T01 타일 의미·오토타일 배치 | 없음 | 매니페스트에는 `tile [16,16]`, `quadrant [8,8]`만 있다. frame은 16×16 칸 170개 격자(시트 ÷ 타일)로만 기록했다 |
| T02 패럴랙스 계수 | 없음 | `preview_layer`(x, y, drift, rise)는 검토판 시험값이라서 `canon.preview_layer`에만 있다 |
| T02 수중 이동 | — | 감독 결정: 수중은 패럴랙스 이동 없음(notes에 기록) |
| 프레임 시간 | `ms: null` | `drip-frames`(`forming_ms_preview`), `drip-splash`(`frame_ms_preview` 65), 해초류 3종(`frame_ms_preview` 150)은 시험값이라 쓰지 않았다. 예외: 멸치떼 3종은 매니페스트가 `frame_ms: 180`을 시험값 표시 없이 적어서 그대로 썼다 |
| anchor | `null` | 수중 장식의 `"bottom-center"`, 종유석의 `tip`은 `canon`에만 있다. 숫자 앵커는 정하지 않았다 |
| scale.world | `null` | `display_scale_preview`(2)는 시험값 |
| loop | `null` | 매니페스트에 없음 |
| 배치 좌표 | 없음 | T04 지하 장식의 x, y는 검토판 배치라서 `canon.preview_rect`에만 있다 |

## 5. 바뀐 파일

- `tools/registry/asset-packs.mjs`: `recovery` 팩, `manifestFiles`의 `approved_current` 필터, `recoveryReferences()`
- `tools/registry/build_asset_meta.mjs`: `RECOVERY_RULES`, 복구 팩 항목 생성, 참조 18개 검증·기록, 개수 검사
- `tools/registry/asset-licenses.json`: 규칙 `recovery-20261205`
- `tools/restricted/guard.mjs`: 연결 코드 검사 패턴에 `restricted/recovery/` 추가
- `tools/restricted/assets-local.mjs`: 사용법 문구만 바꿈
- `web/current/js/registry/hoja-assets.js`(실행용 레지스트리): 생성 블록, 주석 1줄, `validate()`의 id 패턴에 `recovery` 추가
- 생성물: `tools/registry/hoja-assets-full.js`, `tools/registry/restricted-inventory.json`, `tools/registry/asset-meta-review.json`
- 시험: `verification/phaseD/asset-registry.test.mjs`(기대값 갱신), `verification/phaseD2/registry-split.test.mjs`(URL 비교 환경에 recovery 추가), 신규 `verification/phaseD2/recovery-registry.test.mjs`

### 실행용 레지스트리 크기

| 파일 | 이전 | 이후 | 차이 | gzip 이전 → 이후 |
|---|---|---|---|---|
| `web/current/js/registry/hoja-assets.js` (배포) | 111,281 B | 117,067 B | +5,786 B (+5.2%) | 17,044 → 17,907 B |
| `tools/registry/hoja-assets-full.js` (도구 전용) | 206,544 B | 229,159 B | +22,615 B | 43,995 → 47,976 B |
| `tools/registry/restricted-inventory.json` (도구 전용) | 160,809 B | 179,144 B | +18,335 B | 29,740 → 33,261 B |

- 실행용 레지스트리의 diff는 215줄 추가, 136줄 삭제다.
- 늘어난 내용은 39개 항목과 39개 파일 줄이다.
- 나머지 줄은 파일 번호가 바뀐 것이다. 파일 목록은 경로순으로 정렬되는데 `recovery/`가 `vfx/` 앞에 오므로, vfx 파일을 가리키는 항목의 번호가 밀렸다. 내용은 같다(`registry-split` 시험으로 확인).

### 다른 트랙과의 관계

- 생성 블록은 다른 트랙이 레지스트리를 다시 생성하면 충돌할 수 있다. 그럴 때는 병합 후 `node tools/registry/build_asset_meta.mjs <HOJA-GAME-ASSETS>`로 다시 생성하면 된다.
- 제한 빌드의 연결 코드(`restricted/industrial-local.js`)는 이제 `recovery` 팩도 알린다(`packs.recovery` 또는 `missingPacks`). 엔진은 이 팩을 아직 읽지 않는다.

## 6. 시험

로컬 준비(모두 git 제외 경로):
- 주 작업본의 `.local-restricted/{industrial,vfx,common,factory,audio}`를 이 작업 트리로 복사했다.
- `node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS> recovery`로 39개를 설치했다(해시 검증 포함).
- 세 빌드를 만들었다: `dist-current`, `dist-current-test`, `dist-current-restricted`.

| 시험 | 결과 |
|---|---|
| `node tools/registry/build_asset_meta.mjs --check <HOJA-GAME-ASSETS>` | PASS (543 entries, 620 files) |
| `verification/phaseD/asset-registry.test.mjs` | 14/14 PASS (브라우저 2건 포함) |
| `verification/phaseD2/recovery-registry.test.mjs` (신규) | 7/7 PASS |
| `verification/phaseD2/registry-split.test.mjs` | 5/5 PASS |
| `verification/phaseD2/privacy.test.mjs` | 3/3 PASS |
| `verification/phaseD/vfx-restricted.test.mjs` | 3/3 PASS |
| `verification/phaseD2/sound-canon.test.mjs` | 6/6 PASS |
| `verification/phaseD2/theme-decor.test.mjs` | 4/4 PASS |
| `node tools/registry/check_registry.mjs` | errors [] |
| `node tools/restricted/guard.mjs dir dist-current` / `dist-current-test` / `dist-current-restricted` | 모두 PASS |
| 제한 빌드 비교 | 주 작업본 기존 제한 빌드(`restricted/` 724개) 대비 `restricted/recovery/` 39개만 추가, 삭제 0 |

신규 시험이 확인하는 것:
- 39개가 한 번씩 등록되어 있다. 해시·크기가 매니페스트와 같고 모두 `restricted_local`이다.
- 공개 URL이 없다. 로컬 설치를 알렸을 때만 `restricted/recovery/…` URL이 생긴다.
- 그룹별 개수는 6/8/11/14이고, 테마 대응이 맞다.
- 메타데이터가 매니페스트 그대로이고, 시험값을 기본값으로 쓰지 않았다.
- 18개는 다시 등록되지 않았고, 엔진 내장 이미지와 바이트가 같다.
- 27개는 어디에도 없다.
- guard가 복구 파일 바이트와 `restricted/recovery/` 연결 문구를 잡는다.
- 정식·시험 빌드에 복구 파일이 0개다.
- 제한 빌드의 `restricted/recovery/`에는 정확히 39개가 있다.

기존 시험에서 바뀐 기대값(약화 없음, 팩 하나가 늘어서 바뀐 것):
- `asset-registry.test.mjs`
  - 허용 팩 목록에 `recovery`를 추가했다.
  - 등록 파일 수에 `recovery/` 39개를 추가하고, 전체 개수 검사(581+39)를 새로 넣었다.
  - 인벤토리 `recovery: [39, 39]`를 추가했다.
  - 로컬 설치 파일 수를 81+199+301 → +39로 바꿨다.
  - 빌드 연결 문구 검사 패턴에 `recovery`를 추가했다.
  - 팩 미설치 빌드의 팩 목록이 `vfx, common, factory, recovery, audio`(5개)로 바뀌었다.
- `registry-split.test.mjs`: 로컬 설치 환경의 URL 비교에 `recovery` 팩을 포함했다(검사 범위 확대).

## 7. 실행하지 않은 것 (NOT RUN)

- 전체 종합 회귀(`verification/phaseD2/regression-d2.sh`), 5/15/30분 장시간 실행: 트랙 규칙상 실행하지 않음
- `verification/phaseD2/registry-size.mjs`(브라우저 평가 시간·힙 측정): 실행하지 않음. 크기는 바이트·gzip만 쟀다
- `verification/phaseD2/recovery-intake.mjs` 재실행: 하지 않음(인수 대조는 `RECOVERY_INTAKE.md` 결과 그대로)
- 엔진·Maker에서 복구 그래픽 표시: 연동하지 않았으므로 해당 없음(트랙 C/D)
