#!/usr/bin/env node
// Focused test runner (integration phase 1 follow-up, 2026-12-08).
//
//   node verification/tools/run-focused.mjs [--timeout-min 5] [--repeat N] [--out DIR] [--label L] file.test.mjs ...
//
// Rules it enforces (supervisor directive §6):
//  - test files run ONE AT A TIME (browser tests never share the machine);
//  - each file gets a wall-clock limit (default and maximum 5 minutes);
//  - on timeout the file's whole process group is killed (node, Playwright,
//    Chrome) and any headless Chrome that appeared during that file and is
//    still alive is killed too; the cause (last output lines) is recorded and
//    the runner goes on with the next file;
//  - each file's result is appended to results.jsonl right after it ends, and
//    its full output is kept in <out>/<n>-<name>.log.
//  - a file whose assertions all passed but whose browser had to be killed at teardown
//    (browser-teardown.mjs marker) is PASS_FORCED_CLOSE, counted apart from PASS.
// Exit code: 1 if any file failed or timed out.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const opt = { timeoutMin: 5, repeat: 1, out: null, label: 'focused' };
const files = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--timeout-min') opt.timeoutMin = Number(args[++i]);
  else if (a === '--repeat') opt.repeat = Number(args[++i]);
  else if (a === '--out') opt.out = args[++i];
  else if (a === '--label') opt.label = args[++i];
  else files.push(a);
}
if (!files.length) { console.error('usage: run-focused.mjs [--timeout-min 5] [--repeat N] [--out DIR] [--label L] files...'); process.exit(2); }
if (!(opt.timeoutMin > 0 && opt.timeoutMin <= 5)) throw Error('--timeout-min must be in (0, 5]');
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const out = path.resolve(opt.out || path.join('.local-evidence/focused', `${stamp}-${opt.label}`));
fs.mkdirSync(out, { recursive: true });
const jsonl = path.join(out, 'results.jsonl');

// Headless Chrome processes started by Playwright (its profile dirs carry "playwright").
function playwrightChromes() {
  try {
    return new Set(execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8' }).split('\n')
      .filter((l) => /chrom/i.test(l) && /playwright/i.test(l)).map((l) => Number(l.trim().split(/\s+/)[0])).filter(Boolean));
  } catch { return new Set(); }
}
const kill = (pid, sig) => { try { process.kill(pid, sig); return true; } catch { return false; } };

function runOne(file, n) {
  return new Promise((resolve) => {
    const before = playwrightChromes();
    const log = path.join(out, `${String(n).padStart(2, '0')}-${path.basename(file, '.mjs')}.log`);
    const fd = fs.openSync(log, 'w');
    const t0 = Date.now();
    // Own process group (detached) so the whole tree can be killed at once.
    const child = spawn(process.execPath, ['--test', '--test-concurrency=1', file], { detached: true, stdio: ['ignore', fd, fd], env: process.env });
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      kill(-child.pid, 'SIGTERM');
      setTimeout(() => kill(-child.pid, 'SIGKILL'), 5000);
    }, opt.timeoutMin * 60000);
    child.on('exit', (code, signal) => {
      clearTimeout(timer);
      // The group leader (node --test) may exit while its test subprocess is
      // still alive (seen after a timeout: an orphan survived for hours), so
      // the whole group is killed as soon as the leader is gone.
      kill(-child.pid, 'SIGKILL');
      fs.closeSync(fd);
      // Leftover browsers from this file (e.g. Chrome reparented after a kill).
      const leftovers = [...playwrightChromes()].filter((p) => !before.has(p));
      for (const p of leftovers) kill(p, 'SIGKILL');
      const text = fs.readFileSync(log, 'utf8');
      const num = (k) => { const m = text.match(new RegExp(`^ℹ ${k} (\\d+)`, 'm')); return m ? Number(m[1]) : null; };
      const failed = [...text.matchAll(/^✖ (.+?) \(\d/gm)].map((m) => m[1]).filter((x, i, a) => a.indexOf(x) === i && x !== 'failing tests:');
      const r = {
        file, run: n, ms: Date.now() - t0, exit: code, signal,
        status: timedOut ? 'TIMEOUT' : code !== 0 ? 'FAIL' : text.includes('[teardown] FORCED_BROWSER_CLOSE') ? 'PASS_FORCED_CLOSE' : 'PASS',
        tests: num('tests'), pass: num('pass'), fail: num('fail'), skipped: num('skipped'), cancelled: num('cancelled'),
        failed, killedLeftoverBrowsers: leftovers.length,
        timeoutCause: timedOut ? { limitMin: opt.timeoutMin, lastOutput: text.trim().split('\n').slice(-15) } : undefined,
        log: path.relative(process.cwd(), log)
      };
      fs.appendFileSync(jsonl, JSON.stringify(r) + '\n');
      console.log(`${r.status.padEnd(r.status.length > 7 ? r.status.length : 7)} ${String(Math.round(r.ms / 1000)).padStart(4)}s  ${file}${r.failed.length ? '  ✖ ' + r.failed.join(' | ') : ''}${leftovers.length ? `  (killed ${leftovers.length} leftover browsers)` : ''}`);
      resolve(r);
    });
  });
}

const all = [];
let n = 0;
for (let rep = 0; rep < opt.repeat; rep++) for (const f of files) all.push(await runOne(f, ++n));
const sum = { label: opt.label, files: files.length, repeat: opt.repeat, runs: all.length, pass: all.filter((r) => r.status === 'PASS').length, passForcedClose: all.filter((r) => r.status === 'PASS_FORCED_CLOSE').length, fail: all.filter((r) => r.status === 'FAIL').length, timeout: all.filter((r) => r.status === 'TIMEOUT').length };
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify({ ...sum, results: all }, null, 1) + '\n');
console.log(JSON.stringify(sum), '\nresults:', path.relative(process.cwd(), out));
process.exit(sum.fail || sum.timeout ? 1 : 0);
