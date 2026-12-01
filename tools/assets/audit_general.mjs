#!/usr/bin/env node
// Phase A-2a: audit the general (non-restricted) graphics of HOJA-GAME-ASSETS.
// Usage: node tools/assets/audit_general.mjs <HOJA-GAME-ASSETS checkout> [out.json]
// Read-only with respect to the asset repository.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { decodePng, alphaStats } from './png.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = path.resolve(process.argv[2] || process.env.HOJA_ASSETS_DIR || '');
if (!fs.existsSync(path.join(assets, 'registry/graphics_manifest.json'))) throw Error('asset checkout not found: ' + assets);
const out = process.argv[3] || path.join(root, 'verification/phaseA/asset-audit-general.json');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const git = (...a) => execFileSync('git', ['-C', assets, ...a], { encoding: 'utf8', maxBuffer: 1 << 26 });

const head = git('rev-parse', 'HEAD').trim();
const tracked = git('ls-files', '-z').split('\0').filter(Boolean);
const trackedSet = new Set(tracked), lowerMap = new Map(tracked.map((p) => [p.toLowerCase(), p]));
const manifest = JSON.parse(fs.readFileSync(path.join(assets, 'registry/graphics_manifest.json')));
const anim = JSON.parse(fs.readFileSync(path.join(assets, 'registry/animation_registry.json')));
const groupPaths = JSON.parse(fs.readFileSync(path.join(assets, 'registry/group_paths.json'))).groups;
const receipt = JSON.parse(fs.readFileSync(path.join(assets, 'registry/graphics_import_receipt_20261201.json')));

const problems = [];
const note = (kind, p, detail) => problems.push({ kind, path: p, detail });

// 1. Manifest hash re-verification against the actual tree.
let manifestPass = 0;
for (const f of manifest.files) {
  const abs = path.join(assets, f.path);
  if (!trackedSet.has(f.path)) {
    const ci = lowerMap.get(f.path.toLowerCase());
    note(ci ? 'manifest_case_mismatch' : 'manifest_missing', f.path, ci || null);
    continue;
  }
  const b = fs.readFileSync(abs);
  if (b.length !== f.bytes || sha(b) !== f.sha256) note('manifest_hash_mismatch', f.path, { bytes: b.length });
  else manifestPass++;
}

// 2. Decode every PNG in the repository (general graphics + archive), never restricted ZIPs.
const pngs = tracked.filter((p) => p.toLowerCase().endsWith('.png') && !p.startsWith('restricted/'));
const byHash = new Map();
const images = {};
for (const p of pngs) {
  const b = fs.readFileSync(path.join(assets, p)), h = sha(b);
  const rec = { sha256: h, bytes: b.length, area: p.split('/')[0] === 'graphics' ? 'runtime_candidate' : 'archive' };
  try {
    const img = decodePng(b);
    rec.pixelSha256 = sha(Buffer.concat([Buffer.from(img.width + 'x' + img.height + ':'), img.rgba]));
    Object.assign(rec, { width: img.width, height: img.height, colorType: img.color, bitDepth: img.depth, interlaced: img.interlace }, alphaStats(img));
  } catch (e) { rec.decodeError = String(e.message); note('png_decode_failed', p, e.message); }
  images[p] = rec;
  (byHash.get(h) || byHash.set(h, []).get(h)).push(p);
}

// 3. Animation registry frame-grid checks.
const animIssues = [];
for (const a of anim.originals) {
  const img = images[a.path];
  if (!img) { note(lowerMap.has(a.path.toLowerCase()) ? 'animation_case_mismatch' : 'animation_missing', a.path); continue; }
  if (img.decodeError) continue;
  const cols = img.width / a.frame_width, rows = img.height / a.frame_height;
  if (!Number.isInteger(cols) || !Number.isInteger(rows)) animIssues.push({ path: a.path, reason: 'sheet not a multiple of frame', size: [img.width, img.height], frame: [a.frame_width, a.frame_height] });
  else if (a.frames > cols * rows) animIssues.push({ path: a.path, reason: 'frames exceed grid', frames: a.frames, grid: cols * rows });
  else if (a.columns && a.columns !== cols) animIssues.push({ path: a.path, reason: 'column count differs', registry: a.columns, actual: cols });
  if (a.sha256 && a.sha256 !== img.sha256) note('animation_hash_mismatch', a.path);
}
for (const p of anim.additional_settings || []) if (!trackedSet.has(p)) note(lowerMap.has(p.toLowerCase()) ? 'animation_settings_case_mismatch' : 'animation_settings_missing', p);

// 4. Group path registry: every mapped file exists with the exact case.
let groupFiles = 0;
const groupOf = {};
for (const [g, files] of Object.entries(groupPaths)) for (const [rel, p] of Object.entries(files)) {
  groupFiles++;
  if (!trackedSet.has(p)) note(lowerMap.has(p.toLowerCase()) ? 'group_case_mismatch' : 'group_missing', p, g + ':' + rel);
  else groupOf[p] = g;
}
// Group animation frame settings (frameSize vs actual sheet).
for (const g of Object.keys(groupPaths)) {
  const ap = groupPaths[g]['animation.json'];
  if (!ap || !trackedSet.has(ap)) continue;
  const spec = JSON.parse(fs.readFileSync(path.join(assets, ap)));
  const walk = (o, keyPath) => {
    if (!o || typeof o !== 'object') return;
    if (typeof o.file === 'string' && Array.isArray(o.frameSize)) {
      const p = groupPaths[g][o.file] || groupPaths[g][path.posix.join(path.posix.dirname(keyPath), o.file)];
      const img = p && images[p];
      if (!img) animIssues.push({ group: g, file: o.file, reason: 'group sheet not resolvable via group_paths' });
      else if (!img.decodeError) {
        const [fw, fh] = o.frameSize, cols = img.width / fw, rows = img.height / fh;
        if (!Number.isInteger(cols) || !Number.isInteger(rows)) animIssues.push({ group: g, path: p, reason: 'sheet not a multiple of frameSize', size: [img.width, img.height], frameSize: o.frameSize });
        else if (o.frameCount && o.frameCount > cols * rows) animIssues.push({ group: g, path: p, reason: 'frameCount exceeds grid', frameCount: o.frameCount, grid: cols * rows });
      }
    }
    for (const [k, v] of Object.entries(o)) if (v && typeof v === 'object') walk(v, keyPath);
  };
  walk(spec, '');
}

// 5. Duplicates inside the repository and against the game's current assets.
const dupGroups = [...byHash.values()].filter((v) => v.length > 1);
const gameHashes = new Map(), gamePixels = new Map();
const addGame = (label, b) => {
  gameHashes.set(sha(b), label);
  if (/\.webp$/i.test(label)) return;
  try { const img = decodePng(b); gamePixels.set(sha(Buffer.concat([Buffer.from(img.width + 'x' + img.height + ':'), img.rgba])), label); } catch {}
};
const walkDir = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walkDir(path.join(d, e.name)) : [path.join(d, e.name)]);
for (const f of walkDir(path.join(root, 'web/current/assets'))) if (/\.(png|webp)$/i.test(f)) addGame('web/current/' + path.relative(path.join(root, 'web/current'), f), fs.readFileSync(f));
const embedded = fs.readFileSync(path.join(root, 'web/current/arcade.html'), 'utf8');
for (const m of embedded.matchAll(/"([^"\n]{1,160}\.png|[A-Za-z0-9_]{2,40})":"data:image\/png;base64,([A-Za-z0-9+/=]+)"/g)) addGame('arcade.html#' + m[1], Buffer.from(m[2], 'base64'));
for (const m of embedded.matchAll(/<img id="([A-Za-z0-9_]{2,60})"[^>]*?src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/g)) addGame('arcade.html#img:' + m[1], Buffer.from(m[2], 'base64'));
const inGame = Object.entries(images).filter(([p, r]) => p.startsWith('graphics/') && (gameHashes.has(r.sha256) || gamePixels.has(r.pixelSha256)))
  .map(([p, r]) => ({ path: p, game: gameHashes.get(r.sha256) || gamePixels.get(r.pixelSha256), match: gameHashes.has(r.sha256) ? 'bytes' : 'pixels' }));

// 6. Classification and counts.
const graphics = Object.keys(images).filter((p) => p.startsWith('graphics/'));
const cat = (p) => p.split('/')[1];
const counts = {};
for (const p of graphics) counts[cat(p)] = (counts[cat(p)] || 0) + 1;
const provenance = Object.fromEntries(anim.originals.map((a) => [a.path, a.provenance]));
const inventory = graphics.map((p) => ({
  id: 'gen:' + p.replace(/^graphics\//, '').replace(/\.png$/i, ''),
  path: p, ...images[p], category: cat(p), group: groupOf[p] || null,
  provenance: provenance[p] || (groupOf[p] ? 'approved_group:' + groupOf[p] : 'unregistered'),
  approval: groupOf[p] ? (manifest.approved_groups.find((x) => x.group === groupOf[p])?.status || 'group_without_approval_record') : provenance[p] ? 'original_registered' : 'unknown',
  license: provenance[p] === 'grafxkid_original' ? 'CC0-1.0 (licenses/grafxkid)' : groupOf[p] ? 'project-owned derivative (approval record)' : 'unverified',
  localOnly: false,
  releaseEligible: !images[p].decodeError && (!!groupOf[p] || !!provenance[p]),
  gameImplemented: 'see registry', makerLinked: 'see registry',
  presentInGame: gameHashes.get(images[p].sha256) || gamePixels.get(images[p].pixelSha256) || null
}));

const report = {
  schema: 'hoja-phaseA-general-asset-audit-v1', generatedAt: new Date().toISOString(),
  assetRepoHead: head, expectedHead: '05e0292e7adc69b910b123e85a81ef33fae2f115', headMatches: head === '05e0292e7adc69b910b123e85a81ef33fae2f115',
  trackedFiles: tracked.length, receipt,
  manifest: { entries: manifest.files.length, pass: manifestPass, fail: manifest.files.length - manifestPass, statusText: manifest.status },
  png: { total: pngs.length, graphics: graphics.length, archive: pngs.length - graphics.length, decodeFailures: Object.values(images).filter((r) => r.decodeError).length, byCategory: counts },
  animationRegistry: { originals: anim.originals.length, issues: animIssues },
  groupPaths: { groups: Object.keys(groupPaths).length, files: groupFiles },
  duplicatesInRepo: dupGroups, presentInGame: inGame, problems,
  inventory
};
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify({ head, headMatches: report.headMatches, trackedFiles: tracked.length, manifest: report.manifest, png: report.png, animIssues: animIssues.length, problems: problems.length, problemKinds: problems.reduce((a, p) => (a[p.kind] = (a[p.kind] || 0) + 1, a), {}), duplicateGroups: dupGroups.length, presentInGame: inGame.length }, null, 1));
