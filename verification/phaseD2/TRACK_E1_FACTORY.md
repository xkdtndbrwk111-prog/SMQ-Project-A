# Track E-1 — Factory terrain and background on HOJA Factory v0.39 (2026-12-07)

Scope: **terrain and background only**. No factory gimmicks (conveyor, piston, furnace, blackout, cranes …), no physics values, no gameplay rules, no new or restyled graphics.
Status: **restricted local development only — not release-complete.** The Factory v0.39 files are `restricted_local` (release licence not yet classified), so the factory theme still works only in the local restricted build, exactly as before.

## 1. Implemented

### 1.1 What changed
| File | Change |
|---|---|
| `web/current/js/registry/hoja-registry.js` | `themes.industrial` now uses the approved v0.39 graphics: `requiresPack: 'factory'`, `skin.pack: 'factory'`, `groundAtlasId: 'factory:variant/industrial_ground_{set}'`, `platformIds` (left/mid/right), 4 `backgrounds` variants, `defaultBackground: 'mixed'`, `parallaxTest` (the only place the test ratios are written). The third-party interim fields (`interimPackSets`, `groundCompose`, `groundPieceId`, `platformId`, `background: industrial:background/brick_bg`) are removed from this skin. New `packs.factory` entry (`assetRegistry: true`, names no files): `factory:*` ids resolve through `window.HOJA_ASSETS` (`textureFor`/`textureUrl`), and `packInstalled` reads the restricted hook's `packs.factory`. `skinFiles` returns `groundSheet`, `platform` and `backgroundLayers`. `validate()` checks background variants against the factor table |
| `web/current/arcade.html` | `hojaSkinBackground()` builds the 3 v0.39 parallax layers through the same screen-space TileSprite path and update loop as the seasonal themes (the single tinted brick TileSprite is gone). **Fallbacks removed:** a missing skin background layer or platform piece now throws (`스킨 배경 누락` / `스킨 발판 누락`); the grassland engine art and the default platform art are never substituted. The ground sheet already threw when missing |
| `tools/maker_compat/maker.html` | Loads `js/registry/hoja-assets.js` (needed to resolve `factory:*`). Preloads the skin ids when the skin's own pack (`factory`) is installed and the third-party decor ids only when `industrial` is installed. The ground-sheet cache key follows the skin pack (`skinGround_factory_<set>`). **Fallback removed:** when factory art is not (yet) available, Maker draws a neutral grey box with a dashed red outline ("art missing") instead of the old default terrain. The theme notice now names v0.39 |
| `tools/build_current.mjs` | The restricted build copies the third-party files for the skin only while a skin still uses the `industrial` pack. The factory skin's files come from the existing `factory` pack copy. Result: the restricted build no longer contains the third-party terrain/platform/background files (659 → 606 restricted files). Release and test builds are unchanged in rule: no restricted files |
| `tools/current-test-probe.mjs` | Test-only accessors `sceneRef()`, `stageRef()`, `makerImagesRef()` on `HOJA_TEST_PROBE` (test builds only; verified absent from `dist-current`) |
| `verification/phaseD2/factory-terrain-e1.test.mjs` (new) | Focused browser test (§2) |
| `verification/phaseD2/factory-e1-collision-baseline.json` (new) | Collision and connection-piece baseline **captured from the pre-E-1 build** (§2.1). Not regenerated or edited since capture |
| `verification/phaseD2/factory-terrain-e1-results.json` (new) | Summary of the last passing run |
| `verification/phaseA/integration.test.mjs` | Expectations of the A-4 industrial path changed (§2.3) |

### 1.2 Graphics used (all v0.39, asset registry pack `factory`, `restricted_local`)
| Use | Logical id | File (pack-relative) |
|---|---|---|
| Ground (shared autotile, `GROUND_ATLAS` 17×7 cells, 272×112) | `factory:variant/industrial_ground_{steel,hazard,rust,girder}` | `variants/industrial_ground_<set>.png` |
| One-way platform left / right end | `factory:variant/industrial_platform_<set>_{left,right}` | `variants/industrial_platform_<set>_{left,right}.png` |
| One-way platform middle | `factory:scene/{steel,hazard,rust,girder}` | `scene/industrial_platform_<set>_middle.png` |
| Background `mixed` (default; 기존 종합 공장) | `factory:scene/parallax_{far,machines,supports}` | `scene/parallax_*.png` (768×288) |
| Background `pipe`, `power`, `furnace` (registered, not selectable yet) | `factory:scene/{pipe,power,furnace}_{far,machines,supports}` | `scene/<variant>_*.png` |

The material ids `steel/hazard/rust/girder` map 1:1 to v0.39 files. Before E-1 they mapped to third-party stand-ins (`hazard`→concrete, `girder`→tech).

### 1.3 Test values
In one place only: `hoja-registry.js` → `themes.industrial.skin.parallaxTest = { status: 'test_value', x: [0.15, 0.35, 0.62], terrain: 1, y: [0, 0, 0] }`.
- x = horizontal parallax ratio relative to terrain (terrain = 1.00). Source: Notion 04 v0.39 test values 15/35/62/100%, equal to the asset repo scene manifest `controls.parallax`. **Not a confirmed design value.**
- y = 0: vertical parallax is not designed, so the layers stay vertically fixed. No other new number was introduced; the cover sizing reuses the seasonal background code.

### 1.4 Compatibility
- Saved maps keep `theme: 'industrial'` and `industrialTerrainSet` with the **same meaning** (material id). Old maps load unchanged and now render v0.39 art. Unknown or missing set → `defaultTerrainSet` (`steel`), as before. No JSON field was added or renamed.
- Collision is unchanged: identical static bodies for all 4 materials, compared against the pre-E-1 build and against the same map as `grassland` (§2.1).
- The theme still requires a locally installed restricted pack, now `factory` (`node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>`) instead of `industrial`. Without it, Maker shows the theme as unavailable, keeps the data, and the game refuses the map (A-4 "restricted pack absent" test still passes).
- Maker "공장 장식" decor stamps (`industrial:props/*`, `machinery/*` …) are **unchanged** and still third-party (`industrial` pack). They are out of E-1 scope (§3).

## 2. Tested (2026-12-07, focused tests only; no full regression, no long runs)
Builds: `dist-current` `e97b536eb1`, `dist-current-test` `a4fc6f2a63`, `dist-current-restricted` `0f9c3bc286` (local, git-ignored).

### 2.1 `factory-terrain-e1.test.mjs` — PASS (1/1)
One Maker project (ground floor, raised 6×6 block, 1-high strip, 1×1 block, two one-way platforms incl. a 1-wide one), run for each material and once as `grassland`:
1. **Collision baseline:** captured once (2026-12-05) from a pre-E-1 restricted build made from an export of commit `0f4a2d0` (`E1_WRITE_BASELINE=1`). Not regenerated since. The file was set read-only before the final runs.
2. Collision for **steel, hazard, rust, girder** = baseline, and = the same map under `grassland` (4 solid + 2 one-way bodies, world bounds).
3. Ground connection pieces in the game = baseline. **Maker editor pieces = game pieces** (12 cells: outer/inner corners, walls, strip ends, 1×1).
4. Ground sheet texture `hojaSkinGround_factory_<set>` comes from `restricted/factory/variants/industrial_ground_<set>.png`. Platform left/mid/right come from the v0.39 files in §1.2. 2 skin platform strips are drawn.
5. Background = 3 layers `parallax_far/machines/supports.png` with xFactor `[0.15, 0.35, 0.62]`, yFactor `[0,0,0]`, all visible. The old single brick background object is absent.
6. **No third-party terrain/platform/background file is loaded or requested** (Maker and game network requests and decoded images), and the restricted build no longer contains those files.
7. **No fallback:** with `factory:scene/parallax_far` removed at runtime, rebuilding the background throws `스킨 배경 누락: factory:scene/parallax_far`. The pre-fix build failed this check: it silently switched to the grassland layers `bgSky…bgForeground`.
8. No page errors (Maker and game).

Screenshots (restricted art; never committed): `.local-evidence/e1-factory/{maker,play}-{steel,hazard,rust,girder}.png`.

### 2.2 Related tests
| Test | Result |
|---|---|
| `verification/phaseA/integration.test.mjs` (incl. A-4 industrial path, restricted-pack-absent, no external requests) | PASS 5/5 |
| `verification/phaseD2/theme-decor.test.mjs` | PASS 4/4 |
| `verification/phaseD/compat-browser.test.mjs` | PASS 3/3 |
| `verification/phaseD/quality-invariance.test.mjs` | PASS 2/2 |
| `verification/phaseD/asset-registry.test.mjs` (with `HOJA_ASSETS_DIR`; incl. generator `--check`, release builds without restricted bytes/hook/paths) | PASS 14/14 |
| `verification/phaseA/registry-guards.test.mjs` | **6/7: 1 FAIL**, see §3.1 (release output, leak guard and production-build guards PASS) |
| `node tools/restricted/guard.mjs dir dist-current` / `dir dist-current-test` | PASS (no restricted assets) |
| Test probe / restricted hook in `dist-current` (`sceneRef`, `makerImagesRef`, `HOJA_TEST_PROBE=`, `HOJA_RESTRICTED_LOCAL=`) | none found |
| `privacy.mjs`, `guard.mjs repo`, `scan_history.mjs origin/develop..HEAD` | run before push (see commit) |

### 2.3 Changed expectations (and why)
`verification/phaseA/integration.test.mjs`, A-4 industrial path (restricted build): the expectations described the third-party skin that E-1 replaces.
- `imageCache` key `skinGround_industrial_rust` → `skinGround_factory_rust`
- `info.skin` `{pack:'industrial', set:'rust'}` → `{pack:'factory', set:'rust'}`
- `info.skinBackground.visible === true`, `info.bgLayers === 0` → `info.skinBackground === null`, `info.bgLayers === 3` (single brick backdrop → 3 parallax layers)
- `groundSheets` `['hojaSkinGround_industrial_rust']` → `['hojaSkinGround_factory_rust']`

All other assertions (Maker/game piece identity, 1 platform strip, 2 decor stamps, ROBOT, no errors, saved JSON holds logical ids only) are unchanged. No assertion was weakened or removed.

## 3. Unresolved / NOT RUN / decisions needed

### 3.1 Registry check needs a track-A change (not done here: `tools/registry/**` is track A's)
`tools/registry/check_registry.mjs` lines 56–62 add **every** skin id to the third-party audit (`industrial ... in audited pack`, 16×16 PNG). The skin ids are now `factory:*`, so `registry-guards.test.mjs` "registry is consistent …" fails with 19 entries `industrial factory:…: no file undefined in audited pack`. Needed change:
- add skin ids to the third-party audit only when `sk.pack === 'industrial'` (decor ids stay);
- check `factory:*` skin ids against the asset registry instead (entry exists, `restricted_local`, size 272×112 for ground sheets, 16×16 platform pieces, 768×288 background layers).
The test assertion was left unchanged (not loosened). Until the change lands, this one test is expected to fail on this branch.

### 3.2 Remaining old-graphics paths (reported, not changed)
- **Maker "공장 장식" decor tab** still offers the third-party `industrial:*` stamps (toolbox, boiler …). Under the new rule (old Maker graphics leave the active palette), they should be retired or replaced by v0.39 objects. That is an objects step, not terrain/background.
- **Off-grid terrain** in a factory map (non-integer x/y/w/h, or custom terrain) is drawn with the generic default terrain art in Maker and game, as before E-1. The rule forbids fallback to old art, but which canon art (or refusal) applies to off-grid factory terrain needs a decision.
- The factory map still runs on the `grassland` engine theme, so engine-theme extras such as the grassland street lamps still appear (visible in the screenshots). Registering a real `factory` engine theme belongs to the shared theme step (THEMES_SURVEY §4-1).

### 3.3 Not done (later steps)
- Per-map background choice (`mixed/pipe/power/furnace`): no Maker field exists in the design yet. All maps use `mixed`; the other 3 variants are registered in the skin only.
- Animated background sprites on the machines layer (fans, gears, furnace fire, valve, gauge, lamps; v0.39 scene manifest `sprites`) and background light flicker are not drawn: the static layer PNGs only.
- All factory gimmicks, emissive/blackout, factory monsters, thrown objects (THEMES_SURVEY §3).

### 3.4 NOT RUN
Full regression, long runs, other phases' tests, real low-end device checks, release licence classification of v0.39.

### 3.5 Decisions needed
1. Confirm or replace the parallax test values (x 0.15/0.35/0.62; no vertical parallax).
2. Whether to add the per-map background choice (field name, Maker UI) and when.
3. Off-grid factory terrain: which art, or refuse (§3.2).
4. Retire the third-party factory decor stamps from the Maker palette (§3.2).
5. Release licence classification for Factory v0.39 (needed before the theme can leave restricted local).
