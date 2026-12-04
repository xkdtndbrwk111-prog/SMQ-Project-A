#!/usr/bin/env node
// Phase D-2 (D-2A-2): local install of the canonical HOJA audio (private registration,
// public licence review pending) into .local-restricted/audio/ (git-ignored).
//   node tools/restricted/audio-local.mjs install <HOJA-GAME-ASSETS>
//   node tools/restricted/audio-local.mjs status
// Every runtime file of tools/registry/sound-canon-full.json is copied and verified
// (SHA-256 + size against the full record, which was itself checked against the
// asset manifest by build_sound_canon.mjs). Nothing here may be committed or copied
// into dist-current/ (tools/restricted/guard.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LOCAL_ROOT, sha256, resolveAssetsDir, gitHead } from '../registry/asset-packs.mjs';
import { FULL_JSON } from '../registry/build_sound_canon.mjs';

export const AUDIO_DIR = path.join(LOCAL_ROOT, 'audio');
const MARKER = 'INSTALLED.json';

/** Runtime files wanted: Map(file name -> {sha256, bytes, path}). */
export function wantedAudio(full = JSON.parse(fs.readFileSync(FULL_JSON, 'utf8'))) {
  const out = new Map();
  for (const a of full.assets) if (a.manifestStatus === 'approved_current') out.set(path.basename(a.path), { sha256: a.sha256, bytes: a.bytes, path: a.path });
  return new Map([...out].sort(([x], [y]) => x.localeCompare(y)));
}

export function install(assets) {
  const want = wantedAudio();
  fs.rmSync(AUDIO_DIR, { recursive: true, force: true });
  fs.mkdirSync(AUDIO_DIR, { recursive: true });
  for (const [name, f] of want) {
    const b = fs.readFileSync(path.join(assets, f.path));
    if (sha256(b) !== f.sha256 || b.length !== f.bytes) throw Error('canonical audio mismatch: ' + f.path);
    fs.writeFileSync(path.join(AUDIO_DIR, name), b);
  }
  fs.writeFileSync(path.join(AUDIO_DIR, MARKER), JSON.stringify({ files: want.size, assetRepoCommit: gitHead(assets) }, null, 1) + '\n');
  return status();
}

/** {installed, files: {name: sha256}} or {installed:false, reason}. */
export function status() {
  if (!fs.existsSync(path.join(AUDIO_DIR, MARKER))) return { installed: false, reason: 'not installed' };
  const want = wantedAudio(), files = {};
  for (const [name, f] of want) {
    const p = path.join(AUDIO_DIR, name);
    if (!fs.existsSync(p)) return { installed: false, reason: 'missing ' + name };
    const b = fs.readFileSync(p);
    if (sha256(b) !== f.sha256) return { installed: false, reason: 'changed ' + name };
    files[name] = f.sha256;
  }
  return { installed: true, files };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'install') { const st = install(resolveAssetsDir(arg)); console.log(`installed ${Object.keys(st.files).length} canonical audio files → .local-restricted/audio/`); }
  else if (cmd === 'status') { const st = status(); console.log(st.installed ? `installed (${Object.keys(st.files).length} files)` : 'not installed: ' + st.reason); process.exit(st.installed ? 0 : 1); }
  else { console.error('usage: audio-local.mjs install <HOJA-GAME-ASSETS> | status'); process.exit(2); }
}
