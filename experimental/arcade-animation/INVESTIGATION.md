# Arcade animation investigation — work in progress, not release-ready

2026-11-29. Do not deploy this candidate before teacher confirmation and the remaining checks below.

## Source identity and cause

The GAS editor head and the deployed version 425 `Game.html` both had SHA-256 `e0fa5382da58ea5ef8fb86e2a5544109549f39a381bf2a4f8df2db0516eebfb1`. The extracted arcade source in versions 423, 424 and 425 and the archived 2.0 source has the same SHA-256 `a764872219d6e244e21ed17c79e4c3a9ccc891274fddc89575d1735752f8ee9d`. This establishes that frame counting predates the recent optimization; it does not establish which commit originally introduced it, or prove the teacher's symptom has only this cause. The archived 1.0 game found in the repository is a different SUPER MARIO QUIZ implementation; a known-good HOJA 1.0 arcade and its original measured rate remain unverified.

In `HojaScene.updateEnemies`, `e.step` increments per scene update and drives frame selection of various enemies and flying question balloons. It also drives movement and AI, so changing that counter itself is unsafe. Hoja's own sprites use Phaser animations with their own time-based frame rates. `build_candidate.py` builds a *provisional isolated candidate* from the exact 425 head: it introduces a separate visual step based on the existing scene delta, leaving `e.step`, physics, AI and Hoja animation code in place. The chosen reference of 60 updates/s below is an explicit provisional interpretation of the source constants, not a measured historical reference.

## Browser measurement

macOS Chrome, isolated mock GAS and catalog; requestAnimationFrame was replaced in the child frame with a timer to control pacing. The requested rate is not a physical display refresh rate; timer overhead made the actual rates lower. Per-frame durations below are medians of consecutive texture changes for the longest sampled enemy of that texture, with resets filtered out; random stage spawns mean not all types are present in every run. This is a short gameplay sample, not an exhaustive test.

| Build | Requested / actual FPS | Martian patrol | Roach run | Flying question balloon |
|---|---:|---:|---:|---:|
| 425 | 60 / 57.0 | 157.0 ms | 104.5 ms | 174.6 ms |
| 425 | 120 / 107.1 | 83.3 ms | not sampled | 92.4 ms |
| Candidate | 30 / 26.1 | 153.0 ms | 110.3 ms | 162.9 ms |
| Candidate | 60 / 57.0 | 150.4 ms | not sampled | 166.7 ms |
| Candidate | 120 / 107.0 | 149.9 ms | 101.1 ms | 167.6 ms |
| Candidate | 144 / 125.5 | 149.7 ms | not sampled | 166.8 ms |

No browser page errors were recorded in these samples. At low FPS visible texture changes are quantized to frame intervals; the 30-request sample actually achieved 26.1 FPS, so these measurements cannot prove exact 30/60/120/144 physical-display behavior. Hoja idle median measured 173.3 ms and 167.7 ms before, 188.1 / 167.8 / 165.7 ms after at the 30 / 60 / 120 requested rates respectively; these short, non-identical samples are not a full Hoja regression. The original 60-FPS source values are 6 frames/s for Hoja idle, 12 walk, 14 run; these were not changed.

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

`build_candidate.py <exact GAS head Game.html> <candidate Game.html>` refuses any other input hash. `verify_candidate.py <base Game.html> <extracted arcade HTML>` independently executes the inserted transformations against the extracted inner source, checks exact anchor counts, reverses the visual-only changes to byte-for-byte equality, confirms deterministic output and rejects a modified base. Two builds produced candidate SHA-256 `13aaca75f90e70bc88b9695ddb201560430a48c2315aae773da893836dfda07f`. This is an investigation artifact, not an approved release hash. The prior release-candidate audit and its historical hashes were not modified.

`measure_browser.cjs` is the isolated sampling harness. It requires a local mock server on port 8794, local question-bank fixtures, Phaser, Playwright and Chrome via `HOJA_WORK_ROOT`, `HOJA_PHASER`, `HOJA_PLAYWRIGHT` and optionally `HOJA_CHROME`; it does not contact the production GAS backend. Its requested frame pacing is simulated.

## Outstanding — no completion claim

- Obtain or identify an independently known-good HOJA arcade version and measure original playback periods; do not treat the 60-update interpretation as verified.
- Exercise every ground, flying and underwater enemy, attack/hit states, balloon collisions, quiz close/resume, all stages, end and wrong-answer review in actual gameplay. Verify Hoja motions, movement, jumping, physics, timers, memory and frame degradation.
- Verify pause/resume, low-FPS timing and timestamp accumulation, then run required single/team/arcade/QR/cache/statistics regressions and existing optimization checks. Run 30/60/120/144 controlled intervals and real browser/display tests where feasible, documenting limitations.
- Complete release candidate audit and teacher real-use confirmation before any production deployment. This branch must not be merged or deployed as a finished fix.
