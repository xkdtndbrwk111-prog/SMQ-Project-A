# HOJA 지면 자동 연결(오토타일) 공통 규격 — 그래픽 제작 명세

정본 코드 `web/current/js/world/ground-autotile.js` (`HOJA_GROUND_AUTOTILE.fromRectangles().pieces()`), 레지스트리 `HOJA_REGISTRY.GROUND_ATLAS`.
게임(`hojaV2DrawSolid`)과 Maker(`render` → `editorGroundGrid`)가 **같은 함수**를 부른다. 새 연결 시스템은 만들지 않았다(감독 승인 방식).

자동 생성 자료(`node tools/autotile/atlas.mjs spec`):
- [autotile/ATLAS_TABLES.md](autotile/ATLAS_TABLES.md) — 전체 좌표표, 21셀 위치·용도·사분면 좌표, 인접 조합 → 사분면 표(64행)
- [autotile/atlas-spec.json](autotile/atlas-spec.json) — 119셀 좌표, 256조합 전체 원값, 축약표, 흙 선택 규칙
- [autotile/atlas-template.svg](autotile/atlas-template.svg) — 좌표·셀 번호가 표시된 4배 제작 템플릿
- [autotile/atlas-guide-272x112.png](autotile/atlas-guide-272x112.png) — 1배 크기 가이드 레이어(읽히는 사분면만 역할 색)
- [autotile/example-grassland-cc0-preview.png](autotile/example-grassland-cc0-preview.png) — CC0 예제 아틀라스의 연결 검증 미리보기

## 1. 아틀라스 좌표 규격 (요청 1·2)

| 항목 | 값 |
|---|---|
| 시트 | **272×112 px** = 17열 × 7행, 셀 16×16, 사분면 8×8 |
| 셀 좌표 | 셀(열 c, 행 r) → 픽셀 `x = 16c, y = 16r`; 셀 번호 = `17r + c` (0부터) |
| 사분면 좌표 | TL `(16c, 16r)`, TR `(16c+8, 16r)`, BL `(16c, 16r+8)`, BR `(16c+8, 16r+8)` |
| 더 큰 시트 | 허용(계절 시트는 272×160). 7행 이후는 읽지 않음. 폭은 반드시 272 |
| 픽셀 | 불투명 또는 완전 투명만(반투명 0), 최근접 필터 |

필수 21셀(행·열·픽셀·읽는 사분면)은 ATLAS_TABLES.md §1. 요약:

| 행\열 | 2 | 3 | 4 | 5 | 6 | 9 | 10 | 12 | 13 | 15 |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | | 윗면 왼모서리 | 윗면 | 윗면 오른모서리 | | | | | | |
| 2 | | 왼벽 | 흙1 | 오른벽 | | | | | | |
| 3 | 오른쪽 높은 벽에 붙은 바닥 | 안쪽 모서리(좌상) | 흙2 | 안쪽 모서리(우상) | 왼쪽 높은 벽에 붙은 바닥 | 띠 왼끝 | 띠 중간(좌) | 띠 중간(우) | 띠 오른끝 | 단독 1×1 |
| 4 | | | 흙3 | | | | | | | |
| 5 | | | 흙4 | | | | | | | |
| 6 | | 아랫면 왼모서리 | 아랫면 | 아랫면 오른모서리 | | | | | | |

## 2. 사분면 연결 규칙 (요청 3·4)

각 칸을 TL·TR·BL·BR 사분면으로 나누고, 사분면마다 이웃을 보고 셀을 고른 뒤 **그 셀의 같은 위치 8×8**을 가져온다. 이웃: U(위) D(아래) L(왼) R(오른) UL(왼위) UR(오른위). DL·DR은 결과에 영향이 없음(256조합 전수 확인).

**1칸 높이(U와 D 모두 빈 칸)** — 왼쪽 두 사분면 = (L,R 모두 빔 `15,3` · L만 빔 `9,3` · 그 외 `10,3`), 오른쪽 두 사분면 = (L,R 모두 빔 `15,3` · R만 빔 `13,3` · 그 외 `12,3`).

**TL** — U 빔: L 빔 → `3,1`(바깥 모서리) / UL 참 → `6,3`(높은 벽에 붙은 바닥) / 그 외 → `4,1`(윗면). U 참: L 빔 → `3,2`(벽) / UL 빔 → `3,3`(**안쪽 모서리**) / 그 외 → 흙.
**TR** — TL의 좌우 대칭: `5,1` / `2,3` / `4,1` / `5,2` / `5,3` / 흙.
**BL** — D 빔: L 빔 → `3,6` / 그 외 `4,6`. D 참이고 U 빔: TL과 같은 셀. D·U 참: L 빔 → `3,2` / 그 외 흙.
**BR** — BL의 좌우 대칭: `5,6` / `4,6` / TR과 같은 셀 / `5,2` / 흙.

그리기 원칙:
- **바깥 모서리**(`3,1`·`5,1`·`3,6`·`5,6`): 해당 사분면의 바깥 두 변이 외곽선.
- **안쪽 모서리**(`3,3`=TL, `5,3`=TR): 사분면은 흙이며 **대각 방향 한 점(좌상/우상 꼭짓점)에만** 윗면이 꺾여 들어오는 작은 코너를 그린다. 이 셀은 위·옆이 모두 지면이고 대각만 빈 경우에만 쓰인다.
- **벽 붙은 바닥**(`6,3`=TL·BL, `2,3`=TR·BR): 윗면이 옆의 더 높은 벽으로 이어지는 접합. 윗면 띠가 벽 쪽 변에서 끊기지 않고 벽 아래로 들어가야 함.
- 같은 칸 안에서 서로 다른 셀의 사분면이 섞이므로, 모든 셀은 **8px 경계에서 이웃 사분면과 이음새 없이** 맞아야 한다(윗면 두께·외곽선 위치·흙 무늬 기준선 통일).
- 흙 4셀은 완전 불투명(검증 도구가 강제).

256조합 → 사분면 대응: ATLAS_TABLES.md §2(64행 축약) + atlas-spec.json `neighbourhoods`(256행 원값). (요청 5)

## 3. 지형 변형 타일 선택 규칙 (요청 6)

내부 흙은 `4,2`·`4,3`·`4,4`·`4,5` 중 `hash(i, floor(row/2)) % 4`로 결정적 선택.
`i = 칸 열 − (맵의 가장 왼쪽 지면 열 − 1)`, `hash(a,b) = (imul(a+13,198491317) ^ imul(b+3,6542989)) >>> 0`.
→ 2행 단위로 같은 변형, 열마다 달라짐. 난수가 아니므로 게임·Maker·재실행이 같다. 다른 셀에는 변형이 없다.

## 4. 신규 아틀라스 교체 경로 (요청 7)

1. 재질마다 272×112 PNG 1장 제작(템플릿 위에 1배로). 예: `industrial_ground_steel.png`.
2. 검증: `node tools/autotile/atlas.mjs check <sheet.png> <preview.png>` → `ok: true` + 미리보기 육안 확인.
3. 에셋 정본 저장소(HOJA-GAME-ASSETS, 예: `graphics/tilesets/industrial/`)에 등록·승인(감독).
4. 레지스트리 `packs.industrial.textureSources`에 새 소스 추가(예: `hoja_remake`, `restricted:false`, `path: local => 'assets/industrial/' + local + '.png'`), 스킨 `groundAtlasId: 'industrial:ground/{set}'` 지정, `textureSource: 'hoja_remake'`, 테마 `distribution:'release'`·`status:'implemented'`.
5. 빌드 동기화로 PNG를 `web/current/assets/industrial/`에 포함 → `check_registry`·통합 시험.
엔진·Maker 코드와 저장 JSON(`theme:'industrial'`, `industrialTerrainSet`, `assetPath:'industrial:…'`)은 바뀌지 않는다. `groundAtlasId`가 있으면 제한 팩 합성(`groundCompose`)은 쓰이지 않는다.

## 5. 공장 재질 (향후 4종, ID 확정)

| ID (`industrialTerrainSet`) | 재질 | 시트 ID | 현재 로컬 임시 표시(제한 팩) |
|---|---|---|---|
| `steel` (기본값) | 기본 청회색 철제 | `industrial:ground/steel` | steel |
| `hazard` | 안전 경고선 | `industrial:ground/hazard` | concrete(Hazard Concrete) |
| `rust` | 녹슨 철제 | `industrial:ground/rust` | rust |
| `girder` | 철골 구조 | `industrial:ground/girder` | tech (대응 그래픽 없음, 임시) |

재질마다: 지면 시트 1장(필수 21셀) + 일방 발판 3조각(16×16 왼·중·오). 철골 구조처럼 뚫린 재질도 흙 4셀은 불투명이어야 하므로, 구멍은 표현하지 않고 내부를 판·리벳 등으로 채워야 한다(필요하면 엔진 규칙 변경을 별도 검토).

## 6. 예제 아틀라스 (라이선스 제한 없음, 요청 9)

`web/current/assets/ground/grassland.png`(및 autumn·tropics·winter) — GrafxKid Seasonal Tilesets, **CC0 1.0**(HOJA-GAME-ASSETS `licenses/grafxkid/Seasonal Tilesets.txt`). 정본 `graphics/tilesets/1 - Grassland/Terrain (16 x 16).png`와 바이트 동일. 4장 모두 검증 도구 `ok`. 미리보기: `autotile/example-grassland-cc0-preview.png`.

## 7. 검증 도구 (요청 10)

`node tools/autotile/atlas.mjs check <sheet.png> [preview.png]`
- 폭 272·높이 ≥112·16 배수, 반투명 픽셀 경고, 필수 사분면 비어 있으면 실패, 흙 불투명 강제, 사분면별 불투명 비율 보고.
- 미리보기 PNG(2배): 계단·절벽·안쪽 모서리·1칸 띠·단독 블록·아랫면이 보이는 장면 + 고유 이웃 조합 64개 전부를 **실제 `pieces()`**로 조립. 게임·Maker와 같은 함수.

## 8. 테마별 적용 상태

| 대상 | 상태 |
|---|---|
| 초원·가을·열대·겨울 지면 | 공통 오토타일(기존). 회귀 PASS |
| **수중 맵의 고체 지형(바닥·암석·벽)** | 동굴 외 테마에서는 새 맵 기본값(`hojaGroundStyle:'seasonal'`)으로 이미 공통 오토타일. 물 아래 둑 가림 레이어도 같은 지형 그림을 재사용. Phase A 시험으로 Maker=게임 일치·수영 유지 확인. **`createWater`·수영·부력·수면 판정은 변경 없음** |
| 공장(로컬) | 공통 오토타일 + 제한 팩 10조각 합성 시트(안쪽 모서리·벽 붙은 바닥은 대체 조각 → 신규 제작으로 해소) |
| 예외(변경 없음) | 동굴 테마 지면(동굴 전용 렌더러), 사용자가 고른 "기존 땅"(legacy) 지형, 소수 좌표·사용자 지정 지형 |
| 일방 발판 | 계절 테마와 같이 오토타일 대상 아님. 스킨은 3조각 띠 |

배치·삭제·이동 시 이웃 갱신: Maker는 매 렌더 전체 격자 재구성(시험 PASS), 게임은 맵 시작 시 같은 함수로 구성. 저장 JSON은 바뀌지 않는다(스킨 테마의 `seasonal` 적용은 실행 사본·화면에서만).
