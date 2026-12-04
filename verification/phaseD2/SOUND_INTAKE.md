# D-2A — 사운드 채널·정본 인수 기록 (2026-12-04)

정본: HOJA-GAME-ASSETS `94965e2` `registry/audio_manifest_20261204.json` (Notion https://app.notion.com/p/42cdb6acf1ea81bd8850d2915e9f1daa). 생성: `node tools/registry/build_sound_canon.mjs <HOJA-GAME-ASSETS>` → `web/current/js/audio/sound-canon.js`(런타임, 해시 없음), `tools/registry/sound-canon-full.json`(전체).

## 배포 분류

매니페스트 규칙 *"Private asset registration only; public distribution licensing review and runtime integration separate"* 에 따라 **전 64개 restricted_local**. 정식·시험 빌드에는 파일이 없고(누출 가드 해시 등록), 제한 로컬 빌드(`tools/restricted/audio-local.mjs install`)에서만 재생된다. 정식 빌드의 정본 사운드는 무음 + `unavailable` 집계. 공개 배포 가능 판정은 **감독 승인 필요**(RP·CR 팩은 ZIP 내 라이선스 문서 없음, 출처 페이지 CC0만 기록).

## 인수 결과: {'READY': 57, 'REVIEW': 7, 'REGISTER': 0, 'HISTORY': 2}

| ID | 상태 | 레지스트리 사운드 | 길이 s | 출처 팩 | 비고 |
|---|---|---|---|---|---|
| CR035 | READY | enemy.orc.vocal | 0.93 | CR |  |
| EL003 | READY | element.electric.impact | 0.46 | HOJA_SYNTH |  |
| KI031 | READY | combat.damage.light | 0.14 | KI |  |
| KI080 | READY | combat.block | 0.56 | KI |  |
| KS009 | READY | gimmick.door | 0.53 | KS |  |
| KS011S65 | REVIEW | - | 7.69 | KS | 기존 `gimmick.saw`(legacy owldash (pitch 1.35))와 용도 중복 — 교체 여부 감독 결정. Saw only; baked 0.65x |
| KS015 | READY | enemy.drill.spin | 5.00 | KS |  |
| KS016F | READY | combat.explosion.small | 0.78 | KS |  |
| KS017 | READY | combat.explosion.large | 1.36 | KS |  |
| KS021 | READY | enemy.armand.shield.hit | 0.95 | KS |  |
| KS048S50 | READY | enemy.slime | 1.00 | KS |  |
| KS055 | READY | gimmick.elevator | 5.00 | KS |  |
| KS068 | READY | enemy.ufo.hover | 5.00 | KS |  |
| KS069 | READY | enemy.armand.jet | 5.00 | KS |  |
| KS072 | READY | element.fire.breath | 5.00 | KS |  |
| PF002 | REVIEW | - | 0.23 | HOJA_SYNTH | 기존 `gimmick.crumble`(legacy stone1 (rate 1.35))와 용도 중복 — 교체 여부 감독 결정. crumble trigger only |
| PT002 | READY | gimmick.pipe | 0.26 | HOJA_SYNTH |  |
| RF001 | READY | gimmick.raft | 0.23 | HOJA_SYNTH |  |
| RP063 | READY | element.magic.impact | 0.63 | RP |  |
| RP064 | READY | element.magic.impact | 0.55 | RP |  |
| RT030 | READY | death.enemy.mechanical | 0.75 | RT |  |
| RT090 | READY | element.fire.impact | 0.47 | RT |  |
| RT240 | READY | combat.damage.heavy | 0.17 | RT |  |
| RT314 | READY | combat.hit.ranged | 0.06 | RT |  |
| RT430 | READY | player.revive | 1.40 | RT |  |
| SP001 | READY | env.torch.loop | 13.20 | SP |  |
| SP007 | READY | env.night.loop | 13.20 | SP |  |
| SP011 | READY | env.waterfall.loop | 13.20 | SP |  |
| SP017 | READY | move.throw | 0.45 | SP |  |
| SP019 | READY | combat.shockwave | 1.45 | SP |  |
| SP023 | READY | combat.hit.normal | 0.24 | SP |  |
| SP027 | READY | combat.melee.swing | 0.43 | SP |  |
| SP031 | HISTORY | - | 3.50 | SP | 승인 이력만(런타임 아님) |
| SP031A_bear_roar_fade | READY | enemy.grizzly.roar | 1.20 | SP |  |
| SP039 | HISTORY | - | 1.43 | SP | 승인 이력만(런타임 아님) |
| SP045 | READY | combat.missile.launch | 1.79 | SP |  |
| SP047 | READY | combat.guard.break | 1.99 | SP |  |
| SP053 | READY | element.ice.impact | 1.24 | SP |  |
| SP056 | READY | gimmick.piston | 0.47 | SP |  |
| SP057 | READY | env.object.fall | 1.97 | SP |  |
| SP060 | READY | gimmick.button | 1.00 | SP |  |
| SP077 | READY | player.special.charge | 1.49 | SP |  |
| SP081 | READY | element.fire.launch | 1.47 | SP |  |
| SP083 | READY | element.ice.launch | 1.48 | SP |  |
| SP088S25 | READY | env.lava.loop | 7.78 | SP |  |
| SP089 | READY | element.magic.launch | 1.32 | SP |  |
| SP090 | READY | enemy.summon | 1.93 | SP |  |
| SP092 | READY | machine.steam | 1.49 | SP |  |
| SP093A | READY | combat.warn.hazard | 0.60 | SP |  |
| SP094 | READY | reward.checkpoint | 2.00 | SP |  |
| SP104 | REVIEW | - | 1.95 | SP | 기존 `ui.stage.clear`(legacy clear)와 용도 중복 — 교체 여부 감독 결정. map clear; UI cue preservation rule |
| SP105 | REVIEW | - | 0.90 | SP | 기존 `enemy.owl.dash`(legacy owldash)와 용도 중복 — 교체 여부 감독 결정. dash onset — which dash is not stated |
| SP109 | REVIEW | - | 0.65 | SP | 기존 `player.land`(legacy land)와 용도 중복 — 교체 여부 감독 결정. landing; preserve legacy raft warning |
| SP111 | READY | env.water.effect | 1.92 | SP |  |
| SP111D | READY | env.drip | 0.24 | SP |  |
| SP118B | READY | env.water.enter | 1.25 | SP |  |
| SP120 | READY | reward.bonus | 0.50 | SP |  |
| SP125 | READY | reward.coin | 1.00 | SP |  |
| SP127 | REVIEW | - | 0.85 | SP | 기존 `reward.collect`(legacy collect)와 용도 중복 — 교체 여부 감독 결정. fruit pickup |
| SP132 | READY | reward.transform | 1.50 | SP |  |
| SP137 | READY | machine.power.up | 2.00 | SP |  |
| SP138 | READY | boss.phase, enemy.armand.shield | 4.28 | SP |  |
| SP139 | READY | element.laser.impact | 1.50 | SP |  |
| SP140 | READY | element.laser.launch | 0.69 | SP |  |
| SP142 | READY | machine.power.down | 2.00 | SP |  |
| SR001 | REVIEW | - | 0.19 | HOJA_SYNTH | 기존 `gimmick.spring`(legacy jumpy (rate 1.08))와 용도 중복 — 교체 여부 감독 결정. spring short |

- 12-04 최종: 용암 `SP088S25` → `env.lava.loop`(ambient 반복), 슬라임 `KS048S50` → `enemy.slime`, 전기 `EL003` → `element.electric.impact`.
- 거부·미채택은 런타임에 없음: RP011, RP012, CR014, CR041, SP061, SP098, SP099; 용암 합성 LV001, LV002.
- 기존 36개 샘플 + 물보라 합성 + legacy 바인딩 유지(구/신 1,500회 동일 시험 PASS).
- 음량: 정본에 음량 값 없음 → D-1 자리표시값 유지(조정 필요). 반복 4종(용암·횃불·밤·폭포)은 ambient 채널 `loop:true, maxVoices:1`.
- 신규 이벤트는 레지스트리에 등록만 됨: 실제 게임 호출은 해당 기믹·몬스터 연결 시(D-2D). 아직 호출하는 게임 코드가 없는 이벤트는 재생되지 않는다.
- 신규 합성·대체 음원 제작 없음.

## D-2A-1 채널·상황 표 (`sound-mixer.js` `STATES`)

| 상황 | BGM(부모 화면) | 환경음 | 게임 효과음 | UI 효과음 |
|---|---|---|---|---|
| play | 재생 | 재생(정지 위치에서 1회 재개) | 재생 | 허용 |
| pause | 일시정지 | 일시정지(반복음 위치 보관) | 중단·차단 | 허용 |
| quiz | 음량 ×0.4 | 일시정지 | 중단·차단 | 허용 |
| hidden(탭) | 일시정지 | 일시정지 | 중단·차단 | 중단·차단 |
| transition(Maker 맵 전환) | 정지 | 정리 | 정리 | 허용 |
| ended(게임 종료) | 정지 | 정리 | 정리 | 허용 |

- BGM은 V0.5.3 이후 **부모 화면 소유**(게임 내 BGM 비활성). 게임이 `HOJA_GAME_AUDIO_STATE_V1 {bgm}`를 부모에 보내고 `play.html`·`index.html`이 게임 프레임에서 온 메시지만 적용. 음악 끔 설정과 `HOJA_PARENT_AUDIO_STATE_V053`(효과음 켬/끔) 유지. 퀴즈 BGM 감소 비율 0.4는 **초기값**(지시서에 수치 없음).
- 변경된 기존 동작: 일시정지·퀴즈 중 부모 BGM이 멈춤/감소(이전에는 계속 재생), 게임 종료(시간 종료·최종 완료) 시 부모 BGM 정지(다음 판 시작 시 재개). 사망 대화상자는 표에 없어 기존대로 play 유지.
- 장면 실행마다 owner 태그 → 재시작·맵 전환 시 그 실행의 음만 정리. `stopAll()`은 전체 중단 전용.
- 동시 16·장식 절반·중복 방지 정책 변경 없음.

## D-2A-3 실브라우저 결과 (`sound-browser.test.mjs`, 원자료 `sound-browser-results.json`)

- 정본 재생(제한 로컬 빌드): {'element.electric.impact': 1, 'env.lava.loop': 1, 'enemy.slime': 1}, unavailable 0, failed 0
- 일시정지: pause/pause, 환경음 보관 1 · 퀴즈: {'state': 'quiz', 'bgm': 'duck'} · 탭 숨김: bgm pause
- 동시 60회 요청: {'active': 9, 'peak': 9, 'dropped': 0, 'stolen': 0, 'collapsed': 57} (상한 16)
- 맵 전환 후 이전 반복음 0, 종료: ended/stop · AudioContext 2
- 부모 BGM: {'duck': {'paused': False, 'volume': 0.096, 't': 0.109634}, 'play': {'paused': False, 'volume': 0.24, 't': 0.263456}, 'pause': {'paused': True, 'volume': 0.24, 't': 0.26401}, 'resume': {'paused': False, 'volume': 0.24, 't': 0.421042}, 'stop': {'paused': True, 'volume': 0.24, 't': 0}, 'foreign': {'paused': False}, 'hidden': {'paused': True}, 'visible': {'paused': False}, 'musicOff': {'paused': True, 'volume': 0.24, 't': 0.402885}}
- 자동재생 정책: 효과음은 부모 메시지(sfxOn) 이전 무음, 사용자 입력 후 AudioContext 재개(기존 계약). 실제 크롬북·태블릿 자동재생 동작 **NOT RUN**.
