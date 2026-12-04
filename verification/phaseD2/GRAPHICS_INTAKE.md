# D-2B — 그래픽 정본 인수 목록 (2026-12-04)

기준: 에셋 정본 저장소 `HOJA-GAME-ASSETS` main `94965e2`(원격과 동일, `git fetch` 후 신규 커밋 없음), 게임 레지스트리 `HOJA_ASSETS`(전체본 `tools/registry/hoja-assets-full.js`, 504개 항목, `validate()` 오류 0), Notion "04. 테마별 지형·기믹·그래픽 정본"(최종 편집 12-02 23:05 UTC), "VFX 승인·교체·보류 누적 대장"(12-03 15:07 UTC).

상태 정의는 지시서 D-2B-1과 같다. **RESTRICTED** 표시는 배포 구분(제한 로컬 개발용)이며, 사용 정보 검증 상태(READY/REVIEW)와 함께 적는다.

## 1. 우선 확인 대상 — D-1 보고서의 등록 누락 가능 패키지

| 패키지 (지시서 기재 파일명) | 확인한 곳 | 결과 | 상태 |
|---|---|---|---|
| `HOJA_T01_terrain_themes_v0.2.zip` | 에셋 저장소 전체(1,665 파일), `~/Downloads`·`~/Desktop`·`~/Documents`, Spotlight(`HOJA_T0*`), Google Drive(`HOJA_T0`), Notion 검색 | 파일·매니페스트 없음. Notion에도 승인 기록 없음 | **BLOCKED** |
| `HOJA_T02_vertical_parallax_v0.3.zip` | 위와 같음 | 파일 없음. VFX 대장에 "포레스트·가을숲 실제 패럴랙스 v0.3 야간"(P50 반딧불 합성 배경)으로 **이름만 언급** — 승인 결정·해시·규격 기록 없음 | **BLOCKED** |
| `HOJA_T02_cave_underwater_v0.4.zip` | 위와 같음 | 파일 없음. VFX 대장에 "지하 배경 v0.4"(P56 합성 배경)로 이름만 언급 | **BLOCKED** |
| `HOJA_T04_cave_decoration_v0.5.zip` | 위와 같음 | 파일 없음. VFX 대장에 "종유석·수정 장식 v0.5"로 이름만 언급 | **BLOCKED** |
| `HOJA_T04_underwater_decoration_v0.3.zip` | 위와 같음 | 파일·기록 없음 | **BLOCKED** |

누락 정보(5개 공통): 원본 파일, 매니페스트(파일 목록·SHA-256·크기), 프레임 크기/수/ms, 앵커·지면 접점, 배율, 레이어·패럴랙스 비율, 충돌 연결 여부, 라이선스 분류, 감독 승인 기록(Notion). **대체 그래픽은 만들지 않았다.** 파일이 에셋 저장소에 등록되면 `tools/registry/build_asset_meta.mjs`에 팩을 추가하는 것만으로 레지스트리에 들어간다(D-1A 구조).

## 2. 주요 확인 대상별 상태

| 대상 | 정본 위치 | 상태 | 비고 |
|---|---|---|---|
| 포레스트·가을숲 지형 | T01 (미확보) | **BLOCKED** | 기존 게임 지형 유지 |
| 열대·수중 모래 지형 | T01 (미확보) | **BLOCKED** | 기존 유지 |
| 겨울 눈 지형 | T01 (미확보) | **BLOCKED** | 기존 유지 |
| 지하 지형 | T01/T02 (미확보) | **BLOCKED** | 기존 유지 |
| 공장 지형 | factory v0.39 `variant/industrial_*`, `scene/steel·rust·girder·hazard` | **RESTRICTED · REVIEW** | 38 variant 항목 프레임 정보 없음(정적 타일·9-slice 규격은 Notion 기술만), 공장 테마 엔진 미구현 |
| 테마별 배경·패럴랙스 | T02 (미확보) / 공장 `scene/*_far·_machines·_supports` 12종 | 5개 테마 **BLOCKED**, 공장 **RESTRICTED · REVIEW** | 공장 패럴랙스 비율(15/35/62/100%)은 Notion 시험값 |
| 야자수·코코넛 | T01/T04 (미확보) | 장식 **BLOCKED** | 코코넛 적(`coconut_r3`)은 기존 캐릭터 그래픽군으로 이 목록 밖 |
| 겨울 침엽수·고드름 | 미확보 | **BLOCKED** | |
| 종유석·석순·종유석 물방울 | T04 v0.5 (미확보) | **BLOCKED** | |
| 수중 해초·멸치떼 | T04 underwater v0.3 (미확보) | **BLOCKED** | |
| 횃불·산호등 | C07-1 v0.4 `common:c07/torch-*` 40항목 | **RESTRICTED · REVIEW** | 6테마 on/off/emissive 정적 항목은 프레임 없음(6프레임 시트는 atlas 4종), 발광 중심 y(-110/-46)는 Notion 값, 엔진 미연결 |
| 체크포인트 자판기 | C07-2 v0.3 `common:c07/vending-*` 44항목 | **RESTRICTED · REVIEW** | 충전 규칙은 필살기 게이지 시스템 확인 후(Notion) — 이번 범위 미구현 |
| 테마별 Goal 건물 | C07-3 v0.1 `common:c07/house/*` 6항목 | **RESTRICTED · READY (5테마)** / 수중 1항목 **엔진 미지원** | 엔진 5테마 D-2C 연결·검증 완료(§4). 수중 집은 정본 등록만 됨 — 게임 엔진에 수중 테마가 없어 표시 불가(§7). "5테마 PASS"이며 "6테마 PASS"가 아님 |
| 물·뗏목 | C01 v0.9.3 13항목 | **RESTRICTED · REVIEW** | 3항목 프레임 배치 미기재. 뗏목 일회 낙하 규칙은 엔진 미구현 |
| 용암 | C02 v0.3 8항목 | **RESTRICTED · REVIEW** | 라이선스 unknown 8, 발광·낙하 배치 미기재. 피해·면역 규칙 미확정(Notion) |
| 이동·상승·하강 발판 | C03 v0.4 6항목 | **RESTRICTED · REVIEW** | 1px 경로선은 코드 표현 대상 |
| 무너지는 발판 | C03-3 v0.1 2항목 | **RESTRICTED · REVIEW** | 행 순서·ms 미기재 |
| 파괴 블록 | C04 v0.1 12항목 | **RESTRICTED · REVIEW** | ms 미기재 |
| 토관 | C05-1 v0.6 14항목 | **RESTRICTED · REVIEW** | |
| 스프링 | C05-2 v0.2 15항목 | **RESTRICTED · REVIEW** | 400 ms/8프레임은 Notion 값, 메타데이터 ms 1건 누락 |
| 톱날 | C06-1 v0.2 7항목 | **RESTRICTED · REVIEW** | 엔진 8→32프레임 연동 필요 |
| 고정 가시 4방향 | C06-2 v0.4 `spike-up/down/left/right` | **RESTRICTED · REVIEW** (그래픽) / 방향 규칙 **구현** | 방향·위험 범위 회전 규칙은 D-2D로 구현(현 공개 가시 그림 사용, §4) |
| 낙하형 바위 | C06-2 v0.5 `spike-head-*` 12항목 | **RESTRICTED · REVIEW** | |
| 진자 | C06-3 v0.4 8항목 | **RESTRICTED · REVIEW** | |
| 공장 기계·몬스터·투척물 | factory v0.39 239항목 | **RESTRICTED · REVIEW** | actor 37·scene 49 항목 ms 없음(Notion: "공장 프레임 ms 전무") |
| VFX | `hoja_vfx_20261203` 51항목 | **RESTRICTED** (일부 `public_candidate`) · 사용 정보 **READY** | 프레임·ms·앵커 완비. P29 게임 연결(§4). P17은 D-1 재생 계약 시험 |

## 3. REJECTED — 정본 재포함 금지 (Notion 결정 그대로)

| 대상 | 근거 |
|---|---|
| 돌·나무 아치, 언덕형 석조 관문, 가을숲 고목 관문, 열대 야자수 관문, 벚나무·은행나무·단풍나무 개방형 관문, 석조·목재 기둥 관문 | C07-3 최종 결정(기존 집 유지) |
| 석주, 폐기된 난간 | 지시서 §6 제외 목록 (에셋 저장소·레지스트리에 해당 파일 없음 확인) |
| 낙하형 함정 통나무·대나무 형태 | C06-2 v0.5 개정 |
| 금속 기계형 가시 v0.1, 토관 테마 재질 v0.1, 발판 2px 경로선 v0.3, 뗏목 세로 밧줄 | 각 절 폐기 기록 |
| 공장 v0.32 몬스터 시험판 | 잘못 포함, 폐기 |
| PVFX P02/P03/P04/P05/P07, P14 외부 폭포, P21 돌 파편, P22 나무 파편, P32 변신 | VFX 대장 미채택 |
| P31 기절 별 | 보관 전용(활성 금지) |
| 교체된 11개 활성 파일(Armand rocket_impact 등) | `archive/history/revisions/HOJA_VFX_replaced_20261203/` — 레지스트리 `retired` 11건, 런타임 레지스트리에는 경로 자체 없음(R4) |

레지스트리 생성기가 재포함을 막는다: 은퇴 경로는 전체 레지스트리에 정확히 1회(`retired`), 런타임 레지스트리에는 0회(`registry-split.test.mjs`).

## 4. D-2B-2 사용 정보 검증 (이번에 연결한 항목)

| 항목 | 정본 값 | 게임 적용 | 검증 |
|---|---|---|---|
| C07-3 집 6종 | 시트 240×96, closed `0,0,112,96` / open `128,0,112,96`, 표시 2배, 입구 x=32 | 기존 집과 같은 원점(32/112 또는 반전 80/112, y=1)·2배·반전·open 프레임 | `theme-decor.test.mjs`: 엔진 5개 테마 224×192·원점·프레임 사각형 일치, 요청 1건마다 결과(적용/폐기/미제공/실패) 개별 검증. 수중은 엔진 미지원으로 표시 시험 불가(§7). 공개 빌드는 기존 집 유지(요청마다 `unavailable`) |
| VFX P29 | 64×64×15, 65 ms, 앵커 [32,49], 배율 `world:null`→1 | 재등장 위치(지면) 1회, 무적 추가 없음 | 재생 1·반환 1, 공개 빌드는 미서비스 집계 |
| 고정 가시 방향 | 위험 16×8(하단 8px) 90° 회전, 기본 up | `HOJA_COMPAT.SPIKE_GEOMETRY` 공유(게임·Maker) | `spike-direction.test.mjs` |

시각 정보(텍스처·프레임·원점·배율)와 게임 판정(충돌체·위험 범위)은 분리했다: 집은 텍스처만 바뀌고, 가시 위험 범위는 그림 회전과 별도의 고정 영역으로 만든다.

## 5. 남은 일 (이번 범위에서 하지 않음)

- BLOCKED 5개 패키지: 감독 측 원본 등록 필요.
- REVIEW 항목의 누락 메타데이터(공장 ms, 횃불 발광 좌표, 일부 아틀라스 배치)는 정본 매니페스트에 없으므로 값을 지어내지 않았다(`tools/registry/asset-meta-review.json`).
- 라이선스 `unknown` 분류(공통 C02~C07, 공장 전체, VFX movement 11건)는 배포 승인 전 감독 측 확인 필요. 모두 `restricted_local`로만 서비스된다.

## 6. 감독 확인 요청 — BLOCKED 패키지 인수에 필요한 파일·메타데이터

대체 그래픽은 만들지 않는다. 아래 파일을 에셋 정본 저장소에 등록하면(기존 C01~C07 등록 방식과 같은 경로·매니페스트 형식) 생성기에 팩 1개를 추가해 인수한다.

| 패키지 파일명 | 확인된 언급 | 이 패키지로 해제되는 대상 |
|---|---|---|
| `HOJA_T01_terrain_themes_v0.2.zip` | 지시서·D-1 감독 회신만 (Notion 기록 없음) | 포레스트·가을숲 지형, 열대·수중 모래 지형, 겨울 눈 지형, 지하 지형(일부) |
| `HOJA_T02_vertical_parallax_v0.3.zip` | VFX 대장: "포레스트·가을숲 실제 패럴랙스 v0.3 야간"(P50 합성 배경) | 테마별 배경·패럴랙스, P50 반딧불의 야간 배경 배치 |
| `HOJA_T02_cave_underwater_v0.4.zip` | VFX 대장: "지하 배경 v0.4"(P56 합성 배경) | 동굴·수중 배경, P56 부유 먼지 배치 |
| `HOJA_T04_cave_decoration_v0.5.zip` | VFX 대장: "종유석·수정 장식 v0.5" | 종유석·석순·종유석 물방울·수정 장식 |
| `HOJA_T04_underwater_decoration_v0.3.zip` | 없음 | 해초·멸치떼(수중 장식), 산호 계열 장식 |

각 패키지에 필요한 정보 (매니페스트 1개로 충분):

1. 파일 목록: 패키지 내 상대 경로, SHA-256, 바이트 수, PNG 크기.
2. 승인 상태: 파일별 `approved_current` / 시안·폐기 구분, 승인 날짜, Notion 근거(대화 산출물이면 그 기록 위치).
3. 애니메이션: 프레임 크기·수·열 배치(또는 사각형 목록)·프레임별 ms·반복 여부.
4. 배치: 원점/앵커(px), 지면 접점, 표시 배율(원본 1배·인게임 2배 여부), 좌우 반전 허용.
5. 레이어: 배경/중경/근경/플레이/전경, 패럴랙스 비율(시험값이면 시험값으로 표시), 지형 가림 여부.
6. 판정 연결: 충돌 없음(장식) / 충돌 있음 / 기믹 연결(예: 종유석 낙하 여부, 물방울 피해 여부) — 장식과 판정을 분리해 표기.
7. 테마·시간대: 적용 테마, 주간/야간/암전 변형, 발광 레이어 여부.
8. 출처·라이선스: HOJA 독립 제작 / CC0 파생(원본명) / 제3자, 배포 가능 범위.
9. 오토타일 규격(T01): 16×16 타일, 셀 배치(기존 272×112 21셀 또는 다른 규격), 기존 `ground-autotile.js` 연결 방식과의 차이.

참고: 수중(`underwater`)은 에셋 레지스트리의 테마 키로만 존재하고 **게임 엔진 테마가 아니다**(§7). T02/T04 수중 그래픽이 등록되더라도 수중 테마 엔진 구현이 별도로 필요하다.

## 7. 수중(underwater) 테마 — 게임·Maker·엔진 지원 구분

`theme-decor.test.mjs` 마지막 시험("underwater: not an engine theme")의 실측 결과(`theme-decor-results.json` → `underwater`):

| 층 | 수중 지원 | 근거 |
|---|---|---|
| 에셋 레지스트리 (`HOJA_ASSETS`) | 있음 — 테마 키 `underwater`, C07-3 `common:c07/house/underwater` 등록 | `assetThemes`에 `underwater` 포함 |
| Maker UI | 없음 — 새 맵 테마 목록은 grassland·autumn·tropics·winter·cave | `makerOffers: false` |
| 게임 엔진 테마 레지스트리 (`HOJA_REGISTRY.themes`) | **없음** — grassland·autumn·tropics·winter·cave·industrial | `resolveMapTheme('underwater')` → "등록되지 않은 테마입니다: underwater" |
| JSON 직접 로드 | **거부** — `theme: "underwater"` 맵을 담은 프로젝트를 게임 검증기가 거부 | `validateProject` → "등록되지 않은 테마입니다: underwater" |

결론
- 수중 미지원은 **Maker UI 누락이 아니라 엔진 미지원**이다. Maker에 선택지만 추가하면 게임이 맵을 거부한다.
- 따라서 C07-3 수중 Goal 집은 **정본 등록됨 / 표시 불가**. Goal 집 결과는 "엔진 5테마 PASS"로만 보고하며 "6테마 PASS"로 합산하지 않는다.
- **개선 항목(별도 승인 필요)**: 수중 엔진 테마 구현(지형·배경·물리·BGM 매핑 결정 포함) → Maker 공식 수중 테마 추가 → 수중 Goal 집·T02/T04 그래픽 연결. 새 테마의 동작 규칙은 이번 범위에서 임의로 정하지 않는다.
