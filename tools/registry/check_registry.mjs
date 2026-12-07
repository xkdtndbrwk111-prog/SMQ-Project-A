#!/usr/bin/env node
// Phase A-3: validate the common registry against the code that consumes it.
// Works without the private asset checkout (uses the committed audit JSON);
// with HOJA_ASSETS_DIR set it also re-hashes the canonical files.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const web = path.join(root, 'web/current');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

export function loadRuntime(registrySource) {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  for (const f of ['js/gimmicks/model.js', 'js/enemies/system.js', ...fs.readdirSync(path.join(web, 'js/enemies')).filter((f) => f !== 'system.js').sort().map((f) => 'js/enemies/' + f)])
    vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  // Asset registry first: skins backed by approved HOJA graphics ('factory:*')
  // resolve their files through window.HOJA_ASSETS, exactly as in the game.
  vm.runInContext(fs.readFileSync(path.join(web, 'js/registry/hoja-assets.js'), 'utf8'), ctx, { filename: 'hoja-assets.js' });
  vm.runInContext(registrySource ?? fs.readFileSync(path.join(web, 'js/registry/hoja-registry.js'), 'utf8'), ctx, { filename: 'hoja-registry.js' });
  return ctx.window;
}

export function checkRegistry({ registrySource, makerSource, arcadeSource } = {}) {
  const w = loadRuntime(registrySource);
  const REG = w.HOJA_REGISTRY, errors = [...REG.validate(w.HOJA_GIMMICK_MODEL, w.HOJA_ENEMIES.types)];
  const arcade = arcadeSource ?? fs.readFileSync(path.join(web, 'arcade.html'), 'utf8');
  const maker = makerSource ?? fs.readFileSync(path.join(root, 'tools/maker_compat/maker.html'), 'utf8');
  const audit = JSON.parse(fs.readFileSync(path.join(root, 'verification/phaseA/asset-audit-general.json'), 'utf8'));
  const industrial = JSON.parse(fs.readFileSync(path.join(root, 'verification/phaseA/industrial-inventory.json'), 'utf8'));
  const canon = new Map(audit.inventory.map((x) => [x.path, x]));
  const imgs = new Map([...arcade.matchAll(/<img id="([A-Za-z0-9_]+)"[^>]*?src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/g)].map((m) => [m[1], Buffer.from(m[2], 'base64')]));
  const links = [];
  // Enemies: embedded game texture == canonical asset bytes.
  for (const [id, e] of Object.entries(REG.enemies)) {
    if (!imgs.has(e.makerThumb)) errors.push(`enemy ${id}: Maker thumbnail ${e.makerThumb} not embedded in game`);
    if (!maker.includes(`id="${e.makerThumb}"`) && !maker.includes(`"${e.makerThumb}":`)) errors.push(`enemy ${id}: Maker thumbnail ${e.makerThumb} not available in Maker`);
    for (const [key, p] of Object.entries(e.textures)) {
      const c = canon.get(p), g = imgs.get(key);
      if (!c) { errors.push(`enemy ${id}: canonical asset missing ${p}`); continue; }
      if (!g) { errors.push(`enemy ${id}: game texture ${key} missing`); continue; }
      if (sha(g) !== c.sha256) errors.push(`enemy ${id}: game texture ${key} differs from canonical ${p}`);
      else links.push({ id, key, canonical: p, sha256: c.sha256 });
    }
  }
  // Gimmick preset images exist in both the game and Maker embedded catalogs.
  for (const [id, g] of Object.entries(REG.gimmicks)) {
    const needle = JSON.stringify(g.image) + ':"data:image';
    if (!arcade.includes(needle)) errors.push(`gimmick ${id}: image ${g.image} not embedded in game`);
    if (!maker.includes(needle)) errors.push(`gimmick ${id}: image ${g.image} not embedded in Maker`);
  }
  // Themes: engine base exists in themes.js.
  const themesSrc = fs.readFileSync(path.join(web, 'js/world/themes.js'), 'utf8');
  for (const [id, t] of Object.entries(REG.themes)) if (t.engine !== 'cave' && !new RegExp(`\\n\\s+${t.engine}:\\{`).test(themesSrc)) errors.push(`theme ${id}: engine theme ${t.engine} not in themes.js`);
  // Industrial theme ids are checked by their source (pack), never by theme:
  //  - third-party pack ids (decor stamps, and skin files while a skin still
  //    uses that pack) -> every logical ID resolves to a decoded 16x16 PNG in
  //    the audited third-party pack (unchanged check);
  //  - asset-registry ids (approved HOJA factory v0.39 skin) -> the entry exists
  //    in the asset registry, belongs to the skin's pack, stays restricted while
  //    that pack is not release-approved, and has the size its role requires
  //    (ground sheet = GROUND_ATLAS, platform piece = one tile, background
  //    layers = one shared size).
  const indFiles = new Map(Object.entries(industrial.entries).flatMap(([pack, files]) => files.map((f) => [pack + '/' + f.name, f])));
  const sk = REG.themes.industrial.skin, ids = new Set(REG.industrialDecor.map((d) => d.id)), roles = new Map();
  const role = (id, r) => { if (!roles.has(id)) roles.set(id, new Set()); roles.get(id).add(r); };
  for (const set of sk.terrainSets) {
    const files = REG.skinFiles(sk, set);
    REG.skinIds(files).forEach((x) => ids.add(x));
    if (files.groundSheet) role(files.groundSheet, 'ground');
    for (const id of Object.values(files.platform)) role(id, 'platform');
    for (const l of files.backgroundLayers) role(l.id, 'background');
    if (files.background) role(files.background, 'background');
  }
  const A = w.HOJA_ASSETS, skinPack = REG.packs[sk.pack], bgSizes = new Set();
  let thirdParty = 0, assetRegistry = 0;
  for (const id of ids) {
    // Source is decided by the id's namespace, so a missing asset-registry
    // entry is reported as such and never re-checked as a third-party file.
    const t = REG.textureFor(id), ns = id.slice(0, id.indexOf(':'));
    if (REG.packs[ns]?.assetRegistry || (t && t.source === 'asset_registry')) {
      assetRegistry++;
      const e = A.get(id), v = e && e.variants[e.defaultVariant], size = v && v.size, rs = roles.get(id) || new Set();
      if (!e || !v || !v.src) { errors.push(`industrial ${id}: not in the asset registry`); continue; }
      if (!t || t.pack !== sk.pack || e.pack !== sk.pack) errors.push(`industrial ${id}: asset pack ${e.pack} is not the skin pack ${sk.pack}`);
      if (!skinPack || !skinPack.assetRegistry) errors.push(`industrial ${id}: skin pack ${sk.pack} is not an asset-registry pack`);
      if (skinPack && skinPack.releaseApproved !== true && (!t?.restricted || e.license.distribution !== 'restricted_local')) errors.push(`industrial ${id}: pack ${sk.pack} is not release-approved but the asset is not restricted_local (${e.license.distribution})`);
      if (!Array.isArray(size)) { errors.push(`industrial ${id}: no size in the asset registry`); continue; }
      if (!rs.size) errors.push(`industrial ${id}: asset-registry id outside the skin`);
      if (rs.has('ground') && (size[0] !== REG.GROUND_ATLAS.width || size[1] !== REG.GROUND_ATLAS.height)) errors.push(`industrial ${id}: ground sheet ${size.join('x')} is not ${REG.GROUND_ATLAS.width}x${REG.GROUND_ATLAS.height}`);
      if (rs.has('platform') && (size[0] !== REG.GROUND_ATLAS.tile || size[1] !== REG.GROUND_ATLAS.tile)) errors.push(`industrial ${id}: platform piece ${size.join('x')} is not ${REG.GROUND_ATLAS.tile}x${REG.GROUND_ATLAS.tile}`);
      if (rs.has('background')) { if (e.kind !== 'background') errors.push(`industrial ${id}: background layer has kind ${e.kind}`); bgSizes.add(size.join('x')); }
      continue;
    }
    thirdParty++;
    const f = t && indFiles.get(t.path);
    if (!f) errors.push(`industrial ${id}: no file ${t?.path} in audited pack`);
    else if (f.decodeError || f.width !== 16 || f.height !== 16) errors.push(`industrial ${id}: not a decodable 16x16 PNG`);
  }
  if (bgSizes.size > 1) errors.push(`industrial skin: background layers differ in size (${[...bgSizes].join(', ')})`);
  // Pending content points at registered canonical assets.
  for (const [id, p] of Object.entries(REG.pending)) if (p.asset && ![...canon.keys()].some((k) => k === p.asset || k.startsWith(p.asset + '/'))) errors.push(`pending ${id}: asset ${p.asset} not in canonical graphics`);
  // No duplicated definitions left in the consumers.
  if (/const enemyTypes=\['JUMPY'/.test(maker)) errors.push('Maker: hardcoded enemy type list');
  if (/g_spike_head:\{label:/.test(maker)) errors.push('Maker: hardcoded gimmick presets');
  if (/\['JUMPY','OWL','HERMIE','ROACH','BLANKEY','BALLOONEY','MARTIAN','ROBOT','CIRCUIT'\]/.test(arcade)) errors.push('Game: hardcoded enemy type list');
  if (/\['grassland','autumn','tropics','winter','cave'\]\.includes\(m\.theme\)/.test(arcade)) errors.push('Game: hardcoded theme list');
  if (/\[\['grassland','초원'\]/.test(maker)) errors.push('Maker: hardcoded theme select');
  if (!/<script src="js\/registry\/hoja-registry\.js"><\/script>/.test(arcade)) errors.push('Game: registry script not loaded');
  if (!/<script src="js\/registry\/hoja-registry\.js"><\/script>/.test(maker)) errors.push('Maker: registry script not loaded');
  return { errors, links, counts: { themes: Object.keys(REG.themes).length, enemies: Object.keys(REG.enemies).length, gimmicks: Object.keys(REG.gimmicks).length, pending: Object.keys(REG.pending).length, industrialIds: ids.size, industrialThirdPartyIds: thirdParty, industrialAssetRegistryIds: assetRegistry } };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const r = checkRegistry();
  if (process.env.HOJA_ASSETS_DIR) for (const l of r.links) {
    const b = fs.readFileSync(path.join(process.env.HOJA_ASSETS_DIR, l.canonical));
    if (sha(b) !== l.sha256) r.errors.push(`canonical file changed: ${l.canonical}`);
  }
  console.log(JSON.stringify({ counts: r.counts, verifiedTextureLinks: r.links.length, errors: r.errors }, null, 1));
  process.exit(r.errors.length ? 1 : 0);
}
