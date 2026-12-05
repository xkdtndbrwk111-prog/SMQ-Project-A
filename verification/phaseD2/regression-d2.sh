#!/bin/bash
# D-2 final full regression (directive §9), in the directive's order, single run.
# Every step is recorded PASS/FAIL in verification/phaseD2/regression-d2.log;
# a failing step does not stop later steps and is never re-run into a PASS here.
cd "$(dirname "$0")/../.."
# macOS: keep the machine awake for the whole run; released when this script exits.
if [ -z "$HOJA_CAFFEINATED" ] && command -v caffeinate >/dev/null; then export HOJA_CAFFEINATED=1; exec caffeinate -ims "$0" "$@"; fi
# Output is written through a filter that replaces this checkout's absolute path and the
# home directory with placeholders (stack traces carry them), so the committed log holds
# no account paths. (Run 1 wrote raw paths into the log: privacy steps 6 and 14 failed.)
REPO=$(pwd -P)
scrub(){ sed -e "s#$REPO#<repo>#g" -e "s#$HOME#<home>#g"; }
LOG=verification/phaseD2/regression-d2.log
: > $LOG
step(){ # name command...
  local name=$1; shift
  echo "===== $(date +%H:%M:%S) $name" >> $LOG
  local t0=$(date +%s)
  "$@" 2>&1 | scrub >> $LOG
  if [ "${PIPESTATUS[0]}" = 0 ]; then r=PASS; else r=FAIL; fi
  echo "===== RESULT $name: $r ($(( $(date +%s) - t0 )) s)" >> $LOG
  echo "$(date +%H:%M:%S) $name $r"
}
uptime >> $LOG
A=${HOJA_ASSETS_DIR:-../HOJA-GAME-ASSETS}
step "1 builds" bash -c 'node tools/build_current.mjs && HOJA_TEST_PROBE=1 node tools/build_current.mjs && HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs'
step "2 module order" node -e "import('./tools/check_module_order.mjs').then(async m=>{const fs=await import('node:fs');const p={};for(const f of fs.readdirSync('web/current').filter(f=>f.endsWith('.html')))p[f]=fs.readFileSync('web/current/'+f,'utf8');const e=m.checkModuleOrder(p);console.log(e.length?e:'PASS module order');process.exit(e.length?1:0)})"
step "3a asset registry --check" node tools/registry/build_asset_meta.mjs --check "$A"
step "3b sound canon --check" node tools/registry/build_sound_canon.mjs --check "$A"
step "4 existing regression (phase4e/A/B/C)" node --test --test-concurrency=2 verification/phase4e/*.test.mjs verification/phaseA/*.test.mjs verification/phaseB/*.test.mjs verification/phaseC/*.test.mjs
step "5 D-1 tests (phaseD + phase2c changed)" node --test --test-concurrency=1 verification/phaseD/*.test.mjs verification/phase2c/audio.test.mjs verification/phase2c/fps-quality.test.mjs
step "6 D-2 tests (phaseD2)" node --test --test-concurrency=1 verification/phaseD2/*.test.mjs
step "7 Maker save/load/Play Test round trip" node --test --test-concurrency=1 verification/phaseD/compat-browser.test.mjs verification/phaseD2/spike-direction.test.mjs
step "8 quality-level gameplay identity" node --test --test-concurrency=1 verification/phaseD/quality-invariance.test.mjs verification/phaseD2/quality-invariance-d2.test.mjs
step "9 decoration load perf (one run per level)" bash -c 'for q in high medium low minimal ""; do HOJA_PERF_QUALITY=$q node verification/phaseD2/perf-decor.mjs dist-current-restricted regression winter | tail -1 | tee -a verification/phaseD2/regression-perf-decor.jsonl | node -e "let s=\"\";process.stdin.on(\"data\",d=>s+=d).on(\"end\",()=>{const r=JSON.parse(s);console.log(r.quality,r.fps,r.frameP95Ms,r.errors.length);process.exit(r.errors.length?1:0)})" || exit 1; done'
step "10a repeated switching leak (D-1 x15, D-2 x25)" node --test --test-concurrency=1 verification/phaseD/maker-leak.test.mjs verification/phaseD2/maker-leak-d2.test.mjs
step "10b long run 5/15/30 min" ./verification/phaseD2/longrun-d2.sh
step "11 release build has no test code" bash -c '! grep -rlE "HOJA_TEST_PROBE|current-test-probe|sound-lab|decorInfo|spikeInfo|hojaSoundTuner|HOJA_SOUND_TUNER|soundTuning" dist-current'
step "12 restricted asset leak" bash -c 'node tools/restricted/guard.mjs dir dist-current && node tools/restricted/guard.mjs dir dist-current-test && node tools/restricted/guard.mjs repo'
step "13 tracked files + unpublished history" node tools/restricted/scan_history.mjs origin/develop..HEAD
step "14 personal data / credentials" node tools/restricted/privacy.mjs
echo REGRESSION-DONE
