# HOJA 1.5 — approved MCQ choice-order repair (2026-12-23)

Status: candidate only; no production write/deployment. Production `Game.html` requested for exact comparison.

- Source: SMQ-Project-A main `60ede130f649c973b0a0e6d2c0c6701e3dcbf441`.
- Issue: approved game host chooses three options and scores by immutable choice ID, but the frame's `renderQuestion` only removes the omitted distractor and renders the remaining in canonical order. Charlotte's pinned runtime package (25 questions: 21 MCQ, 4 OX) reproduces 16 answers in slot 1, 5 in slot 2, 0 in slot 3. The game uses three options, not the source's four.
- Fix: game-capture mode only; Fisher–Yates on a renderer-local choice-array copy at every show. Original approved bridge, contents, selected distractors, answer IDs, game hosts/scorers, OX, SHORT, and non-game review untouched. Re-render retains the same order. No approved question bank changes.
- Exact old trial SHA256 `9c9c6c041463cb1a3c017f4c57e7ac11ba1dc662ce56ffba7b56cee16ff75874` matches original release audit. Fixed trial SHA256 `ecd21862eaf53b82e55370023bbfee5dd81b0beb0ef9460b7ae8f4f694ffe66e`. Insertion-only patch reproduces the fixed trial byte-for-byte.
- Offline regression PASS: 252 MCQ displays (21 questions × 3 controlled correct positions × 4 game paths); 756 mapped choices, 8 OX comparisons, unchanged source, stable redraw and standalone order. Controlled positions are exhaustive tests, not a promised distribution in live play.
- Existing release candidate build and audit PASS (no content or production edits); final candidate Game SHA256 `43aa622b4640f018030893ca5516c4a6d05e821a41af6ba0d75eda630253bec1`.
- Real Chromium iframe regression authored; not runnable locally due to missing Chromium. Full game and live GAS are NOT TESTED.
- Do not overwrite a live GAS project with the RC bundle: it intentionally has an empty placeholder catalog. Use `patch_deployed_game.py` only on the teacher's actual Game.html after inspecting it. The tool fails closed if the embedded renderer does not match the exact audited old renderer and creates a separate output, preserving all bytes except one insertion. No changes to any .gs file are required for this repair.

Commands: see `.github/workflows/hoja15-choice-order-qa.yml` and test scripts. Pinned Charlotte package SHA256 `661732368d747407f1c28b8ffae18a29934e255a5b6184648fd48f1c84bf2a6c`.
