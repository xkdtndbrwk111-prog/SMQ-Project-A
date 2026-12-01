# HOJA 2.0 Phase A 최종 보고 (2026-12-01)

브랜치 `hoja2/phase-a-registry` (기준 `develop` 8ec69bc, 원격과 동일 확인). **Phase B 미착수 — 감독 검토 대기.** main 병합·운영 배포·푸시 없음.
상태 표기: PASS / FAIL / NOT RUN / BLOCKED. 자동 시험 = Playwright(headless Chrome 실브라우저). 사람 육안·교사 직접 시험·실기기는 NOT RUN.

## 1. 기준 확정

| 항목 | 값 |
|---|---|
| 게임 저장소 | `xkdtndbrwk111-prog/SMQ-Project-A` **공개(public)** 저장소. develop 로컬=원격=8ec69bc, 미커밋 변경 없음 |
| 작업 체크아웃 | `~/Documents/Codex/2026-11-20/hoja-quiz-claude-code-codex-claude/work/hoja-quiz` (기존 HOJA 1.5 체크아웃 `~/Documents/GitHub/SMQ-Project-A`는 건드리지 않음) |
| 에셋 저장소 | `HOJA-GAME-ASSETS` 비공개, main=05e0292 (지시 기준과 일치), 추적 파일 920개 |
| 협업자 접근 | API 확인 결과 협업자는 소유자 계정 1개(admin)뿐. 권한 변경 없음 |

## 2. 기존 기능 구현 현황 (A-1)

엔진: `web/current/arcade.html` + `js/` 모듈(물리, 적 9종, 기믹 6종 `gimmicks/model.js`, 계절·동굴 테마, 물·수영, 토관, 대화). Maker: `tools/maker_compat/maker.html`(6101 와이어, 조각 컴파일, 노드 그래프, 다중 선택, 실행 취소, 맵 크기, Play Test ACK). 에셋은 HTML에 base64로 내장 + `web/current/assets/`.
조사 결과 중복 정의: 적 목록(게임 2곳 + Maker 2곳), 테마 목록(게임·Maker 3곳), 기믹 프리셋(Maker). 미등록 테마·적은 조용히 초원/JUMPY로 바뀌었음 → Phase A-3에서 레지스트리로 통합.

미구현(그래픽만 등록): 호자 몸체/눈 레이어 분리, 신규 적(Grizzly·Crab·Cheese Puff·Rolling Nero·Angie), 보스 7종, 변신 아이템·방어막·스타, 밀기 블록·낙하 지점, 공장 기계 동작.

## 3. 일반 그래픽 697개 감사 (A-2a) — `asset-audit-general.json`

- PNG 697 = 캐릭터 590 · 배경 23 · 타일셋 8 · 오브젝트 23 · 효과 48 · 아이템 5 (**지시 수량과 일치**). 보관용 81(archive). 전 PNG 실제 디코딩(CRC·zlib·필터) **실패 0**.
- 매니페스트 785항목: **784 PASS / 1 차이** = `licenses/local_only.json`. 05e0292에서 공장 팩 정보가 추가된 정상 변경이며 0bee117 시점 해시와는 일치(확인).
- 애니메이션 434항목 프레임 격자 이상 0, 그룹 경로 대소문자 불일치 0. `animation_registry.additional_settings` 12개 경로가 재편성 이전 경로(`graphics/*/approved/...`)로 남아 있음 → 실제 파일은 `registry/groups/*/animation.json`. **에셋 저장소는 수정하지 않음(보고만)**.
- 게임에 이미 있는 것: 56개 정본 PNG가 게임 에셋과 바이트 동일(적 텍스처 21개 포함).

## 4. 산업 테마 ZIP 2종 · PNG 451개 감사 (A-2b)

- ZIP SHA-256 2개 모두 `local_only.json`과 일치. 경로 이탈·절대경로·심볼릭 링크·암호화·압축 폭탄 항목 0.
- PNG 451 = Factory 420 + Atomic 31, **디코딩 451/451 PASS**. x4 확대본 202/202가 원본의 정확한 4배. 131개 그룹, 독립 종류 약 101, 애니메이션 12+3.
- 라이선스(ZIP 내 원문 확인): Factory — 프로젝트 사용·수정 허용, 파일 재배포(수정본 포함)·서브라이선스·AI 학습 금지. Atomic — 사용·수정 허용, 재포장·재판매·재배포 금지(수정 정도 무관).
- 로컬 설치: `node tools/restricted/industrial.mjs install ../HOJA-GAME-ASSETS` → `.local-restricted/industrial/`(git 제외, 파일 권한 600, 설치 해시 기록).
- 재제작 검토: `INDUSTRIAL_REMAKE.md`, `INDUSTRIAL_REMAKE_TABLES.md` (분류표·x4 대응 202쌍·규격·프레임·연결 규칙·최소/전체 구성·우선순위·유지할 ID). 스타일 측정상 HOJA와 차이가 커서 **독립 신규 제작 권장**. 결정은 감독 몫.

## 5. 공통 레지스트리 (A-3) — `docs/HOJA2_COMMON_REGISTRY.md`

`web/current/js/registry/hoja-registry.js` 하나를 게임과 Maker가 함께 로드. 적 9·기믹 프리셋 7·테마 6·제한 팩·미구현 19항목. 값 범위는 `model.js`가 계속 정본(복제 없음). 에셋은 논리 ID(`industrial:props/toolbox`)로만 저장, 파일 경로는 팩의 텍스처 소스 한 곳에서 결정 → 그래픽 교체 시 코드·JSON 불변.
검증기 `tools/registry/check_registry.mjs`: 오류 0, 게임 적 텍스처 21개 = 정본 바이트. 잘못된 정의 8종 거부 시험 PASS. 게임·Maker 부팅 시에도 검증.

## 6. 지면 자동 연결 통일·그래픽 제작 규격 (추가 지시) — `docs/AUTOTILE_SPEC.md`, `docs/autotile/`

제출물: 272×112 좌표 규격, 필수 21셀 위치·용도, 사분면 규칙, 바깥/안쪽 모서리 규칙, 256조합 표(64행 축약 + JSON 원값), 흙 변형 선택 규칙, 교체 경로, 좌표·셀 번호 템플릿(SVG 4배 + 1배 가이드 PNG), CC0 예제(초원 아틀라스) 미리보기, 검증 도구 `node tools/autotile/atlas.mjs check`. 공장 재질 ID 4종 확정: `steel`(기본 청회색 철제)·`hazard`(안전 경고선)·`rust`(녹슨 철제)·`girder`(철골 구조).
수중: `createWater`·수영·부력·수면 판정은 변경하지 않음. 수중 맵의 고체 지형은 이미 같은 오토타일을 쓰고 있음을 실브라우저로 확인(Maker=게임 일치, 수영 구역 유지).


기존 `HOJA_GROUND_AUTOTILE.pieces()`(8방향 이웃 → 8×8 사분면 4개) 하나만 사용. 공장 테마는 9-slice를 폐기하고 같은 272×112 아틀라스 배열 시트를 공급하도록 변경(제한 팩은 10조각을 시트로 합성). 필수 21셀 목록·픽셀 규격·인접 규칙 제출. Maker=게임 동일 결과, 배치·이동·삭제 시 이웃 갱신 시험 PASS. (이전 판의 '물 영역 자체 오토타일 명세'는 감독 지시 명확화에 따라 범위에서 제외.)

## 7. 시험 결과

### 대표 요소 통합 시험 (A-4, 실브라우저 자동)

| 대상 | 선정 | 경로 | 결과 |
|---|---|---|---|
| 기본 호자 | 기존 플레이어 | 게임 렌더링 | PASS (몸체·눈 분리는 Phase B) |
| 일반 몬스터 | JUMPY | 정본 해시→레지스트리→팔레트→배치→저장→불러오기→Play→렌더 | PASS |
| 특수 동작 몬스터 | OWL(앉기·급강하) | 동일 | PASS (배치·렌더·스폰. 행동 자체는 기존 시험) |
| 기존 기믹 | 새 톱날 g_saw | 동일 | PASS |
| 신규 아이템 | 변신 아이템 | 레지스트리 `graphics_only`, 팔레트 비노출 | 그래픽 연결 PASS / **동작 NOT RUN (Phase F)** |
| 기존 배경·타일셋 | 초원 | 렌더 + 오토타일 Maker=게임 일치 | PASS |
| 수중 맵 고체 지형 | 물 속 바닥·암석·벽·계단 | 공통 오토타일, Maker=게임 일치, 수영 구역 유지 | PASS |
| 공장 배경·타일셋 | 공장 rust 재질 | 제한 ZIP→로컬 설치→레지스트리→Maker→저장(논리 ID)→불러오기→Play→렌더 | PASS (로컬 빌드) |
| 공장 장식 | 공구함·보일러 | 동일 | PASS |
| 제한 에셋 미설치 | 공장 프로젝트 | 경고 배너·데이터 무변경 보존·게임 명확한 거부 | PASS |
| 미등록 적 | GRIZZLY | 명확한 오류(조용한 JUMPY 변환 없음) | PASS |

### 회귀 (A-5)

| 범위 | 변경 전(8ec69bc) | 최종 빌드 |
|---|---|---|
| Phase 4E 실브라우저 시험 32개 | 31 PASS / 1 FAIL | 30 PASS / 2 FAIL (아래 2건, 둘 다 기존 실패) |
| `maker-import-repro` (A→A→B 반복 전송) | PASS | PASS |
| Phase A 시험 12개(통합 5 + 레지스트리·가드 7) | — | 12 PASS |
| Phase 1 기준판 해시 11개 | PASS | PASS |
| `check_web` (정식 빌드) | ALL PASS | ALL PASS |
| 레지스트리 검증기 | — | 오류 0 |

포함 항목: 6101 호환·미지 필드 보존·저장 후 재불러오기(compatibility, integration), 현재 맵 실행·동일 창 재사용·요청 ID/ACK(maker-current-map, compatibility, import-repro), 조각 컴파일(fragments 4종), 다중 선택·실행 취소(multiselect, maker-features), 맵 크기(map-background-limits, maker-bottom-extension), 토관(placement-pipe, long-pipe-jump), 계절(maker-seasonal), 수중(maker-swim·water 4종), 동굴, 기존 기믹(spike-head, saw-death-ghost, spring-sinking, path-handles), 반응형 불꽃·탑승형 상승 발판(reactive-platforms), 대화(dialogue-seven), 적 방향(enemy-facing).

**최종 빌드의 FAIL 2건 — 모두 이번 변경과 무관한 기존 문제(시험은 완화·삭제하지 않음):**
- `reference-editor.test.mjs`: 변경 전에도 같은 단계에서 FAIL. 이분 탐색 결과 6dc7858부터(§8).
- `maker-water-exit.test.mjs`: 간헐 실패. 키를 300ms 누른 뒤 x가 183–187이어야 하는데 188/189(1–2px 초과). 변경 전 8ec69bc 원본에서도 5회 중 1회 같은 실패. 전체 실행 횟수 기준 변경 전 6회 중 1회, 변경 후 11회 중 3회 실패 — 표본이 작아 차이를 주장할 수 없고, 이번 변경은 수영 이동 코드를 건드리지 않음. 타이밍 의존 시험의 안정화는 후속 과제.

### 빌드·보안

| 시험 | 결과 |
|---|---|
| 일반 개발용 빌드 `dist-current-test` | PASS, 제한 에셋 0 |
| 제한 에셋 로컬 빌드 `dist-current-restricted` (시험 빌드에서만 허용) | PASS, 제한 파일 78개만 `restricted/industrial/`에 |
| 정식 빌드 `dist-current` | PASS, 시험 프로브·Maker·제한 훅·제한 파일 없음 |
| 정식 빌드에 제한 모드 요청 | 빌드 거부 PASS |
| 소스에 제한 PNG를 심으면 | 빌드 거부 PASS |
| 공개 저장소 스캔(추적+미추적) | 제한 바이트 0, 로컬 전용 폴더 제외 규칙 PASS |
| 제한 화면 스크린샷 | `.local-restricted/screenshots/`(git 제외)에만 저장 |
| 외부 요청 | Maker·게임 페이지에서 Phaser CDN 외 0 (Phaser CDN은 기존 구조) |
| 인증정보 문자열 | 정식 빌드에 없음 PASS |
| 운영 서버·학생 데이터 요청 | 없음(로컬 서버만 사용) |

### 성능 (headless Chrome + SwiftShader, 각 3회; 절대값은 실기기 대표값이 아님)

| 항목 | 변경 전 (3회 평균) | 변경 후 (3회 평균) |
|---|---:|---:|
| Maker 로딩(ms) | 6171 | 6205 |
| Maker JS 힙(MB) | 2.5 | 2.6 |
| 첫 Play Test 준비(ms) | 1729 | 1675.7 |
| 게임 에셋 요청 수 | 43 | 44 |
| 게임 에셋 바이트 | 497079 | 524230 |
| 에셋 로딩 완료(ms) | 800.2 | 765.9 |
| 평균 FPS(5초) | 36 | 34.7 |
| 프레임 p95(ms) | 50 | 50.1 |
| 게임 힙 1회 후(MB) | 10.8 | 10.9 |
| 게임 힙 10회 후(MB) | 11.8 | 12 |
| 10회 반복 힙 증가(MB) | 1.1 | 1.1 |
| 반복 Play 평균(ms) | 221.7 | 241 |
| 열린 창(Maker+게임) | 2 | 2 |

판정: 차이는 측정 편차 범위(반복 Play 평균은 실행 순서를 바꾸면 우열이 뒤바뀜). 바이트 +27KB는 레지스트리 스크립트. 10회 반복 Play 뒤 힙 증가 약 1.1MB는 **변경 전과 동일**한 기존 수준이며 창은 계속 2개(게임 창 재사용, 누수 창 없음). 원자료 `perf-results.jsonl`. 60FPS 보장은 선언하지 않음.


## 8. 기존 실패(이번 변경과 무관)

`reference-editor.test.mjs` FAIL — 변경 전 8ec69bc에서도 같은 단계에서 실패. 원본 worktree 이분 탐색 결과 **6dc7858 "Add direct pipe rotation and length handles"**부터 실패(accd223에서는 PASS). V0.61 샘플의 토관을 linked로 바꾼 뒤 대상 토관을 찾는 단계에서 시간 초과. 시험은 삭제·완화하지 않았고 수정은 하지 않음(후속 과제).

## 9. 변경 파일·커밋

`git log --oneline 8ec69bc..hoja2/phase-a-registry` 참조: 2a 일반 감사, 2b 제한 팩 감사·설치·가드, 2d 빌드 분리, 3 레지스트리·엔진·Maker·오토타일, 4/5 시험, 보고서.

## 10. 직접 실행 가능한 Maker 시험판

```
cd ~/Documents/Codex/2026-11-20/hoja-quiz-claude-code-codex-claude/work/hoja-quiz
HOJA_TEST_PROBE=1 node tools/build_current.mjs
node tools/serve_dist.mjs dist-current-test 18210
```
일반 개발용: http://127.0.0.1:18210/maker-compat.html

공장 테마 로컬 개발용(이 Mac 전용, 배포 금지):
```
node tools/restricted/industrial.mjs install ../HOJA-GAME-ASSETS
HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs
node tools/serve_dist.mjs dist-current-restricted 18211
```
http://127.0.0.1:18211/maker-compat.html — 맵 속성 테마 "공장", 팔레트 "공장" 탭, "공장 지형 재질"(4종).

(기존 `python3 -m http.server`도 같은 폴더로 동작하나, 일부 실행 환경에서 python이 `~/Documents` 접근 권한이 없어 404가 날 수 있어 Node 서버를 기본으로 한다. 2026-12-01 두 주소 모두 실브라우저로 확인.)

## 11. 미구현·보류·감독 결정 필요

- 공장 그래픽 재제작 여부·재질 수·디자인, 정식 배포 승인(현재 차단).
- `maker-water-exit` 간헐 실패(기존) 안정화 여부.
- `reference-editor` 기존 실패 수정 여부.
- 에셋 저장소 `animation_registry.additional_settings` 경로 갱신(정본 저장소 수정 승인 필요).
- 레지스트리 정의상 미등록 문자열 테마·적이 오류로 바뀜(정상 V0.61 데이터에는 영향 없음).

## 12. Phase B 작업 목록 (착수 안 함)

1. 호자 몸체(눈 없음) + 독립 눈 레이어 합성: `registry/hoja_eye_layers.json`·승인 검토본 기준, 프레임별 눈 위치, 방향 반전.
2. 합성 후 동일 환경 조명(석양·야간·동굴·수중) — 몸체/눈 색 불일치 회귀 시험.
3. 픽셀 보간·흐림 방지 확인(최근접).
4. Maker: 시작 위치·환경(시간대·조명) 설정을 레지스트리 경유로 노출, 저장·Play Test.
5. 레지스트리 `pending.hoja_eye_layers` → 구현 항목으로 이동, 브라우저 시험.
