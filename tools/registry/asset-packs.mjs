// Phase D-1A: shared constants for the HOJA-GAME-ASSETS packs the engine uses.
// Tool-side only (Node). Asset-repository paths never go into browser data.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const ASSETS_JS = path.join(root, 'web/current/js/registry/hoja-assets.js');
// R4: full metadata (hashes, licence class/source, retired paths, canon notes) for tools/tests only.
export const FULL_JS = path.join(root, 'tools/registry/hoja-assets-full.js');
export const LICENSES_JSON = path.join(root, 'tools/registry/asset-licenses.json');
export const INVENTORY_JSON = path.join(root, 'tools/registry/restricted-inventory.json');
export const LOCAL_ROOT = path.join(root, '.local-restricted');
export const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');

// pack id -> asset-repo root of the files whose served path is `<pack>/<rel>`,
// and the manifest(s) that hold the canonical hashes of every file.
export const PACKS = {
  vfx: { assetRoot: 'graphics/effects/hoja_vfx_20261203/', manifest: 'registry/groups/hoja_vfx_20261203/manifest.json' },
  common: { assetRoot: 'restricted/common/approved_20261203/', manifest: 'restricted/common/approved_20261203/common_manifest.json' },
  factory: { assetRoot: 'restricted/industrial/hoja_factory_v039/', manifest: 'restricted/industrial/hoja_factory_v039/factory_manifest.json' },
  // Track A (2026-12-05): recovered environment graphics. Only the 39 `approved_current`
  // files belong to the pack; the 18 `retained_surface_original_reference` files are
  // byte-identical to surface backgrounds the engine already embeds and are recorded as
  // references only (recoveryReferences); the 27 `excluded` files are not taken in.
  recovery: { assetRoot: 'restricted/themes/hoja_theme_recovery_20261205/', manifest: 'restricted/themes/hoja_theme_recovery_20261205/manifest.json' }
};
export const RECOVERY_ACTIVE = 'approved_current';
export const RECOVERY_REFERENCE = 'retained_surface_original_reference';
export const PACK_IDS = Object.keys(PACKS);

/** Every file listed by a pack manifest: Map(assetPath -> {sha256, bytes}). */
export function manifestFiles(assets, pack) {
  const m = JSON.parse(fs.readFileSync(path.join(assets, PACKS[pack].manifest), 'utf8'));
  const list = pack === 'common' ? m.packages.flatMap((p) => p.files) : pack === 'recovery' ? m.assets.filter((a) => a.status === RECOVERY_ACTIVE) : m.files;
  return new Map(list.map((f) => [f.path, { sha256: f.sha256, bytes: f.bytes }]));
}

/** Recovery manifest records with status retained_surface_original_reference (not pack files). */
export function recoveryReferences(assets) {
  const m = JSON.parse(fs.readFileSync(path.join(assets, PACKS.recovery.manifest), 'utf8'));
  return m.assets.filter((a) => a.status === RECOVERY_REFERENCE);
}

/** Load window.HOJA_ASSETS from source (default: the committed FULL registry) under node:vm. */
export function loadAssetRegistry(source = fs.readFileSync(FULL_JS, 'utf8'), env = {}) {
  const ctx = { window: { ...env } };
  vm.createContext(ctx);
  vm.runInContext(source, ctx, { filename: 'hoja-assets.js' });
  return ctx.window.HOJA_ASSETS;
}

export function gitHead(dir) {
  try {
    const head = fs.readFileSync(path.join(dir, '.git/HEAD'), 'utf8').trim();
    if (!head.startsWith('ref:')) return head;
    const ref = head.slice(5).trim(), loose = path.join(dir, '.git', ref);
    if (fs.existsSync(loose)) return fs.readFileSync(loose, 'utf8').trim();
    const packed = path.join(dir, '.git/packed-refs');
    if (fs.existsSync(packed)) for (const line of fs.readFileSync(packed, 'utf8').split('\n')) { const [h, r] = line.split(' '); if (r === ref) return h; }
  } catch {}
  return null;
}

export function resolveAssetsDir(arg) {
  return path.resolve(arg || process.env.HOJA_ASSETS_DIR || path.join(root, '../HOJA-GAME-ASSETS'));
}
