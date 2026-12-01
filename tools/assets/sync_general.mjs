#!/usr/bin/env node
// Deterministic sync of APPROVED general graphics from HOJA-GAME-ASSETS into
// web/current/assets (Phase A-2d policy). Restricted packs are never eligible.
//   node tools/assets/sync_general.mjs lock <HOJA-GAME-ASSETS>   # (re)write the lock from the asset registry
//   node tools/assets/sync_general.mjs sync <HOJA-GAME-ASSETS>   # copy + verify against the lock
//   node tools/assets/sync_general.mjs check                      # verify web/current copies (no asset repo needed)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCK = path.join(root, 'tools/assets/general-assets.lock.json');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// Phase B selection: Hoja eyeless bodies, default eyes and expression patterns.
// eyes/overlays/* (54 sheets) implement the retired body-colour cover method and are excluded on purpose.
function selection(assets) {
  const reg = JSON.parse(fs.readFileSync(path.join(assets, 'registry/hoja_eye_layers.json'), 'utf8'));
  const files = [];
  for (const g of reg.groups) {
    files.push({ src: g.body, dest: `assets/hoja/body/${g.motion}.png`, role: 'hoja_body', motion: g.motion, frames: g.frames });
    files.push({ src: g.default_eyes, dest: `assets/hoja/eyes/default/${g.motion}.png`, role: 'hoja_default_eyes', motion: g.motion, frames: g.frames, anchors: g.anchors });
  }
  for (const [name, p] of Object.entries(reg.expression_patterns)) files.push({ src: p, dest: `assets/hoja/eyes/patterns/${path.basename(p)}`, role: 'hoja_expression', expression: name });
  for (const f of files) if (/\/overlays\//.test(f.src) || f.src.startsWith('restricted/')) throw Error('not eligible: ' + f.src);
  return { reg, files };
}

const [cmd, dir] = process.argv.slice(2);
if (cmd === 'lock') {
  const assets = path.resolve(dir);
  const { reg, files } = selection(assets);
  const head = execFileSync('git', ['-C', assets, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const manifest = JSON.parse(fs.readFileSync(path.join(assets, 'registry/graphics_manifest.json'), 'utf8'));
  const known = new Map(manifest.files.map((f) => [f.path, f.sha256]));
  for (const f of files) {
    f.sha256 = sha(fs.readFileSync(path.join(assets, f.src)));
    if (known.has(f.src) && known.get(f.src) !== f.sha256) throw Error('manifest mismatch: ' + f.src);
  }
  const lock = { schema: 'hoja-general-assets-lock-v1', assetRepoHead: head, source: 'HOJA-GAME-ASSETS', note: 'Approved project-owned graphics only. Overlays (retired cover method) and restricted packs excluded.',
    hoja: { frameSize: reg.default_frame_size, patternSize: reg.expression_pattern_size, patternAnchor: reg.expression_pattern_anchor, lighting: reg.lighting_contract, sleep: reg.sleep }, files };
  fs.writeFileSync(LOCK, JSON.stringify(lock, null, 1) + '\n');
  console.log(`lock: ${files.length} files @ ${head}`);
} else if (cmd === 'sync' || cmd === 'check') {
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  const problems = [];
  for (const f of lock.files) {
    const dest = path.join(root, 'web/current', f.dest);
    if (cmd === 'sync') {
      const b = fs.readFileSync(path.join(path.resolve(dir), f.src));
      if (sha(b) !== f.sha256) { problems.push('source changed: ' + f.src); continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, b);
    }
    if (!fs.existsSync(dest)) problems.push('missing: ' + f.dest);
    else if (sha(fs.readFileSync(dest)) !== f.sha256) problems.push('modified: ' + f.dest);
  }
  if (problems.length) { console.error('FAIL\n' + problems.join('\n')); process.exit(1); }
  console.log(`PASS ${lock.files.length} approved files match lock (asset repo ${lock.assetRepoHead.slice(0, 7)})`);
} else { console.error('usage: sync_general.mjs lock|sync <HOJA-GAME-ASSETS> | check'); process.exit(2); }
