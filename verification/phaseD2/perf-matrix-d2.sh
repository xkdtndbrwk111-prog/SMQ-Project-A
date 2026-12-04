#!/bin/bash
# D-2F-1 serial perf matrix; one browser at a time, nothing else heavy meanwhile.
# Output: verification/phaseD2/perf-matrix-d2.jsonl (one JSON object per run).
cd "$(dirname "$0")/../.."
OUT=verification/phaseD2/perf-matrix-d2.jsonl
: > $OUT
run(){ # script build label quality [theme]
  local s=$1 b=$2 l=$3 q=$4 t=$5 line
  if [ -n "$q" ]; then line=$(HOJA_PERF_QUALITY=$q node $s $b $l $t 2>&1 | tail -1); else line=$(node $s $b $l $t 2>&1 | tail -1); fi
  echo "{\"script\":\"$(basename $s)\",\"quality\":\"${q:-auto}\",\"run\":$line}" >> $OUT
  echo "$(date +%H:%M:%S) $(basename $s) $l ${q:-auto} done"
}
for r in 1 2 3; do
  for q in high medium low minimal ""; do run verification/phaseD2/perf-decor.mjs dist-current-restricted decor-r$r "$q" winter; done
done
for r in 1 2 3; do
  for q in high ""; do
    run verification/phaseA/perf.mjs dist-current-test normal-r$r "$q"
    run verification/phaseC/perf-mass.mjs dist-current-test mass160-r$r "$q"
  done
done
echo MATRIX-DONE
