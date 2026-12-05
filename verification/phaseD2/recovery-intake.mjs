// HOJA 2.0 recovered environment graphics intake check (supervisor 2026-12-05).
// Read-only. Checks the asset repository's recovery folder against its manifest and
// compares it with the existing canon and with the images the engine embeds today.
//   node verification/phaseD2/recovery-intake.mjs [assetRepo=../HOJA-GAME-ASSETS] > out.json
// Exit code 1 if any manifest check fails.
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const A = path.resolve(process.argv[2] || '../HOJA-GAME-ASSETS');
const DIR = 'restricted/themes/hoja_theme_recovery_20261205';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const png = (b) => ({ sig: b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a', w: b.readUInt32BE(16), h: b.readUInt32BE(20) });
const m = JSON.parse(readFileSync(path.join(A, DIR, 'manifest.json'), 'utf8'));
const head = execFileSync('git', ['-C', A, 'rev-parse', 'HEAD']).toString().trim();
const base = (p) => p.split('/').pop().replace(/\.png$/, '');

// 1. Manifest: every file present and identical to its record.
const manifest = m.assets.map((a) => {
  const b = readFileSync(path.join(A, a.path)); const p = png(b); const e = [];
  if (sha(b) !== a.sha256) e.push('sha256');
  if (a.expected_sha256 && a.expected_sha256 !== a.sha256) e.push('expected_sha256');
  if (b.length !== a.bytes) e.push('bytes');
  if (!p.sig) e.push('png signature');
  if (p.w !== a.size[0] || p.h !== a.size[1]) e.push(`size ${p.w}x${p.h}`);
  if (execFileSync('git', ['-C', A, 'hash-object', a.path]).toString().trim() !== a.git_blob_sha) e.push('git blob');
  if (a.existing_identical_path && sha(readFileSync(path.join(A, a.existing_identical_path))) !== a.sha256) e.push('existing_identical_path differs');
  return { path: a.path.slice(DIR.length + 1), status: a.status, hash: a.hash_status, size: a.size, problems: e };
});
const counts = { assets: m.assets.length, approved_current: m.assets.filter((a) => a.status === 'approved_current').length, surface_reference: m.assets.filter((a) => a.status === 'retained_surface_original_reference').length, excluded: m.excluded.length };
const countProblems = [];
if (counts.assets !== m.asset_count || counts.approved_current !== m.active_new_or_revised_count || counts.surface_reference !== m.surface_reference_count || counts.excluded !== m.exclusion_count) countProblems.push('manifest counts');
const excludedPresent = m.excluded.filter((e) => existsSync(path.join(A, DIR, e.path))).map((e) => e.path);
const filesOnDisk = []; const walk = (d) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else filesOnDisk.push(path.relative(path.join(A, DIR), p)); } }; walk(path.join(A, DIR));
const unlisted = filesOnDisk.filter((f) => f.endsWith('.png') && !m.assets.some((a) => a.path === `${DIR}/${f}`));
// Exclusion list (directive §6, C07-3): stone pillars, discarded railings, gates/arches.
const banned = /pillar|column|railing|rail|gate|arch|석주|난간|관문|아치/i;
const bannedNames = filesOnDisk.filter((f) => banned.test(f));

// 2. Engine images embedded in web/current/arcade.html (data URIs by <img id>).
const html = readFileSync('web/current/arcade.html', 'utf8'); const engine = {};
for (const x of html.matchAll(/<img id="([^"]+)"[^>]*?src="data:image\/png;base64,([^"]+)"/g)) { const b = Buffer.from(x[2], 'base64'); engine[x[1]] = { b64: x[2], sha: sha(b), ...png(b) }; }

// 3. Byte duplicates of the 39 new/revised files anywhere else (asset repo, game web/current files).
const index = new Map(); const add = (root, rel) => { try { const b = readFileSync(path.join(root, rel)); const h = sha(b); if (!index.has(h)) index.set(h, []); index.get(h).push(rel); } catch {} };
for (const f of execFileSync('git', ['-C', A, 'ls-files', '*.png']).toString().split('\n').filter(Boolean)) if (!f.startsWith(DIR + '/')) add(A, f);
for (const f of execFileSync('git', ['ls-files', 'web/current']).toString().split('\n').filter((f) => f.endsWith('.png'))) add('.', f);
for (const [id, e] of Object.entries(engine)) { if (!index.has(e.sha)) index.set(e.sha, []); index.get(e.sha).push('engine:' + id); }
const duplicates = m.assets.filter((a) => a.status === 'approved_current').map((a) => ({ path: a.path.slice(DIR.length + 1), sameBytesElsewhere: index.get(a.sha256) || [] }));

// 4. Surface originals vs the engine's embedded image of the same name (bytes).
const surface = m.assets.filter((a) => a.status === 'retained_surface_original_reference').map((a) => { const id = base(a.path); const e = engine[id]; return { id, engine: e ? (e.sha === a.sha256 ? 'IDENTICAL' : 'DIFFERENT') : 'NOT IN ENGINE', existing: a.existing_identical_path }; });

// 5. Pixels: T01 terrain atlases vs the engine's current terrain atlas per theme, in Chrome.
const T01 = { forest: 'sgTerrain', autumn: 'thAutTerrain', tropical: 'thTroTerrain', winter: 'thWinTerrain', cave: null, underwater: null };
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
const page = await browser.newPage();
const pixels = async (aB64, bB64) => page.evaluate(async ([x, y]) => {
  const load = (s) => new Promise((r, j) => { const i = new Image(); i.onload = () => r(i); i.onerror = j; i.src = 'data:image/png;base64,' + s; });
  const [a, b] = await Promise.all([load(x), load(y)]);
  if (a.width !== b.width || a.height !== b.height) return { sameSize: false };
  const get = (i) => { const c = new OffscreenCanvas(i.width, i.height); const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; };
  const p = get(a), q = get(b); let diff = 0, alphaOnlyA = 0, alphaOnlyB = 0; const tiles = new Set();
  for (let k = 0; k < p.length; k += 4) { if (p[k] !== q[k] || p[k + 1] !== q[k + 1] || p[k + 2] !== q[k + 2] || p[k + 3] !== q[k + 3]) { diff++; const n = k / 4; tiles.add(Math.floor((n % a.width) / 16) + ',' + Math.floor(n / a.width / 16)); if (p[k + 3] && !q[k + 3]) alphaOnlyA++; if (!p[k + 3] && q[k + 3]) alphaOnlyB++; } }
  return { sameSize: true, pixels: a.width * a.height, differentPixels: diff, differentTiles16: tiles.size, differentTileList: [...tiles].sort((u, v) => { const [a1, b1] = u.split(',').map(Number), [a2, b2] = v.split(',').map(Number); return b1 - b2 || a1 - a2; }), tiles16: (a.width / 16) * (a.height / 16), opaqueOnlyInRecovered: alphaOnlyA, opaqueOnlyInEngine: alphaOnlyB };
}, [aB64, bB64]);
const terrain = [];
for (const [theme, id] of Object.entries(T01)) {
  const a = m.assets.find((x) => x.path.endsWith(`T01_terrain_v0.2/${theme}_atlas.png`)); const b64 = readFileSync(path.join(A, a.path)).toString('base64');
  terrain.push({ theme, engineImage: id, ...(id ? { bytes: engine[id].sha === a.sha256 ? 'IDENTICAL' : 'DIFFERENT', engineSize: [engine[id].w, engine[id].h], ...(await pixels(b64, engine[id].b64)) } : { note: 'no engine terrain atlas of this format for this theme' }) });
}
// Cave background: v0.4 layers vs the 1.5 caveBg (excluded legacy), sizes only.
const caveLayers = m.assets.filter((a) => a.path.includes('T02_cave_underwater_v0.4/')).map((a) => ({ file: base(a.path), size: a.size, layer: a.metadata && (a.metadata.layer || a.metadata.preview_layer && a.metadata.preview_layer.label) || null }));
await browser.close();

const result = { assetRepo: { head, folder: DIR }, counts, manifestOk: manifest.every((x) => !x.problems.length) && !countProblems.length && !excludedPresent.length && !unlisted.length,
  manifestProblems: manifest.filter((x) => x.problems.length), countProblems, excludedPresent, unlistedPng: unlisted, bannedNames, crossChecks: { total: m.cross_checks.length, byteMatch: m.cross_checks.filter((c) => c.match).length, pixelMatch: m.cross_checks.filter((c) => c.rgba_pixel_match !== false).length },
  surface, duplicates, terrain, caveLayers, engineCaveBg: engine.caveBg ? { size: [engine.caveBg.w, engine.caveBg.h] } : null };
console.log(JSON.stringify(result, null, 1));
process.exitCode = result.manifestOk ? 0 : 1;
