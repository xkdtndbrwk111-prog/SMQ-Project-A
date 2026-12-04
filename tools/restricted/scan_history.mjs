#!/usr/bin/env node
// Pre-push guard: scan EVERY blob reachable in a commit range (not just the
// working tree) for restricted pack bytes, archives, images of restricted
// content, local-only paths and credential-like strings.
//   node tools/restricted/scan_history.mjs <base>..<head>
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { restrictedHashes, isAlreadyPublic } from './guard.mjs';
import { personalPathHits } from './privacy.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const range = process.argv[2];
if (!range || !range.includes('..')) { console.error('usage: scan_history.mjs <base>..<head>'); process.exit(2); }
const git = (args, opts = {}) => execFileSync('git', ['-C', root, ...args], { maxBuffer: 1 << 28, ...opts });
const commits = git(['rev-list', range], { encoding: 'utf8' }).split('\n').filter(Boolean);
const hashes = restrictedHashes();
const SECRET = [/gh[pousr]_[A-Za-z0-9]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/, /-----BEGIN [A-Z ]*PRIVATE KEY-----/, /AKIA[0-9A-Z]{16}/, /xox[baprs]-[A-Za-z0-9-]{10,}/, /"private_key"\s*:/, /AIza[0-9A-Za-z_-]{35}/];
const base = range.split('..')[0];
const baseBlobs = new Set(git(['ls-tree', '-r', base], { encoding: 'utf8' }).split('\n').filter(Boolean).map((l) => l.split(/\s+/)[2]));
const problems = [], seen = new Set();
let blobs = 0, images = [];
for (const c of commits) {
  for (const line of git(['ls-tree', '-r', '-z', c], { encoding: 'utf8' }).split('\0').filter(Boolean)) {
    const [meta, file] = line.split('\t'), [, type, sha] = meta.split(' ');
    if (type !== 'blob' || seen.has(sha + file)) continue;
    seen.add(sha + file);
    // Only blobs introduced or changed in the range matter; the base tree was already published.
    if (baseBlobs.has(sha)) continue;
    blobs++;
    const data = git(['cat-file', 'blob', sha]);
    const h = crypto.createHash('sha256').update(data).digest('hex');
    if (hashes.has(h) && !isAlreadyPublic(h, file)) problems.push(`${c.slice(0, 7)} ${file}: restricted bytes (${hashes.get(h).label})`);
    if (/\.(zip|7z|rar|tar|gz|tgz)$/i.test(file)) problems.push(`${c.slice(0, 7)} ${file}: archive`);
    if (/^(\.local-restricted|dist-current-restricted|dist-current|dist-current-test)\//.test(file)) problems.push(`${c.slice(0, 7)} ${file}: local/build output path`);
    if (/\.(png|jpe?g|gif|webp)$/i.test(file)) images.push(file);
    if (data.length < 8e6) { const t = data.toString('utf8').replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, 'data:<base64>'); /* embedded media can contain key-like byte runs */ for (const re of SECRET) if (re.test(t)) problems.push(`${c.slice(0, 7)} ${file}: credential-like string ${re.source}`); if (/\.(md|txt|log|json|jsonl|mjs|js|cjs|sh|py|html|css|csv|yml|yaml|gs)$/i.test(file) && personalPathHits(t).length) problems.push(`${c.slice(0, 7)} ${file}: local absolute path with an account name`); }
  }
}
console.log(JSON.stringify({ range, commits: commits.length, newOrChangedBlobs: blobs, images: [...new Set(images)], problems }, null, 1));
process.exit(problems.length ? 1 : 0);
