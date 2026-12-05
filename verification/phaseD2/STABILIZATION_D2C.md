# D-2C 최종 안정화 — 회귀 2차 5단계 실패 2건의 근본 원인과 수정 (2026-12-05)

Scope (supervisor D-2C directive): root cause and fix of the two step-5 failures in regression run 2. Both also failed intermittently on the run 1 code (`3e3bceb`), and are fixed here even though they predate D-2.

1. Maker switching ×15: display object count mismatch (`maker-leak.test.mjs`).
2. Q17: picture texture object identity mismatch (`maker-texture-keys.test.mjs`).

Rules followed:
- Object creation, removal, async processing and cache lifecycle traced.
- Real leaks told apart from objects that exist only at the moment of measurement.
- No tolerance widened. A re-run pass is not counted as a fix.
- Each test repeated 20 times after the fix.
- No 5/15/30-minute runs during the investigation.
- The run 1 and run 2 FAIL and INVALID records are kept unchanged.

Diagnostic tools (repository, diagnostic only, not tests):
- `verification/phaseD2/stab/diag-maker-leak.mjs`: the same procedure as the switching test, plus a census of every display object and texture at each snapshot, and again 1.5 s later.
- `verification/phaseD2/stab/diag-cave-light.mjs`: hero path vs cave lantern light.

Raw diagnostic output is kept outside the repository (`.local-evidence/stab/`, git-ignored).

## 1. Maker switching ×15 — display objects 60 vs 59, textures 170 vs 169

### 1.1 What the extra objects were (census, 6 runs, original test input)

| Observation | Evidence |
|---|---|
| The extra objects appeared only in cycles where the hero stopped at x 537 or 543 (normally 487–508) | Census per cycle |
| In those cycles the water map's OWL changed from `owlIdle` to `owlFly`; 1–2 extra Rectangles (depth 17, one nearly transparent: the wake telegraph) were on screen; one hint light near x 560 was gone | Census diff vs cycle 2 |
| 1.5 s later the Rectangles were gone and the count was back to 59 (or 58: the owl had flown off and was hidden) | Second census |
| Owl rule (`js/enemies/owl.js`): wakes when `abs(dx) < 150` and `abs(dy) < 170`. The owl perches at x 656, so it wakes for hero x > 506 | Code |
| The test held keys for **wall-clock** times (300 + 900 + 200 ms). The hero's stop position therefore depended on frame timing: x 487–543, **straddling the wake threshold 506** | Census hero x |
| The test waited for the project title only. The game sets the new project before `startStage()` restarts the scene, so input could start while the **old scene** still ran, losing part of the hold time | `hojaMakerImport()`: `HOJA_MAKER_PROJECT` is set before `startStage()` |

**Not a leak.** Listeners, timers, animations, AudioContexts, the pool's live count and heap were all flat. The extra objects existed only at the moment of the snapshot.

### 1.2 The second source of variation: the dust pool

With position-driven input (§3), the hero's stop position became fixed (water map x 457–464), and a second, smaller variation remained: **3 hidden Rectangles** in one cycle (7 instead of 10).

- They carry `__hojaPoolKey` and are inactive: idle objects of the per-scene dust pool (`js/perf/pool.js`).
- A released pool object is hidden and kept in the display list for reuse. Their number is the **peak number of dust particles alive at once** in that scene, which depends on whether landing bursts overlap.
- The pool belongs to the scene (`scene.__hojaPools`). It is cleared on `shutdown`/`destroy`, and Phaser destroys the objects with the scene; the cap is 384.
- Objects **outside the pool were exactly 53 in every cycle**.

**Not a leak:** a bounded per-scene reuse pool. The original assertion ("children within cycles 1–3") mixed pool capacity with leaks.

### 1.3 Textures 169 → 170 (and 170 → 172)

The texture-key census showed the only named keys that appeared over time were `hoja_<frame>__caveDay`.

- They are created by `dayHojaTexture()` (`arcade.html`): a lazy cache of hero frames lit by a cave lantern.
- One is created the first time a given hero frame is shown inside lantern light (`lampIntensity > 0.005`). It is never re-created (`textures.exists` check).
- Upper bound: one per hero frame.

Which frames get lit, and in which cycle, is random because **in a Maker cave the lanterns are the built-in random cave's lanterns**:
- `CAVE_LAMPS` is filled by `hojaChooseCaveStage()` with a random seed when the game boots into a normal run.
- Maker mode never resets it.
- A Maker cave of 60×30 tiles (960×640 px) got 7 lanterns, mostly outside the map; a different set on every boot, the same within a boot.
- Whether one lands near the hero's path, and which animation frame shows there, varies.

**Not a leak:** a bounded lazy cache.

> **Finding for the supervisor (not changed in D-2C):** Maker cave maps draw lanterns (and use lantern light) taken from the boot-time random built-in cave, unrelated to the map. `CAVE_SECRET_WALLS` (false-wall facades) is read by the same cave set-up code and is filled the same way; whether it shows in Maker caves was **not checked**. What lanterns a Maker cave should have is a rendering and behaviour decision, so it is left for a separate decision.
>
> Supervisor decision (2026-12-05): registered as a separate defect in Notion, to be resolved in the new cave theme and lighting system integration phase, not in D-2C. Notion: "결함 등록 — Maker 동굴 맵에 기존 랜덤 동굴의 조명 좌표가 남음" (https://app.notion.com/p/42ddb6acf1ea818a9c16ced640317979).
>
> Stage design decision (2026-12-05): HOJA 2.0 uses hand-designed linear stages; random map generation is not used in the release game. Lantern and light positions come from Maker map data. The random cave's lantern generation is therefore not patched; the defect is resolved during that design transition. Separating random-map code from shared engine code (and removing only the unneeded generation code) is a later, separate step. Recorded in Notion "02. 게임 시스템 최종 설계".

## 2. Q17 — picture matched, texture object not the same (`same:false`)

### 2.1 What the test read
- Run 2 failure: project `F20-10` reported animation `..._anim6` at 6 fps, i.e. the **previous project F6's scene**.
- Baseline failure: `proj-A-4` after `proj-A-3`, same asset path.
- The test waited for the project title and the set of asset paths. When consecutive projects share a path, that condition is already true in the old scene, so the probe read the old scene's objects.
- Their texture still held the previous load's `Image`, while `HOJA_MAKER_IMAGES` already held the new one. Same data (`srcTail` equal), different object.

### 2.2 Why there was a new `Image` at all — the texture regeneration cause (product)

`hojaMakerPreload()` cleared `HOJA_MAKER_IMAGES` and decoded a **new `Image` for every path on every Play Test load**, even when the data was identical. `syncMakerAssetTextures()` (the D-1 Q17 fix) decides "picture changed?" by `Image` identity. So **every load deleted and re-created every Maker asset texture and animation**:
- counts were flat, so it was not a leak;
- but it was unnecessary decode and texture upload work on every load;
- and the map was empty and then refilled across `await`s, so it was half filled meanwhile.

## 3. Fixes

### 3.1 Product (`web/current/arcade.html`)

| Change | Effect |
|---|---|
| `hojaMakerPreload()` builds the new image map aside; an image whose source string is unchanged keeps its decoded `Image` (`__hojaSrc`); the map is swapped in only after every decode | Same picture, same path → same `Image` → texture kept. A changed picture (same path, new data) → new `Image` → texture replaced (Q17 kept). No half-filled map. If a restricted image fails to load, the import still aborts with the same message, and the previous map is now left intact instead of cleared |
| `syncMakerAssetTextures()` keeps a texture only if this stage uses its path **and** the `Image` is unchanged; it removes the Maker asset animations this stage does not use | "Only this project's Maker textures remain" and "old animation removed" hold as before. Textures in use are no longer re-created |

### 3.2 Tests
New helper `verification/phaseD/maker-scene-helpers.mjs`:
- **New-scene wait:** tag the running scene's objects before a load, then wait until the scene's display list holds none of them.
- **Position-driven input:** hold keys until the hero reaches a map position, not for fixed times.

`maker-texture-keys.test.mjs` (Q17):
- Waits for the new scene.
- All assertions unchanged.
- **Added:** A → A keeps the texture object (no regeneration). A → B, B → A and same-path-changed-picture loads keep nothing.

`maker-leak.test.mjs` (×15):
- Waits for the new scene; input is position-driven (jump at start and at x ≥ 330, release at x ≥ 420; the water map, where the snapshot is taken, must reach it).
- Unchanged: scenes, timers, animations, Maker textures, game/scene/input/keyboard listeners, AudioContexts (exact c2 = c5); window/document listeners; setInterval/setTimeout; pool live = 0; sound played; heap < 3 MB; no page errors; tweens/voices within cycles 1–3.
- Display objects, by lifecycle:

  | Before | Now |
  |---|---|
  | all display objects: c5 ≤ max(c1..c3) | objects **outside the pool: exactly equal in cycles 2, 3, 4, 5** (stricter); hidden pool objects = the pool's own free list and ≤ its cap, every cycle |

- Textures, by lifecycle:

  | Before | Now |
  |---|---|
  | all textures: c5 = c3 | all textures **except the lit-hero cache**: c5 = c3 (same check); lit-hero cache: ≤ one per hero frame, keys only `hoja_<frame>__caveDay`, entries never removed or re-created, every cycle |

  No numeric tolerance was widened. The only check no longer applied to the total is the one the census showed counts by-design state (the reuse pool and the bounded cache), and each of those now has its own exact check.

### 3.3 Minor UI (D-2 item)
- The sound tuning button moved from the top right (over the HUD remaining-time label) to the right side below the HUD bar and the help button (`top: 96px`). Test and restricted builds only.
- The preserved supervisor build `dist-supervisor-sound/` was not changed.

## 4. Verification

### 4.1 Each fixed test repeated 20 times (`verification/phaseD2/stab/repeat.sh 20`)
- Order: one test at a time, alternating, test build `dist-current-test` (game version 6091cc7659), under `caffeinate`, nothing else heavy alongside.
- Every run is recorded; failures are not retried. Raw: `verification/phaseD2/stab/repeat-results.jsonl`.

| Test | Runs | Passed | Time per run |
|---|---|---|---|
| `maker-leak.test.mjs` (Maker switching ×15) | 20 | **20** | 45–52 s |
| `maker-texture-keys.test.mjs` (Q17, 2 tests per run) | 20 | **20** (40/40 tests) | 24–33 s |

Observed across the 20 switching runs:
- Objects outside the pool: **53 in every cycle of every run**.
- Water-map stop position x 457–487; always below the owl wake threshold (506).
- Hidden pool objects: 6–10. Each cycle equals the pool's own free count.
- Lit-hero cache: 0 in 12 runs, 11–12 in 8 runs; per run it is constant or grows by at most 1 entry, within the frame bound.
- Textures except the lit-hero cache: constant within every run (161 in the 12 runs without cache entries, 156 in the 8 with). The per-boot difference goes together with the boot-time random cave; its exact cause was not investigated, and the assertion compares cycles within one run.
- No blocked loads.

Observed across the 20 Q17 runs:
- A → A kept the texture object in every run (`kept` 1, 1).
- A → B kept nothing (0).
- Texture totals were constant within each run (149 or 156 per boot).
- The old animation was removed and only `..._anim20` remained, every run.

### 4.2 Related Maker / texture / sound regressions (single run, after rebuilding all three builds)
- Files: `compat-browser`, `cave-fov-size`, `vfx-restricted`, `quality-invariance` (phaseD); `maker-leak-d2` (×25), `theme-decor`, `spike-direction`, `sound-replace` (tuner moved), `quality-invariance-d2` (phaseD2).
- Result: **23/23 PASS**.

### 4.3 Full regression run 3
Same script, same order, single run (2026-12-05 12:07 → 13:18), under `caffeinate`, nothing else heavy alongside. Log: `verification/phaseD2/run3/regression-d2.log`. Run 2's records were moved unchanged to `verification/phaseD2/run2/` first.

- **15 of 16 steps PASS.** Step 5 (where run 2 failed) passed 71/71; step 10a (D-1 ×15, D-2 ×25) passed.
- **Step 10b FAIL:**
  - 5 min VALID; 15 min VALID.
  - The 30-minute run's harness process ended after about 11 min 40 s with no result (only the Node crash footer was kept). Cause not established.
- A diagnostic 30-minute run (not combined) was VALID, 60/60 samples; the failure did not reproduce.
- The harness now records page/browser lifecycle events and reports ABORTED with the error instead of dying silently; no pass criterion changed.
- Details: `verification/phaseD/D2_REPORT.md` §3.3.

So the two D-2C defects are fixed and verified (20/20 each, related 23/23, step 5 PASS in run 3). Regression run 3 as a whole is **not** a full PASS, because of the 30-minute long run.

### 4.4 Long-run decision
The supervisor directive leaves re-running the 5/15/30-minute runs to the fix's effect on resource lifecycles. The long run plays one Maker map and continues after each death; each continue restarts the scene, and each scene start calls the changed `syncMakerAssetTextures()`. Because the fix changes the texture lifecycle on that path, the long runs were **re-run** inside regression run 3 (supervisor approved this decision, 2026-12-05).

### 4.5 Long-run supplementary verification (separate record)
By supervisor directive, the 5/15/30-minute runs were re-run once with the hardened harness. Pass criteria and conditions are unchanged, and the other 15 regression steps were not repeated. Result: **all three VALID**, 0 harness events, 0 page errors. Records: `verification/phaseD2/d2c-longrun/`. Run 3's step 10b stays recorded as FAIL; the cause of that 30-minute stop is still not established (no events could be recorded then, and it did not recur in 2 further 30-minute runs).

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
