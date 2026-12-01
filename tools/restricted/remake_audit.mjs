#!/usr/bin/env node
// Phase A-2b (추가 지시): industrial pack remake-feasibility audit.
// Groups the 451 PNGs into independent asset kinds / animation groups /
// variants / duplicates and compares style metrics with existing HOJA
// graphics. Writes metadata only (no pixels). Requires a verified local
// install (.local-restricted/industrial) and the general asset checkout.
//   node tools/restricted/remake_audit.mjs <HOJA-GAME-ASSETS>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../assets/png.mjs';
import { status, LOCAL_DIR } from './industrial.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = path.resolve(process.argv[2] || path.join(root, '../HOJA-GAME-ASSETS'));
if (!status().installed) throw Error('industrial pack not installed locally');
const inv = JSON.parse(fs.readFileSync(path.join(root, 'verification/phaseA/industrial-inventory.json'), 'utf8'));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const load = (p) => decodePng(fs.readFileSync(p));

function pixelKey(img) { return sha(Buffer.concat([Buffer.from(img.width + 'x' + img.height), img.rgba])); }
function downscale(img, k) {
  const w = img.width / k, h = img.height / k, out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) img.rgba.copy(out, (y * w + x) * 4, ((y * k) * img.width + x * k) * 4, ((y * k) * img.width + x * k) * 4 + 4);
  return { width: w, height: h, rgba: out };
}
/** Style metrics of opaque pixels. */
function style(imgs) {
  const colors = new Set(); let n = 0, lum = 0, sat = 0, edge = 0, edgeDark = 0, partial = 0, minL = 1, maxL = 0;
  for (const img of imgs) {
    const { width: w, height: h, rgba } = img;
    const a = (x, y) => (x < 0 || y < 0 || x >= w || y >= h) ? 0 : rgba[(y * w + x) * 4 + 3];
    const L = (i) => (0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2]) / 255;
    let localMin = 1;
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3]) localMin = Math.min(localMin, L(i));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4; if (!rgba[i + 3]) continue;
      if (rgba[i + 3] < 255) partial++;
      n++; const l = L(i); lum += l; minL = Math.min(minL, l); maxL = Math.max(maxL, l);
      const mx = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]), mn = Math.min(rgba[i], rgba[i + 1], rgba[i + 2]);
      sat += mx ? (mx - mn) / mx : 0;
      colors.add((rgba[i] << 16) | (rgba[i + 1] << 8) | rgba[i + 2]);
      if (!a(x - 1, y) || !a(x + 1, y) || !a(x, y - 1) || !a(x, y + 1)) { edge++; if (l <= localMin + 0.12) edgeDark++; }
    }
  }
  return { opaquePixels: n, uniqueColors: colors.size, meanLuminance: +(lum / n).toFixed(3), luminanceRange: [+minL.toFixed(3), +maxL.toFixed(3)], meanSaturation: +(sat / n).toFixed(3), darkOutlineRatio: edge ? +(edgeDark / edge).toFixed(3) : null, partialAlphaPixels: partial };
}

// ---------- 1-2. grouping ----------
const groups = new Map(); // key -> {kind, members:[], frames, variants:Set}
const add = (key, kind, name, extra = {}) => { const g = groups.get(key) || { key, kind, members: [], variants: new Set(), frames: 0, ...extra }; g.members.push(name); groups.set(key, g); return g; };
const facts = { x4DuplicatesVerified: 0, x4Mismatch: [], frameFilesMatchingSheets: 0, atlasCoveredTiles: 0, exactPixelDuplicates: [] };
const pixelSeen = new Map();
for (const [pack, files] of Object.entries(inv.entries)) for (const f of files) {
  if (!/\.png$/i.test(f.name)) continue;
  const p = path.join(LOCAL_DIR, pack, f.name), img = load(p), key = pixelKey(img);
  if (pixelSeen.has(key)) facts.exactPixelDuplicates.push([pixelSeen.get(key), pack + '/' + f.name]); else pixelSeen.set(key, pack + '/' + f.name);
  const n = f.name;
  if (pack === 'factory') {
    let m;
    if ((m = /^PNG\/x4\/(.+)$/.exec(n))) {
      const native = load(path.join(LOCAL_DIR, pack, 'PNG/native/' + m[1]));
      if (pixelKey(downscale(img, 4)) === pixelKey(native)) facts.x4DuplicatesVerified++; else facts.x4Mismatch.push(n);
      continue;
    }
    if ((m = /^PNG\/native\/terrain\/(steel|rust|brick|concrete|tech)_(.+)\.png$/.exec(n))) { const g = add('terrain_autotile_set', 'tileset', n, { pieces: new Set() }); g.variants.add(m[1]); g.pieces.add(m[2]); continue; }
    if ((m = /^PNG\/native\/platforms\/(\w+)_plat_(left|mid|right)\.png$/.exec(n))) { const g = add('oneway_platform_strip', 'tileset', n, { pieces: new Set() }); g.variants.add(m[1]); g.pieces.add(m[2]); continue; }
    if ((m = /^PNG\/native\/conveyor\/belt_(left|mid|right)_(\d)\.png$/.exec(n))) { const g = add('conveyor_belt', 'animated_tile', n, { pieces: new Set() }); g.pieces.add(m[1]); g.frames = Math.max(g.frames, +m[2] + 1); continue; }
    if ((m = /^PNG\/native\/liquid\/(\w+?)_(surface|fill)(?:_(\d))?\.png$/.exec(n))) { const g = add('liquid_' + m[1], 'hazard_liquid', n); if (m[3] !== undefined) g.frames = Math.max(g.frames, +m[3] + 1); continue; }
    if ((m = /^PNG\/native\/background\/(\w+)\.png$/.exec(n))) { const g = add('background_tile', 'background', n); g.variants.add(m[1]); continue; }
    if ((m = /^PNG\/native\/([a-z_]+)\/([a-z_]+?)(?:_(\d+|on|off|up|down|left|right|bl|br|tl|tr|h|v|small|large|rusty|closed|open|locked))?\.png$/.exec(n))) {
      const g = add(m[1] + '/' + m[2], m[1], n); if (m[3]) g.variants.add(m[3]); continue;
    }
    if ((m = /^animations\/(\w+)_sheet\.png$/.exec(n))) { const g = add('anim:' + m[1], 'animation_sheet', n); g.frames = img.width / 16; continue; }
    if (n === 'tileset.png' || n === 'spritesheet.png') { add('atlas', 'atlas_of_individual_pngs', n); continue; }
    add('other:' + n, 'non_runtime', n);
  } else {
    let m;
    if ((m = /Anim_Robot_(\w+?)1_v1\.1_frames\//.exec(n))) { add('atomic_robot:' + m[1], 'character_frames', n); continue; }
    if ((m = /Anim_Robot_(\w+?)1_v1\.1_spritesheet/.exec(n))) { const g = add('atomic_robot:' + m[1], 'character_animation', n); g.sheet = n; continue; }
    if (/Industrial_Tileset_1[BC]?\.png$/.test(n)) { const g = add('atomic_tileset_32', 'tileset', n); g.variants.add(n.match(/Tileset_(1[BC]?)/)[1]); continue; }
    if (/Background/.test(n)) { const g = add('atomic_background_tileset_32', 'background', n); g.variants.add(n); continue; }
    add('atomic_other:' + path.basename(n), 'documentation_or_template', n);
  }
}
const grouped = [...groups.values()].map((g) => ({ ...g, variants: [...g.variants], pieces: g.pieces ? [...g.pieces] : undefined, count: g.members.length }));

// ---------- 4. style comparison ----------
const hojaRef = (rel) => load(path.join(assets, rel));
const refSets = {
  hoja_seasonal_terrain: ['graphics/tilesets/1 - Grassland/Terrain (16 x 16).png', 'graphics/tilesets/4 - Winter World/Terrain (16 x 16).png'],
  hoja_characters: ['graphics/characters/jumpy/6 - Jumpy_Lumpy_Idle (32 x 32).png', 'graphics/characters/robot/5 - Robot_Walky_Idle (32 x 32).png', 'graphics/characters/owl/7 - Orchid_Owl_Idle (32 x 32).png'],
  hoja_objects: ['graphics/objects/5 - Misc. universal tiles/Snack_machine_Bench_Trash_bin (16 x 16).png']
};
const fac = (glob) => inv.entries.factory.filter((f) => glob.test(f.name)).map((f) => load(path.join(LOCAL_DIR, 'factory', f.name)));
const styleTable = {
  ...Object.fromEntries(Object.entries(refSets).map(([k, files]) => [k, style(files.map(hojaRef))])),
  factory_terrain: style(fac(/^PNG\/native\/terrain\//)),
  factory_props_machinery: style(fac(/^PNG\/native\/(props|machinery)\//)),
  factory_enemies: style(fac(/^PNG\/native\/enemies\//)),
  atomic_tileset_32: style(inv.entries.atomic.filter((f) => /Industrial_Tileset_1\.png$/.test(f.name)).map((f) => load(path.join(LOCAL_DIR, 'atomic', f.name))))
};

const out = {
  schema: 'hoja-phaseA-industrial-remake-audit-v1', generatedAt: new Date().toISOString(),
  note: 'Metadata only. No graphics were remade. Retouching or recolouring does not lift the original licence restrictions.',
  totals: { png: inv.totals.png, independentGroups: grouped.filter((g) => !['non_runtime', 'documentation_or_template', 'character_frames', 'atlas_of_individual_pngs'].includes(g.kind)).length, allGroups: grouped.length },
  facts, groups: grouped, styleTable
};
const dest = path.join(root, 'verification/phaseA/industrial-remake-audit.json');
fs.writeFileSync(dest, JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ totals: out.totals, x4Verified: facts.x4DuplicatesVerified, x4Mismatch: facts.x4Mismatch.length, exactDup: facts.exactPixelDuplicates.length, byKind: grouped.reduce((a, g) => (a[g.kind] = (a[g.kind] || 0) + 1, a), {}), styleTable }, null, 1));
