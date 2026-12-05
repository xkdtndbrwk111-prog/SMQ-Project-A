#!/usr/bin/env node
// Phase D-1A: explicit local install of the restricted HOJA packs used by the
// asset metadata registry (full profile: tools/registry/hoja-assets-full.js).
//
//   node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS> [vfx,common,factory,recovery]
//   node tools/restricted/assets-local.mjs status
//
// Copies every file referenced by HOJA_ASSETS for the pack into
// .local-restricted/<pack>/<path below the pack root> (git-ignored), verifying
// each file's SHA-256 and size against BOTH the pack manifest in the asset
// repository and the registry. The industrial installer (industrial.mjs) is
// separate and unchanged.
//
// SMQ-Project-A is a PUBLIC repository: nothing installed here may be
// committed or copied into dist-current/ (enforced by tools/restricted/guard.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PACKS, PACK_IDS, LOCAL_ROOT, sha256, manifestFiles, loadAssetRegistry, gitHead, resolveAssetsDir, root } from '../registry/asset-packs.mjs';

export { LOCAL_ROOT, PACK_IDS };
const MARKER = 'INSTALLED.json';

/** Files the registry needs for a pack: Map(rel -> {sha256, bytes}). */
export function wantedFiles(pack, reg = loadAssetRegistry()) {
  const out = new Map();
  for (const e of reg.list({ pack })) for (const v of Object.values(e.variants)) {
    const rel = v.src.slice(pack.length + 1);
    if (!rel || rel.includes('..') || path.isAbsolute(rel)) throw Error('unsafe src ' + v.src);
    out.set(rel, { sha256: v.sha256, bytes: v.bytes });
  }
  return new Map([...out].sort(([a], [b]) => a.localeCompare(b)));
}

export function install(assets, packs = PACK_IDS) {
  const reg = loadAssetRegistry();
  const result = {};
  for (const pack of packs) {
    if (!PACKS[pack]) throw Error('unknown pack ' + pack);
    const manifest = manifestFiles(assets, pack), want = wantedFiles(pack, reg);
    // Verify everything before touching the install directory.
    const data = new Map();
    for (const [rel, w] of want) {
      const assetPath = PACKS[pack].assetRoot + rel, m = manifest.get(assetPath);
      if (!m) throw Error(`${pack}: ${assetPath} is not in ${PACKS[pack].manifest}`);
      if (m.sha256 !== w.sha256 || m.bytes !== w.bytes) throw Error(`${pack}: registry and manifest disagree for ${rel} - regenerate with tools/registry/build_asset_meta.mjs`);
      const buf = fs.readFileSync(path.join(assets, assetPath));
      if (sha256(buf) !== m.sha256 || buf.length !== m.bytes) throw Error(`${pack}: ${assetPath} does not match its manifest hash - not installing`);
      data.set(rel, buf);
    }
    const dir = path.join(LOCAL_ROOT, pack);
    fs.rmSync(dir, { recursive: true, force: true });
    const files = {};
    for (const [rel, buf] of data) {
      const target = path.resolve(dir, rel);
      if (!target.startsWith(dir + path.sep)) throw Error('escape ' + rel);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, buf, { mode: 0o600 });
      files[rel] = sha256(buf);
    }
    const marker = { schema: 'hoja-restricted-install-v1', pack, assetRepoHead: gitHead(assets), registrySchema: reg.SCHEMA, registryAssetCommit: reg.source.assetRepoCommit,
      policy: 'private_development_only - never commit, never ship', files };
    fs.writeFileSync(path.join(dir, MARKER), JSON.stringify(marker, null, 1) + '\n');
    result[pack] = Object.keys(files).length;
  }
  return result;
}

/** Is a verified, current install of `pack` present? */
export function packStatus(pack, reg = loadAssetRegistry()) {
  const dir = path.join(LOCAL_ROOT, pack), markerPath = path.join(dir, MARKER);
  if (!fs.existsSync(markerPath)) return { installed: false, reason: 'not installed' };
  const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  const want = wantedFiles(pack, reg);
  for (const [rel, w] of want) {
    const f = path.join(dir, rel);
    if (marker.files[rel] !== w.sha256) return { installed: false, reason: 'stale install (registry changed): ' + rel };
    if (!fs.existsSync(f) || sha256(fs.readFileSync(f)) !== w.sha256) return { installed: false, reason: 'modified or missing: ' + rel };
  }
  return { installed: true, files: Object.fromEntries([...want].map(([rel, w]) => [rel, w.sha256])), assetRepoHead: marker.assetRepoHead };
}

export function status() {
  const reg = loadAssetRegistry();
  return Object.fromEntries(PACK_IDS.map((p) => [p, packStatus(p, reg)]));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, dir, list] = process.argv.slice(2);
  if (cmd === 'install') {
    const assets = resolveAssetsDir(dir);
    const packs = list ? list.split(',') : PACK_IDS;
    const r = install(assets, packs);
    console.log(Object.entries(r).map(([p, n]) => `${p}: ${n} files`).join(', ') + ` -> ${path.relative(root, LOCAL_ROOT)}/<pack> (local development only)`);
  } else if (cmd === 'status') {
    const st = status();
    console.log(JSON.stringify(Object.fromEntries(Object.entries(st).map(([p, s]) => [p, s.installed ? { installed: true, files: Object.keys(s.files).length, assetRepoHead: s.assetRepoHead } : s])), null, 1));
    if (!Object.values(st).every((s) => s.installed)) process.exitCode = 1;
  } else { console.error('usage: assets-local.mjs install <HOJA-GAME-ASSETS> [vfx,common,factory,recovery] | status'); process.exit(2); }
}
