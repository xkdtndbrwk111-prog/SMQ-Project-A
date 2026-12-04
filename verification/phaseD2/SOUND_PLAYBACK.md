# D-2 — 음원 재생 절제 (감독 중간 검토 §4 반영, 2026-12-04)

The 64 canonical sounds stay as they are: none deleted, re-synthesised or replaced. What is restrained is **actual playback**.

## 1. Rules (`js/audio/sound-mixer.js`)

| Principle | Implementation | Scope | Test |
|---|---|---|---|
| No duplicate hit/hurt sounds | Impact group: a canonical hit/damage/impact sound (`combat.hit.*`, `combat.damage.*`, `combat.block`, `combat.guard.break`, `element.*.impact`, `enemy.armand.shield.hit`) within `IMPACT_MS` = 60 ms of another impact of equal or higher priority, or of the legacy `player.hurt`, collapses (`impactCollapsed`) | Canonical only. Legacy sounds are never collapsed (D-1 behaviour identity kept) | `sound-restraint.test.mjs`, `sound-browser.test.mjs` (real game) |
| Limit footstep/landing volume and frequency | Existing values kept: steps volume .16, cooldown 60 ms, maxVoices 3, decor. Landing stays on the legacy `land` (canonical SP109 is REVIEW, not applied) | — | `sound-registry.test.mjs` (parity) |
| Ambient distance attenuation, low default volume | A positioned loop can start inside `maxDist` at attenuated volume (it was dropped before). `update()` re-applies attenuation from the camera each frame (called every frame by the game; no randomness, no new voices). Defaults .2–.3 | Ambient loops | `sound-restraint.test.mjs` |
| No duplicate loops of the same ambient sound | A request for a loop that is already playing **keeps the playing loop** (`loopKept`) instead of the old stop-and-restart | All loops (every loop is canonical or unregistered) | `sound-restraint.test.mjs`, `sound-channels.test.mjs`, `maker-leak-d2.test.mjs` (×5 cycles) |
| Decorative particles silent by default | No particle or VFX emits a sound (unchanged) | — | — |
| Priority for hazard warnings and learning feedback | UI (correct, wrong, quiz) and warnings stay at priority 3; decor never steals | Unchanged | `sound-registry.test.mjs` |

## 2. Canonical cues connected in this round (moments that had no sound)

| Event | Canonical | Call site | Randomness |
|---|---|---|---|
| `player.revive` | RT430 | `respawnNow()` (after P29) | No variants, pitch [1,1]: Math.random is not consumed (`sound-restraint.test.mjs`; gameplay identity: `quality-invariance*.test.mjs` PASS) |
| `reward.checkpoint` | SP094 | Three checkpoint-save toasts (cave pipe/vending machine, Maker, surface middle) | Same as above |

Public and test builds do not serve the canonical audio pack, so these are silent there and counted as `unavailable`. They sound only in the restricted local build; **they are not release-complete**.

## 3. REVIEW: overlaps with existing sounds (not connected; supervisor decision needed)

| Canonical | Event | Existing sound | Why not connected |
|---|---|---|---|
| PT002 | `gimmick.pipe` | Pipe entry already plays `SFX.hop()` | Adding it would double the sound. Needs a decision between replacing and adding |
| SP118B | `env.water.enter` | Existing `waterSplash` (synthesised) | Same |
| 7 items in `CANON_REVIEW` | saw, landing, fruit, map clear, owl dash, spring, crumble | Legacy kept | Same as R5 |

## 4. Test expectations changed by new features (reasons)

- `phaseD/sound-registry.test.mjs` (Sound Lab browser): since R5, `enemy.death.robot` is canonical RT030. The test build does not serve the audio pack, so it is counted as `unavailable`, not `unregistered`. R5 changed the unit test the same way but missed this browser test. The assertion now checks `unavailable ≥ 2` and that robot is not `unregistered`, plus `boss.intro` and `enemy.death.spirit` (still unregistered); it is not weakened.
- `phaseD2/sound-browser.test.mjs`: the test's own unlock step emits `combat.hit` (canonical SP023), and the impact group collapses an impact that follows within 60 ms. The test now waits 150 ms before its next blow, and a real-game assertion of the collapse and replay was added.
- `phaseD2/sound-channels.test.mjs`: no changes (a repeated request still returns `true` and keeps one voice).
