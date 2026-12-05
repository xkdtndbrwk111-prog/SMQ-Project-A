# D-2 — 음원 재생 절제 (감독 중간 검토 §4 반영 2026-12-04, 감독 결정 반영 2026-12-05)

The 64 canonical sounds stay as they are: none deleted, re-synthesised or replaced. No new sound was selected or made. What is restrained is **actual playback**.

## 1. Rules (`js/audio/sound-mixer.js`)

| Principle | Implementation | Scope | Test |
|---|---|---|---|
| One blow, one impact sound (supervisor decision 2026-12-05) | A canonical hit/damage/impact sound (`combat.hit.*`, `combat.damage.*`, `combat.block`, `combat.guard.break`, `element.*.impact`, `enemy.armand.shield.hit`) collapses (`impactCollapsed`) only when **the same blow** already played an impact within `IMPACT_MS` = 60 ms. "Same blow" is the caller's `opts.blow` key. The legacy `player.hurt` voice carries the key `hurt:player`. **Not collapsed:** a different attack, an important boss attack (different key), hazard warnings and learning feedback (not in the impact group), any emit without a blow key, and legacy sounds | Canonical impacts only | `sound-restraint.test.mjs` (different attack, boss, warning, UI, key `hurt:player`, legacy), `sound-browser.test.mjs` (real game) |
| Limit footstep/landing volume and frequency | Existing values kept: steps volume .16, cooldown 60 ms, maxVoices 3, decor. Landing stays on the legacy `land` (canonical SP109 is REVIEW, not applied) | — | `sound-registry.test.mjs` (parity) |
| Ambient distance attenuation, low default volume | A positioned loop can start inside `maxDist` at attenuated volume (it was dropped before). `update()` re-applies attenuation from the camera each frame (called every frame by the game; no randomness, no new voices). Defaults .2–.3 | Ambient loops | `sound-restraint.test.mjs` |
| No duplicate loops of the same ambient sound | A request for a loop that is already playing **keeps the playing loop** (`loopKept`) instead of the old stop-and-restart | All loops (every loop is canonical or unregistered) | `sound-restraint.test.mjs`, `sound-channels.test.mjs`, `maker-leak-d2.test.mjs` (×5 cycles) |
| Decorative particles silent by default | No particle or VFX emits a sound (unchanged) | — | — |
| Priority for hazard warnings and learning feedback | UI (correct, wrong, quiz) and warnings stay at priority 3; decor never steals; never in the impact group | Unchanged | `sound-registry.test.mjs` |

## 2. Canonical cues connected (moments that had no sound)

| Event | Canonical | Call site | Randomness |
|---|---|---|---|
| `player.revive` | RT430 | `respawnNow()` (after P29) | No variants, pitch [1,1]: Math.random is not consumed (`sound-restraint.test.mjs`; gameplay identity: `quality-invariance*.test.mjs`) |
| `reward.checkpoint` | SP094 | Three checkpoint-save toasts (cave pipe/vending machine, Maker, surface middle) | Same as above |

Public and test builds do not serve the canonical audio pack, so these are silent there and counted as `unavailable`. They sound only in the restricted local build; **they are not release-complete**.

## 3. Replacements decided by the supervisor (2026-12-05): applied

| Event | Canonical | Replaces | Call sites (`arcade.html`) | Rule |
|---|---|---|---|---|
| Pipe travel `gimmick.pipe` | PT002 | `SFX.hop()` at pipe entry | Both pipe-entry sites (`hojaCanonOr('gimmick.pipe',()=>SFX.hop())`) | Exactly one sound per event: the canonical sound if the build serves it, otherwise the old sound. **Never both, never none** |
| Entering / leaving water `env.water.enter` | SP118B | `SFX.waterSplash()` | Swim-zone enter and leave toggle | Same |

Unchanged by decision: the normal jump sound, the water-technique sounds, the house-door `SFX.hop()` and the clear hop (not pipe travel).

`hojaCanonOr(event, legacy)` calls `HOJA_SOUND.emit(event)`. Only if the mixer did not accept it (pack not served, unregistered, or muted by the tuning tool) does the old sound play. In the restricted local build the canonical sound plays. In public/test builds the old sound plays exactly as before.

Note on randomness: the old `SFX.hop()` applies pitch jitter (one `Math.random` call). A canonical sound with no variants uses none. So at the pipe, a public build and the restricted build may consume `Math.random` differently. Gameplay identity across quality levels is tested **within one build** (`quality-invariance*.test.mjs`), so it is unaffected.

Tests: `sound-replace.test.mjs`. Restricted: pipe `{canon:1, hop:0}`, water in and out `{canon:1, legacy:0}`. Public: pipe `{canon:0, hop:1}`, water `{canon:0, legacy:1}`.

Still REVIEW (legacy kept, not connected): the 7 items in `CANON_REVIEW` (saw, landing, fruit, map clear, owl dash, spring, crumble).

## 4. Live sound tuning tool (supervisor decision 2026-12-05; test and restricted local builds only)

- Source: `tools/current-test-sound-tuner.mjs`, injected by `tools/current-test-probe.mjs` into **test builds only** (`HOJA_TEST_PROBE=1`, including the restricted local build). Regression step 11 checks that the release build (`dist-current`) holds no `hojaSoundTuner`, `HOJA_SOUND_TUNER` or `soundTuning`. `sound-replace.test.mjs` scans it too.
- It adjusts **mixer settings only** (`HOJA_SOUND.setTuning`). Sound files and registry values are untouched.
- Button "🔊 사운드 조정" (bottom left) opens the panel:
  - **per sound:** volume gain (0–2 × registry volume), minimum interval (ms, 0–5000), simultaneous voices (1–16), temporary mute, ▶ preview;
  - **channel volume:** BGM, ambient (환경음), game SFX, UI (0–1). The BGM channel reaches the parent page's BGM element through `HOJA_GAME_AUDIO_STATE_V1.bgmGain`;
  - search filter and "tuned items only";
  - reset to defaults;
  - JSON export (download `hoja-sound-tuning.json`, also shown in the box);
  - JSON import (from the box or a file).
- Keys typed in the panel do not reach the game.
- Settings persist in `localStorage` `hoja.soundTuning.v1`, so a Play Test restart or reload keeps them.
- JSON format:
  ```json
  {"format":"HOJA_SOUND_TUNING","version":1,
   "channels":{"ambient":0.4},
   "sounds":{"player.revive":{"gain":0.5,"minIntervalMs":300,"maxVoices":2,"muted":true}},
   "exportedAt":"…","build":"…",
   "base":{"player.revive":{"volume":0.55,"cooldownMs":35,"maxVoices":1}}}
  ```
  `base` records the registry values the tuning was made against, so it can be turned into registry values later. Import ignores (and lists) unknown ids and out-of-range values.
- Tests:
  - `sound-restraint.test.mjs`: gain × volume × channel, interval, voices, mute, running loop gain and mute, round trip, reset, defaults;
  - `sound-replace.test.mjs`: the real panel in the restricted build — each control, channel, key isolation, export with base values, reset, import, kept after reload; and absence from the release build.
- Status: implemented and tested for test / restricted local use. It is **not** a release feature and is removed from release by design.

## 5. Test expectations changed by new features (reasons)

- `phaseD/sound-registry.test.mjs` (Sound Lab browser): since R5, `enemy.death.robot` is canonical RT030. The test build does not serve the audio pack, so it is counted as `unavailable`, not `unregistered`. R5 changed the unit test the same way but missed this browser test. The assertion now checks `unavailable ≥ 2` and that robot is not `unregistered`, plus `boss.intro` and `enemy.death.spirit` (still unregistered); it is not weakened.
- `phaseD/asset-registry.test.mjs` ("without the new packs"): R5 added the restricted `audio` pack (64 canonical sounds), so the build lists 4 missing packs (`vfx`, `common`, `factory`, `audio`) instead of 3. The expectation was updated; run 1 recorded this as the step 5 FAIL, and that record is kept.
- `phaseD2/sound-browser.test.mjs`: impacts now collapse only for the same blow, so the real-game check emits with blow keys:
  - same blow within 60 ms → collapsed;
  - a different attack → plays;
  - the same blow after the window → plays.
- `phaseD2/sound-channels.test.mjs`: no changes (a repeated request still returns `true` and keeps one voice).
