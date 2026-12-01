#!/usr/bin/env node
// Phase A: restricted-asset leak guards.
//  - checkNoRestricted(): used by tools/build_current.mjs on every build output.
//  - CLI `node tools/restricted/guard.mjs repo`: scans every tracked/staged file
//    of this PUBLIC repository for restricted pack files (by SHA-256) and for
//    the local-only directories. Exit 1 on any finding.
//  - CLI `node tools/restricted/guard.mjs dir <path>`: scans a build output folder.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const INVENTORY = path.join(root, 'verification/phaseA/industrial-inventory.json');

export function restrictedHashes() {
  if (!fs.existsSync(INVENTORY)) throw Error('industrial inventory missing: ' + INVENTORY);
  const inv = JSON.parse(fs.readFileSync(INVENTORY, 'utf8'));
  const out = new Map();
  for (const [id, p] of Object.entries(inv.packs)) out.set(p.sha256, { zip: true, label: id + ':' + p.file });
  for (const [id, files] of Object.entries(inv.entries)) for (const f of files) if (f.sha256 && f.bytes > 0) out.set(f.sha256, { zip: false, label: id + ':' + f.name });
  return out;
}

const HOOK_PATTERNS = [/window\.HOJA_RESTRICTED_LOCAL\s*=/, /industrial-local\.js/, /restricted\/industrial\//];

/** entries: [name, Buffer][]; returns a list of problems (empty = clean). */
export function checkNoRestricted(entries, { allowRestricted = false } = {}) {
  const hashes = restrictedHashes();
  const problems = [];
  for (const [name, bytes] of entries) {
    const hit = hashes.get(sha(bytes));
    if (hit) {
      if (hit.zip) problems.push(`${name}: 원본 ZIP (${hit.label})`);
      else if (!allowRestricted || !name.startsWith('restricted/industrial/')) problems.push(`${name}: 제한 에셋 (${hit.label})`);
    }
    if (/\.zip$/i.test(name)) problems.push(`${name}: ZIP 파일`);
    if (!allowRestricted) {
      if (name.startsWith('restricted/')) problems.push(`${name}: 제한 경로`);
      if (/\.(html|js|json|css)$/i.test(name)) {
        const text = bytes.toString('utf8');
        for (const re of HOOK_PATTERNS) if (re.test(text)) problems.push(`${name}: 로컬 제한 에셋 연결 코드 (${re.source})`);
      }
    }
  }
  return problems;
}

function walk(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p, base) : [[path.relative(base, p).split(path.sep).join('/'), p]];
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2);
  let problems = [];
  if (cmd === 'repo') {
    const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0').filter(Boolean);
    const entries = tracked.filter((f) => fs.existsSync(path.join(root, f)) && fs.statSync(path.join(root, f)).isFile()).map((f) => [f, fs.readFileSync(path.join(root, f))]);
    // Source/docs may mention the hook by name; only file contents by hash and paths matter here.
    const hashes = restrictedHashes();
    for (const [f, b] of entries) {
      const hit = hashes.get(sha(b));
      if (hit) problems.push(`${f}: ${hit.label}`);
      if (/^(\.local-restricted|dist-current-restricted)\//.test(f) || /\.zip$/i.test(f)) problems.push(`${f}: 공개 저장소 반입 금지 경로`);
    }
    const ignored = ['.local-restricted/x', 'dist-current-restricted/x'].every((p) => {
      try { execFileSync('git', ['-C', root, 'check-ignore', '-q', p]); return true; } catch { return false; }
    });
    if (!ignored) problems.push('.gitignore: .local-restricted/ 또는 dist-current-restricted/ 제외 규칙 없음');
    console.log(`검사 ${entries.length}개 파일 (추적·미추적 포함, 제외 규칙 적용)`);
  } else if (cmd === 'dir') {
    const dir = path.resolve(arg);
    const restricted = fs.existsSync(path.join(dir, 'BUILD.json')) && JSON.parse(fs.readFileSync(path.join(dir, 'BUILD.json'))).restrictedLocal === true;
    problems = checkNoRestricted(walk(dir).map(([n, p]) => [n, fs.readFileSync(p)]), { allowRestricted: restricted });
    console.log(`검사 ${dir} (restrictedLocal=${restricted})`);
  } else { console.error('usage: guard.mjs repo | dir <build-folder>'); process.exit(2); }
  if (problems.length) { console.error('FAIL\n' + problems.join('\n')); process.exit(1); }
  console.log('PASS 제한 에셋 혼입 없음');
}
