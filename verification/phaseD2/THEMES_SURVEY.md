# HOJA 2.0 — Underwater and factory theme implementation survey (2026-12-05, read-only)

Basis: supervisor's additional instructions (final themes, 7 in total: Forest, Autumn Forest, Tropics, Winter, Underground, **Underwater**, **Factory**. Both themes are **required before official release**). This survey changed no code or builds. It was done read-only while the D-2 full regression was running.
Sources: working branch `hoja2/phase-d` (`3e3bceb`), Notion "04. 테마별 지형·기믹·그래픽 정본", "03. 몬스터·보스·변신 정본", "07. 사운드 정본", asset registry (`tools/registry/hoja-assets-full.js`).

> This is **not a D-2 regression**. It is an implementation gap between the existing engine (D-0 baseline) and the HOJA 2.0 design (the supervisor's own comparison matches). D-2 approval is separate from approval of the full HOJA 2.0 release.

## 1. Current layer status

| Layer | Underwater | Factory |
|---|---|---|
| Game engine theme (`js/world/themes.js`) | **None** (grassland, autumn, tropics, winter, cave) | **None**. `industrial` is a skin over the `grassland` engine (physics, weather, water identical) |
| Shared registry (`hoja-registry.js` `themes`) | **None**. `resolveMapTheme('underwater')` → "등록되지 않은 테마입니다" ("unregistered theme") | `industrial`: `status: local_dev`, `distribution: restricted_local_only`, `requiresPack: industrial` |
| Maker theme choice | None | Shown only in local development (restricted pack installed) |
| JSON save/load | Game validator **rejects** it (`theme-decor.test.mjs`) | `theme: industrial` + `industrialTerrainSet` saved; load fails without the restricted pack (by design) |
| Graphics in use | — | **Third-party restricted pack** `Pixel_Platformer_Factory_and_Industrial_Tileset_v1.0` (interim terrain made by combining single tiles; inner corners missing). **The approved HOJA Factory v0.39 is not used** |
| Asset registry (canonical) | 29 items: C03 platform, C04 brick and fragments, C05 pipe and spring, C06 saw/pendulum/spikes 4 directions/drop trap, C07 house, coral lamp (long and short, emissive), vending machine 6 states | `factory` pack 301 PNG (Factory v0.39): terrain 16, objects 83, hazards 20, lights 3, backgrounds 27, actors 80 (7 monster types + Hoja blackout eyes), projectiles 3, particles 7 |

## 2. Underwater — what exists that can be reused

| Item | Current | Gap |
|---|---|---|
| Swimming system | Only inside water objects with `waterType: swim` in Maker maps (`hojaSwimZones`): WASD swimming, escape jump, wall collision, bubbles, swimming camera, B-8 underwater ghost crop | No setting that makes the **whole map** a swim zone. Must separate "whole map underwater" from "water area inside a normal theme" (supervisor). Reuse the swim rules and physics; no redesign |
| Underwater monsters | `ai.js` `swim()` (stays in its zone and turns at the edges), catalog `OCTI`, `DIVER` (`move:'swim'`) | Zone search assumes `swimZones`, so a whole-map-underwater rule needs a zone definition. Notion 03's underwater recommendations and Penguin's underwater room phase are later work |
| Goal house | C07-3 `common:c07/house/underwater` registered; `theme-decor.js` applies it automatically once a theme exists | Theme registration only |
| Lighting and decoration | C07-1 coral lamp (6 frames at 5 fps, emissive) registered | No connection to lamp placement or engine. **T04 (seaweed, anchovy school) BLOCKED** |
| Terrain and background | C03, C04, C05, C06 underwater variants registered | **T01 (tropical/underwater sand terrain), T02 (cave/underwater background) BLOCKED**. No substitute graphics until the canonical ones are secured |
| Sound | Canonical SP111 (water techniques and effects, including Hoja's underwater water bolt), SP118B (entering/leaving water: replacement decided by the supervisor) | Ambient sound for whole-map underwater is undecided (no approved sound; not added) |
| Old-version compatibility | — | Theme key `underwater` is new. Following the K3 contract it needs a `requiredFeatures` entry (old clients show a "newer version required" message) |

## 3. Factory — gaps against the approved design (Notion 04 v0.7–v0.39)

| Design item | Approved graphics (v0.39) | Engine/Maker |
|---|---|---|
| Terrain steel/hazard/rust/girder, 272×112 autotile | `factory:scene/{steel,hazard,rust,girder}`, `variant/industrial_ground_*`, platform left/right | Uses the interim third-party tile combination. Needs switching to `groundAtlasId` (the slot is already designed) |
| Conveyor (32 frames, belt and roller in sync) | conv1–3, convE1–3 | **Not implemented** |
| Fan (3 blades, acceleration) | fan, rotor 24 frames | The existing `fan` gimmick (wind) exists; factory graphics not connected |
| Piston (warning 0.8 s / slam 0.12 / hold 0.7 / return 1.8 / cycle 6 s, test values) | pbase/phead/pshaft/pAmber/pRed | **Not implemented** |
| Gears, steam, discharge | gearL/S/LED/Mount, steam, nozzle, electL/R/electric | **Not implemented** (steam P25/P53 and sparks P52 are VFX-ledger candidates) |
| Iron door, lift, horizontal crane, comma-key button | door*, lift*, crane*, variant/crane_platform_* (Base/Moving/Emissive), *_toggle_* | **Not implemented** |
| Furnace (stop → discharge → cool 5 s → safe, once) | furnace*, molten*, fire*, stream* | **Not implemented** |
| Valve, pressure gauge, warning lights, emergency lights | valve/valveRot, gauge*, beacon*, lampEmergency/lampOn | **Not implemented** |
| Blackout (bodies hidden, only Hoja's eye silhouette, robots' own glow kept, HUD normal) | Emissive layers, `actor/hojaE` | **Not implemented** (only a reserved `__hojaEmissive` skip exists in `arcade.html`) |
| Parallax backgrounds, 4 types (15/35/62/100%) | background 27 | Single brick background (third party). Maker per-map background choice planned |
| Monsters: Rocket Cherry, Robot, Circuit, Gum Bot, Robo Totem, Geralt, Armand (blackout glow) | actor 80 | Robot and Circuit exist as general enemies. Glow, Gum Bot, Robo Totem, Geralt and Armand still to come (Phase C/E) |
| Thrown objects, heavy/light/rotating (distance, speed and landing test values) | fx/heavy, light, rolling + dust/sparks | **Not implemented** |
| Display scale: Hoja 1×, everything else 2× | — | To verify at integration time |

The supervisor said no separate physics engine is needed: all of the above can be built on the existing Arcade physics plus the `HOJA_GIMMICK` runtime (the same structure as saw, pendulum, fan, flame, spike_head and stepping_blocks).

## 4. Proposed next steps (separate development phase; no new rules decided here)

1. **Shared:** register `underwater` and `factory` as engine themes, Maker choice, JSON save/load, K3 `requiredFeatures` (old-version compatibility).
2. **Underwater A:** whole-map underwater mode (whole-map swim zone reusing the existing swim rules), swimming monster zones, C03–C07 underwater variants plus Goal house and coral lamps.
3. **Underwater B (after the canonical assets arrive):** T01 terrain, T02 background, T04 seaweed and anchovy school.
4. **Factory A:** switch to the HOJA v0.39 terrain atlas (retire the third-party interim), parallax backgrounds.
5. **Factory B:** machine gimmicks (conveyor → piston → door/lift/crane/button → furnace → valve/gauge) using the test values recorded in Notion.
6. **Factory C:** blackout mode and the emissive layers, monster glow, thrown objects.
7. Each step: build guard, release-build exclusion of restricted files, regression, licence classification before release.

## 5. Needed canonical assets and decisions

| Item | Status | Needed |
|---|---|---|
| T01 `HOJA_T01_terrain_themes_v0.2.zip` | BLOCKED | Files and metadata (GRAPHICS_INTAKE §6) |
| T02 `HOJA_T02_cave_underwater_v0.4.zip` | BLOCKED | Same |
| T04 `HOJA_T04_underwater_decoration_v0.3.zip` | BLOCKED | Same |
| Underwater BGM and ambient sound | No approved sound (new selection paused) | Supervisor decision |
| Whole-map underwater rules (breathing, gravity, surface, jump-exit behaviour) | Not designed | Supervisor/design decision. Reuse existing swimming as the principle |
| Factory v0.39 release licence classification | `unknown` (restricted_local) | Supervisor check before release |
| Factory physics test values (piston, furnace, thrown objects, etc.) | Recorded as test values in Notion | Confirm when integrating |
