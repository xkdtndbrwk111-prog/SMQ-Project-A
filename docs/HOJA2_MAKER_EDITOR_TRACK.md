# HOJA 2.0 Maker 편집 전용 독립 트랙

기준: `hoja2/phase-d` 원격 HEAD `0f4a2d026b9470c6b27e78e418deaa04ad50ea5a` (2026-12-05 확인). 이 트랙은 `tools/maker_compat/maker.html`과 `tools/maker_fragments/fragment-system.js`만 기능 변경한다. 엔진·에셋 레지스트리·랜덤 맵·공장 지형/배경은 변경하지 않는다.

## 구현된 편집 기능

- 왼쪽 **선택 구간 · 조각 저장**에서 시작 X와 너비를 타일 단위로 지정하고 조각 JSON을 저장한다. 기존 6101 프로젝트의 맵에서 terrain을 경계에 맞춰 자르고 물체, 이벤트, 포털 참조, 순찰 경로를 지역 좌표로 변환한다. 경계에 걸친 물체, 외부 참조, 범위 밖 경로, 좌표 없는 이벤트의 부분 저장은 오류로 중단한다. 원본 프로젝트는 수정하지 않는다.
- **내 조각함**은 브라우저 `localStorage`에 조각을 보관한다. 지형·물체 배치 썸네일과 크기/개수를 보여 주고, 단일 조각을 기존 프로젝트로 열거나 JSON으로 다시 저장한다. JSON 파일은 장기 보관과 다른 브라우저/프로젝트 간 이동에 사용한다. 저장소 용량 제한과 브라우저 데이터 삭제는 사용자 환경에 따른다.
- **진단 겹쳐보기**는 좌표(4칸 간격), 충돌 경계, 순찰 경로, 포털 링크를 캔버스에 표시한다. 진단 그림은 프로젝트 JSON에 기록하지 않는다.
- 조각 조합은 기존 `HOJA_MAKER_FRAGMENT` v1과 `HOJA_MAKER_PROJECT` 6101을 그대로 사용한다. 시간대·산업 지형 세트·배경 기준 Y 같은 맵 시각 설정은 단일 조각 왕복에서 보존한다.

## 최신 소스 대조와 후속 계약 초안

- `web/current/arcade.html`의 `hojaMakerToStage`는 `spring`을 읽지만 `flowers:[]`를 고정한다. `web/current/js/registry/hoja-compat.js`의 Maker 오브젝트 목록에는 코인과 수집형 과일이 없다. 현재 코인 그림/음향 항목이 있어도 Maker 게임 수집 계약은 성립하지 않는다.
- `web/current/js/springs.js`의 도약은 현재 고정 호출 `scene.bounce(560,'spring')`이다. Maker 객체별 강도 값은 어댑터에서 전달되지 않는다.
- `web/current/js/physics.js`는 `jumpHeight:140`, `runJumpBonus:0.12`, 걷기/달리기 속도, 상승·하강 중력을 사용하며 조기 점프 해제와 지형/기믹 효과가 있다. 점프 도달 범위는 입력과 접촉 상태에 따라 달라진다. 이번 진단 화면에는 검증되지 않은 단일 점프 범위를 넣지 않았다.

구현 순서 초안:

1. 감독과 엔진 담당자가 **코인·과일의 종류, 식별자, 획득 이벤트, 점수, 체크포인트/사망/맵 재진입 시 재수집 규칙**을 결정한다. 현재 규칙을 임의로 확정하지 않는다.
2. 엔진의 Maker 프로젝트 검증과 `hojaMakerToStage`에 수집형 개체 계약을 추가하고, 스테이지 메모리/정산과 실제 획득을 연결한다. 기존 과일 정산(`web/current/js/settlement.js`)과 중복 지급을 검증한다.
3. 엔진 계약이 시험되면 Maker에 코인·과일 직접 배치 UI를 추가한다. 직선/곡선 패턴은 개별 수집형 객체의 배치 도우미로 설계해 출력 JSON이 직접 배치와 동일하도록 한다. 간격·곡선 파라미터, 충돌/중복 처리, undo와 JSON 왕복을 검사한다.
4. 스프링별 강도는 엔진이 단위·허용 범위·안전 상한·기존 스프링 기본값을 정하고 시험한 뒤 Maker 속성에 연결한다. 임의 숫자는 새 프로젝트 계약에 쓰지 않는다.

## 시험과 범위

- `HOJA_TEST_PROBE=1 node tools/build_current.mjs`로 시험 빌드를 생성한다.
- 순수 조각 시험: `node --test verification/phase4e/fragment-extract.test.mjs verification/phase4e/fragments.test.mjs`.
- 브라우저 집중 시험: `node --test verification/phase4e/fragment-editor.test.mjs verification/phase4e/fragment-regions.test.mjs` (로컬 서버/Chrome 필요).
- Maker에서 `조각 JSON 열기`, `JSON 저장`, `JSON 열기`, `▶ 플레이 테스트`를 사용한다. 기존 시험 방법은 `verification/phase4e/COMPATIBILITY.md`와 `FRAGMENTS.md`를 따른다.

실제 장시간 완주, 모든 브라우저 저장소 한계, 전체 회귀 및 좌우 반전·높이 자동 보정은 검증하지 않았다. 반전과 높이 보정은 알려지지 않은 좌표 필드와 포털/경로 의미를 안전하게 보존할 수 있을 때만 추가한다.
