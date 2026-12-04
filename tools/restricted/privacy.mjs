#!/usr/bin/env node
// Phase D-2 (D-1C-1): personal-path check for committed logs and test results.
// Local absolute paths name the macOS/Linux/Windows account (e.g. /Users/<name>/...)
// and must not be committed. Shared by scan_history.mjs (new blobs in a push range)
// and this CLI (working tree: tracked + untracked, not ignored).
//   node tools/restricted/privacy.mjs          -> exit 1 on any hit
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Generic account-path shapes. "/Users/Shared" and placeholders like "/Users/<name>" are not accounts.
export const PERSONAL_PATH = [
  /\/Users\/(?!Shared\/|<)[A-Za-z0-9._-]+\//,
  /\/home\/(?!<)[a-z_][a-z0-9._-]*\//,
  /[A-Za-z]:\\\\?Users\\\\?(?!Public\\|<)[^\\\s"']+\\/,
  /\/(private\/)?var\/folders\/[A-Za-z0-9_+-]{2}\//,
  /\/private\/tmp\/claude-\d+\//,
];

export function personalPathHits(text) {
  const t = text.replace(/data:[a-z]+\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g, 'data:<base64>');
  const hits = [];
  for (const re of PERSONAL_PATH) { const m = t.match(re); if (m) hits.push(m[0]); }
  // The account running this check, in any other spelling (e.g. inside a URL).
  let user = ''; try { user = os.userInfo().username; } catch { /* no account */ }
  if (user && user.length >= 4 && new RegExp(`[/\\\\]${user.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[/\\\\]`).test(t)) hits.push(`<current account name in a path>`);
  return hits;
}

const TEXT = /\.(md|txt|log|json|jsonl|mjs|js|cjs|sh|py|html|css|csv|yml|yaml|gs)$/i;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const files = execFileSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0').filter((f) => f && TEXT.test(f));
  const problems = [];
  for (const f of files) {
    let data; try { data = fs.readFileSync(path.join(root, f)); } catch { continue; }
    if (data.length > 8e6) continue;
    for (const h of personalPathHits(data.toString('utf8'))) problems.push(`${f}: ${h.replace(/\/Users\/[^/]+\//, '/Users/<name>/').replace(/\/home\/[^/]+\//, '/home/<name>/')}`);
  }
  console.log(JSON.stringify({ scanned: files.length, problems }, null, 1));
  process.exit(problems.length ? 1 : 0);
}
