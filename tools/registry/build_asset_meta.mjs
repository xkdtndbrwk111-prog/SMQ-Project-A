#!/usr/bin/env node
// Phase D-1A: generate the asset metadata registry from the canonical manifests.
//
//   node tools/registry/build_asset_meta.mjs [<HOJA-GAME-ASSETS>]          # write
//   node tools/registry/build_asset_meta.mjs --check [<HOJA-GAME-ASSETS>]  # exit 1 if stale
//
// Writes (deterministic, no timestamps):
//   web/current/js/registry/hoja-assets.js   - the DATA block between @generated markers
//   tools/registry/restricted-inventory.json - hashes of every pack file that is not
//                                             public_approved (used by the leak guards)
// Reads only metadata from the asset repository plus PNG headers (width/height)
// and the file bytes for hash verification. No pixels are written anywhere.
//
// Field policy: frame size/count/ms, anchor, opacity, rotation and loop are taken
// verbatim from the manifests. Where a manifest does not state a value it stays
// null (never invented). Derived values are limited to arithmetic on stated
// values (e.g. ms = 1000 / fps, columns = sheet width / frame width) and are
// listed in the entry's `notes`. Quality/layer/flip/kind come from the rule
// tables below (D0_AUDIT section 7-4) so they can be reviewed in one place.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { PACKS, PACK_IDS, ASSETS_JS, FULL_JS, LICENSES_JSON, INVENTORY_JSON, root, sha256, manifestFiles, loadAssetRegistry, gitHead, resolveAssetsDir, RECOVERY_ACTIVE, RECOVERY_REFERENCE } from './asset-packs.mjs';
const REVIEW_JSON = path.join(root, 'tools/registry/asset-meta-review.json');

// ---------------------------------------------------------------------------
// Rule tables (review here)
// ---------------------------------------------------------------------------
// Asset theme names -> engine theme keys (files are never renamed).
export const THEME_ALIASES = { forest: 'grassland', grassland: 'grassland', autumn: 'autumn', tropics: 'tropics', tropical: 'tropics', winter: 'winter', cave: 'cave', underwater: 'underwater' };
export const ENGINE_THEMES = ['grassland', 'autumn', 'tropics', 'winter', 'cave', 'underwater'];

const VOCAB = {
  kinds: ['effect', 'effect-directional', 'particle', 'liquid', 'terrain', 'object', 'hazard', 'projectile', 'checkpoint', 'goal', 'light', 'background', 'actor', 'atlas', 'reference'],
  layers: ['background', 'ambient', 'terrain', 'liquid', 'object', 'actor', 'fx', 'overlay'],
  qualities: ['essential', 'gameplay', 'decor'],
  flips: ['mirror-x', 'none', 'directional16', 'rotate4'],
  classes: ['cc0', 'cc0-derived', 'hoja-original', 'third-party-restricted', 'unknown'],
  distributions: ['restricted_local', 'public_candidate', 'public_approved']
};
// Quality tiers (D0_AUDIT 7-4):
//   essential - kept at every quality level: attack, hit, hazard, warning/telegraph,
//               projectile, residual fire, checkpoint, designated glow (blackout eyes,
//               emergency light)
//   gameplay  - game objects, terrain, actors, pickups; never removed, update rate may drop
//   decor     - ambient/decoration: may be thinned or removed (P50, P56, movement dust,
//               leaves, snow, sparkles, steam, splashes/bubbles, background animation)
// required = quality !== 'decor' && kind not atlas/reference (validate() enforces it).
// emissive = the file is (or the entry carries) a separate emissive/glow layer.
const VFX_RULES = {
  P08: ['decor', 'fx', 'mirror-x', 'swim bubbles (splash/bubble decor)'],
  P09: ['decor', 'fx', 'mirror-x', 'dive splash (splash decor)'],
  P10: ['decor', 'fx', 'mirror-x', 'water splash (splash decor)'],
  P11: ['decor', 'fx', 'mirror-x', 'drip splash (splash decor)'],
  P12: ['decor', 'fx', 'none', 'bubble burst (bubble decor)'],
  P13: ['decor', 'fx', 'none', 'surface ripples (water decor)'],
  P15: ['decor', 'fx', 'none', 'water sparkle (sparkles)'],
  W09: ['decor', 'fx', 'mirror-x', 'swim wake (water decor; canon: mirror allowed)'],
  P17: ['essential', 'fx', 'mirror-x', 'melee hit (attack)'],
  P19: ['essential', 'fx', 'mirror-x', 'damage hit'],
  P20: ['gameplay', 'fx', 'mirror-x', 'robot death smoke'],
  P23: ['essential', 'fx', 'mirror-x', 'explosion (attack impact)'],
  P24: ['gameplay', 'fx', 'mirror-x', 'robot boss death'],
  P25: ['decor', 'fx', 'mirror-x', 'steam burst (steam)'],
  P26: ['gameplay', 'fx', 'none', 'coin pickup'],
  P27: ['gameplay', 'fx', 'none', 'item pickup'],
  P29: ['essential', 'fx', 'none', 'checkpoint respawn'],
  P30: ['essential', 'fx', 'none', 'checkpoint activation'],
  P34: ['essential', 'fx', 'mirror-x', 'ice break (attack)'],
  P35: ['essential', 'fx', 'mirror-x', 'ice shard (projectile)'],
  P36: ['essential', 'fx', 'mirror-x', 'ice spike (hazard)'],
  P37: ['essential', 'fx', 'mirror-x', 'arcane orb (projectile)'],
  P38: ['essential', 'fx', 'mirror-x', 'arcane hit'],
  P39: ['gameplay', 'fx', 'mirror-x', 'jet exhaust (boss movement)'],
  P40: ['gameplay', 'fx', 'mirror-x', 'ranged full block'],
  P41: ['essential', 'overlay', 'mirror-x', 'Armand hit overlay'],
  P42: ['essential', 'fx', 'mirror-x', 'fire breath (attack)'],
  P43: ['essential', 'fx', 'mirror-x', 'fireball (projectile)'],
  P44: ['essential', 'fx', 'mirror-x', 'fireball impact'],
  P45: ['essential', 'fx', 'mirror-x', 'laser beam (attack)'],
  P46: ['essential', 'fx', 'mirror-x', 'laser impact'],
  P47: ['essential', 'overlay', 'none', 'boss invulnerability state'],
  P48: ['essential', 'fx', 'mirror-x', 'ground slam (attack)'],
  P50: ['decor', 'ambient', 'none', 'fireflies (P50 ambient)'],
  P52: ['decor', 'fx', 'none', 'wire sparks decoration'],
  P53: ['decor', 'fx', 'mirror-x', 'steam vent (steam)'],
  P54: ['decor', 'ambient', 'none', 'rising embers (ambient)'],
  P56: ['decor', 'ambient', 'none', 'dust motes (P56 ambient)'],
  P43_ground: ['essential', 'fx', 'mirror-x', 'residual ground fire']
};
const MOVEMENT_RULES = { dust: ['decor', 'fx', 'none'], leaf: ['decor', 'ambient', 'none'], snow: ['decor', 'ambient', 'none'] };
// Common (C01-C07): [kind, quality, layer, flip, emissive]
const COMMON_RULES = {
  'water-liquid': ['liquid', 'gameplay', 'liquid', 'none', false],
  'water-particle': ['particle', 'decor', 'fx', 'none', false],
  'raft': ['object', 'gameplay', 'object', 'none', false],
  'lava-liquid': ['liquid', 'essential', 'liquid', 'none', false],
  'lava-particle': ['particle', 'decor', 'fx', 'none', false],
  'crumble': ['terrain', 'gameplay', 'terrain', 'none', false],
  'debris': ['particle', 'decor', 'fx', 'none', false],
  'platform': ['terrain', 'gameplay', 'terrain', 'none', false],
  'brick': ['terrain', 'gameplay', 'terrain', 'none', false],
  'pipe': ['terrain', 'gameplay', 'terrain', 'none', false],
  'spring': ['object', 'gameplay', 'object', 'none', false],
  'saw': ['hazard', 'essential', 'object', 'none', false],
  'pendulum': ['hazard', 'essential', 'object', 'none', false],
  'spike': ['hazard', 'essential', 'object', 'none', false],
  'spike-atlas4': ['atlas', 'essential', 'object', 'rotate4', false],
  'torch': ['light', 'gameplay', 'object', 'none', false],
  'torch-emissive': ['light', 'gameplay', 'object', 'none', true],
  'vending': ['checkpoint', 'essential', 'object', 'none', false],
  'vending-emissive': ['checkpoint', 'essential', 'object', 'none', true],
  'house': ['goal', 'gameplay', 'object', 'none', false],
  'reference': ['reference', 'decor', 'object', 'none', false]
};
// Factory scene keys (first matching regex wins): [kind, quality, layer, flip]
const FACTORY_SCENE_RULES = [
  [/^(parallax|pipe|power|furnace)_(far|machines|supports)$/, ['background', 'decor', 'background', 'none'], 'parallax layer (reduced at low quality)'],
  [/^bg_/, ['background', 'decor', 'background', 'none'], 'background machine animation / lamp halo'],
  [/^(steel|hazard|rust|girder)$/, ['terrain', 'gameplay', 'terrain', 'none'], 'terrain tile'],
  [/__|^hojaE?$/, ['actor', 'gameplay', 'actor', 'mirror-x'], 'actor sheet'],
  [/^(electric|electL|electR|ledElectric)$/, ['hazard', 'essential', 'object', 'none'], 'electric hazard'],
  [/^(pbase|phead|pshaft|pAmber|pRed)$/, ['hazard', 'essential', 'object', 'none'], 'piston crusher + warning LEDs'],
  [/^(fire|fireCoolE?|stream|streamDrain|molten(Surface|Body)|bodyCoolE?|surfaceCoolE?)$/, ['hazard', 'essential', 'object', 'none'], 'furnace / molten hazard'],
  [/^(lampOn|lampEmergency)$/, ['light', 'essential', 'object', 'none'], 'designated glow (working / emergency light)'],
  [/^(ledWarn|doorWarning)$/, ['object', 'essential', 'object', 'none'], 'warning indicator (telegraph)'],
  [/^steam$/, ['object', 'gameplay', 'object', 'none'], 'factory steam gimmick (P25/P53 VFX are decor)'],
  [/./, ['object', 'gameplay', 'object', 'none'], 'machine / gimmick part']
];
const FACTORY_VARIANT_RULES = [
  [/^industrial_(ground|platform)_/, ['terrain', 'gameplay', 'terrain', 'none']],
  [/^industrial_(duct|oxide_stamp|pipe_steel)/, ['object', 'decor', 'object', 'none']],
  [/^lamp_cool_emissive$/, ['light', 'gameplay', 'object', 'none']],
  [/./, ['object', 'gameplay', 'object', 'none']]
];
const FACTORY_FX_RULES = [
  [/^(heavy|light|rolling)$/, ['projectile', 'essential', 'object', 'none']],
  [/./, ['particle', 'decor', 'fx', 'none']]
];
// Recovered environment graphics 2026-12-05 (Track A), by manifest folder:
// [kind, quality, layer, flip, why]. Registry classification only (no engine use yet);
// backgrounds follow the factory parallax rule (decor), terrain the factory terrain rule.
// Tracks C/D review these when the engine integrates the files.
const RECOVERY_RULES = {
  'T01_terrain_v0.2': ['terrain', 'gameplay', 'terrain', 'none', 'terrain tile atlas (same rule as factory terrain tiles)'],
  'T02_cave_underwater_v0.4': ['background', 'decor', 'background', 'none', 'background layer (same rule as factory parallax layers)'],
  'T04_cave_decoration_v0.5': ['object', 'decor', 'object', 'none', 'cave decoration (manifest: collision false)'],
  'T04_cave_decoration_v0.5:drip': ['particle', 'decor', 'fx', 'none', 'cave drip animation (manifest: damage false)'],
  'T04_underwater_decoration_v0.3': ['object', 'decor', 'object', 'none', 'underwater decoration (manifest: collision false)'],
  'T04_underwater_decoration_v0.3:ambient-water': ['object', 'decor', 'ambient', 'none', 'ambient fish school (manifest layer ambient-water)']
};
const RECOVERY_COUNTS = { approvedCurrent: 39, surfaceReferences: 18, excluded: 27 };

const FIELDS = ['id', 'pack', 'theme', 'themeSource', 'kind', 'variants', 'defaultVariant', 'frame', 'anchor', 'anchorUnit', 'loop', 'opacity', 'rotation', 'scale', 'flip', 'layer', 'emissive', 'quality', 'required', 'license'];
const NOT_ACTIVATED = ['P16', 'P18', 'P28', 'P31'];
// Where a pack's public_approved files are served from in public builds once a
// public sync copies them into web/current/<base> (none approved yet). url()
// only ever uses it for files whose distribution is public_approved, so
// approving a file is a data change in asset-licenses.json, not a code change.
const PUBLIC_BASE = (pack) => `assets/packs/${pack}/`;

// ---------------------------------------------------------------------------
const readJson = (assets, rel) => JSON.parse(fs.readFileSync(path.join(assets, rel), 'utf8'));
function pngSize(buf, label) {
  if (buf.length < 24 || buf.readUInt32BE(0) !== 0x89504e47 || buf.toString('latin1', 12, 16) !== 'IHDR') throw Error('not a PNG: ' + label);
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}
const globRe = (g) => new RegExp('^' + g.split('**').map((s) => s.split('*').map((t) => t.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*')).join('.*') + '$');
const uniform = (arr) => arr.every((x) => x === arr[0]);
// JSON with one line per element of every array/object named `key` (small, reviewable diffs).
function lineJson(o, key) {
  const marker = (v) => '\u0000' + JSON.stringify(v) + '\u0000';
  const s = JSON.stringify(o, (k, v) => {
    if (k !== key || !v || typeof v !== 'object') return v;
    return Array.isArray(v) ? v.map(marker) : Object.fromEntries(Object.entries(v).map(([a, b]) => [a, marker(b)]));
  }, 1);
  return s.replace(/"\\u0000(.*?)\\u0000"/g, (_, j) => JSON.parse('"' + j + '"')) + '\n';
}
const must = (cond, msg) => { if (!cond) throw Error('canon check failed: ' + msg); };

export function generate(assets) {
  const licenses = JSON.parse(fs.readFileSync(LICENSES_JSON, 'utf8'));
  const rules = licenses.rules.map((r) => ({ ...r, re: r.match.map(globRe) }));
  for (const r of licenses.rules) { must(VOCAB.classes.includes(r.class), `rule ${r.id} class`); must(VOCAB.distributions.includes(r.distribution), `rule ${r.id} distribution`); }
  const ruleFor = (p) => { const r = rules.find((x) => x.re.some((re) => re.test(p))); if (!r) throw Error('no licence rule matches ' + p); return r; };

  const manifests = Object.fromEntries(PACK_IDS.map((p) => [p, manifestFiles(assets, p)]));
  const files = {};       // src -> [sha256, bytes, W, H, ruleId]
  const srcAsset = {};    // src -> asset path (tool side only)
  function file(pack, assetPath) {
    const m = manifests[pack].get(assetPath);
    if (!m) throw Error(`${pack}: ${assetPath} is not in the pack manifest`);
    must(assetPath.startsWith(PACKS[pack].assetRoot), `${assetPath} outside ${pack} root`);
    const src = pack + '/' + assetPath.slice(PACKS[pack].assetRoot.length);
    if (!files[src]) {
      const buf = fs.readFileSync(path.join(assets, assetPath));
      must(sha256(buf) === m.sha256 && buf.length === m.bytes, `${assetPath} hash/bytes differ from the manifest`);
      const [w, h] = pngSize(buf, assetPath);
      files[src] = [m.sha256, m.bytes, w, h, ruleFor(assetPath).id];
      srcAsset[src] = assetPath;
    }
    return src;
  }
  const size = (src) => [files[src][2], files[src][3]];
  const entries = [];
  const notesById = {};
  function add(e) {
    const full = { theme: null, themeSource: null, defaultVariant: 'default', frame: null, anchor: null, anchorUnit: 'px', loop: null, opacity: null, rotation: null, scale: { source: 1, world: null }, emissive: false, notes: [], ...e };
    full.required = full.quality !== 'decor' && !['atlas', 'reference'].includes(full.kind);
    if (full.themeSource !== null) { full.theme = THEME_ALIASES[full.themeSource]; must(full.theme, `theme ${full.themeSource}`); }
    must(!entries.some((x) => x.id === full.id), 'duplicate id ' + full.id);
    const ordered = {};
    for (const k of FIELDS) if (k !== 'license') ordered[k] = full[k];
    notesById[full.id] = full.notes;
    if (full.canon) ordered.canon = full.canon;
    if (full.effect) ordered.effect = full.effect;
    if (full.grid) ordered.grid = full.grid;
    entries.push(ordered);
  }
  // Frame block: columns derived from the sheet when the manifest does not state them.
  function grid(src, w, h, count, ms, extra = {}) {
    const [W, H] = size(src), o = extra.origin || [0, 0];
    const columns = extra.columns ?? Math.floor((W - o[0]) / w);
    must(columns >= 1 && Math.ceil(count / columns) * h + o[1] <= H && Math.min(count, columns) * w + o[0] <= W, `${src}: ${count} frames of ${w}x${h} do not fit ${W}x${H}`);
    const f = { w, h, count, columns, ms };
    if (extra.origin) f.origin = extra.origin;
    if (extra.rects) f.rects = extra.rects;
    return f;
  }

  // ----- VFX ---------------------------------------------------------------
  const anim = readJson(assets, 'registry/groups/hoja_vfx_20261203/animation.json');
  const water = readJson(assets, 'registry/groups/hoja_vfx_20261203/water.json');
  const movement = readJson(assets, 'registry/groups/hoja_vfx_20261203/movement.json');
  const vfxManifest = readJson(assets, PACKS.vfx.manifest);
  const effectIds = Object.keys(anim.effects);
  must(effectIds.length === vfxManifest.approved_numbered_effects + vfxManifest.additional_effects.length, 'effect count');
  for (const fx of NOT_ACTIVATED) must(!effectIds.includes(fx), fx + ' must not be active');
  const CANON_KEYS = ['trigger', 'cycle_ms', 'loop_duration_ms', 'fade_out_ms', 'visual_duration_ms', 'travel_time_ms', 'damage_on', 'damage_repeat', 'blackout_opacity', 'per_frame_pivots', 'original_frame_start', 'original_frame_indices', 'percy_mouth', 'ground_clip', 'target_anchor', 'direction', 'opacity_status', 'body_offset_y', 'revision', 'status'];
  const sparkle = water.surface_sparkle || {};
  for (const fx of effectIds.sort()) {
    const e = anim.effects[fx], rule = VFX_RULES[fx];
    must(rule, 'no VFX rule for ' + fx);
    const [quality, layer, flip, why] = rule;
    const canon = {};
    for (const k of CANON_KEYS) if (e[k] !== undefined) canon[k] = e[k];
    const notes = ['rule: ' + why];
    let variants, frame, anchor, loop;
    if (e.variants) {
      variants = {};
      const vs = Object.entries(e.variants);
      const sig = (v) => JSON.stringify([v.frames, v.size, v.pivot, v.loop]);
      must(vs.every(([, v]) => sig(v) === sig(vs[0][1])), fx + ': variants disagree on frames/pivot/loop');
      for (const [name, v] of vs) variants[name] = file('vfx', v.path);
      const v0 = vs[0][1], fr = v0.frames, [w, h] = v0.size;
      must(fr.every((r) => r[2] === w && r[3] === h), fx + ': frame size');
      const cols = fr.filter((r) => r[1] === fr[0][1]).length;
      const regular = fr.every((r, i) => r[0] === (i % cols) * w && r[1] === Math.floor(i / cols) * h);
      const msList = fr.map((r) => r[4]);
      frame = grid(variants[vs[0][0]], w, h, fr.length, uniform(msList) ? msList[0] : msList, regular ? { columns: cols } : { columns: cols, rects: fr.map((r) => r.slice(0, 4)) });
      anchor = v0.pivot;
      loop = v0.loop === 'loop' || v0.loop === true ? true : v0.loop === 'none' || v0.loop === false ? false : null;
      // P35: derived 16-direction atlas is its own entry.
      if (v0.directional_atlas) {
        const dv = {};
        for (const [name, v] of vs) dv[name] = file('vfx', v.directional_atlas.path);
        const d = v0.directional_atlas;
        must(vs.every(([, v]) => JSON.stringify({ ...v.directional_atlas, path: 0, bytes: 0, sha256: 0, git_blob_sha1: 0 }) === JSON.stringify({ ...d, path: 0, bytes: 0, sha256: 0, git_blob_sha1: 0 })), fx + ': directional atlases disagree');
        add({ id: `vfx:${fx}_16dir`, pack: 'vfx', effect: fx, kind: 'effect-directional', variants: dv, defaultVariant: e.default_variant,
          frame: grid(dv[vs[0][0]], d.cell[0], d.cell[1], d.columns * d.rows, d.ms, { columns: d.columns }), anchor: d.pivot, loop,
          scale: { source: 1, world: e.visual_scale_preview ?? null }, flip: 'directional16', layer, quality, emissive: false,
          canon: { direction: e.direction, frames_per_direction: d.frames_per_direction, rows: d.rows, derived_from_approved_runtime_rotation: d.derived_from_approved_runtime_rotation },
          notes: ['rule: ' + why + ' (16-direction atlas: row = direction, clockwise 22.5 deg steps)'] });
      }
    } else {
      // Water items: single sheet with per-frame durations.
      variants = { default: file('vfx', e.path) };
      frame = grid(variants.default, e.size[0], e.size[1], e.durations.length, uniform(e.durations) ? e.durations[0] : e.durations, { columns: e.columns });
      anchor = e.pivot;
      loop = typeof e.loop === 'boolean' ? e.loop : null;
      if (e.note) notes.push('canon note: ' + e.note);
    }
    let opacity = e.opacity ?? null;
    if (fx === 'P15' && sparkle.sprite === 'P15_side.png' && typeof sparkle.alpha === 'number') { opacity = sparkle.alpha; notes.push('opacity from water.json surface_sparkle.alpha'); }
    const world = e.visual_scale_preview ?? (e.variants ? null : water.logical_pixel_scale ?? null);
    if (e.visual_scale_preview !== undefined) notes.push('scale.world = visual_scale_preview (canon preview scale)');
    add({ id: 'vfx:' + fx, pack: 'vfx', effect: fx, kind: 'effect', variants, defaultVariant: e.default_variant || Object.keys(variants)[0], frame, anchor, loop, opacity,
      rotation: e.rotation_degrees ?? null, scale: { source: 1, world }, flip, layer, quality, emissive: false, canon, notes });
  }
  for (const [name, a] of Object.entries(movement.assets).sort(([x], [y]) => x.localeCompare(y))) {
    const [kind, suffix] = name.split('-');
    const rule = MOVEMENT_RULES[kind];
    must(rule && a.kind === kind, 'movement kind ' + name);
    const src = file('vfx', a.path);
    add({ id: `vfx:move/${kind}/${suffix}`, pack: 'vfx', kind: 'particle', variants: { default: src }, themeSource: kind === 'dust' ? suffix : null,
      frame: grid(src, a.width, a.height, a.frames, a.ms), scale: { source: 1, world: 1 }, flip: rule[2], layer: rule[1], quality: rule[0],
      notes: ['movement.json notes: proposed native pixel scale 1', 'columns derived from sheet width'] });
  }
  const retired = {};
  for (const [p, r] of Object.entries(vfxManifest.retire_active_paths).sort(([a], [b]) => a.localeCompare(b))) {
    const activeSrc = 'vfx/' + r.active_path.slice(PACKS.vfx.assetRoot.length);
    const ids = entries.filter((e) => Object.values(e.variants).includes(activeSrc)).map((e) => e.id);
    must(ids.length === 1, 'retired replacement for ' + p);
    must(ids[0] === 'vfx:' + r.replacement_id || ids[0] === `vfx:${r.replacement_id}_16dir`, 'retired replacement id ' + p);
    retired[p] = { replacementEffect: r.replacement_id, replacementIds: ids };
  }
  must(Object.keys(retired).length === 11, 'retired path count');

  // ----- Common C01-C07 -----------------------------------------------------
  const C = PACKS.common.assetRoot;
  const cm = (rel) => readJson(assets, C + rel);
  const commonEntry = (id, ruleKey, variants, rest = {}) => {
    const [kind, quality, layer, flip, emissive] = COMMON_RULES[ruleKey];
    add({ id, pack: 'common', kind, quality, layer, flip, emissive, variants, ...rest });
  };
  const parseWxH = (s) => { const m = /(\d+)\s*[×x]\s*(\d+)/.exec(s); must(m, 'size text ' + s); return [+m[1], +m[2]]; };
  {
    const dir = 'HOJA_C01_water_assets_v0.9.3/hoja_water_c01_v093/', m = cm(dir + 'manifest.json');
    for (const name of Object.keys(m.files).sort()) {
      const src = file('common', C + dir + name), base = name.replace(/\.png$/, '');
      must(JSON.stringify(m.files[name].size) === JSON.stringify(size(src)), name + ' size');
      const notes = [];
      let frame = null, anchor = null, rk = 'water-particle';
      if (/^(swim|rapid)_(surface|body|bank|upper)_8f$/.test(base)) {
        rk = 'water-liquid';
        const w = size(src)[0] / m.frameCount;
        if (base === 'rapid_surface_8f') must(w === m.rapidSurfaceFrameWidth, 'rapid surface width');
        frame = grid(src, w, size(src)[1], m.frameCount, m.frameMs); notes.push('frameCount/frameMs from package manifest');
      } else if (m.newAssets[name]) {
        const txt = m.newAssets[name], [w, h] = parseWxH(txt), n = /x(\d+)/.exec(txt.replace(/^\d+×\d+/, ''));
        if (name === 'raft_tiles.png') { rk = 'raft'; frame = grid(src, w, h, 3, null); notes.push('newAssets: ' + txt); }
        else { frame = grid(src, w, h, +n[1], null); notes.push('newAssets: ' + txt); const a = /anchor \((\d+),\s*(\d+)\)/.exec(txt); if (a) anchor = [+a[1], +a[2]]; }
      } else notes.push('frame layout not stated in the package manifest');
      commonEntry('common:c01/water/' + base, rk, { default: src }, { frame, anchor, notes });
    }
  }
  {
    const dir = 'HOJA_C02_lava_assets_v0.3/hoja_lava_c02_v03/', m = cm(dir + 'manifest.json');
    for (const name of Object.keys(m.files).sort()) {
      const src = file('common', C + dir + name), base = name.replace(/\.png$/, '');
      must(JSON.stringify(m.files[name].size) === JSON.stringify(size(src)), name + ' size');
      const is8 = /_8f$/.test(base), notes = [];
      const frame = is8 ? grid(src, size(src)[0] / m.frames, size(src)[1], m.frames, m.frame_ms_preview) : null;
      notes.push(is8 ? 'ms = frame_ms_preview (preview value)' : 'frame layout not stated in the package manifest');
      commonEntry('common:c02/lava/' + base, /^lava_(surface|body|bank)_8f$/.test(base) ? 'lava-liquid' : 'lava-particle', { default: src }, { frame, notes });
    }
  }
  {
    const dir = 'HOJA_C03_crumble_assets_v0.1/hoja_crumble_c03_v01/', m = cm(dir + 'manifest.json');
    const tiles = file('common', C + dir + 'crumble_tiles.png'), debris = file('common', C + dir + 'crumble_debris.png');
    must(JSON.stringify(parseWxH(m.tiles)) === JSON.stringify(size(tiles)) && JSON.stringify(parseWxH(m.debris)) === JSON.stringify(size(debris)), 'crumble sizes');
    const tf = parseWxH(m.tiles.split(';').pop()), df = parseWxH(m.debris.split(',').pop());
    const cols = m.tiles.split(':')[1].split(';')[0].trim().split(',');
    commonEntry('common:c03/crumble/tiles', 'crumble', { default: tiles }, { frame: grid(tiles, tf[0], tf[1], (size(tiles)[0] / tf[0]) * (size(tiles)[1] / tf[1]), null), grid: { columns: cols, rows: null },
      notes: ['manifest: ' + m.tiles, 'row order of the 6 themes x 3 damage states is not stated (canon gap)', 'timings_ms: ' + JSON.stringify(m.timings_ms)] });
    commonEntry('common:c03/crumble/debris', 'debris', { default: debris }, { frame: grid(debris, df[0], df[1], (size(debris)[0] / df[0]) * (size(debris)[1] / df[1]), null), notes: ['manifest: ' + m.debris, 'theme row order not stated (canon gap)'] });
  }
  {
    const dir = 'HOJA_C03_platform_assets_v0.4/hoja_platform_c03_v04/', m = cm(dir + 'manifest.json');
    const src = file('common', C + dir + 'platform_base_tiles.png'), [tw, th] = m.tile_size;
    m.theme_rows.forEach((t, i) => commonEntry('common:c03/platform/' + t, 'platform', { default: src }, { themeSource: t,
      frame: grid(src, tw, th, m.base_order.length, null, { columns: m.base_order.length, origin: [0, i * th] }), grid: { columns: m.base_order }, notes: ['theme row ' + i + ' of theme_rows', 'body_height_px ' + m.body_height_px] }));
  }
  {
    const dir = 'HOJA_C04_brick_assets_v0.1/hoja_bricks_c04_v01/', m = cm(dir + 'manifest.json');
    const st = file('common', C + dir + 'brick_states.png'), fr = file('common', C + dir + 'brick_fragments.png');
    must(JSON.stringify(m.brick_states.atlas) === JSON.stringify(size(st)) && JSON.stringify(m.brick_fragments.atlas) === JSON.stringify(size(fr)), 'brick sizes');
    const [sw, sh] = m.brick_states.frame, [fw, fh] = m.brick_fragments.frame, world = m.world_size[0] / sw;
    m.theme_order.forEach((t, i) => {
      commonEntry('common:c04/brick/' + t, 'brick', { default: st }, { themeSource: t, frame: grid(st, sw, sh, m.brick_states.rows.length, null, { columns: 1, origin: [i * sw, 0] }), grid: { rows: m.brick_states.rows }, scale: { source: 1, world }, notes: ['theme column ' + i, 'scale.world = world_size / frame'] });
      commonEntry('common:c04/brick-fragments/' + t, 'debris', { default: fr }, { themeSource: t, frame: grid(fr, fw, fh, size(fr)[0] / fw, null, { columns: size(fr)[0] / fw, origin: [0, i * fh] }), notes: ['theme row ' + i] });
    });
  }
  {
    const dir = 'HOJA_C05_pipe_assets_v0.6/hoja_pipe_c05_v06/', m = cm(dir + 'manifest.json');
    for (const t of m.themes) {
      for (const part of ['head', 'body']) {
        const src = file('common', C + dir + `${t.id}_${part}.png`);
        must(JSON.stringify(size(src)) === JSON.stringify(m[part + '_size']), 'pipe size');
        commonEntry(`common:c05/pipe-${part}/${t.id}`, 'pipe', { default: src }, { themeSource: t.id, scale: { source: 1, world: m.scale }, notes: part === 'body' ? [m.body_rule] : [] });
      }
    }
    commonEntry('common:c05/pipe/atlas', 'pipe', { default: file('common', C + dir + 'pipe_atlas_16grid.png') }, { kind: 'atlas', notes: ['atlas layout not stated (canon gap); per-theme files are the runtime source'] });
    commonEntry('common:c05/pipe/original', 'reference', { default: file('common', C + dir + 'original_pipeMint.png') }, { notes: ['source reference: embedded pipeMint of the current engine'] });
  }
  {
    const dir = 'HOJA_C05_spring_assets_v0.2/hoja_spring_c05_v02/', m = cm(dir + 'manifest.json');
    const [w, h] = m.frame_size, ms = 1000 / m.fps;
    must(ms * m.jump_frames === m.duration_ms, 'spring timing');
    for (const t of m.themes) {
      const idle = file('common', C + dir + t.id + '_idle.png'), jump = file('common', C + dir + t.id + '_jump.png');
      const common = { themeSource: t.id, anchor: m.anchor, anchorUnit: 'normalized', scale: { source: 1, world: m.display_scale } };
      commonEntry('common:c05/spring-idle/' + t.id, 'spring', { default: idle }, { ...common, frame: grid(idle, w, h, m.idle_frames, null), notes: [] });
      commonEntry('common:c05/spring-jump/' + t.id, 'spring', { default: jump }, { ...common, frame: grid(jump, w, h, m.jump_frames, ms), loop: false, notes: ['ms = 1000 / fps (' + m.fps + '); duration_ms ' + m.duration_ms] });
    }
    const atlas = file('common', C + dir + 'spring_atlas.png');
    commonEntry('common:c05/spring/atlas', 'spring', { default: atlas }, { kind: 'atlas', frame: grid(atlas, w, h, m.atlas.columns.length * m.atlas.rows.length, null, { columns: m.atlas.columns.length }), grid: { columns: m.atlas.columns, rows: m.atlas.rows }, anchor: m.anchor, anchorUnit: 'normalized', scale: { source: 1, world: m.display_scale } });
    for (const n of ['idle', 'jump']) commonEntry('common:c05/spring/original-' + n, 'reference', { default: file('common', C + dir + `original_${n}.png`) }, { notes: ['source reference: current engine spring sprite (already public)'] });
  }
  {
    const dir = 'HOJA_C06_pendulum_assets_v0.4/', m = cm(dir + 'manifest.json');
    for (const t of m.themes) {
      const src = file('common', C + dir + t.id + '_weight.png');
      must(JSON.stringify(size(src)) === JSON.stringify(m.weight_frame), 'weight size');
      commonEntry('common:c06/pendulum-weight/' + t.id, 'pendulum', { default: src }, { themeSource: t.id, notes: ['physics_reference unchanged: ' + JSON.stringify(m.physics_reference)] });
    }
    const chain = file('common', C + dir + 'chain.png');
    must(JSON.stringify(size(chain)) === JSON.stringify(m.chain_frame), 'chain size');
    commonEntry('common:c06/pendulum/chain', 'pendulum', { default: chain }, { quality: 'gameplay', notes: ['rule: chain is drawn along the swing line, not a hazard'] });
    commonEntry('common:c06/pendulum/atlas', 'pendulum', { default: file('common', C + dir + 'pendulum_weights_atlas.png') }, { kind: 'atlas', notes: ['atlas layout not stated (canon gap)'] });
  }
  {
    const dir = 'HOJA_C06_saw_assets_v0.2/', m = cm(dir + 'manifest.json');
    const [w, h] = m.frame_size, ms = 1000 / m.default_fps;
    for (const t of m.theme_order) {
      const src = file('common', C + dir + t + '_saw_32f.png');
      must(m.sha256[t + '_saw_32f.png'] === files[src][0], 'saw hash');
      commonEntry('common:c06/saw/' + t, 'saw', { default: src }, { themeSource: t, frame: grid(src, w, h, m.frames, ms), anchor: m.pivot, loop: true, canon: { rotation_rps: m.rotation_rps, embedded_crop: m.embedded_crop, default_fps: m.default_fps }, notes: ['ms = 1000 / default_fps', 'loop: 32 frames = one full revolution'] });
    }
    const atlas = file('common', C + dir + 'saw_atlas_32f_6themes.png');
    must(JSON.stringify(size(atlas)) === JSON.stringify(m.atlas_size), 'saw atlas');
    commonEntry('common:c06/saw/atlas', 'saw', { default: atlas }, { kind: 'atlas', frame: grid(atlas, w, h, m.frames * m.theme_order.length, ms, { columns: m.frames }), grid: { rows: m.theme_order }, anchor: m.pivot });
  }
  {
    const dir = 'HOJA_C06_spikes_assets_v0.5/', m = cm(dir + 'manifest.json');
    for (const t of m.themes) {
      const fixed = file('common', C + dir + t.id + '_fixed.png');
      commonEntry('common:c06/spike-fixed/' + t.id, 'spike', { default: fixed }, { themeSource: t.id, canon: { hitbox: m.fixed_existing_hitbox }, notes: ['fixed spike v0.4 (up)'] });
      for (const d of m.fixed_directions) commonEntry(`common:c06/spike-${d}/${t.id}`, 'spike', { default: file('common', C + dir + `${t.id}_fixed_${d}.png`) }, { themeSource: t.id, canon: { direction: d, hitbox: m.fixed_direction_hitboxes[d] }, notes: ['4-direction hitboxes are marked candidate in the package; 04 canon confirms 4 directions'] });
      const [hw, hh] = m.head_frame;
      commonEntry('common:c06/spike-head-idle/' + t.id, 'spike', { default: file('common', C + dir + t.id + '_head_idle.png') }, { themeSource: t.id, notes: [] });
      const hit = file('common', C + dir + t.id + '_head_hit.png');
      commonEntry('common:c06/spike-head-hit/' + t.id, 'spike', { default: hit }, { themeSource: t.id, frame: grid(hit, hw, hh, m.head_hit_frames, m.head_hit_frame_ms), loop: false, canon: { head_preview: m.head_preview }, notes: [] });
    }
    const da = file('common', C + dir + 'fixed_directions_atlas.png');
    must(JSON.stringify(size(da)) === JSON.stringify(m.fixed_directions_atlas.size), 'spike direction atlas');
    commonEntry('common:c06/spike/directions-atlas', 'spike-atlas4', { default: da }, { frame: grid(da, m.fixed_frame[0], m.fixed_frame[1], m.fixed_directions_atlas.columns.length * m.fixed_directions_atlas.rows.length, null, { columns: m.fixed_directions_atlas.columns.length }), grid: m.fixed_directions_atlas, notes: ['columns = up/right/down/left, rows = themes'] });
    for (const n of ['fixed_atlas', 'head_atlas']) commonEntry('common:c06/spike/' + n.replace('_', '-'), 'spike', { default: file('common', C + dir + n + '.png') }, { kind: 'atlas', notes: ['atlas layout not stated (canon gap)'] });
  }
  {
    const dir = 'HOJA_C07_house_themes_v0.1/', m = cm(dir + 'manifest.json');
    const [fw, fh] = m.frame;
    for (const t of m.themes) {
      const src = file('common', C + dir + t.file);
      must(files[src][0] === t.sha256 && JSON.stringify(size(src)) === JSON.stringify(m.sheet), 'house ' + t.id);
      commonEntry('common:c07/house/' + t.id, 'house', { default: src }, { themeSource: t.id, frame: grid(src, fw, fh, m.frame_x.length, null, { columns: m.frame_x.length, rects: m.frame_x.map((x) => [x, 0, fw, fh]) }), scale: { source: 1, world: m.game_frame[0] / fw }, notes: ['frames at frame_x ' + JSON.stringify(m.frame_x), 'scale.world = game_frame / frame'] });
    }
  }
  {
    const dir = 'HOJA_C07_torch_assets_v0.4/', m = cm(dir + 'manifest.json');
    const themes = [...new Set(fs.readdirSync(path.join(assets, C + dir)).filter((f) => /_tall_on_6f\.png$/.test(f)).map((f) => f.split('_')[0]))].sort();
    for (const t of themes) for (const k of ['tall', 'short']) {
      const [w, h] = m.frame_sizes[k], fps = t === 'underwater' ? m.underwater_fps : m.torch_fps;
      const base = { themeSource: t, scale: { source: 1, world: m.scale }, canon: { light_y_relative_ground: m.light_y_relative_ground[k], light_anchor_source: m.light_anchor_source, day_default: m.day_default } };
      const on = file('common', C + dir + `${t}_${k}_on_6f.png`), em = file('common', C + dir + `${t}_${k}_emissive_6f.png`), off = file('common', C + dir + `${t}_${k}_off.png`);
      commonEntry(`common:c07/torch-${k}-on/${t}`, 'torch', { default: on }, { ...base, frame: grid(on, w, h, m.frames, 1000 / fps), loop: true, notes: ['ms = 1000 / ' + (t === 'underwater' ? 'underwater_fps' : 'torch_fps')] });
      commonEntry(`common:c07/torch-${k}-emissive/${t}`, 'torch-emissive', { default: em }, { ...base, frame: grid(em, w, h, m.frames, 1000 / fps), loop: true, notes: ['emissive layer of torch-' + k + '-on'] });
      commonEntry(`common:c07/torch-${k}-off/${t}`, 'torch', { default: off }, { ...base, notes: [] });
    }
    for (const n of ['torch_tall_atlas', 'torch_short_atlas', 'emissive_tall_atlas', 'emissive_short_atlas'])
      commonEntry('common:c07/torch/' + n.replace(/_/g, '-'), n.startsWith('emissive') ? 'torch-emissive' : 'torch', { default: file('common', C + dir + n + '.png') }, { kind: 'atlas', notes: ['atlas layout not stated (canon gap)'] });
  }
  {
    const dir = 'HOJA_C07_vending_assets_v0.3/', m = cm(dir + 'manifest.json');
    const [w, h] = m.source_size, ms = 1000 / m.charge_fps;
    must(ms * m.charge_frames === m.charge_ms, 'vending charge timing');
    for (const t of m.theme_order) {
      const base = { themeSource: t, anchor: m.origin, anchorUnit: 'normalized', scale: { source: 1, world: m.scale }, canon: { status_center: m.status_center } };
      for (const s of ['full', 'full_saved', 'empty', 'empty_saved']) commonEntry(`common:c07/vending-${s.replace('_', '-')}/${t}`, 'vending', { default: file('common', C + dir + `${t}_${s}.png`) }, { ...base, notes: [] });
      const ch = file('common', C + dir + `${t}_charge_6f.png`), ce = file('common', C + dir + `${t}_charge_emissive_6f.png`);
      commonEntry('common:c07/vending-charge/' + t, 'vending', { default: ch }, { ...base, frame: grid(ch, w, h, m.charge_frames, ms), loop: false, notes: ['ms = 1000 / charge_fps; charge_ms ' + m.charge_ms] });
      commonEntry('common:c07/vending-charge-emissive/' + t, 'vending-emissive', { default: ce }, { ...base, frame: grid(ce, w, h, m.charge_frames, ms), loop: false, notes: ['emissive layer of vending-charge'] });
    }
    const atlas = file('common', C + dir + 'vending_atlas.png');
    commonEntry('common:c07/vending/atlas', 'vending', { default: atlas }, { kind: 'atlas', frame: grid(atlas, w, h, m.atlas_columns.length * m.theme_order.length, null, { columns: m.atlas_columns.length }), grid: { columns: m.atlas_columns, rows: m.theme_order }, anchor: m.origin, anchorUnit: 'normalized' });
    commonEntry('common:c07/vending/charge-emissive-atlas', 'vending-emissive', { default: file('common', C + dir + 'charge_emissive_atlas.png') }, { kind: 'atlas', notes: ['atlas layout not stated (canon gap)'] });
  }

  // ----- Factory v0.39 ------------------------------------------------------
  const F = PACKS.factory.assetRoot;
  const fm = readJson(assets, PACKS.factory.manifest), fByPath = new Map(fm.files.map((f) => [f.path, f]));
  const scene = readJson(assets, F + 'scene/manifest.json'), actors = readJson(assets, F + 'actors/manifest.json'), ofx = readJson(assets, F + 'objects_fx/animation.json');
  const worldScale = fm.render_scale.world, hojaScale = fm.render_scale.hoja;
  const ruleOf = (table, key) => table.find(([re]) => re.test(key));
  for (const key of Object.keys(scene.assets).sort()) {
    const a = scene.assets[key], src = file('factory', F + a.path), name = key.replace(/\.png$/, '');
    must(files[src][0] === a.sha256 && a.w * Math.min(a.n, a.cols) <= size(src)[0], 'scene ' + key);
    const [re, [kind, quality, layer, flip], why] = ruleOf(FACTORY_SCENE_RULES, name);
    const emissive = /emissive|glow/.test(a.path) || /E\d?$/.test(name);
    const isHoja = /^hojaE?$/.test(name);
    add({ id: 'factory:scene/' + name, pack: 'factory', kind, quality: emissive && kind === 'actor' ? 'essential' : quality, layer, flip, emissive, variants: { default: src },
      frame: grid(src, a.w, a.h, a.n, null, { columns: a.cols }), scale: { source: 1, world: isHoja ? hojaScale : worldScale },
      notes: ['rule: ' + why + (emissive && kind === 'actor' ? ' (emissive actor layer = blackout glint, essential)' : ''), 'frame ms not stated (scene placements set fps per sprite)'] });
    void re;
  }
  for (const r of actors.rows) {
    const v = {};
    for (const layer of ['normal', 'emissive']) {
      const p = `${F}actors/${r.id}_${layer}.png`, f = fByPath.get(p);
      must(f && f.frame && f.frame.width === r.w && f.frame.height === r.h && f.frame.count === r.frames && f.frame.columns === r.cols, 'actor ' + r.id);
      v[layer] = file('factory', p);
    }
    const isHoja = r.id.startsWith('hoja__');
    const canon = {};
    for (const k of ['reflection_only', 'sleep_anchor_review']) if (r[k] !== undefined) canon[k] = r[k];
    add({ id: 'factory:actor/' + r.id, pack: 'factory', kind: 'actor', quality: 'gameplay', layer: 'actor', flip: 'mirror-x', emissive: true, variants: v, defaultVariant: 'normal',
      frame: grid(v.normal, r.w, r.h, r.frames, null, { columns: r.cols }), scale: { source: 1, world: isHoja ? hojaScale : worldScale }, ...(Object.keys(canon).length ? { canon } : {}),
      notes: ['variants: normal + emissive layer (blackout glint; suppressed on death per actors manifest)', 'frame ms not stated in actors manifest (canon gap)'] });
  }
  for (const f of fm.files.filter((x) => x.path.startsWith(F + 'variants/')).sort((a, b) => a.path.localeCompare(b.path))) {
    const name = path.basename(f.path, '.png'), src = file('factory', f.path), [, [kind, quality, layer, flip]] = ruleOf(FACTORY_VARIANT_RULES, name);
    add({ id: 'factory:variant/' + name, pack: 'factory', kind, quality, layer, flip, emissive: /emissive/.test(name), variants: { default: src },
      frame: f.frame ? grid(src, f.frame.width, f.frame.height, f.frame.count, null, { columns: f.frame.columns }) : null, scale: { source: 1, world: worldScale },
      notes: [f.frame ? 'frame from factory_manifest' : 'frame layout not stated in factory_manifest (whole image)'] });
  }
  for (const f of fm.files.filter((x) => x.path.startsWith(F + 'objects_fx/')).sort((a, b) => a.path.localeCompare(b.path))) {
    const name = path.basename(f.path, '.png'), src = file('factory', f.path), [, [kind, quality, layer, flip]] = ruleOf(FACTORY_FX_RULES, name);
    must(ofx.assets[name] && F + 'objects_fx/' + name + '.png' === f.path.replace(F, F), 'objects_fx ' + name);
    const isFx = /_(dust|sparks)$/.test(name), notes = [];
    let frame = null, anchor = null, canon;
    if (isFx) { frame = grid(src, ofx.effects.cell[0], ofx.effects.cell[1], ofx.effects.frames, ofx.effects.frameMs); anchor = ofx.effects.anchor; notes.push('objects_fx/animation.json effects block'); }
    else if (ofx.objects[name]) { canon = ofx.objects[name]; notes.push('throwable motion (trial values) in canon'); }
    if (!frame && size(src)[0] !== size(src)[1]) notes.push('sheet layout not stated in objects_fx/animation.json (canon gap)');
    add({ id: 'factory:fx/' + name, pack: 'factory', kind, quality, layer, flip, emissive: isFx && /_sparks$/.test(name) ? ofx.effects.sparksEmissive === true : false, variants: { default: src },
      frame, anchor, loop: isFx ? false : null, scale: { source: 1, world: worldScale }, ...(canon ? { canon } : {}), notes });
  }

  // ----- Recovered environment graphics 2026-12-05 (Track A) ----------------
  // Only approved_current files become entries. Metadata is copied verbatim from the
  // manifest; preview values (preview_layer x/y/drift/rise, *_preview timings and
  // scales, preview placement x/y) are review-preview test values: kept in `canon`
  // for reference, never used as frame ms / scale / anchor defaults.
  const R = PACKS.recovery.assetRoot, rm = readJson(assets, PACKS.recovery.manifest);
  const rActive = rm.assets.filter((a) => a.status === RECOVERY_ACTIVE), rRefs = rm.assets.filter((a) => a.status === RECOVERY_REFERENCE);
  must(rm.distribution === 'restricted_local', 'recovery manifest distribution');
  must(rm.assets.length === rm.asset_count && rActive.length + rRefs.length === rm.asset_count, 'recovery: every asset is approved_current or a surface reference');
  must(rActive.length === rm.active_new_or_revised_count && rActive.length === RECOVERY_COUNTS.approvedCurrent, 'recovery approved_current count');
  must(rRefs.length === rm.surface_reference_count && rRefs.length === RECOVERY_COUNTS.surfaceReferences, 'recovery surface reference count');
  must(rm.excluded.length === rm.exclusion_count && rm.excluded.length === RECOVERY_COUNTS.excluded, 'recovery excluded count');
  const excludedNames = new Set(rm.excluded.map((x) => x.path));
  const PREVIEW_NOTE = 'preview values in canon are review-preview test values, not production defaults (manifest note)';
  for (const a of rActive) {
    must(a.path.startsWith(R) && a.distribution === 'restricted_local' && a.license_status === 'source_license_review_required', 'recovery file ' + a.path);
    const rel = a.path.slice(R.length), [folder, fileName] = rel.split('/'), name = fileName.replace(/\.png$/, ''), md = a.metadata || {};
    must(!excludedNames.has(rel), 'excluded recovery file listed as approved: ' + rel);
    const src = file('recovery', a.path), [W, H] = size(src);
    must(JSON.stringify([W, H]) === JSON.stringify(a.size), 'recovery size ' + rel);
    const canon = { source_html: a.source_html, hash_status: a.hash_status };
    const notes = [];
    let id, ruleKey = folder, themeSource, frame = null;
    if (folder === 'T01_terrain_v0.2') {
      const [tw, th] = md.tile;
      must(W % tw === 0 && H % th === 0, 'T01 tile grid ' + rel);
      themeSource = md.theme; id = 'recovery:t01/terrain/' + md.theme;
      frame = grid(src, tw, th, (W / tw) * (H / th), null);
      Object.assign(canon, { tile: md.tile, quadrant: md.quadrant, description: md.description });
      notes.push('frame = 16x16 tile grid of the sheet (count = sheet / tile)', 'tile meanings / autotile layout not stated in the manifest (canon gap)', 'quadrant from manifest (canon)');
    } else if (folder === 'T02_cave_underwater_v0.4') {
      themeSource = md.theme;
      must(name.startsWith(md.theme + '_') && md.preview_layer && md.preview_layer.key === name, 'T02 layer ' + rel);
      id = `recovery:t02/${md.theme}/${name.slice(md.theme.length + 1)}`;
      const { label, key, ...preview } = md.preview_layer;
      Object.assign(canon, { layer_index: md.layer_index, label, preview_layer: preview });
      notes.push('layer order = layer_index (0 = base)', PREVIEW_NOTE, 'parallax factors not set (preview x/y/drift/rise only)');
      if (md.theme === 'underwater') notes.push('supervisor 2026-12-05: no parallax movement for underwater');
    } else if (folder === 'T04_cave_decoration_v0.5') {
      themeSource = 'cave'; id = 'recovery:t04-cave/' + name;
      if (md.cell) {
        ruleKey = folder + ':drip';
        frame = grid(src, md.cell[0], md.cell[1], md.frames, null);
        for (const k of ['forming_ms_preview', 'frame_ms_preview', 'falling_frame', 'damage']) if (md[k] !== undefined) canon[k] = md[k];
        notes.push('frame ms not set: manifest gives preview timings only', PREVIEW_NOTE, 'loop not stated (canon gap)');
      } else {
        must(md.id === name && md.w === W && md.h === H, 'T04 cave ' + rel);
        Object.assign(canon, { label: md.label, preview_rect: [md.x, md.y, md.w, md.h], collision: md.collision, display_scale_preview: md.display_scale_preview });
        if (md.tip) canon.tip = md.tip;
        notes.push('single image', PREVIEW_NOTE, 'anchor not stated (canon gap)' + (md.tip ? '; tip point in canon' : ''));
      }
    } else if (folder === 'T04_underwater_decoration_v0.3') {
      themeSource = 'underwater'; id = 'recovery:t04-underwater/' + name;
      must(md.file === fileName && md.cell[0] * md.frames === W && md.cell[1] === H, 'T04 underwater ' + rel);
      if (md.layer === 'ambient-water') ruleKey = folder + ':ambient-water';
      if (md.frames > 1) frame = grid(src, md.cell[0], md.cell[1], md.frames, md.frame_ms ?? null);
      for (const k of ['anchor', 'collision', 'layer', 'fish_count', 'frame_ms_preview', 'display_scale_preview']) if (md[k] !== undefined) canon[k] = md[k];
      notes.push(md.frames > 1 ? (md.frame_ms !== undefined ? 'frame ms = manifest frame_ms' : 'frame ms not set: manifest gives frame_ms_preview only') : 'single frame', 'named anchor "' + md.anchor + '" kept in canon; numeric anchor not stated (canon gap)', PREVIEW_NOTE, 'loop not stated (canon gap)');
    } else must(false, 'unknown recovery folder ' + folder);
    const [kind, quality, layer, flip, why] = RECOVERY_RULES[ruleKey];
    add({ id, pack: 'recovery', themeSource, kind, quality, layer, flip, emissive: false, variants: { default: src }, frame, canon, notes: ['rule: ' + why, ...notes] });
  }
  // The 18 surface originals: references to images the engine already has, not entries.
  const recoverySurfaceReferences = rRefs.map((a) => {
    const buf = fs.readFileSync(path.join(assets, a.path));
    must(sha256(buf) === a.sha256 && buf.length === a.bytes, 'recovery reference hash ' + a.path);
    if (a.existing_identical_path) must(sha256(fs.readFileSync(path.join(assets, a.existing_identical_path))) === a.sha256, 'recovery reference differs from ' + a.existing_identical_path);
    const md = a.metadata || {};
    return { engineImage: path.basename(a.path, '.png'), theme: THEME_ALIASES[md.theme], themeSource: md.theme, layerIndex: md.layer_index, file: a.path.slice(R.length), sha256: a.sha256, existingOriginal: a.existing_identical_path };
  });

  // ----- Coverage: every PNG of every pack is reachable from an entry -------
  for (const pack of PACK_IDS) for (const p of manifests[pack].keys()) {
    if (!p.endsWith('.png')) continue;
    const src = pack + '/' + p.slice(PACKS[pack].assetRoot.length);
    must(files[src], `${p} is not referenced by any entry`);
  }

  // ----- Restricted inventory (tool side) ----------------------------------
  const head = gitHead(assets);
  const inventory = { schema: 'hoja-restricted-inventory-v1', generatedBy: 'tools/registry/build_asset_meta.mjs', assetRepoCommit: head,
    purpose: 'SHA-256 of every pack file that is not public_approved. Metadata only. Read by tools/restricted/guard.mjs and scan_history.mjs.', packs: {} };
  for (const pack of PACK_IDS) {
    const list = [...manifests[pack].entries()].sort(([a], [b]) => a.localeCompare(b)).map(([p, f]) => { const r = ruleFor(p); return { path: p, sha256: f.sha256, bytes: f.bytes, class: r.class, distribution: r.distribution, rule: r.id }; });
    inventory.packs[pack] = { manifest: PACKS[pack].manifest, total: list.length, guarded: list.filter((x) => x.distribution !== 'public_approved').length, files: list.filter((x) => x.distribution !== 'public_approved') };
  }
  inventory.alreadyPublic = licenses.alreadyPublic.map((a) => {
    const pack = PACK_IDS.find((p) => a.asset.startsWith(PACKS[p].assetRoot)), m = manifests[pack].get(a.asset);
    must(m, 'alreadyPublic asset ' + a.asset);
    for (const pub of a.public) must(fs.existsSync(path.join(root, pub)) && sha256(fs.readFileSync(path.join(root, pub))) === m.sha256, 'alreadyPublic file differs: ' + pub);
    return { sha256: m.sha256, asset: a.asset, public: a.public };
  });
  inventory.retiredPaths = Object.keys(retired);
  // Not guarded: byte-identical to surface backgrounds the public engine already embeds.
  inventory.packs.recovery.surfaceReferences = recoverySurfaceReferences.map(({ file: f, ...r }) => ({ path: R + f, ...r }));

  // ----- Browser data ------------------------------------------------------
  const licTable = Object.fromEntries(licenses.rules.map((r) => [r.id, { class: r.class, source: r.source, distribution: r.distribution }]));
  const data = {
    schema: 'hoja-asset-meta-v1',
    source: { generator: 'tools/registry/build_asset_meta.mjs', assetRepoCommit: head, vfxCanon: 'registry/groups/hoja_vfx_20261203/animation.json', vfxStatus: anim.status, commonStatus: readJson(assets, PACKS.common.manifest).status, factoryStatus: fm.status },
    fields: FIELDS, vocab: VOCAB, themeAliases: THEME_ALIASES, engineThemes: ENGINE_THEMES, licenses: licTable,
    packs: {
      vfx: { label: 'HOJA VFX 2026-12-03', publicBase: PUBLIC_BASE('vfx'), effects: effectIds, notActivated: NOT_ACTIVATED, movement: { running_dust: movement.running_dust, dust_fade: movement.dust_fade, legacy: movement.legacy }, surfaceSparkle: sparkle, notes: anim.notes },
      common: { label: 'HOJA C01-C07 approved 2026-12-03', publicBase: PUBLIC_BASE('common') },
      factory: { label: 'HOJA factory v0.39', publicBase: PUBLIC_BASE('factory'), renderScale: fm.render_scale, backgroundParallax: scene.controls?.parallax ?? null },
      recovery: { label: 'HOJA environment graphics recovered 2026-12-05', publicBase: PUBLIC_BASE('recovery'), manifestStatus: rm.status, counts: RECOVERY_COUNTS,
        surfaceReferences: recoverySurfaceReferences.map(({ engineImage, theme, layerIndex, existingOriginal }) => ({ engineImage, theme, layerIndex, existingOriginal })),
        notes: ['surfaceReferences: byte-identical to surface background images the engine already embeds; recorded as references only, not registered as entries', 'excluded (T02 vertical parallax v0.3 x26, caveBg.png) are not taken in'] }
    },
    retired,
    licenseOrder: null, dirs: null, files: null, entries: null
  };
  // Compact form: files by index (dir table + name), entries without default
  // values. The runtime (hoja-assets.js) expands them back to the full schema.
  const srcList = Object.keys(files).sort(), srcIndex = new Map(srcList.map((s, i) => [s, i]));
  const dirOf = (s) => s.slice(0, s.lastIndexOf('/') + 1);
  const dirs = [...new Set(srcList.map(dirOf))].sort();
  data.licenseOrder = licenses.rules.map((r) => r.id);
  data.dirs = dirs;
  data.files = srcList.map((s) => { const f = files[s]; return [dirs.indexOf(dirOf(s)), s.slice(dirOf(s).length), f[0], f[1], f[2], f[3], data.licenseOrder.indexOf(f[4])]; });
  data.entries = [...entries].sort((a, b) => a.id.localeCompare(b.id)).map((e) => {
    const c = { id: e.id, kind: e.kind, quality: e.quality, layer: e.layer, flip: e.flip };
    if (e.emissive) c.emissive = true;
    if (e.themeSource !== null) c.themeSource = e.themeSource;
    const vn = Object.keys(e.variants);
    c.variants = vn.length === 1 && vn[0] === 'default' ? srcIndex.get(e.variants.default) : Object.fromEntries(vn.map((n) => [n, srcIndex.get(e.variants[n])]));
    if (e.defaultVariant !== 'default') c.defaultVariant = e.defaultVariant;
    for (const k of ['frame', 'anchor', 'loop', 'opacity', 'rotation']) if (e[k] !== null) c[k] = e[k];
    if (e.anchorUnit !== 'px') c.anchorUnit = e.anchorUnit;
    if (e.scale.world !== null) c.world = e.scale.world;
    for (const k of ['effect', 'grid', 'canon']) if (e[k] !== undefined) c[k] = e[k];
    return c;
  });
  // R4 (D-2): two profiles from this one generation. `full` keeps hashes, sizes in
  // bytes, licence class/source, retired paths and canon notes for tools and tests
  // (tools/registry/hoja-assets-full.js, never shipped). `runtime` keeps only what
  // the engine reads (ids, served path, sheet size, frames, anchor, loop, opacity,
  // rotation, scale, flip, layer, emissive, quality, effect/grid, distribution).
  const dataFull = { schema: data.schema, profile: 'full', ...data };
  const distIdx = (rule) => VOCAB.distributions.indexOf(licTable[rule].distribution);
  const dataRuntime = {
    schema: data.schema, profile: 'runtime',
    source: { generator: data.source.generator, assetRepoCommit: data.source.assetRepoCommit },
    fields: data.fields, vocab: data.vocab, themeAliases: data.themeAliases, engineThemes: data.engineThemes,
    packs: Object.fromEntries(Object.entries(data.packs).map(([k, p]) => [k, k === 'vfx' ? { publicBase: p.publicBase, effects: p.effects, notActivated: p.notActivated } : { publicBase: p.publicBase }])),
    dirs: data.dirs,
    files: srcList.map((s) => { const f = files[s]; return [dirs.indexOf(dirOf(s)), s.slice(dirOf(s).length), f[2], f[3], distIdx(f[4])]; }),
    // [id, kindIdx, qualityIdx, layerIdx, flipIdx, variants, optional-fields?] (vocab indices)
    entries: data.entries.map((c) => {
      const r = { ...c }; delete r.canon;
      const t = [c.id, VOCAB.kinds.indexOf(c.kind), VOCAB.qualities.indexOf(c.quality), VOCAB.layers.indexOf(c.layer), VOCAB.flips.indexOf(c.flip), c.variants];
      for (const k of ['id', 'kind', 'quality', 'layer', 'flip', 'variants']) delete r[k];
      if (Object.keys(r).length) t.push(r);
      must(t.slice(1, 5).every((n) => n >= 0), 'runtime vocab index for ' + c.id);
      return t;
    })
  };
  const blockOf = (d) => {
    const lines = ['  const DATA = {'];
    const keys = Object.keys(d);
    keys.forEach((k, i) => {
      const last = i === keys.length - 1 ? '' : ',';
      if (k === 'files' || k === 'entries') { lines.push(`    ${k}: [`); d[k].forEach((e, j) => lines.push('      ' + JSON.stringify(e) + (j === d[k].length - 1 ? '' : ','))); lines.push('    ]' + last); }
      else lines.push(`    ${k}: ${JSON.stringify(d[k])}${last}`);
    });
    lines.push('  };');
    return lines.join('\n');
  };
  const block = blockOf(dataFull), runtimeBlock = blockOf(dataRuntime);
  must(!/restricted\//.test(block) && !/restricted\//.test(runtimeBlock), 'browser data must not contain restricted/ paths');
  const current = fs.readFileSync(ASSETS_JS, 'utf8');
  const re = /(  \/\/ @generated-begin[^\n]*\n)[\s\S]*?(\n  \/\/ @generated-end)/;
  must(re.test(current), 'generated markers missing in hoja-assets.js');
  const fullJs = current.replace(re, (_, a, b) => a + block + b);
  const assetsJs = current.replace(re, (_, a, b) => a + runtimeBlock + b);
  const reg = loadAssetRegistry(fullJs), rt = loadAssetRegistry(assetsJs);
  const errors = reg.validate(), rtErrors = rt.validate();
  must(errors.length === 0, 'HOJA_ASSETS(full).validate(): ' + errors.slice(0, 10).join(' | '));
  must(rtErrors.length === 0, 'HOJA_ASSETS(runtime).validate(): ' + rtErrors.slice(0, 10).join(' | '));
  // The runtime profile must answer every runtime question exactly like the full one.
  for (const id of reg.ids()) {
    const a = reg.get(id), b = rt.get(id);
    must(!!b, 'runtime registry lost id ' + id);
    for (const k of ['pack', 'theme', 'kind', 'defaultVariant', 'frame', 'anchor', 'anchorUnit', 'loop', 'opacity', 'rotation', 'scale', 'flip', 'layer', 'emissive', 'quality', 'required', 'effect', 'grid'])
      must(JSON.stringify(a[k]) === JSON.stringify(b[k]), `runtime ${id}.${k} differs from full`);
    must(a.license.distribution === b.license.distribution, `runtime ${id} distribution differs`);
    for (const [n, v] of Object.entries(a.variants)) {
      must(v.src === b.variants[n]?.src && JSON.stringify(v.size) === JSON.stringify(b.variants[n].size), `runtime ${id}/${n} src/size differs`);
      if (a.frame) for (let k = 0; k < a.frame.count; k++) must(JSON.stringify(reg.frameRect(id, k, n)) === JSON.stringify(rt.frameRect(id, k, n)), `runtime ${id}/${n} frame ${k} differs`);
    }
  }
  must(rt.ids().length === reg.ids().length, 'runtime/full id count');
  for (const p of Object.keys(retired)) { must(fullJs.split(p).length === 2, 'retired path must appear exactly once: ' + p); must(!assetsJs.includes(p), 'retired path in runtime registry: ' + p); }
  const review = { schema: 'hoja-asset-meta-review-v1', generatedBy: 'tools/registry/build_asset_meta.mjs', purpose: 'Provenance notes per logical id (derivations, rule used, canon gaps). Tool-side only; not shipped to browsers.', notes: Object.fromEntries(Object.keys(notesById).sort().map((k) => [k, notesById[k]])) };
  return { assetsJs, fullJs, inventoryJson: lineJson(inventory, 'files'), reviewJson: lineJson(review, 'notes'), stats: { entries: entries.length, files: Object.keys(files).length, bytes: Buffer.byteLength(assetsJs), fullBytes: Buffer.byteLength(fullJs) }, srcAsset };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), check = args.includes('--check');
  const assets = resolveAssetsDir(args.find((a) => !a.startsWith('--')));
  if (!fs.existsSync(path.join(assets, PACKS.vfx.manifest))) { console.error('HOJA-GAME-ASSETS not found: pass its path or set HOJA_ASSETS_DIR'); process.exit(2); }
  const out = generate(assets);
  const targets = [[ASSETS_JS, out.assetsJs], [FULL_JS, out.fullJs], [INVENTORY_JSON, out.inventoryJson], [REVIEW_JSON, out.reviewJson]];
  if (check) {
    const stale = targets.filter(([f, t]) => !fs.existsSync(f) || fs.readFileSync(f, 'utf8') !== t).map(([f]) => path.relative(root, f));
    if (stale.length) { console.error('STALE (run node tools/registry/build_asset_meta.mjs <HOJA-GAME-ASSETS>): ' + stale.join(', ')); process.exit(1); }
    console.log(`PASS asset metadata is current (${out.stats.entries} entries, ${out.stats.files} files)`);
  } else {
    for (const [f, t] of targets) fs.writeFileSync(f, t);
    console.log(`wrote ${out.stats.entries} entries / ${out.stats.files} files (runtime hoja-assets.js ${out.stats.bytes} bytes, full ${out.stats.fullBytes} bytes) + restricted inventory`);
  }
}
