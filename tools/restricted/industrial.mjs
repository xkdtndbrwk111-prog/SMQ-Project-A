#!/usr/bin/env node
// Phase A-2b: restricted industrial/factory packs — audit and explicit local install.
//
//   node tools/restricted/industrial.mjs audit   <HOJA-GAME-ASSETS>   # metadata only, no pixels written
//   node tools/restricted/industrial.mjs install <HOJA-GAME-ASSETS>   # extract into .local-restricted/ (git-ignored)
//   node tools/restricted/industrial.mjs status                        # is a verified local install present?
//
// SMQ-Project-A is a PUBLIC repository. Nothing produced by `install` may be
// committed or copied into dist-current/. The audit output contains names,
// sizes, hashes and classifications only (no image data).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listZip, entryProblem, readEntry } from '../assets/zip.mjs';
import { decodePng, alphaStats, nonEmptyCells } from '../assets/png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const LOCAL_DIR = path.join(root, '.local-restricted/industrial');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

// Pack ids are ours; filenames/hashes come from HOJA-GAME-ASSETS licenses/local_only.json.
export const PACKS = {
  factory: { file: 'Pixel_Platformer_Factory_and_Industrial_Tileset_v1.0.zip', tile: 16 },
  atomic: { file: '[FREE] Industrial Tileset.zip', tile: 32 }
};

function classify(pack, name) {
  const n = name.toLowerCase();
  if (pack === 'factory') {
    if (n.startsWith('png/x4/')) return { kind: 'upscaled_duplicate', runtime: false, note: '4x nearest copy of PNG/native; engine scales natively' };
    const m = /^png\/native\/([^/]+)\//.exec(n);
    if (m) return { kind: m[1], runtime: true };
    if (n.startsWith('animations/')) return { kind: 'animation_sheet', runtime: true };
    if (n === 'tileset.png' || n === 'spritesheet.png') return { kind: 'atlas', runtime: true };
    if (n === 'tileset_x4.png') return { kind: 'upscaled_duplicate', runtime: false };
    if (n === 'sample_level.png') return { kind: 'preview', runtime: false };
  } else {
    if (n.includes('_frames/')) return { kind: 'character_frame', runtime: false, note: 'same frames as *_spritesheet.png' };
    if (n.includes('spritesheet')) return { kind: 'character_sheet', runtime: true };
    if (n.includes('template')) return { kind: 'template', runtime: false };
    if (n.includes('far_background')) return { kind: 'background', runtime: true };
    if (n.includes('background')) return { kind: 'background_tileset', runtime: true };
    if (n.includes('industrial_tileset')) return { kind: 'tileset', runtime: true };
    if (/^\d\. (how to|license)/.test(n)) return { kind: 'documentation_image', runtime: false };
  }
  return { kind: 'other', runtime: false };
}

function readPolicy(assets) {
  const policy = JSON.parse(fs.readFileSync(path.join(assets, 'licenses/local_only.json'), 'utf8'));
  return Object.fromEntries(Object.entries(PACKS).map(([id, p]) => {
    const rec = policy.packs.find((x) => x.filename === p.file);
    if (!rec) throw Error('local_only.json has no record for ' + p.file);
    return [id, { ...p, ...rec }];
  }));
}

export function auditPacks(assets) {
  const packs = readPolicy(assets);
  const report = { schema: 'hoja-phaseA-industrial-audit-v1', generatedAt: new Date().toISOString(), packs: {}, totals: { png: 0, decoded: 0, failed: 0 } };
  const entriesOut = {};
  for (const [id, p] of Object.entries(packs)) {
    const zipPath = path.join(assets, p.storage_path);
    const buf = fs.readFileSync(zipPath), h = sha(buf);
    const entries = listZip(buf);
    const unsafe = entries.map((e) => [e.name, entryProblem(e)]).filter(([, x]) => x);
    const files = [];
    for (const e of entries) {
      if (e.isDir) continue;
      const rec = { name: e.name, bytes: e.usize, ...classify(id, e.name) };
      if (!entryProblem(e)) {
        const data = readEntry(buf, e);
        rec.sha256 = sha(data);
        if (/\.png$/i.test(e.name)) {
          report.totals.png++;
          try {
            const img = decodePng(data);
            Object.assign(rec, { width: img.width, height: img.height, colorType: img.color }, alphaStats(img));
            if (img.width % p.tile === 0 && img.height % p.tile === 0) rec.tileGrid = nonEmptyCells(img, p.tile, p.tile);
            report.totals.decoded++;
          } catch (err) { rec.decodeError = err.message; report.totals.failed++; }
        }
      }
      files.push(rec);
    }
    report.packs[id] = {
      file: p.file, sha256: h, expectedSha256: p.sha256, hashMatches: h === p.sha256, bytes: buf.length,
      restriction: p.restriction, licenseSource: p.license_source, entries: entries.length,
      png: files.filter((f) => /\.png$/i.test(f.name)).length, unsafeEntries: unsafe,
      byKind: files.reduce((a, f) => (a[f.kind] = (a[f.kind] || 0) + 1, a), {})
    };
    entriesOut[id] = files;
  }
  report.entries = entriesOut;
  return report;
}

export function install(assets) {
  const report = auditPacks(assets);
  for (const [id, p] of Object.entries(report.packs)) {
    if (!p.hashMatches) throw Error(`${id}: ZIP hash differs from licenses/local_only.json — not installing`);
    if (p.unsafeEntries.length) throw Error(`${id}: unsafe ZIP entries — not installing`);
  }
  if (report.totals.failed) throw Error('PNG decode failures — not installing');
  const packs = readPolicy(assets);
  fs.rmSync(LOCAL_DIR, { recursive: true, force: true });
  const installed = {};
  for (const [id, p] of Object.entries(packs)) {
    const buf = fs.readFileSync(path.join(assets, p.storage_path));
    const base = path.join(LOCAL_DIR, id);
    installed[id] = {};
    for (const e of listZip(buf)) {
      if (e.isDir) continue;
      const target = path.resolve(base, e.name);
      if (!target.startsWith(base + path.sep)) throw Error('escape ' + e.name);
      const data = readEntry(buf, e);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, data, { mode: 0o600 });
      installed[id][e.name] = sha(data);
    }
  }
  const marker = { schema: 'hoja-restricted-install-v1', pack: 'industrial', installedAt: new Date().toISOString(),
    assetRepoHead: gitHead(assets), policy: 'private_development_only — never commit, never ship', files: installed };
  fs.writeFileSync(path.join(LOCAL_DIR, 'INSTALLED.json'), JSON.stringify(marker, null, 1));
  return { report, marker };
}

export function status() {
  const markerPath = path.join(LOCAL_DIR, 'INSTALLED.json');
  if (!fs.existsSync(markerPath)) return { installed: false, reason: 'not installed' };
  const marker = JSON.parse(fs.readFileSync(markerPath, 'utf8'));
  for (const [id, files] of Object.entries(marker.files)) for (const [name, h] of Object.entries(files)) {
    const f = path.join(LOCAL_DIR, id, name);
    if (!fs.existsSync(f) || sha(fs.readFileSync(f)) !== h) return { installed: false, reason: 'modified or missing: ' + id + '/' + name };
  }
  return { installed: true, marker };
}

/** Every SHA-256 of every file inside the restricted packs (for leak guards). */
export function restrictedHashes(inventoryPath = path.join(root, 'verification/phaseA/industrial-inventory.json')) {
  const inv = JSON.parse(fs.readFileSync(inventoryPath, 'utf8'));
  const out = new Map();
  for (const [id, p] of Object.entries(inv.packs)) out.set(p.sha256, id + ':' + p.file);
  for (const [id, files] of Object.entries(inv.entries)) for (const f of files) if (f.sha256) out.set(f.sha256, id + ':' + f.name);
  return out;
}

function gitHead(dir) { try { return fs.readFileSync(path.join(dir, '.git/HEAD'), 'utf8').startsWith('ref:') ? (() => { const ref = fs.readFileSync(path.join(dir, '.git/HEAD'), 'utf8').slice(5).trim(); const p = path.join(dir, '.git', ref); return fs.existsSync(p) ? fs.readFileSync(p, 'utf8').trim() : null; })() : fs.readFileSync(path.join(dir, '.git/HEAD'), 'utf8').trim(); } catch { return null; } }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, dir] = process.argv.slice(2);
  const assets = path.resolve(dir || process.env.HOJA_ASSETS_DIR || path.join(root, '../HOJA-GAME-ASSETS'));
  if (cmd === 'audit') {
    const r = auditPacks(assets);
    const out = path.join(root, 'verification/phaseA/industrial-inventory.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, JSON.stringify(r, null, 1) + '\n');
    console.log(JSON.stringify({ totals: r.totals, packs: Object.fromEntries(Object.entries(r.packs).map(([k, v]) => [k, { hashMatches: v.hashMatches, entries: v.entries, png: v.png, unsafe: v.unsafeEntries.length, byKind: v.byKind }])) }, null, 1));
  } else if (cmd === 'install') {
    const { report, marker } = install(assets);
    console.log(`installed ${Object.values(marker.files).reduce((a, f) => a + Object.keys(f).length, 0)} files (${report.totals.png} PNG) into ${path.relative(root, LOCAL_DIR)} — local development only`);
  } else if (cmd === 'status') console.log(JSON.stringify(status(), (k, v) => k === 'files' ? undefined : v));
  else { console.error('usage: industrial.mjs audit|install|status [HOJA-GAME-ASSETS]'); process.exit(2); }
}
