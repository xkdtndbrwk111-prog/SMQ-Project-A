# HOJA 2.0 Phase D — D-2 최종 보고 (2026-12-05)

Branch `hoja2/phase-d` (on D-1 `5809122`…`1928462`). **Work-branch commits and push only. No develop/main merge or production deploy: on hold until separate supervisor approval.**
**Supervisor decision 2026-12-05: D-2C stabilization finally approved** (`verification/phaseD2/D2C_APPROVAL_REQUEST.md` §6).
- Run 3's FAIL record and the unresolved 30-minute stop stay preserved.
- No further long runs.
- Real low-end device verification moves to pre-release verification.
- Future testing is focused per feature, not a full regression and long runs for every small change.

Figures are headless Chrome + SwiftShader (software GL) measurements: **not student-device FPS**, for before/after comparison only. Real low-end Chromebook and tablet: **NOT RUN** (no device available).

Status labels (supervisor mid-review §6):

| Label | Meaning |
|---|---|
| **정본 등록** (canon registered) | Registered in the asset/sound registry from the canonical repository |
| **제한 로컬 구현** (restricted-local implemented) | Works only in the local restricted build; **not release-complete** |
| **정식 구현** (release implemented) | Works in the release build |
| **시험 완료** (tested) | Covered by automated tests that passed in regression run 2 |
| **배포 가능** (deployable) | Release build + tested + licence cleared. **Nothing in D-2 is declared deployable: deployment awaits supervisor approval** |
| **BLOCKED** | Canonical files or decisions missing; no substitute made |
| **NOT RUN** | Not executed (reason given) |

D-2 approval is **separate** from the full HOJA 2.0 release approval (supervisor, 2026-12-05). Underwater and factory are **required before release** and are a separate next phase (§6).

## Commits (this branch, after D-1)

| Commit | Content |
|---|---|
| `fa1b1f7` | R4: asset registry split into runtime (shipped) and full (tools) profiles from one generator run |
| `0d3abcf` | R5 (D-2A): sound channels and situation table; canonical audio intake (64 sounds, asset repo `94965e2`) |
| `65c7d91` | D-2B/C/D/E: graphics intake, C07 theme Goal house, P29 respawn VFX, C06-2 spike directions |
| `23a9615` | D-2 review: sound playback restraint, revive/checkpoint cues, per-request Goal house log, underwater finding |
| `3e3bceb` | D-2F: perf matrix (decoration scene × 5 levels × 3, normal/mass160 high+auto × 3), R4 load comparison |
| `99b53df` | Supervisor sound decisions: PT002 pipe, SP118B water in/out, same-attack impact rule, live tuning tool |
| `8b09d9e` | Regression fixes: long-run validity, log privacy filter, R5 pack expectation; run 1 preserved; theme survey |
| (this report) | Final report, regression run 2 log and results, Notion links |

---

## 0. Summary — items for the supervisor

| # | Item | Status |
|---|---|---|
| 1 | Regression run 1: steps 5, 6 and 14 **FAIL**. Records kept unchanged (§3.1) | Causes fixed; not re-counted as PASS |
| 2 | Regression run 2 (all fixes applied, single run) | **15 of 16 steps PASS. Step 5 FAIL** (2 of 71 tests: `maker-leak` ×15 and Q17 `maker-texture-keys`). Both are intermittent defects that also occur on the run 1 code (§3.2). Not re-run into a PASS; not fixed in this scope |
| 3 | Long runs 5/15/30 min: run 1 data **contaminated by system sleep**, preserved separately, not read as FPS drops. Run 2 redone under `caffeinate` with validity checks | Run 2: 5 / 15 / 30 min all **VALID** (caffeinated; clocks agree; max interval deviation 15 ms), FPS 35.1–36.9 / 33.6–36.0 / 30.3–33.0, 0 errors |
| 4 | Adaptive quality: **no measured FPS gain per level** in software GL. Decoration, weather, tweens drop per level (§4.1) | Recorded as is; thresholds and conditions unchanged |
| 5 | Underwater: engine has **no underwater theme** (not only a Maker gap). Factory: third-party interim skin, HOJA v0.39 unused | Required before release; next phase (§6, `THEMES_SURVEY.md`) |
| 6 | T01/T02/T04 graphics packages | **BLOCKED** (no files or records; no substitutes) |
| 7 | Canonical sounds and graphics in D-2 | **Restricted-local only**, not release-complete |
| 8 | Live sound tuning tool for supervisor play | Ready: `dist-supervisor-sound/`, guide `verification/phaseD2/SOUND_TUNER_GUIDE.md` (§2.4) |

## 1. Work items and status

| Item | What | Status |
|---|---|---|
| R4 registry split | Runtime registry shipped 204,886 → 111,281 B (gzip 43,371 → 17,045); transferred 852,435 → 758,830 B | 정식 구현 · 시험 완료. **Size reduction only** — load times unchanged within spread (3 runs each, FPS 36.5–37.7 vs 36.8–37.6); no speed improvement claimed |
| R5 canonical audio (64) | Sound channels (BGM / ambient / SFX / UI), situation table, canonical intake with hashes | 정본 등록 · 제한 로컬 구현 · 시험 완료 |
| R6 graphics intake | `verification/phaseD2/GRAPHICS_INTAKE.md`: per-package status; REJECTED items not re-included | 정본 등록 (RESTRICTED · REVIEW/READY per item); T01/T02/T04 **BLOCKED** |
| D-2C C07 Goal house | Theme Goal house applied per scene request; verified per request against its own theme | 제한 로컬 구현 · 시험 완료 for **5 themes** (grassland, autumn, tropics, winter, cave). Underwater house: 정본 등록 only, engine unsupported. "5-theme PASS", **not 6** |
| D-2D C06-2 spike directions | 4-direction hazard rotation (rule implemented, public spike art) | 정식 구현 · 시험 완료 (`spike-direction.test.mjs`) |
| D-2E P29 respawn VFX | Played in `respawnNow()` | 제한 로컬 구현 · 시험 완료 |
| Sound playback restraint | Loop keep, positioned loop attenuation, same-attack impact rule (§2) | 정식 구현 (mixer) · 시험 완료; canonical sounds themselves restricted-local |
| Revive / checkpoint cues | `player.revive` RT430, `reward.checkpoint` SP094 | 제한 로컬 구현 · 시험 완료 |
| PT002 / SP118B replacement | Supervisor decision (§2.2) | 제한 로컬 구현 (public: old sounds unchanged) · 시험 완료 |
| Live tuning tool | Test / restricted builds only (§2.4) | Test-only tool · 시험 완료. **Not a release feature** |
| D-2F performance and stability | Perf matrix, leak, long runs (§4) | See §4 |

## 2. Sound

Details: `verification/phaseD2/SOUND_PLAYBACK.md`. The 64 canonical sounds are kept; none re-synthesised, replaced or newly selected.

### 2.1 Restraint
- One blow, one impact sound: collapse within 60 ms only for the **same blow** key. Different attacks, important boss attacks, hazard warnings and learning feedback are never collapsed.
- Ambient: a playing loop is kept, never doubled; positioned loops attenuate by camera distance every frame.
- Decorative particles stay silent.

### 2.2 Replacements (supervisor decision)
- Pipe travel → **PT002** (was `SFX.hop()`).
- Entering and leaving water → **SP118B** (was `SFX.waterSplash()`).
- Exactly one sound per event: the canonical sound where served (restricted local), otherwise the old sound (public/test). Never both, never none (`sound-replace.test.mjs`).
- Normal jump and water-technique sounds unchanged.
- Note: at the pipe, the old `SFX.hop()` consumes one `Math.random` (pitch jitter) and the canonical sound consumes none. Gameplay identity across quality levels is tested within one build, so it is unaffected.

### 2.3 Still REVIEW
Seven `CANON_REVIEW` items (saw, landing, fruit, map clear, owl dash, spring, crumble) keep the old sounds, pending a supervisor decision.

### 2.4 Live tuning tool (for supervisor play)
- Per sound: volume gain, minimum interval, simultaneous voices, temporary mute.
- Channel volume: BGM, ambient, game SFX, UI.
- Reset to defaults; JSON export/import (`HOJA_SOUND_TUNING` v1, with registry base values).
- Mixer settings only; injected only into test builds; absent from release (step 11, `sound-replace.test.mjs`).
- **Ready to play:** start `node tools/serve_dist.mjs dist-supervisor-sound 18211` from the repository root, then open `http://127.0.0.1:18211/maker-compat.html` → [새 프로젝트] or load a map → [플레이].
- Canonical sounds play only in the Maker Play Test: by the existing design, restricted content is enabled only on Maker pages.
- Button "🔊 사운드 조정" at the top right. Usage: `SOUND_TUNER_GUIDE.md`.
- `dist-supervisor-sound/` is a git-ignored snapshot of the restricted build (local only; never publish). The server listens on 127.0.0.1 only.
- Smoke check (1280×800 and 1024×768): canonical sound plays (played +1, unavailable 0), panel opens with 98 sound rows, no page errors.

## 3. Full regression

Script `verification/phaseD2/regression-d2.sh` (directive §9 order, single run, a failing step does not stop later steps and is never re-run into a PASS).

### 3.1 Run 1 (2026-12-04 → 05) — kept as recorded

Log: `verification/phaseD2/run1/regression-d2.log` (account paths replaced by placeholders; the raw log is kept outside the repository).

| Step | Result | Cause | Fix (applied before run 2) |
|---|---|---|---|
| 1, 2, 3a, 3b, 4, 7, 8, 9, 10a, 11, 12, 13 | PASS | — | — |
| **5** D-1 tests | **FAIL** | `asset-registry.test.mjs` still expected 3 missing packs; R5 added the restricted `audio` pack (4) | Expectation updated with the reason recorded (not weakened) |
| **6** D-2 tests | **FAIL** | Privacy assertion found account paths **in the regression log itself** (stack traces written raw into `regression-d2.log`) | The script writes its log through a path scrubber; the raw run 1 log is kept outside the repository |
| 10b long runs | PASS (exit code) but **INVALID** | System sleep during the 15-min run (last samples 2.8, 14.7 FPS); step took 30,400 s for 50 min of runs. The 30-min run had no clock fields | Harness records wall / monotonic / page / game clocks and sample interval, marks INVALID on a gap; runs under `caffeinate`. Data preserved in `run1/`, **not interpreted as FPS drops** |
| **14** personal data | **FAIL** | Same log as step 6 | Same |

### 3.2 Run 2 (all fixes applied)

2026-12-05 09:12 → 10:36 (local time), single run under `caffeinate`, nothing else heavy alongside. Log: `verification/phaseD2/run2/regression-d2.log` (written through the path scrubber; moved there unchanged before run 3, together with run 2's long-run and decoration-perf results).

| Step | Result | Detail |
|---|---|---|
| 1 builds (release, test, restricted) | PASS | |
| 2 module order | PASS | |
| 3a asset registry `--check` | PASS | |
| 3b sound canon `--check` | PASS | |
| 4 existing regression (phase4e/A/B/C) | PASS | 88/88 |
| **5 D-1 tests (phaseD + phase2c)** | **FAIL** | **69/71**: `maker-leak.test.mjs` (children: cycle 5 = 60 vs cycles 1–3 = 59) and `maker-texture-keys.test.mjs` Q17 (picture data matched, `srcTail` equal, but the texture's source image was not the same object as the project's image: `same:false`) |
| 6 D-2 tests (phaseD2) | PASS | 43/43 (fixed since run 1) |
| 7 Maker save/load/Play Test round trip | PASS | |
| 8 quality-level gameplay identity | PASS | 6/6 |
| 9 decoration load perf (one run per level) | PASS | FPS high 47.0, medium 47.7, low 47.4, minimal 49.8, auto 50.6; p95 33.4 ms; 0 errors |
| 10a repeated switching leak (D-1 ×15, D-2 ×25) | PASS | 2/2: the same `maker-leak.test.mjs` that failed in step 5 passed here, in the same run |
| 10b long runs 5/15/30 min | PASS · **VALID** | §4.3 |
| 11 release build has no test code (including the tuner) | PASS | |
| 12 restricted asset leak | PASS | |
| 13 tracked files + unpublished history | PASS | |
| 14 personal data / credentials | PASS | (fixed since run 1) |

**Step 5 analysis (diagnostic only; these re-runs are not combined with run 2's result).** Each file was re-run on the current build and on the run 1 code (`3e3bceb`, built in a separate worktree):

| Test | Run 1 code `3e3bceb` | Current build |
|---|---|---|
| `maker-leak` ×15 | 1 of 8 runs failed: **same symptom** (children 60 vs 59) | 2 of 8 failed (children 60 vs 59) |
| `maker-texture-keys` Q17 | 1 of 8 runs failed: **same symptom** (`same:false`, other image) | 3 of 8 failed |

- Both are **intermittent, timing-dependent defects that already exist in the run 1 code**. They are not new defects of the sound/tuner change.
- Run 1 happened to pass both.
- The current failure rate looks a little higher, but 8 runs each cannot settle whether it really is. This is not claimed either way.
- Root causes are not established. Leak: one extra display object at the cycle 5 snapshot, while listeners, timers, VFX pool, audio and heap did not grow. Q17: the shown picture is correct, but the image object identity differs.
- **Follow-up (not done in this scope):** root-cause both and make the tests deterministic **without weakening the assertions**, then re-run the full regression.
- A bisect build (run 1 code + new mixer + tuner, without the arcade.html sound call sites) also failed once in 3, with textures 170 vs 169 at cycle 5.
- Diagnostic logs are kept outside the repository (`.local-evidence/`, git-ignored).

### 3.3 Run 3 — after the D-2C stabilization fix (2026-12-05 12:07 → 13:18)

Single run under `caffeinate`, nothing else heavy alongside. Log: `verification/phaseD2/run3/regression-d2.log` (also `verification/phaseD2/regression-d2.log`). Root causes and fixes of run 2's step 5 failures: `verification/phaseD2/STABILIZATION_D2C.md`.

| Step | Result | Detail |
|---|---|---|
| 1, 2, 3a, 3b | PASS | |
| 4 existing regression | PASS | 88/88 |
| **5 D-1 tests** | **PASS** | 71/71 (run 2: 69/71) |
| 6 D-2 tests | PASS | 43/43 |
| 7, 8, 9 | PASS | 8: 6/6 |
| 10a switching leak (D-1 ×15, D-2 ×25) | PASS | 2/2 |
| **10b long runs 5/15/30 min** | **FAIL** | 5 min **VALID** (FPS 32.8–36.8, heap 12.86 → 13.43 MB, display objects 107, 0 errors). 15 min **VALID** (FPS 30.9–36.2, heap 12.83 → 13.60 MB, display objects 108–110, 0 errors). **30 min: no result.** The harness process ended after about 11 min 40 s; the only kept line was the Node crash footer `Node.js v24.21.0`, because the script kept only the last output line. Cause **not established** |
| 11, 12, 13, 14 | PASS | |

**Run 3 = 15 of 16 steps PASS, step 10b FAIL.** This is not changed by the diagnostic below.

**30-minute failure, diagnostic only (not combined with run 3):**
- One 30-minute run on the same build with the harness unchanged and the full output kept (`.local-evidence/stab/longrun30-diag/`, git-ignored): **VALID**, 60 of 60 samples, FPS 29.9–35.0, heap 12.82 → 13.79 MB, display objects 108–110, 153 continues after death, 0 page errors. The failure **did not reproduce**, so its cause stays open.
- What the code shows: the harness's play loop (key presses) had no error handler. If the game page or browser closed or crashed, the rejected key press would end Node with an unhandled rejection, exactly the footer-only output. A failed sample read is the other path. Which one happened, and whether the browser or the game caused it, is unknown.
- Harness change so a future failure leaves its cause (no pass criterion changed):
  - `perf-longrun.mjs` records page crash, page close, browser disconnect, play-loop error and unhandled rejection as `events`, and always prints a result. A run that stops early is **ABORTED** (never VALID) with the error, and exits 1. Paths in the error text are masked as `<repo>` and `<home>`.
  - `longrun-d2.sh` keeps each run's full output in `.local-evidence/longrun/` (git-ignored).
  - Checked: a normal 1-minute run is VALID, and a run whose browser is killed is ABORTED with "game page closed → browser disconnected → sampling aborted".
- Long runs with the new harness: see the supplementary verification below.

**D-2C long-run supplementary verification (supervisor directive, separate record; 2026-12-05 13:58 → 14:49).** The 5/15/30-minute runs were re-run once, in sequence, with the hardened harness at `15da49d`. Pass criteria and measurement conditions are unchanged. The other 15 regression steps were not repeated, and nothing else ran alongside. Records: `verification/phaseD2/d2c-longrun/` (results and full output). **This does not change run 3's step 10b FAIL.**

| Run | Validity | Samples | FPS (min–max) | p99 max | Stalls > 100 ms / > 250 ms | Heap first → last (max) MB | Display objects | Continues | Harness events | Page errors |
|---|---|---|---|---|---|---|---|---|---|---|
| 5 min | **VALID** | 10/10 | 31.4–37.5 | 66.7 ms | 6 / 0 | 12.99 → 13.63 (13.63) | 108–110 | 28 | 0 | 0 |
| 15 min | **VALID** | 30/30 | 23.3–36.0 | 116.7 ms | 24 / 0 | 12.71 → 13.59 (13.59) | 108–110 | 95 | 0 | 0 |
| 30 min | **VALID** | 60/60 | 32.3–36.8 | 83.4 ms | 6 / 0 | 12.85 → 13.76 (13.81) | 106–108 | 171 | 0 | 0 |

- Sample intervals were 29,989–30,015 ms in every run. The largest clock difference (wall vs monotonic vs page) was 12.1 ms, against a 2,000 ms limit.
- Quality level: minimal (30 min: low and minimal).
- The hero moved in every sample (distinct x positions 10 / 29 / 54).
- 15 min: only the **first sample** (0–30 s) was low: FPS 23.3, p99 116.7 ms, 9 stalls over 100 ms. From 1 minute on it was 29.2–36.0. The cause was not investigated; it is recorded as observed, not interpreted.
- Software GL (SwiftShader): **not student-device FPS**. Real low-end devices: NOT RUN.

## 4. Performance and stability (software GL, relative only)

### 4.1 Adaptive quality per level — decoration scene (winter, restricted build, 3 runs each)

| Level | FPS | Mean frame ms | p95 ms | Display objects | Visible weather | Tweens | Sound voices | Heap MB | Stalls >100 ms |
|---|---|---|---|---|---|---|---|---|---|
| high | 50.1–51.1 | 19.6–20.0 | 21.7–23.3 | 339–343 | 46 | 164–174 | 3–4 | 13.5–14.3 | 0 |
| medium | 49.5–51.9 | 19.3–20.3 | 20.0–23.3 | 294–299 | 32 | 120–125 | 3 | 13.3–13.7 | 0 |
| low | 50.2–52.3 | 19.2–20.0 | 21.7 | 253–266 | 18 | 83–85 | 3 | 13.2–13.8 | 0 |
| minimal | 49.3–52.1 | 19.2–20.3 | 20.0–23.3 | 223–237 | 7 | 60–65 | 3–5 | 13.0–13.9 | 0 |
| auto (stayed high) | 50.4–52.1 | 19.2–19.9 | 21.7–23.3 | 340–348 | 46 | 166–175 | 3 | 13.6–13.8 | 0 |

- **FPS and frame time did not improve with lower levels** in this environment: differences are within run-to-run spread. This is reported as measured.
- What does drop per level: display objects (about −33 %), visible weather particles (46 → 7), tweens (about −63 %).
- Sound voices stay at about 3 at every level (ambient loops are kept, not doubled).
- Thresholds and test conditions were not changed.
- Whether the reductions help on real low-end GPUs: **NOT RUN** (no device). Follow-up on real GPUs and student devices.
- Normal map: FPS 37.8–38.8 (high) / 37.3–38.5 (auto). mass160: 40.5–42.1 (high) / 41.2–41.7 (auto).

### 4.2 Leak / repeated switching
Maker Play Test restarted 15 times (D-1) and 25 times (D-2) with ambient loops. Listener counts stay fixed, one waterfall loop is kept, and `player.revive` plays once per respawn. Result in run 2: PASS (2/2, step 10a). The same D-1 leak file also failed once in step 5 of the same run (intermittent; §3.2).

### 4.3 Long runs 5 / 15 / 30 min (run 2)
Auto quality, restricted local build, Maker map, harness continues after death. Each run under `caffeinate -ims` (released on exit). Validity is checked per 30 s sample: interval ±3 s; wall / monotonic / page / game clocks within 2 s; frame gap < 2 s.

| Run | Validity | Samples | Real elapsed (wall / monotonic) | Game time | Max interval deviation | Max game–wall per sample | FPS (min–max) | Stalls >100 ms | Heap first → last MB | Display objects | Quality levels reached | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 5 min | **VALID** | 10 | 300.0 / 300.0 s | 300.0 s | 8 ms | 19.9 ms | 35.1–36.9 | 2 | 12.81 → 13.41 | 107–109 | low/minimal | 0 |
| 15 min | **VALID** | 30 | 900.0 / 900.0 s | 900.0 s | 9 ms | 32.1 ms | 33.6–36.0 | 1 | 13.51 → 14.35 | 107–109 | low/minimal | 0 |
| 30 min | **VALID** | 60 | 1800.0 / 1800.0 s | 1800.0 s | 15 ms | 34.5 ms | 30.3–33.0 | 4 | 12.66 → 13.68 | 109–111 | medium/minimal | 0 |

- No sleep or measurement gap. Display objects and heap stay flat. Pool reuse is 98.8–99.8 %.
- The lower FPS of the 30 min run is a different run, not a decline within a run: first sample 30.3, last 31.9.
- Run 1's contaminated data stays in `verification/phaseD2/run1/` and is not used for any figure here.
- Harness negative control (checked when the harness was changed, before run 2): an injected 3 s gap is marked INVALID ("frame gap 2966.5 ms").

## 5. Release / test build separation (checked 2026-12-05 and in run 2 steps 11–12)
- Release `dist-current`:
  - no test probe, Sound Lab, decor/spike probes or tuning code (grep);
  - no restricted assets (guard PASS);
  - no `restricted/` directory.
- Test `dist-current-test`: test probe and tuner present; no restricted assets (guard PASS).
- Restricted local `dist-current-restricted` (git-ignored):
  - 723 restricted files (vfx 81, common 199, factory 301, audio 64);
  - restricted content enabled only on Maker pages.
- Supervisor snapshot `dist-supervisor-sound/`: git-ignored. Added to `.gitignore` right after the folder was first created, before any `git add`; it was never staged.

## 6. Underwater and factory — required before release (next phase)

Survey: `verification/phaseD2/THEMES_SURVEY.md`; Notion "수중·공장 테마 구현 조사 (2026-12-05)". Final themes are 7: Forest, Autumn Forest, Tropics, Winter, Underground, **Underwater**, **Factory**.

- **Underwater:**
  - the engine has no theme, the shared registry has no entry, and the game validator rejects `theme: underwater`;
  - reusable: the swim system (zones), swimming monsters, C03–C07 underwater variants, Goal house, coral lamp;
  - needed: whole-map underwater mode, kept separate from water areas inside a normal theme (reuse the swim rules; no redesign); Maker, JSON and K3 compatibility; terrain, background and decoration (T01/T02/T04 **BLOCKED**);
  - the whole-map underwater rules and ambient sound need a decision.
- **Factory:**
  - `industrial` is a grassland skin over a third-party interim pack, and HOJA Factory v0.39 (301 PNG) is unused;
  - not implemented: conveyor, piston, gears and steam, door, lift, crane and button, furnace, valve and gauge, blackout and emissive layers, parallax, monster glow, thrown objects;
  - build these on the existing Arcade physics + `HOJA_GIMMICK` runtime (no separate physics engine);
  - the licence classification needs a check before release.

## 7. NOT RUN / BLOCKED / not done
- Real low-end Chromebook and tablet: **NOT RUN** (no device). Software GL figures are not student-device FPS.
- Missing canonical graphics packages: **BLOCKED**. Searched the asset repository, local disk, Drive and Notion: no files, manifest or approval record. No substitutes made. Detail: `verification/phaseD2/GRAPHICS_INTAKE.md` §1.

  | Package | Use |
  |---|---|
  | `HOJA_T01_terrain_themes_v0.2.zip` | Theme terrain: forest, autumn, tropics/underwater sand, winter, underground |
  | `HOJA_T02_vertical_parallax_v0.3.zip` | Forest and autumn parallax backgrounds (name only in the VFX ledger) |
  | `HOJA_T02_cave_underwater_v0.4.zip` | Underground and underwater backgrounds (name only in the VFX ledger) |
  | `HOJA_T04_cave_decoration_v0.5.zip` | Stalactites, stalagmites, crystals (name only in the VFX ledger) |
  | `HOJA_T04_underwater_decoration_v0.3.zip` | Seaweed, anchovy school (no record) |

  Each needs: the files, a manifest (file list, SHA-256, size), frame size/count/ms, anchor and ground contact, scale, layer/parallax ratio, collision link, licence classification, and the supervisor approval record.
- Minor UI improvement (recorded, not fixed during the regression, per supervisor): the tuning button at the top right of the test build partly covers the HUD remaining-time label. Test builds only; release unaffected.
- 7 `CANON_REVIEW` sounds: pending decision.
- Restricted-local features (canonical audio, C07 houses, P29, revive/checkpoint cues, PT002/SP118B): **not release-complete**. Licence classification is needed before release.
- develop/main merge and production deploy: **not done** (awaiting supervisor approval).

## 8. Test expectations changed by new features (reasons)
- `phaseD/compat-browser.test.mjs`: the "future schema" refusal test used `schemaVersion` 6102. D-2D now uses 6102 for real (spike directions, `prop:spike_direction`, only when a map uses it), so the test's "unknown future" version moved to 6103 (`65c7d91`). The assertions are unchanged in strength: refusal names the version and the missing feature, and existing maps validate as before.
- `phaseD/sound-registry.test.mjs` (Sound Lab browser): `enemy.death.robot` is canonical since R5, so it counts as `unavailable` in the test build.
- `phaseD/asset-registry.test.mjs`: 4 missing packs with the R5 audio pack (run 1 step 5).
- `phaseD2/theme-decor.test.mjs`: every Maker Play Test builds a grassland scene before the map's theme, so each house request is checked against its own scene's theme (a double-wrapped counter fixed).
- `phaseD2/sound-browser.test.mjs`: impacts collapse only for the same blow, so the check emits with blow keys.
- `phaseD/maker-leak.test.mjs`, `phaseD/maker-texture-keys.test.mjs` (D-2C): the tests wait for the new scene and drive the hero by map position. Display objects and textures are checked per lifecycle: objects outside the pool are exactly equal from cycle 2 on, and the pool and the lit-hero cache each have their own exact check. Q17 gained the "same picture keeps its texture" assertion. Reasons, and why this is not a widened tolerance: `verification/phaseD2/STABILIZATION_D2C.md` §3.2.
- None weakened. Details: `SOUND_PLAYBACK.md` §5.

## 9. Records
- Notion, Phase D page: https://app.notion.com/p/42ddb6acf1ea81c68042c9a8a367ce0b
- Notion, underwater and factory survey: https://app.notion.com/p/42ddb6acf1ea812581ccea1c61b509a5
- Notion, "01. 현재 개발 상태 및 다음 작업": Phase D section added (2026-12-05).
- D-2C stabilization: `verification/phaseD2/STABILIZATION_D2C.md`; Notion defect page (Maker cave lights from the random cave): https://app.notion.com/p/42ddb6acf1ea818a9c16ced640317979
- Supervisor tuning build: `dist-supervisor-sound/` (local, git-ignored), kept separately from the regression builds. Guide: `verification/phaseD2/SOUND_TUNER_GUIDE.md`.
