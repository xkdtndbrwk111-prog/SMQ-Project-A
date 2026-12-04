#!/bin/bash
# R4 load comparison (supervisor mid-review §5): the same measurement script
# (verification/phaseA/perf.mjs, current repo) against the TEST build of
#   before = 1928462 (last commit before R4)   after = fa1b1f7 (R4 only)
# built from two detached worktrees given as arguments. Runs interleaved
# (before, after) x 3, one browser at a time. Only labels are recorded (no paths).
#   verification/phaseD2/r4-load-compare.sh <before-worktree> <after-worktree>
# Headless Chrome + SwiftShader: relative comparison only, not student-device numbers.
set -u
cd "$(dirname "$0")/../.."
OUT=verification/phaseD2/r4-load-compare.jsonl
B=$1; A=$2
: > $OUT
for w in "$B" "$A"; do (cd "$w" && HOJA_TEST_PROBE=1 node tools/build_current.mjs >/dev/null) || exit 1; done
size(){ node -e "const fs=require('fs'),z=require('zlib');const b=fs.readFileSync(process.argv[1]);console.log(JSON.stringify({bytes:b.length,gzip9:z.gzipSync(b,{level:9}).length}))" "$1/dist-current-test/js/registry/hoja-assets.js"; }
echo "{\"registry\":{\"before\":$(size "$B"),\"after\":$(size "$A")}}" >> $OUT
for r in 1 2 3; do
  for side in before after; do
    if [ $side = before ]; then w=$B; c=1928462; else w=$A; c=fa1b1f7; fi
    line=$(node verification/phaseA/perf.mjs "$w/dist-current-test" "r4-$side-r$r" 2>&1 | tail -1 | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{const o=JSON.parse(s);o.build='<$c worktree>/dist-current-test';console.log(JSON.stringify(o));}catch{console.log(JSON.stringify({error:s.trim().slice(0,300)}));}})")
    echo "{\"side\":\"$side\",\"commit\":\"$c\",\"rep\":$r,\"run\":$line}" >> $OUT
    echo "$(date +%H:%M:%S) r4 $side r$r done"
  done
done
echo R4-DONE
