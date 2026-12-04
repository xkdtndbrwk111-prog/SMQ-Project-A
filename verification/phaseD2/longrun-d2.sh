#!/bin/bash
# D-2F-4: 5 / 15 / 30 minute continuous play (fixed harness: continues after a
# death, records exclusions). Auto quality, LOCAL restricted build (D-2 content
# active). One browser at a time; nothing else heavy meanwhile.
cd "$(dirname "$0")/../.."
for m in 5 15 30; do
  node verification/phaseD/perf-longrun.mjs dist-current-restricted $m longrun-${m}min 2>&1 | tail -1 > verification/phaseD2/longrun-${m}min.json
  echo "$(date +%H:%M:%S) ${m}min done"
done
echo LONGRUN-DONE
