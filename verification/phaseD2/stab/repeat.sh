#!/bin/bash
# D-2C: repeat the two fixed tests N times each (directive: at least 20), one at a
# time, nothing else heavy alongside. Every run is recorded; a failure is not retried.
#   ./verification/phaseD2/stab/repeat.sh [N=20]
cd "$(dirname "$0")/../../.."
if [ -z "$HOJA_CAFFEINATED" ] && command -v caffeinate >/dev/null; then export HOJA_CAFFEINATED=1; exec caffeinate -ims "$0" "$@"; fi
N=${1:-20}
OUT=verification/phaseD2/stab/repeat-results.jsonl
LOGDIR=.local-evidence/stab/repeat; mkdir -p $LOGDIR
: > $OUT
for i in $(seq 1 $N); do
  for t in maker-leak maker-texture-keys; do
    t0=$(date +%s)
    node --test --test-concurrency=1 verification/phaseD/$t.test.mjs > $LOGDIR/$t-$i.log 2>&1; rc=$?
    pass=$(grep -E '^ℹ pass' $LOGDIR/$t-$i.log | awk '{print $3}'); fail=$(grep -E '^ℹ fail' $LOGDIR/$t-$i.log | awk '{print $3}')
    extra=""
    if [ $t = maker-leak ]; then extra=$(node -e "const r=JSON.parse(require('fs').readFileSync('verification/phaseD/maker-leak-results.json','utf8'));const c=r.cycles;process.stdout.write(JSON.stringify({nonPooled:c.map(x=>x.nonPooled),pooledFree:c.map(x=>x.pooledFree),children:c.map(x=>x.children),texturesExceptLitCache:c.map(x=>x.texturesExceptLitCache),litCache:c.map(x=>x.litCache.length),waterStops:r.stops.filter(s=>s.name==='water').map(s=>s.stopped&&s.stopped.x),blockedLoads:r.stops.filter(s=>!s.stopped).map(s=>s.name)}))"); fi
    if [ $t = maker-texture-keys ]; then extra=$(node -e "const r=JSON.parse(require('fs').readFileSync('verification/phaseD/maker-texture-results.json','utf8'));process.stdout.write(JSON.stringify({keptAAB:r.AAB.map(x=>x.kept.length),totals:r.totals,anim:r.anim&&r.anim.anims}))"); fi
    err=$(grep -m1 -oE 'AssertionError.{0,200}|Error: .{0,200}' $LOGDIR/$t-$i.log | sed 's/"/\\"/g')
    echo "{\"i\":$i,\"test\":\"$t\",\"rc\":$rc,\"pass\":${pass:-0},\"fail\":${fail:-0},\"sec\":$(( $(date +%s) - t0 )),\"error\":\"$err\",\"detail\":${extra:-null}}" >> $OUT
    echo "$(date +%H:%M:%S) $t #$i rc=$rc pass=$pass fail=$fail"
  done
done
node -e "const L=require('fs').readFileSync('$OUT','utf8').trim().split('\n').map(JSON.parse);for(const t of ['maker-leak','maker-texture-keys']){const r=L.filter(x=>x.test===t);console.log(t, r.filter(x=>x.rc===0).length+'/'+r.length,'passed');}"
echo REPEAT-DONE
