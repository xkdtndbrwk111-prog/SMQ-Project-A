# Phase D-1B · 공통 사운드 레지스트리 · 믹서 · Sound Lab

기준: `hoja2/phase-d` @ fb699ee (D0_AUDIT §8). 새 음원 0개, 기존 음원 삭제·변경 0개.

## 1. 구성
| 파일 | 역할 |
|---|---|
| `web/current/js/audio/sound-registry.js` | `window.HOJA_SOUND_REGISTRY` (깊은 동결, node:vm 로드 가능). `legacySamples`(36) · `sounds`(논리 ID 89) · `events`(102) · `legacyMethods`(SFX 메서드 42 → 이벤트) · `validate()` · `soundFor(event)` · `legacyKey(src)` |
| `web/current/js/audio/sound-mixer.js` | `window.HOJA_SOUND` = 기본 믹서. `emit(event,opts)` · `play(id,opts)` · `playLegacy(key,{volume,rate,gapMs})` · `stopId` · `stopAll` · `suspend/resume(reason)` · `setCamera(fn)` · `setVoiceCap(n)` · `setBusVolume` · `stats()` · `resetStats()` · `create(opts)`(시험·Lab용 별도 인스턴스) |
| `web/current/js/audio.js` | `SFX.*` 42개 메서드 이름·인자 그대로, 내부만 `emit(이벤트)` 경유. 음소거 기본값(`AUDIO_MUTED=true`, 부모 메시지로 해제)·첫 입력 resume·BGM 부모 소유·디코드·HTMLAudio 대체 재생 유지. 반환 객체에 `emit`·`stopAll`·`sound`·`audioContext`·`sampleBuffer` 추가 |
| `tools/sound_lab/index.html` → `sound-lab.html` | 시험 빌드 전용. 시험 빌드 `arcade.html`의 `<audio id="sfx_*">` 36개를 그대로 읽어 실제 `audio.js`로 재생 |
| `tools/build_current.mjs` | 레지스트리 `validate()` 실패 시 빌드 중단, 정식 빌드에 `status:'temp'` 있으면 빌드 중단, 정본 경로(`assets/audio/…`) 파일 없으면 중단. `sound-lab.html`은 시험 빌드에만 |

소스 종류: `legacy:sfx_*`(내장 36) · `synth:waterSplash`(코드 합성 1) · 정본 경로 `assets/audio/*.ogg|mp3|wav|m4a`(아직 0) · `null`(미등록 = 무음 + 집계) · 임시 시험음은 `status:'temp'` + `temp:`/`audio/temp/` 경로 + `license:'temp-test-only'`만 허용(현재 0).

항목 필드: `id, src, variants?, bus(sfx|ambient|ui|bgm), priority(0~3), maxVoices, cooldownMs(같은 음원 최소 간격), pitch[min,max], rate, volume, spatial{maxDist}|null, loop, quality(essential|decor), status(legacy|approved|temp|unregistered), license, exclusive?`.
이벤트 필드: `sound` + 선택 덮어쓰기 `volume, rate, pitch, cooldownMs, eventCooldownMs, duck[ms,factor], by{옵션:{값:{…}}}(예: weight light/heavy → 피치), ladder{param,step,max}(콤보 피치), legacy(기존 SFX 메서드)`.

## 2. 기존 샘플 36종 + 합성음 → 논리 ID → 이벤트 → 기존 메서드
| 샘플 | 형식 | 논리 ID (사용 이벤트 → 기존 SFX 메서드) |
|---|---|---|
| step_grass1 | mp3 | `move.step.grass` — player.step.grass (SFX.step) |
| step_grass2 | mp3 | `move.step.grass` — player.step.grass (SFX.step) |
| step_wood1 | mp3 | `move.step.wood` — player.step.wood (SFX.step) |
| step_wood2 | mp3 | `move.step.wood` — player.step.wood (SFX.step) |
| step_sand1 | mp3 | `move.step.sand` — player.step.sand (SFX.step) |
| step_sand2 | mp3 | `move.step.sand` — player.step.sand (SFX.step) |
| step_snow1 | mp3 | `move.step.snow` — player.step.snow (SFX.step) |
| step_snow2 | mp3 | `move.step.snow` — player.step.snow (SFX.step) |
| sleep | wav | `player.sleep` — player.sleep (SFX.sleep) |
| collect | mp3 | `reward.collect` — reward.collect (SFX.collect), reward.combo.cue (SFX.comboCue), reward.combo.cue.big (SFX.comboCue) |
| alert | mp3 | `enemy.alert.beep` — enemy.martian.alert (SFX.martianAlert) |
| glitch | mp3 | `machine.glitch` — enemy.circuit.alert (SFX.circuitAlert) |
| blankey | mp3 | `enemy.alert.ghost` — enemy.ghost.alert (SFX.ghostAlert) |
| bonk | mp3 | `move.bonk` — player.bonk (SFX.bonk) |
| clear | mp3 | `ui.stage.clear` — ui.stage.clear (SFX.clear) |
| correct | mp3 | `ui.correct` — ui.correct (SFX.correct) |
| hop | mp3 | `move.hop`, `combat.stomp.combo` — combat.stomp.combo (SFX.stomp), combat.bounce.nice (playSampleSfx 직접), enemy.hop (SFX.hop) |
| jump | mp3 | `move.jump` — player.jump (SFX.jump) |
| jumpy | mp3 | `move.enemy.jump`, `gimmick.spring` — enemy.jump (SFX.enemyJump), enemy.hermie.wake (SFX.hermieWake), gimmick.spring (SFX.spring) |
| land | mp3 | `move.land`, `gimmick.raft.warn` — player.land (SFX.land), gimmick.raft.warning (SFX.raftWarning) |
| owldash | mp3 | `move.dash`, `gimmick.saw` — enemy.owl.dash (SFX.owlDash), gimmick.saw (SFX.gimmickSaw) |
| owlrise | mp3 | `move.fly.rise`, `gimmick.fan` — enemy.owl.wake (SFX.owlWake), gimmick.fan (SFX.gimmickFan) |
| playerhurt | mp3 | `player.hurt` — player.death (SFX.death) |
| quiz | mp3 | `ui.quiz.open` — ui.quiz.open (SFX.quiz) |
| roach | mp3 | `enemy.alert.skitter` — enemy.roach.alert (SFX.roachAlert) |
| shell1 | mp3 | `combat.hit.shell` — combat.shell.hit (SFX.shellHit), enemy.robot.stun (SFX.robotStun) |
| shell2 | mp3 | `combat.hit.shell`, `machine.reboot` — combat.shell.hit (SFX.shellHit), enemy.robot.stun (SFX.robotStun), enemy.robot.reboot (SFX.robotReboot) |
| shellkick | mp3 | `move.skid`, `gimmick.pendulum` — player.skid (SFX.skid), enemy.martian.charge (SFX.martianCharge), gimmick.pendulum (SFX.gimmickPendulum) |
| stagestart | mp3 | `ui.stage.start` — ui.stage.start (SFX.stageStart) |
| stomp1 | mp3 | `combat.stomp` — combat.stomp (SFX.stomp) |
| stomp2 | mp3 | `combat.stomp` — combat.stomp (SFX.stomp) |
| stone1 | mp3 | `env.stone.crack`, `gimmick.crumble.warn`, `gimmick.blocks` — env.stone.crack (SFX.stoneCrack), gimmick.crumble.warning (SFX.crumbleWarning), gimmick.crumble (SFX.crumble), gimmick.blocks (SFX.gimmickBlocks) |
| stone2 | mp3 | `env.stone.break` — env.stone.break (SFX.stoneBreak) |
| strong | mp3 | `combat.hit.strong` — combat.strong.impact (SFX.strongImpact) |
| strongstart | mp3 | `combat.strong.charge`, `gimmick.flame` — combat.strong.start (SFX.strongStart), gimmick.flame (SFX.gimmickFlame) |
| wrong | mp3 | `ui.wrong` — ui.wrong (SFX.wrong) |
| (합성) waterSplash | 코드 | `env.water.splash` — env.water.splash (SFX.waterSplash) |

라이선스: 36종 모두 `license:'legacy-unknown'`(출처·라이선스 기록 없음). 합성음은 `synth-in-code`.

## 3. 소리가 나는 이벤트 (기존 값 그대로)
피치 범위 = 기존 `jitter(x)`(1±x)와 같은 균등 분포, 같은 `Math.random` 호출 순서(변형 선택 → 피치). 최소 간격은 기존 `minGapMs`와 같이 **음원(샘플)별**.

| 이벤트 | 논리 ID | 음원 | 볼륨 | 속도 | 피치 범위 | 최소 간격 ms | 기타 |
|---|---|---|---|---|---|---|---|
| player.jump | move.jump | jump | 0.54 | 1 | 0.98–1.02 | 35 | SFX.jump |
| player.land | move.land | land | 0.34 | 1 | 0.975–1.025 | 35 | SFX.land |
| player.bonk | move.bonk | bonk | 0.54 | 0.96 | 0.97–1.03 | 35 | SFX.bonk |
| player.skid | move.skid | shellkick | 0.52 | 1 | — | 35 | SFX.skid |
| player.step.grass | move.step.grass | step_grass1/step_grass2 | 0.16 | 1 | 0.94–1.06 | 60 | SFX.step, loud → .30 |
| player.step.wood | move.step.wood | step_wood1/step_wood2 | 0.16 | 1 | 0.94–1.06 | 60 | SFX.step, loud → .30 |
| player.step.sand | move.step.sand | step_sand1/step_sand2 | 0.16 | 1 | 0.94–1.06 | 60 | SFX.step, loud → .30 |
| player.step.snow | move.step.snow | step_snow1/step_snow2 | 0.16 | 1 | 0.94–1.06 | 60 | SFX.step, loud → .30 |
| player.sleep | player.sleep | sleep | 0.58 | 1 | 0.975–1.025 | 1400 | SFX.sleep |
| player.death | player.hurt | playerhurt | 0.68 | 0.94 | — | 35 | SFX.death |
| combat.stomp | combat.stomp | stomp1/stomp2 | 0.58 | 1 | 0.97–1.03 | 35 | SFX.stomp |
| combat.stomp.combo | combat.stomp.combo | hop | 0.3 | 1 | — | 0 | SFX.stomp, 콤보 단계 +0.12 (최대 2) |
| combat.bounce.nice | move.hop | hop | 0.42 | 1.5 | 0.96–1.04 | 0 | 직접 |
| combat.shell.hit | combat.hit.shell | shell1/shell2 | 0.62 | 1 | 0.955–1.045 | 35 | SFX.shellHit, 이벤트 간격 60 |
| combat.strong.start | combat.strong.charge | strongstart | 0.5 | 0.92 | — | 35 | SFX.strongStart |
| combat.strong.impact | combat.hit.strong | strong | 0.72 | 0.94 | — | 35 | SFX.strongImpact, BGM 덕 150/0.63 |
| combat.hit.strong | combat.hit.strong | strong | 0.72 | 0.94 | — | 35 | 직접 |
| enemy.hop | move.hop | hop | 0.4 | 1 | 0.96–1.04 | 60 | SFX.hop |
| enemy.jump | move.enemy.jump | jumpy | 0.4 | 1 | 0.965–1.035 | 35 | SFX.enemyJump |
| enemy.hermie.wake | move.enemy.jump | jumpy | 0.3 | 0.82 | — | 35 | SFX.hermieWake |
| enemy.owl.wake | move.fly.rise | owlrise | 0.48 | 1 | — | 35 | SFX.owlWake |
| enemy.owl.dash | move.dash | owldash | 0.46 | 1 | — | 35 | SFX.owlDash |
| enemy.roach.alert | enemy.alert.skitter | roach | 0.38 | 1.12 | — | 35 | SFX.roachAlert |
| enemy.ghost.alert | enemy.alert.ghost | blankey | 0.36 | 1.08 | — | 35 | SFX.ghostAlert |
| enemy.martian.alert | enemy.alert.beep | alert | 0.4 | 1.08 | — | 250 | SFX.martianAlert |
| enemy.martian.charge | move.skid | shellkick | 0.42 | 1.18 | — | 35 | SFX.martianCharge |
| enemy.robot.stun | combat.hit.shell | shell1/shell2 | 0.6 | 1 | 0.96–1.04 | 35 | SFX.robotStun |
| enemy.robot.reboot | machine.reboot | shell2 | 0.36 | 0.78 | — | 35 | SFX.robotReboot |
| enemy.circuit.alert | machine.glitch | glitch | 0.42 | 1 | — | 250 | SFX.circuitAlert |
| env.water.splash | env.water.splash | synth:waterSplash | 1 | 1 | — | 0 | SFX.waterSplash |
| env.stone.crack | env.stone.crack | stone1 | 0.58 | 0.98 | — | 35 | SFX.stoneCrack |
| env.stone.break | env.stone.break | stone2 | 0.68 | 0.92 | — | 35 | SFX.stoneBreak |
| gimmick.spring | gimmick.spring | jumpy | 0.62 | 1.08 | — | 60 | SFX.spring |
| gimmick.raft.warning | gimmick.raft.warn | land | 0.2 | 1.35 | — | 120 | SFX.raftWarning |
| gimmick.crumble.warning | gimmick.crumble.warn | stone1 | 0.24 | 1.46 | — | 130 | SFX.crumbleWarning |
| gimmick.crumble | env.stone.crack | stone1 | 0.32 | 1.35 | — | 120 | SFX.crumble |
| gimmick.saw | gimmick.saw | owldash | 0.15 | 1.35 | — | 900 | SFX.gimmickSaw |
| gimmick.pendulum | gimmick.pendulum | shellkick | 0.16 | 0.8 | — | 900 | SFX.gimmickPendulum |
| gimmick.fan | gimmick.fan | owlrise | 0.12 | 0.7 | — | 900 | SFX.gimmickFan |
| gimmick.flame | gimmick.flame | strongstart | 0.28 | 0.85 | — | 400 | SFX.gimmickFlame |
| gimmick.blocks | gimmick.blocks | stone1 | 0.18 | 1.35 | — | 250 | SFX.gimmickBlocks |
| reward.collect | reward.collect | collect | 0.55 | 1.1 | — | 40 | SFX.collect |
| reward.combo.cue | reward.collect | collect | 0.29 | 1.2 | — | 70 | SFX.comboCue, BGM 덕 155/0.64 |
| reward.combo.cue.big | reward.collect | collect | 0.38 | 1.52 | — | 70 | SFX.comboCue, BGM 덕 215/0.5 |
| ui.quiz.open | ui.quiz.open | quiz | 0.42 | 1 | — | 35 | SFX.quiz |
| ui.correct | ui.correct | correct | 0.55 | 1 | — | 35 | SFX.correct, BGM 덕 190/0.58 |
| ui.wrong | ui.wrong | wrong | 0.5 | 1 | — | 35 | SFX.wrong |
| ui.stage.clear | ui.stage.clear | clear | 0.62 | 1 | — | 35 | SFX.clear |
| ui.stage.start | ui.stage.start | stagestart | 0.48 | 1 | — | 35 | SFX.stageStart |

## 4. 미등록 후보 (src null · 무음 · `stats().unregistered[이벤트]` 집계)
Percy·J5 화염은 캐릭터별이 아니라 `element.fire.launch`/`element.fire.impact`(J5 방사는 `element.fire.breath`) 공유. 사망은 분류별(`death.enemy.normal`/`mechanical`/`spirit`), 무게(light/standard/heavy)는 이벤트 `by.weight`로 피치만 변경.

| 미등록 논리 ID | 버스 | 우선 | 품질 | 이벤트 |
|---|---|---|---|---|
| move.step.metal | sfx | 0 | 장식 | player.step.metal |
| move.step.stone | sfx | 0 | 장식 | player.step.stone |
| move.swim.stroke | sfx | 0 | 장식 | player.swim |
| move.slide.ice | sfx | 0 | 장식 | player.slide.ice |
| move.throw | sfx | 2 | 필수 | combat.throw |
| combat.hit.normal | sfx | 2 | 필수 | combat.hit |
| combat.block | sfx | 2 | 필수 | combat.block |
| combat.guard.break | sfx | 2 | 필수 | combat.guard.break |
| combat.knockback | sfx | 1 | 필수 | combat.knockback |
| death.enemy.normal | sfx | 2 | 필수 | enemy.death.normal |
| death.enemy.mechanical | sfx | 2 | 필수 | enemy.death.robot, enemy.death.mechanical |
| death.enemy.spirit | sfx | 2 | 필수 | enemy.death.spirit |
| element.fire.launch | sfx | 3 | 필수 | enemy.percy.fire, enemy.j5.fire, element.fire.launch |
| element.fire.impact | sfx | 2 | 필수 | enemy.percy.fire.impact, enemy.j5.fire.impact, element.fire.impact |
| element.ice.launch | sfx | 3 | 필수 | element.ice.launch |
| element.ice.impact | sfx | 2 | 필수 | element.ice.impact |
| element.magic.launch | sfx | 3 | 필수 | element.magic.launch |
| element.magic.impact | sfx | 2 | 필수 | element.magic.impact |
| element.electric.launch | sfx | 3 | 필수 | element.electric.launch |
| element.electric.impact | sfx | 2 | 필수 | element.electric.impact |
| element.laser.launch | sfx | 3 | 필수 | element.laser.launch |
| element.laser.impact | sfx | 2 | 필수 | element.laser.impact |
| element.fire.breath | sfx | 3 | 필수 | enemy.j5.fire.breath |
| element.laser.charge | sfx | 3 | 필수 | element.laser.charge |
| env.water.enter | sfx | 1 | 필수 | env.water.enter |
| env.wind.loop | ambient | 0 | 장식 | env.wind |
| env.rain.loop | ambient | 0 | 장식 | env.rain |
| env.drip | ambient | 0 | 장식 | env.drip |
| env.object.fall | sfx | 2 | 필수 | env.object.fall |
| gimmick.conveyor.loop | ambient | 0 | 장식 | gimmick.conveyor |
| gimmick.piston | sfx | 1 | 필수 | gimmick.piston |
| gimmick.door | sfx | 1 | 필수 | gimmick.door |
| gimmick.elevator | sfx | 1 | 필수 | gimmick.elevator |
| machine.hum.loop | ambient | 0 | 장식 | machine.hum |
| machine.steam | ambient | 0 | 장식 | machine.steam |
| machine.power.down | sfx | 3 | 필수 | machine.power.blackout |
| machine.power.up | sfx | 3 | 필수 | machine.power.restore |
| machine.alarm | sfx | 3 | 필수 | machine.alarm |
| reward.coin | sfx | 2 | 필수 | reward.coin |
| reward.fragment | sfx | 2 | 필수 | reward.fragment |
| reward.checkpoint | sfx | 2 | 필수 | reward.checkpoint |
| boss.intro | sfx | 3 | 필수 | boss.intro |
| boss.roar | sfx | 3 | 필수 | boss.roar |
| boss.hit | sfx | 3 | 필수 | boss.hit |
| boss.phase | sfx | 3 | 필수 | boss.phase |
| boss.defeat | sfx | 3 | 필수 | boss.defeat |
| ui.button | ui | 2 | 필수 | ui.button |
| ui.pause | ui | 2 | 필수 | ui.pause |


## 5. 믹서 규칙 · 초기 시험값
| 규칙 | 값 |
|---|---|
| 전체 동시 재생 상한 | 16 (`setVoiceCap`) |
| 장식(`quality:'decor'` 또는 `bus:'ambient'`) 상한 | 상한의 50% × 품질 계수 (16 → 8) |
| ID별 상한 | `maxVoices`(기존 기본 4, UI 2, 코골이 1·배타). 초과 시 같은 ID의 가장 오래된 소리를 끊음(장식은 품질 계수로 축소) |
| 같은 프레임 같은 ID | 8ms 이내 두 번째 요청은 합침(1회) |
| 같은 음원 최소 간격 | 기존과 동일(기본 35ms, 이벤트별 40~1400ms). 간격 안 요청은 합침 |
| 이벤트 그룹 간격 | `combat.shell.hit` 60ms(기존 `_shellLastAt`) |
| 우선순위 강탈 | 상한 도달 시 순위(우선순위×2 + 필수 1)가 가장 낮고 오래된 소리를 끊음, 새 소리 순위 이상일 때만. **장식은 강탈하지 않고 버림** |
| 거리 | `opts {x,y}` + `setCamera(()=>({x,y,width,height}))`. 화면 안 = 1, 화면 밖 장식 = 생략, 필수 = `1 − 거리/maxDist`, `maxDist` 넘으면 생략. 좌표 없는 호출(기존 전부)은 감쇠 없음 |
| 품질 연동 | `window.HOJA_QUALITY.factor('ambientSound')`(0~1)가 있으면 장식 상한에 곱함(typeof 가드, 미구현 시 1) |
| 일시 중지 | 페이지 숨김 시 자동 `suspend('hidden')`(AudioContext suspend), 보이면 resume. `suspend('pause')`/`resume('pause')`는 API만 제공 |
| 스테이지 종료 | `HOJA_SOUND.stopAll()` / `arcadeAudio.stopAll()` API 제공 |
| 통계 | `stats()` → `{active, peak, played, dropped, stolen, collapsed, offscreen, suspended, failed, voiceCap, qualityFactor, unregistered:{이벤트:수}, unknown, byId, voices}` |

## 6. Sound Lab (`sound-lab.html`, 시험 빌드 전용)
36 샘플 + 합성 물튀김 개별 재생(게임 `playSampleSfx` 경로)·반복 재생, 피치(0.5~2)·볼륨 슬라이더, 논리 ID 목록(상태 필터·재생), 이벤트 목록(상태 필터·발생 버튼), 실시간 믹서 통계, 미등록 이벤트 집계, 동시 재생 상한 입력, “한 프레임에 50개 발생” 버튼. `window.SOUND_LAB`(시험용 핸들).

## 7. 시험
`verification/phaseD/sound-registry.test.mjs`: 레지스트리 검증·동결 / 36 샘플 ↔ arcade 태그 ↔ 이벤트 / SFX 42개 메서드 → 등록 이벤트 / **기존 audio.js(fb699ee)와 1,500회 무작위 호출 비교: 재생 샘플·속도·볼륨·간격·`Math.random` 호출 수 완전 일치** / 미등록·알 수 없는 이벤트 무음+집계 / 가짜 AudioContext로 상한·ID별 상한·프레임 합침·쿨다운·이벤트 간격·콤보 단계·강탈·품질 계수·거리·일시 중지·stopAll / 실브라우저 Sound Lab(36 샘플 디코드·재생, 미등록 집계, 50개 동시 발생 시 상한 유지, 페이지 오류 0).
`verification/phase2c/audio.test.mjs`는 페이지와 같이 레지스트리·믹서를 먼저 로드하도록 로드 줄만 변경(단언 변경 없음).

## 8. 하지 않은 것 · 남은 것
- 새 음원 제작·승인·연결 없음(감독 측 별도). 미등록 48개 논리 ID는 무음.
- BGM 3곡·부모 BGM 제어(index/play) 변경 없음. 게임 내 덕킹은 기존대로 iframe의 음소거된 `#hojaBgm`에만 적용(실효 없음, D0 §8-1).
- 내장 36종 출처·라이선스 미확인(`legacy-unknown`).
- 기존 호출부는 좌표를 넘기지 않으므로 거리 감쇠·화면 밖 생략은 새 호출부(몬스터·기믹)가 `{x,y}`와 카메라 제공자를 연결할 때부터 적용. 게임 카메라 연결(`setCamera`)·일시정지 연동·스테이지 종료 `stopAll` 호출은 arcade.html 소유 작업과 함께 연결 필요(이번엔 arcade.html 스크립트 태그 2줄만 변경).
- 기존과 달라질 수 있는 점(의도): 8ms 안 같은 ID 중복, 동시 16 초과, ID별 상한 초과, 페이지 숨김 중 요청. 보통 플레이에서는 발생하지 않음(위 비교 시험).
- 환경 루프 1개 공유(`loop:true` 재생)는 루프 음원이 없어 미구현(레지스트리 필드만).
