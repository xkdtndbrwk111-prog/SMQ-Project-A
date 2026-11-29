# Arcade animation investigation — work in progress, not release-ready

2026-11-29. Do not deploy this candidate before teacher confirmation and the remaining checks below.

## Source identity and cause

The GAS editor head and the deployed version 425 `Game.html` both had SHA-256 `e0fa5382da58ea5ef8fb86e2a5544109549f39a381bf2a4f8df2db0516eebfb1`. The extracted arcade source in versions 406, 423, 424 and 425 and the archived 2.0 source has the same SHA-256 `a764872219d6e244e21ed17c79e4c3a9ccc891274fddc89575d1735752f8ee9d`. This establishes that frame counting predates the recent optimization; it does not establish which commit originally introduced it, or prove the teacher's symptom has only this cause. The teacher identified version 406 as a likely normal-speed reference. Its Game.html SHA-256 is `4ac5c4efc985c4c5d08f10a4410a48d7b49070c30fb10651a0c78cec6b3ecfc6`. A separately stored 2026-10-15 arcade source has exactly the same animation divisor expressions. Neither the 406 code nor this archive defines a frame-rate-independent wall-clock reference: the speed depends on the browser refresh rate used. The exact physical display and refresh rate under which it was previously experienced as normal remain unknown.

In `HojaScene.updateEnemies`, `e.step` increments per scene update and drives frame selection of various enemies and flying question balloons. It also drives movement and AI, so changing that counter itself is unsafe. Hoja's own sprites use Phaser animations with their own time-based frame rates. `build_candidate.py` builds a *provisional isolated candidate* from the exact 425 head: it introduces a separate visual step based on the existing scene delta, leaving `e.step`, physics, AI and Hoja animation code in place. The chosen reference of 60 updates/s below is an explicit interpretation of the 406 constants at 60 updates/s, not proof of the original physical display rate.

## Browser measurement

macOS Chrome, isolated mock GAS and catalog; requestAnimationFrame was replaced in the child frame with a timer to control pacing. The requested rate is not a physical display refresh rate; timer overhead made the actual rates lower. Per-frame durations below are medians of consecutive texture changes for the longest sampled enemy of that texture, with resets filtered out; random stage spawns mean not all types are present in every run. This is a short gameplay sample, not an exhaustive test.

| Build | Requested / actual FPS | Martian patrol | Roach run | Flying question balloon |
|---|---:|---:|---:|---:|
| 406 | 60 / 54.0 | not sampled | 112.5 ms | 186.3 ms |
| 406 | 120 / 95.8 | not sampled | 63.1 ms | 104.9 ms |
| 425 | 60 / 57.0 | 157.0 ms | 104.5 ms | 174.6 ms |
| 425 | 120 / 107.1 | 83.3 ms | not sampled | 92.4 ms |
| Candidate, phase preserved | 30 / 26.4 | not sampled | 110.9 ms | 157.3 ms |
| Candidate, phase preserved | 60 / 54.6 | 149.9 ms | not sampled | 167.8 ms |
| Candidate, phase preserved | 120 / 106.4 | 150.0 ms | 101.0 ms | 166.5 ms |
| Candidate, phase preserved | 144 / 133.1 | 150.3 ms | not sampled | 166.5 ms |

The 406 measurements used its real parent launch path and synthetic local question data. Other rows used the current parent launch path and a local mock catalog. Timer scheduling and world load differ, and no production data or services were used.

No browser page errors were recorded in these samples. At low FPS visible texture changes are quantized to frame intervals; the 30-request sample actually achieved 26.1 FPS, so these measurements cannot prove exact 30/60/120/144 physical-display behavior. The initial candidate (before preserving spawn phase) had Hoja idle medians 188.1 / 167.8 / 165.7 ms at the 30 / 60 / 120 requested rates; the original 425 measurements were 173.3 and 167.7 ms at 60 and 120 requested. These short, non-identical samples are not a full Hoja regression. The original 60-FPS source values are 6 frames/s for Hoja idle, 12 walk, 14 run; these were not changed.

## Provisional source-derived periods

These are milliseconds per animation frame if the existing update-count constants are interpreted at exactly 60 updates/s. They are not historical playback measurements. State transitions, velocity-based jump frames, and stationary balloon remain governed by their existing logic. Robot damage flashing and Hermie shell flip are presentation phases, not separate sprites.

| Type / state | Existing updates per frame | 60-update/s interpretation, ms |
|---|---:|---:|
| JUMPY idle | 18 | 300 |
| OWL perch / fly | 18 / 5 | 300 / 83.3 |
| HERMIE crawl / shell flip | 13 / 2 | 216.7 / 33.3 |
| ROACH run | 6 | 100 |
| BLANKEY float | 10 | 166.7 |
| MARTIAN charge / patrol / idle | 3 / 9 / 14 | 50 / 150 / 233.3 |
| ROBOT move / idle / damage flash | 8 / 16 / 4 | 133.3 / 266.7 / 66.7 |
| CIRCUIT fast / normal / idle | 4 / 7 / 16 | 66.7 / 116.7 / 266.7 |
| BALLOONEY flying | 10 | 166.7 |

## Reproduction and audit

`build_candidate.py <exact GAS head Game.html> <candidate Game.html>` refuses any other input hash. `verify_candidate.py <base Game.html> <extracted arcade HTML>` independently executes the inserted transformations against the extracted inner source, checks exact anchor counts, reverses the visual-only changes to byte-for-byte equality, confirms deterministic output and rejects a modified base. The preliminary candidate SHA-256 was `13aaca75f90e70bc88b9695ddb201560430a48c2315aae773da893836dfda07f`. After preserving per-enemy initial frame phase, deterministic builds produced `333381776c832d26242a28ed757ff2a820b1fe9848a3d319a89fa71c41f38079`. This is an investigation artifact, not an approved release hash. The prior release-candidate audit and its historical hashes were not modified.

`measure_browser.cjs` and `measure_archived.cjs` are isolated sampling harnesses for the current and 406 parent launch paths, respectively. It requires a local mock server on port 8794, local question-bank fixtures, Phaser, Playwright and Chrome via `HOJA_WORK_ROOT`, `HOJA_PHASER`, `HOJA_PLAYWRIGHT` and optionally `HOJA_CHROME`; it does not contact the production GAS backend. Its requested frame pacing is simulated.

The original natural-navigation regression `verify_arcade_question.py` passed entry and left/right movement, but repeatedly fell in one area and ended `ARCADE_PLAYER_QUESTION_NOT_REACHED`. It did not reach the question and is not a pass. This observation alone does not establish a candidate regression; a separate fixture teleported the player onto an actual balloon and passed collision, an OX correct answer, countdown freeze/resume, intro restart and SFX request checks. This fixture is `verify_question_fixture.py` and does not establish natural navigation or audible hardware output.

Representative `sci5-s2-heat-common` solo and two-player team browser tests passed (2 flows; the team test checks question presentation, not a complete match). An isolated cache test passed 29 units / 899 questions, direct and pinned relay retrieval, and reload without downloads; mock-local services only. Raw timing summaries are in `browser-measurements.json`. A 3-second-per-stage test using the QA stage-start API observed texture changes from all 9 spawned types; see `stage-samples.json`. It did not exercise all states, combat, natural progression or verify physical motion.

## Outstanding — no completion claim

- Confirm the historical device/display rate if an exact previously experienced wall-clock rate is required; version 406 itself varies with FPS, so do not claim one unique measured historical rate.
- Exercise every ground, flying and underwater enemy, attack/hit states, balloon collisions, quiz close/resume, all stages, end and wrong-answer review in actual gameplay. Verify Hoja motions, movement, jumping, physics, timers, memory and frame degradation.
- Verify pause/resume, low-FPS timing and timestamp accumulation, then run required single/team/arcade/QR/cache/statistics regressions and existing optimization checks. Run 30/60/120/144 controlled intervals and real browser/display tests where feasible, documenting limitations.
- Complete release candidate audit and teacher real-use confirmation before any production deployment. This branch must not be merged or deployed as a finished fix.
