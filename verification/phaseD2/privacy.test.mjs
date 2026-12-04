// D-1C-1: committed logs/results must not carry account-named absolute paths.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { personalPathHits } from '../../tools/restricted/privacy.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

test('detector flags account paths and ignores placeholders / system paths', () => {
  const S = '/', B = '\\'; // fixtures assembled at run time so this file itself stays clean
  for (const bad of ['"' + S + 'Users' + S + 'alice/work/x"', S + 'home' + S + 'bob/repo/a', 'C:' + B + 'Users' + B + 'carol' + B + 'x', S + 'var' + S + 'folders/ab/xyz/T/', S + 'private' + S + 'tmp' + S + 'claude-501/s/'])
    assert.ok(personalPathHits(bad).length, bad);
  for (const ok of ['/Users/<name>/x', '/Users/Shared/x/', '<D-0 fb699ee worktree>/dist-current-test', 'dist-current-test', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/home/<name>/x'])
    assert.equal(personalPathHits(ok).length, 0, ok);
});

test('working tree (tracked + untracked, not ignored) has no account paths', () => {
  const r = JSON.parse(execFileSync(process.execPath, [path.join(repo, 'tools/restricted/privacy.mjs')], { encoding: 'utf8' }));
  assert.deepEqual(r.problems, []);
});

test('D-0 perf-results.jsonl: paths generalised, numbers kept', () => {
  const rows = fs.readFileSync(path.join(repo, 'verification/phaseC/perf-results.jsonl'), 'utf8').trim().split('\n').map(JSON.parse);
  assert.equal(rows.length, 6);
  for (const r of rows) assert.match(r.build, /^(dist-current-test|<develop-2f7fe7d worktree>\/dist-current-test)$/);
  assert.deepEqual(rows.map((r) => r.fps), [36.1, 36.4, 35.7, 36.6, rows[4].fps, rows[5].fps]);
});
