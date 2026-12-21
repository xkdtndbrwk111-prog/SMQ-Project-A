# HOJA 2.0 — 현재 개발 상태

기준일: 2026-12-21 (KST). 문서 체계 최초 등록. 아래 기준 커밋은 **문서 추가 전 제품 소스**이며, 이번 작업은 코드/에셋 변경·시험 실행·병합·배포가 아니다.

## 개발 기준
- 저장소: SMQ-Project-A. 개발 재개 기준 브랜치: `hoja2/integration-phase1`, 제품 소스 기준 `5846f94c88ba1c9167da1b432dd032566aa075e3` (12-09).
- `develop`은 Phase C `c5a01fc`까지 병합. 통합본은 문서 추가 전 develop 대비 62커밋 앞섬. develop/main 병합 및 운영 배포 HOLD.
- Phase D 기준 `da515df`; Track A, Codex Maker, E-1, B1 통합 완료. Codex 원본 일부는 개인정보 경로를 제거한 이력으로 가져왔음. 별도 로컬 후보 `candidate/codex-maker-wip-20261207` (C06 2배/톱·가시)는 미통합, 실제 로컬 보존 상태 미확인.
- 비공개 에셋 저장소 HOJA-GAME-ASSETS, 최신 원격 에셋 기준 `52f9637eb956024fd2d4eb453b8d4f3bb5158b43` (12-05). 이후 문서 커밋은 에셋 갱신을 뜻하지 않음. Pixel Studio/Sites 운영은 별도.

## 구현 및 검증 상태
| 항목 | 상태 |
|---|---|
| Phase A 공용 레지스트리 / B 눈 레이어 / C 공통 전투 | 승인·develop 병합, 기존 보고 35/35·41/41·88/88 PASS |
| D-2C 안정화 | 단계 승인, 실패 이력 보존; 통합 브랜치에만 존재 |
| Maker | 편집·저장/복원·Play Test, 테마 팔레트, 조각 저장/반전/높이 보정, 실측 점프, 맵 복제/순서/진단 구현 |
| 하단 3칸·스프링/자판기 보정 | 12-09 승인(d15d5f0); 공용 bottom-band 규칙, 안내 및 제한 빌드 학생 화면 정본 연결 |
| 공장 v0.39 | 제한 빌드 지형·배경 E-1 통합; 독립 엔진 테마·기믹·정전 미완료 |
| 최근 집중 회귀 | 13/14 PASS, maker-leak-d2 1회 FAIL(반복 3/3 PASS); 제한 유출 가드 7/7 PASS; reference-editor PASS |
| 남은 시험 | env-lamp 종료 TIMEOUT, swim-ghost-mask 간헐 FAIL, maker-leak-d2, phase2c/build·phase2d/cache, 저사양 실기 및 출시 검증 |
| 출시 | HOLD. 공개/시험/제한 빌드 구분 유지; 제한 에셋 공개 금지 |

## 그래픽 및 설계
- 공통 M1-r7(43), 포레스트 M2-r12(100), 가을 M3-r6(136), 열대/수중 M4-r4(54), 겨울 M5-r13(사용자 승인)까지 그래픽 승인 기록 존재. 최신 ZIP 내부 및 겨울 프레임 수는 이번 문서 작업에서 재검증하지 않음. M1–M5 최신 정본 원격 등록 및 실제 엔진 연동은 별도 후속 과제.
- 013/014/015-r2/016-r4, 공장 신규 기믹 그래픽 등 승인 자료는 비공개 에셋 문서/Notion과 대조하여 인수. 기존 v0.39·공통 VFX 정본 보존.
- 정식 스테이지는 직접 설계형 선형 맵. 하단 3칸 규칙(이전 2칸 기록은 과거) 및 12-09 후속 결정을 우선한다. 기존 게임 규칙 및 라이선스 변경 없음.

## 다음 작업 (우선순위 제안)
1. 5846f94 기반 Maker/엔진 재실행 및 집중 회귀로 현재 동작 확인. Notion의 오래된 현황·규칙과 대조.
2. 그래픽 정본 M1–M5 ZIP 검증·등록 및 M6 동굴/M7 공장 제작 병행. 등록은 비공개 에셋 저장소에서 실시.
3. 정본 레지스트리/잠금·프레임/앵커/배율·표시 및 충돌 불변 검증. Maker/엔진 공용 연결.
4. 광원·가짜 벽 편집 UI, 수중 및 공장 독립 테마/기믹, 고정 스테이지 제작. B2 랜덤 생성 코드 제거는 범위·보존 방식 및 감독 승인 후 진행.
5. 미해결 시험 원인 규명, 저사양 실기, 라이선스 및 출시 검증. develop/main 병합·배포 별도 승인.

## 근거/읽을 곳
- `docs/HOJA2_COMMON_REGISTRY.md`, `docs/HOJA2_MAKER_EDITOR_TRACK.md`, `docs/HOJA2_PICKUP_CONTRACT_DRAFT.md`
- `verification/phaseD2/INTEGRATION_PHASE1_REPORT.md` (§15가 최종 상태), `PHASE1_TRACK_STATUS.md`, `NEXT_WORK_PLAN.md`, `MAKER_LEGACY_TERRAIN_AUDIT.md`
- `tools/maker_compat/maker.html`, `tools/maker_fragments/`, `web/current/js/registry/`, `web/current/js/world/bottom-band.js`
- Notion: HOJA 2.0 — 현행 정본(01 현재 상태, 02 시스템, 03 몬스터, 04 그래픽, 05 기술 명세, 06 이력, 07 사운드). 상세 승인·설계는 그곳에 유지; 과거 문구보다 최신 감독 결정 및 GitHub 근거 우선.
