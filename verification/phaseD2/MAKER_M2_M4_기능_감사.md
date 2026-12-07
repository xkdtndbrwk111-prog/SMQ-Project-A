# Maker M2·M4 기존 기능 및 Claude 후속 연동 감사

2026-12-06 · 소스 대조 기준: `codex/maker-editor-20261205`의 `8f63e49` 이후 통합 작업. 이 문서는 구현 완료 확인서가 아니다. 아래 시험 파일은 확인할 범위를 가리키며, 이번 문서 작성 시 실제로 다시 실행하지 않았다.

## 바로 사용할 수 있는 기존 편집 경로

| 요소 | 확인한 Maker 편집과 게임 연결 | 대표 집중 시험 |
|---|---|---|
| 몬스터 | 종류·타일 좌표·초기 좌우 방향. 방향은 초기 또는 수동 상태에 적용되며 AI가 이후 방향을 바꿀 수 있다. | `verification/phase4e/enemy-facing.test.mjs` |
| 이동 발판 | 경유점·경로 드래그·속도·왕복/순환. 경로 경고와 바닥 기준선은 별도 진단. | `path-handles.test.mjs`, `maker-floor-guide.test.mjs` |
| 상승·하강 발판 | 상승/하강 속도와 복귀 속도 속성. | `spring-sinking-platform.test.mjs` |
| 스프링 | 약·기본·강 선택과 게임 연결. `480/560/640`은 시험값이다. | `maker-spring-levels.test.mjs` |
| 톱날·진자·기존 기믹 | 톱의 축·거리·속도·반경, 진자의 길이·각도·속도·반경, 낙하형 가시 얼굴 및 팬·불꽃·경로 벽돌의 기존 속성. | `path-handles.test.mjs`, `spike-head.test.mjs` |
| 토관 | 방향·전체 길이와 연결 모드, 목적지 맵 및 도착 지점 ID. | `placement-pipe.test.mjs`, `long-pipe-jump.test.mjs` |
| 편집 흐름 | 다중 선택·이동·삭제·복사 및 실행 취소, 조각 저장·재사용·변환, 미니맵과 연결 노드 그래프. | `multiselect.test.mjs`, `fragment-transform-browser.test.mjs`, `map-graph-minimap.test.mjs` |
| 코인·바닥 | 6종 코인 배치 및 독립 ID·실행 취소, 시작 지면 기준 3타일 안내. | `maker-coin-patterns.test.mjs`, `maker-floor-guide.test.mjs` |

근거: `tools/maker_compat/maker.html`의 `gimmickProperties`, `drawSelected`, `setPipeBodyEnd`; `web/current/arcade.html`의 `hojaMakerToStage`. 기능 존재, 정본 이미지 연동 및 이음새·충돌·실제 동작 검증은 서로 별도 상태다. 새 코드 통합 뒤에는 해당 기능별 시험 결과를 따로 기록한다.

## 조명·가짜 벽: 엔진 계약이 먼저 필요한 부분

- Maker→게임 변환은 `web/current/arcade.html`의 `hojaMakerToStage`에서 `secrets: []`와 `hiddenQuiz: false`를 작성한다. 기존 동굴 가짜 벽의 발동·연출이 존재해도 Maker가 저장한 가짜 벽·숨은 문제를 실제로 생성하는 입력 계약은 확인되지 않았다. 현재 UI에 배치 가능한 기능으로 넣지 않는다.
- `CAVE_LAMPS`, `CAVE_SECRET_WALLS`는 동굴 전역 배열이다. `createCaveTerrain`은 Maker 동굴에서도 이를 그릴 수 있고, 고정 좌표 수정·비계·생물군 색상 사각형도 별도 생성한다. 과거 랜덤 동굴이 같은 전역 배열을 갱신하는 지점도 있다. 이는 정적 소스 분석이며 모든 지도의 재현 결과를 뜻하지 않는다.
- Maker 체크포인트도 동굴 조명 배열과 렌더 경로를 사용한다. 배열을 단순 비우면 체크포인트 조명 등 기존 기능을 손상할 수 있어, 작성 데이터와 기존 스테이지 데이터의 소유권·수명·초기화 분리는 Claude 엔진 작업과 함께 설계해야 한다.
- 제안할 논의 항목은 조명의 안정적인 객체 ID, 그래픽 논리 ID, 기준점·길이 유형, 위치, 시각적 범위, 맵별 직렬화, 구형 클라이언트 처리, 수집/부활 및 맵 재진입 시 정리다. **확정 규격이 아니다.** 횃불·산호등 정본 이미지가 존재한다는 사실만으로 발광이나 상호작용을 구현했다고 볼 수 없다.
- 가짜 벽의 논의 항목은 영역과 시각, 충돌 유무, 발견 조건·표시 변화, 저장·부활 상태, 숨은 문제 ID 및 엔진과의 책임 분리다. 숫자 범위·보상·새 피해 규칙을 임의로 정하지 않는다.

## 몬스터 편집에서 숨겨야 할 오해

`web/current/js/enemies/system.js`에는 순찰 모드의 처리 코드가 있으나, 현재 Maker 변환 `web/current/arcade.html`의 `hojaMakerToStage`는 적을 `makerMode: 'native'`로 만들고 이동 범위를 맵 전체로 설정한다. 따라서 기존 프로젝트의 `aiMode`·`patrol`은 보존될 수 있어도 현재 Maker Play Test가 그 설정을 따른다고 보장할 수 없다. `path-handles.test.mjs`는 이 차이를 명시적으로 확인한다. 사용자에게 경로·범위·행동을 실제 적용 가능한 기능으로 표시하려면 Claude 담당 AI 계약·검증이 먼저 필요하다. 새 공격 패턴과 AI를 Maker에서 별도로 구현하지 않는다.

기존 `Free/Traps/Spikes/Idle.png` 논리 경로와 `spikeDirection`을 보존하면서 팔레트·Maker·게임의 그림은 승인 C06 방향·테마 그래픽으로 연결했다. 신규 배치는 1×1칸이며, 5테마·4방향의 원본 이미지와 기존 위험 범위 및 팩 미설치 폴백을 집중 시험했다. 낙하형 `g_spike_head`는 별개 기믹이다.

## 비차단 진단의 한계

- 시작 위치, 골인·체크포인트 유무 및 문제 풍선 개수는 제작 참고 안내다. 문제 풍선은 현재 `enemyType: 'BALLOONEY'`인 배치 객체로 집계하며 숨은 문제를 포함하지 않는다. 일반 스테이지의 3개는 초기 기준이지 저장·Play Test를 막는 규칙이 아니다.
- 기존 바닥 앵커와 이동 발판 최저선 검사, 토관 대상 검사는 기존 구현을 재사용한다. 객체 중복 ID, 누락된 에셋 및 맵 밖 경로는 별도 안내할 수 있으나 원본 맵을 자동 보정하거나 삭제하지 않는다.
- 실측 점프 궤적은 발판 간 거리를 검토하는 참고 자료일 뿐, 스프링·적·상호작용·플레이어 입력을 포함한 전체 스테이지의 자동 공략 보장이 아니다. 실제 Play Test와 감독의 직접 플레이로 최종 판단한다.

## 연결 시 필요한 확인

1. Maker 작성→JSON 저장·재열기에서 객체와 연결 ID, 기존에 알 수 없는 필드가 보존되는지 확인한다.
2. 게임에서는 지정한 시작 맵과 ID 기반 토관·출발·골인 연결을 확인한다. 맵의 목록 순서를 바꾸는 것과 다음 스테이지 연결은 별개다.
3. 유효하지 않거나 설치되지 않은 에셋은 표시 또는 시험 실패를 명확하게 안내하고, 미구현 기능을 정상 동작처럼 표기하지 않는다.
4. 공유 소스 변경 시 승인된 점프 물리·3타일 경계·기존 낙하/부활과 스프링의 시험값을 변경하지 않는다. 전체 장시간 회귀 대신 변경 경로에 관련된 집중 시험을 수행한다.

## C06 고정 가시 정본 대조

전체 공용 레지스트리 `tools/registry/hoja-assets-full.js`와 기존 `web/current/js/registry/hoja-compat.js`를 대조했다. 가시 그래픽은 모든 6개 등록 테마에서 아래 규격이며, 수중 테마의 실제 게임 엔진 지원은 별도다.

| 방향 | 공용 ID 접두어 | 원본 이미지 | 정본에 기록된 위험 직사각형 `(x,y,w,h)` | 기존 `SPIKE_GEOMETRY` |
|---|---|---|---|---|
| 위 | `common:c06/spike-up/` | 16×16 정지 이미지 | `(0,8,16,8)` | 동일 |
| 아래 | `common:c06/spike-down/` | 16×16 정지 이미지 | `(0,0,16,8)` | 동일 |
| 오른쪽 | `common:c06/spike-right/` | 16×16 정지 이미지 | `(0,0,8,16)` | 동일 |
| 왼쪽 | `common:c06/spike-left/` | 16×16 정지 이미지 | `(8,0,8,16)` | 동일 |

정본 방향별 이미지는 이미 해당 방향으로 그려져 있으므로 다시 회전하면 안 된다. `spike-fixed/<theme>`는 같은 테마의 `spike-up/<theme>`와 해시가 일치한다. 런타임 레지스트리에서 anchor와 world scale은 `null`이어서 새로운 기준점·확대율을 정본으로 가정하지 않는다. 위험 직사각형은 전체 레지스트리의 `canon.hitbox`에서 확인했다.

이번 구현은 기존 객체 `assetPath: Free/Traps/Spikes/Idle.png`와 `spikeDirection`을 보존하고 시각에만 `HOJA_THEME_DECOR.themeEntry('hazard', 'common:c06/spike-<direction>/', theme)`를 적용한다. 신규 팔레트 배치는 1×1칸이며 기존 위험 직사각형은 16픽셀 기준 그대로다. 기존 `verification/phaseD2/spike-direction.test.mjs`는 위/아래/좌/우의 규격 6101/6102·위험 영역·게임 처리를 점검한다. 신규 연결은 `maker-canon-spike.test.mjs`와 `maker-canon-palette.test.mjs`로 집중 시험했다.
