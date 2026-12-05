# D-2C long-run supplementary verification (2026-12-05 13:58 → 14:49)

Separate record, by supervisor directive: the 5 / 15 / 30-minute runs re-run with the hardened harness (`ff260e4`), at `15da49d`. The other 15 steps of the full regression were not repeated.

- Script: `verification/phaseD2/longrun-d2.sh`, unchanged pass criteria and measurement conditions:
  - restricted local build, Auto quality;
  - one Maker map;
  - continues after each death;
  - samples every 30 s;
  - validity limits 30 s ± 3 s, clocks ≤ 2 s, frame gap ≤ 2 s;
  - under `caffeinate -ims`, on AC power.
- Nothing else ran alongside.
- `longrun-*min.json`: results. `longrun-*min.stderr.log`: full harness output per run (paths masked).
- Regression run 3's FAIL record is unchanged in `../run3/`.
