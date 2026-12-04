#!/bin/bash
# Serial perf matrix; one browser at a time. Output: JSONL of each run's final line.
cd "$(dirname "$0")/../.."
B=<D-0 fb699ee worktree>/dist-current-test
A=dist-current-test
OUT=<scratch>/perf-matrix.jsonl
: > $OUT
run(){ # script build label quality
  local s=$1 b=$2 l=$3 q=$4 line
  if [ -n "$q" ]; then line=$(HOJA_PERF_QUALITY=$q node $s $b $l 2>&1 | tail -1); else line=$(node $s $b $l 2>&1 | tail -1); fi
  echo "{\"script\":\"$(basename $s)\",\"run\":$line}" >> $OUT
  echo "$(date +%H:%M:%S) $s $l ${q:-auto} done"
}
for r in 1 2 3; do
  run verification/phaseA/perf.mjs $B before-high high
  run verification/phaseA/perf.mjs $A after-high high
  run verification/phaseC/perf-mass.mjs $B before-high high
  run verification/phaseC/perf-mass.mjs $A after-high high
done
for r in 1 2 3; do
  run verification/phaseA/perf.mjs $A after-auto ""
  run verification/phaseC/perf-mass.mjs $A after-auto ""
done
for q in medium low minimal; do for r in 1 2; do
  run verification/phaseA/perf.mjs $A after-$q $q
  run verification/phaseC/perf-mass.mjs $A after-$q $q
done; done
echo MATRIX-DONE
