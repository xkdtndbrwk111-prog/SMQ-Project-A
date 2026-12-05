#!/usr/bin/env node
// Phase A: restricted-asset leak guards (extended in Phase D-1A).
//  - checkNoRestricted(): used by tools/build_current.mjs on every build output.
//  - CLI `node tools/restricted/guard.mjs repo`: scans every tracked/staged file
//    of this PUBLIC repository for restricted pack files (by SHA-256) and for
//    the local-only directories. Exit 1 on any finding.
//  - CLI `node tools/restricted/guard.mjs dir <path>`: scans a build output folder.
//
// Restricted hashes come from two committed metadata files (no pixels):
//  - verification/phaseA/industrial-inventory.json  (industrial third-party ZIPs, pack "industrial")
//  - tools/registry/restricted-inventory.json        (D-1A: vfx / common / factory files whose
//    distribution is not public_approved, the 11 retired asset paths, and the
//    files that are byte-identical to already-public game files, exempt ONLY at
//    their public path)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const INVENTORY = path.join(root, 'verification/phaseA/industrial-inventory.json');
const PACK_INVENTORY = path.join(root, 'tools/registry/restricted-inventory.json');
// The only file allowed to name the retired paths: the registry that declares them retired.
// R4: that table is in the FULL registry (tools only, never in a build); the shipped runtime
// registry js/registry/hoja-assets.js has no exemption.
const RETIRED_DECLARATION = 'tools/registry/hoja-assets-full.js';

function packInventory() {
  if (!fs.existsSync(PACK_INVENTORY)) throw Error('restricted pack inventory missing: ' + PACK_INVENTORY);
  return JSON.parse(fs.readFileSync(PACK_INVENTORY, 'utf8'));
}

/** Map(sha256 -> {zip, label, packs:Set}) of every restricted file. */
export function restrictedHashes() {
  if (!fs.existsSync(INVENTORY)) throw Error('industrial inventory missing: ' + INVENTORY);
  const inv = JSON.parse(fs.readFileSync(INVENTORY, 'utf8'));
  const out = new Map();
  const put = (h, zip, label, pack) => { const cur = out.get(h); if (cur) { cur.packs.add(pack); cur.zip ||= zip; } else out.set(h, { zip, label, packs: new Set([pack]) }); };
  for (const [id, p] of Object.entries(inv.packs)) put(p.sha256, true, id + ':' + p.file, 'industrial');
  for (const [id, files] of Object.entries(inv.entries)) for (const f of files) if (f.sha256 && f.bytes > 0) put(f.sha256, false, id + ':' + f.name, 'industrial');
  const pinv = packInventory();
  for (const [pack, p] of Object.entries(pinv.packs)) for (const f of p.files) if (f.distribution !== 'public_approved') put(f.sha256, false, pack + ':' + f.path, pack);
  // D-2A-2: canonical audio (private registration; public licence review pending) — every file guarded.
  const SOUND_FULL = path.join(root, 'tools/registry/sound-canon-full.json');
  if (!fs.existsSync(SOUND_FULL)) throw Error('sound canon record missing: ' + SOUND_FULL);
  for (const a of JSON.parse(fs.readFileSync(SOUND_FULL, 'utf8')).assets) if (a.distribution !== 'public_approved') put(a.sha256, false, 'audio:' + a.path, 'audio');
  return out;
}

/** Retired asset paths (D0_AUDIT section 10) that nothing may reference. */
export function retiredPaths() { return packInventory().retiredPaths; }

/** sha256 -> Set(public repo paths) where identical bytes are already published. */
function alreadyPublic() {
  const m = new Map();
  for (const a of packInventory().alreadyPublic || []) m.set(a.sha256, new Set(a.public));
  return m;
}
/** True when `name` (a repo path or a build-output path) is the published copy of these bytes. */
export function isAlreadyPublic(hash, name, table = alreadyPublic()) {
  const paths = table.get(hash);
  return !!paths && (paths.has(name) || paths.has('web/current/' + name));
}

const HOOK_PATTERNS = [/window\.HOJA_RESTRICTED_LOCAL\s*=/, /industrial-local\.js/, /restricted\/industrial\//, /restricted\/(?:vfx|common|factory|recovery|audio)\//];

/** entries: [name, Buffer][]; returns a list of problems (empty = clean). */
export function checkNoRestricted(entries, { allowRestricted = false } = {}) {
  const hashes = restrictedHashes(), pub = alreadyPublic();
  const retired = retiredPaths().flatMap((p) => [...new Set([p, encodeURI(p)])].map((s) => [p, s]));
  const problems = [];
  for (const [name, bytes] of entries) {
    const h = sha(bytes), hit = hashes.get(h);
    if (hit) {
      if (hit.zip) problems.push(`${name}: 원본 ZIP (${hit.label})`);
      else if (!(allowRestricted && [...hit.packs].some((p) => name.startsWith(`restricted/${p}/`))) && !isAlreadyPublic(h, name, pub)) problems.push(`${name}: 제한 에셋 (${hit.label})`);
    }
    if (/\.zip$/i.test(name)) problems.push(`${name}: ZIP 파일`);
    if (!allowRestricted && name.startsWith('restricted/')) problems.push(`${name}: 제한 경로`);
    if (/\.(html|js|json|css|txt|md)$/i.test(name)) {
      const text = bytes.toString('utf8');
      if (!allowRestricted) for (const re of HOOK_PATTERNS) if (re.test(text)) problems.push(`${name}: 로컬 제한 에셋 연결 코드 (${re.source})`);
      // Retired assets (replaced by P23/P34/P35/P39/P42/P43/P45/P46/P43_ground) must never be referenced,
      // in any build. The full registry (tools only) names each exactly once in its `retired` table.
      for (const [p, s] of retired) {
        const n = text.split(s).length - 1;
        if (n && !(name === RETIRED_DECLARATION && s === p && n === 1)) problems.push(`${name}: 폐기된 에셋 경로 참조 (${p})`);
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
    const hashes = restrictedHashes(), pub = alreadyPublic();
    for (const [f, b] of entries) {
      const h = sha(b), hit = hashes.get(h);
      if (hit && !isAlreadyPublic(h, f, pub)) problems.push(`${f}: ${hit.label}`);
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
