# 사운드 실시간 조정 도구 — 실행 경로 및 사용 방법 (D-2, 2026-12-05)

Scope: **test builds and the restricted local build only.** The release build (`dist-current`) contains no tuning code (regression step 11 and `sound-replace.test.mjs` check this). The tool changes mixer settings only. It never changes a sound file or a registry value.

## 1. Prepared supervisor build (ready now)

A snapshot of the restricted local build has been prepared for supervisor play at `dist-supervisor-sound/` (git-ignored; restricted assets, never commit or publish). It is a copy, so the regression's rebuilds of `dist-current-restricted` do not change it during play. To start it, from the repository root:

```bash
node tools/serve_dist.mjs dist-supervisor-sound 18211
```

The server listens on `127.0.0.1` only (this computer). The restricted build must **never be exposed** to other devices or the internet. Stop it with Ctrl+C.

To rebuild it later (needs the asset repository `../HOJA-GAME-ASSETS`, or `HOJA_ASSETS_DIR`):

```bash
HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs && rm -rf dist-supervisor-sound && cp -R dist-current-restricted dist-supervisor-sound
```

The test build without the restricted pack (`dist-current-test`) also has the tool. It plays only the old (non-canonical) sounds.

## 2. Where to open it

**Canonical sounds play only in the Maker Play Test.** By the existing design, the restricted build turns on restricted content (canonical audio included) only on the Maker pages (`maker-compat*.html`).

| Purpose | Address | Sounds |
|---|---|---|
| **Sound tuning (use this)**: Maker → Play Test, any map, including your own | `http://127.0.0.1:18211/maker-compat.html` → [새 프로젝트] or load a map → [플레이] (opens the game in a popup) | Canonical + old. No BGM (no parent page) |
| Normal play (title → map) | `http://127.0.0.1:18211/play.html` | Old sounds and BGM only (canonical not enabled on this page) |

Turn sound on first (the page's sound button, or the setting on the start screen). Then click once inside the game: the browser allows audio only after a click or key press.

## 3. Use

1. Click **"🔊 사운드 조정"** at the **top right** of the game screen. The panel opens; the game keeps running.
2. **채널 음량 (channel volume):** BGM, 환경음 (ambient), 게임 효과음 (game SFX), UI 효과음 (UI), each 0–1. Applied on release of the slider.
   The button covers part of the remaining-time label at the top right of the HUD (test builds only).
3. **Per sound** (table; filter with the search box, or tick "조정한 항목만" to see tuned items only):

   | Column | Meaning | Range |
   |---|---|---|
   | 음량 배율 (volume gain) | × the registry volume (hover to see the base volume) | 0–2 (1 = unchanged) |
   | 최소 간격 (minimum interval) | minimum ms between two plays of this sound; empty = registry value (shown greyed) | 0–5000 |
   | 동시 (voices) | how many of this sound can play at once; empty = registry value | 1–16 |
   | 음소거 (mute) | temporary mute of this sound only | on/off |
   | ▶ | play it once to listen | — |

   A value applies as soon as the field loses focus or Enter is pressed. Tuned rows are highlighted.
4. Keys typed in the panel do not move Hoja. Click the game again to keep playing.
5. Settings are kept in this browser (`localStorage` `hoja.soundTuning.v1`) across Play Test restarts and page reloads, until reset.
6. **기본 설정 복원 (reset to defaults):** clears every tuning (channels and sounds) at once.
7. **JSON 내보내기 (export):** downloads `hoja-sound-tuning.json` and shows the same text in the box. Send this file as the tuning result.
8. **JSON 불러오기 (import):** if the box has JSON in it, that is applied; if the box is empty, a file picker opens. Unknown sound ids and out-of-range values are ignored and listed in the message line.

## 4. JSON format (`HOJA_SOUND_TUNING` v1)

```json
{
 "format": "HOJA_SOUND_TUNING", "version": 1,
 "channels": { "ambient": 0.4 },
 "sounds": { "player.revive": { "gain": 0.5, "minIntervalMs": 300, "maxVoices": 2, "muted": true } },
 "exportedAt": "2026-12-05T…Z", "build": "…",
 "base": { "player.revive": { "volume": 0.55, "cooldownMs": 35, "maxVoices": 1 } }
}
```

`base` records the registry values the tuning was made against. A later, separately approved step can turn the result into registry values: volume = base.volume × gain; cooldown = minIntervalMs; voices = maxVoices. A temporary mute is not a registry decision. **Nothing is applied to the registry automatically.**

## 5. Limits

- Only sounds registered in the mixer are listed (every game sound effect goes through it, including the old ones such as the jump `enemy.hop` or the splash `env.water.splash`). Unregistered events are silent and cannot be tuned. Canonical sounds still in REVIEW are not connected, so tuning them changes nothing in play.
- The old (legacy) sounds follow their channel volume and per-sound settings like any other. They are never collapsed by the same-attack rule.
- BGM is played by the parent page (`play.html`), so only the BGM channel slider affects it. In the Maker Play Test popup there is no parent BGM.
- Tuning lives in one browser profile. Another browser or computer starts from defaults; use export and import to move it.
