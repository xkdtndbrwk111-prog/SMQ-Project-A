#!/bin/bash
# D-2F-4: 5 / 15 / 30 minute continuous play (fixed harness: continues after a
# death, records exclusions). Auto quality, LOCAL restricted build (D-2 content
# active). One browser at a time; nothing else heavy meanwhile.
# Each run is wrapped in `caffeinate -ims` (macOS): idle/disk/system sleep are
# prevented only while that run's process lives, and released when it exits.
# The harness records wall/monotonic/page/game clocks per sample and marks a run
# INVALID on a sleep or measurement gap (verification/phaseD/perf-longrun.mjs).
cd "$(dirname "$0")/../.."
C=""; command -v caffeinate >/dev/null && C="caffeinate -ims"
fail=0
for m in 5 15 30; do
  # D-2C: the full output (per-sample lines, any stack trace) is kept outside git; run 3's
  # 30-minute run lost its cause because only the last line was kept.
  mkdir -p .local-evidence/longrun
  HOJA_CAFFEINATED=$([ -n "$C" ] && echo 1 || echo 0) $C node verification/phaseD/perf-longrun.mjs dist-current-restricted $m longrun-${m}min 2> .local-evidence/longrun/longrun-${m}min.stderr.log | tail -1 > verification/phaseD2/longrun-${m}min.json
  v=$(node -e "try{const r=JSON.parse(require('fs').readFileSync('verification/phaseD2/longrun-${m}min.json','utf8'));console.log(r.validity.status+(r.errors.length?' errors':''))}catch(e){console.log('NO-RESULT')}")
  echo "$(date +%H:%M:%S) ${m}min done: $v"
  [ "$v" = "VALID" ] || fail=1
done
echo LONGRUN-DONE
exit $fail
