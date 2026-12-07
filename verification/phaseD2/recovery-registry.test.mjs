// Track A (2026-12-05): recovered environment graphics in the asset registry.
// Supervisor scope: register the 39 approved_current files as pack 'recovery'
// (restricted_local), record the 18 retained surface originals as references only
// (no second registration), take in none of the 27 excluded files.
// Build parts are skipped (NOT RUN) when the build output is absent:
//   node tools/build_current.mjs ; HOJA_TEST_PROBE=1 node tools/build_current.mjs
//   HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAssetRegistry, PACKS, ASSETS_JS, LOCAL_ROOT, sha256, resolveAssetsDir } from '../../tools/registry/asset-packs.mjs';
import { checkNoRestricted, restrictedHashes } from '../../tools/restricted/guard.mjs';
import { packStatus } from '../../tools/restricted/assets-local.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = resolveAssetsDir();
const R = PACKS.recovery.assetRoot;
const manifestPath = path.join(assets, PACKS.recovery.manifest);
const haveAssets = fs.existsSync(manifestPath);
const BLOCKED = haveAssets ? false : 'BLOCKED: HOJA-GAME-ASSETS recovery folder not available (set HOJA_ASSETS_DIR)';
const M = haveAssets ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : null;
const FULL = loadAssetRegistry();
const RT = loadAssetRegistry(fs.readFileSync(ASSETS_JS, 'utf8'));
const inventory = JSON.parse(fs.readFileSync(path.join(repo, 'tools/registry/restricted-inventory.json'), 'utf8'));
const J = (v) => JSON.parse(JSON.stringify(v));
const ids = FULL.list({ pack: 'recovery' }).map((e) => e.id).sort();
const active = M ? M.assets.filter((a) => a.status === 'approved_current') : [];
const refs = M ? M.assets.filter((a) => a.status === 'retained_surface_original_reference') : [];
const allSha = new Set(FULL.ids().flatMap((id) => Object.values(FULL.get(id).variants).map((v) => v.sha256)));

test('39 approved_current files registered once each, restricted_local, served only from a local install', { skip: BLOCKED }, () => {
  assert.equal(M.active_new_or_revised_count, 39);
  assert.equal(active.length, 39);
  assert.equal(ids.length, 39);
  const bySrc = new Map(ids.map((id) => [FULL.get(id).variants.default.src, FULL.get(id)]));
  assert.equal(bySrc.size, 39, 'one entry per file');
  for (const a of active) {
    const e = bySrc.get('recovery/' + a.path.slice(R.length));
    assert.ok(e, a.path);
    assert.equal(e.variants.default.sha256, a.sha256, a.path);
    assert.equal(e.variants.default.bytes, a.bytes);
    assert.deepEqual(J(e.variants.default.size), a.size);
    assert.equal(e.license.distribution, 'restricted_local', e.id);
    assert.equal(e.license.class, 'unknown', e.id);
    assert.equal(e.license.rule, 'recovery-20261205');
    assert.equal(FULL.isPublic(e.id), false);
    assert.equal(FULL.url(e.id), null, 'no URL without a local restricted install');
  }
  // Per group: T01 6, T02 v0.4 8, T04 cave v0.5 11, T04 underwater v0.3 14.
  const count = (pre) => ids.filter((id) => id.startsWith(pre)).length;
  assert.deepEqual([count('recovery:t01/'), count('recovery:t02/'), count('recovery:t04-cave/'), count('recovery:t04-underwater/')], [6, 8, 11, 14]);
  // Theme mapping forest->grassland, tropical->tropics; underwater is a registry key only.
  const themeOf = (id) => [FULL.get(id).themeSource, FULL.get(id).theme];
  assert.deepEqual(['forest', 'autumn', 'tropical', 'winter', 'cave', 'underwater'].map((t) => themeOf('recovery:t01/terrain/' + t)),
    [['forest', 'grassland'], ['autumn', 'autumn'], ['tropical', 'tropics'], ['winter', 'winter'], ['cave', 'cave'], ['underwater', 'underwater']]);
  for (const id of ids) assert.ok(FULL.engineThemes.includes(FULL.get(id).theme), id);
  // A local install announced by the restricted build hook gives restricted/recovery/... URLs.
  const L = loadAssetRegistry(fs.readFileSync(ASSETS_JS, 'utf8'), { HOJA_RESTRICTED_LOCAL: { packs: { recovery: { installed: true, base: 'restricted/recovery/' } } } });
  assert.equal(L.url('recovery:t01/terrain/forest'), 'restricted/recovery/T01_terrain_v0.2/forest_atlas.png');
  assert.equal(L.url('vfx:P17', 'strict'), null, 'other packs unaffected');
});

test('metadata is taken verbatim from the manifest; preview values are not used as defaults', { skip: BLOCKED }, () => {
  const t = FULL.get('recovery:t01/terrain/forest');
  assert.deepEqual(J(t.frame), { w: 16, h: 16, count: 170, columns: 17, ms: null });
  assert.deepEqual(J([t.canon.tile, t.canon.quadrant]), [[16, 16], [8, 8]]);
  const bg = FULL.get('recovery:t02/cave/near');
  assert.equal(bg.canon.layer_index, 3); assert.equal(bg.canon.label, '근경');
  assert.deepEqual(J(bg.canon.preview_layer), { x: 0.18, y: 0.07, drift: 0, rise: 0 });
  assert.equal(bg.frame, null); assert.equal(bg.scale.world, null);
  const drip = FULL.get('recovery:t04-cave/drip-frames');
  assert.deepEqual(J(drip.frame), { w: 4, h: 6, count: 3, columns: 3, ms: null });
  assert.deepEqual(J(drip.canon.forming_ms_preview), [480, 370]);
  assert.equal(FULL.get('recovery:t04-cave/drip-splash').frame.ms, null, 'frame_ms_preview 65 is a preview value');
  assert.deepEqual(J(FULL.get('recovery:t04-cave/stalactite-small').canon.tip), [8, 32]);
  const kelp = FULL.get('recovery:t04-underwater/kelp-tall');
  assert.deepEqual(J(kelp.frame), { w: 32, h: 48, count: 8, columns: 8, ms: null });
  assert.equal(kelp.canon.frame_ms_preview, 150); assert.equal(kelp.canon.anchor, 'bottom-center');
  assert.equal(kelp.anchor, null, 'named anchor is not turned into numbers');
  const fish = FULL.get('recovery:t04-underwater/anchovy-stream');
  assert.equal(fish.frame.ms, 180, 'frame_ms stated (not a preview field)');
  assert.equal(fish.layer, 'ambient');
  for (const id of ids) {
    const e = FULL.get(id);
    assert.equal(e.loop, null, id + ': loop not stated'); assert.equal(e.scale.world, null, id + ': display_scale_preview is not a world scale');
    assert.equal(e.anchor, null, id);
  }
  // Runtime profile: same answers, no canon/preview values, no hashes.
  for (const id of ids) {
    assert.deepEqual(J(RT.get(id).frame), J(FULL.get(id).frame), id);
    assert.equal(RT.get(id).canon, undefined, id);
    assert.equal(RT.get(id).variants.default.sha256, undefined, id);
  }
  assert.deepEqual(J(RT.validate()), []); assert.deepEqual(J(FULL.validate()), []);
});

test('18 surface originals are references only: not registered a second time, identical to the engine images', { skip: BLOCKED }, () => {
  assert.equal(M.surface_reference_count, 18);
  assert.equal(refs.length, 18);
  const html = fs.readFileSync(path.join(repo, 'web/current/arcade.html'), 'utf8'), engine = {};
  for (const x of html.matchAll(/<img id="([^"]+)"[^>]*?src="data:image\/png;base64,([^"]+)"/g)) engine[x[1]] = sha256(Buffer.from(x[2], 'base64'));
  const guarded = new Set(Object.values(inventory.packs).flatMap((p) => p.files.map((f) => f.sha256)));
  const fullRefs = FULL.packs.recovery.surfaceReferences, invRefs = inventory.packs.recovery.surfaceReferences;
  assert.equal(fullRefs.length, 18); assert.equal(invRefs.length, 18);
  for (const a of refs) {
    const name = path.basename(a.path, '.png');
    assert.ok(!allSha.has(a.sha256), name + ': must not be a registry file');
    assert.ok(!guarded.has(a.sha256), name + ': must not be in the guarded inventory');
    assert.ok(!FULL.ids().some((id) => id.includes(name)), name + ': no entry id');
    assert.equal(engine[name], a.sha256, name + ': byte-identical to the image the engine embeds');
    const fr = fullRefs.find((r) => r.engineImage === name), ir = invRefs.find((r) => r.engineImage === name);
    assert.ok(fr && ir, name);
    assert.equal(ir.sha256, a.sha256); assert.equal(ir.path, a.path);
    assert.equal(fr.existingOriginal, a.existing_identical_path);
    assert.equal(fr.theme, { forest: 'grassland', autumn: 'autumn', tropical: 'tropics', winter: 'winter' }[a.metadata.theme]);
  }
  // Runtime profile ships no reference list.
  assert.deepEqual(Object.keys(RT.packs.recovery), ['publicBase']);
  if (packStatus('recovery', FULL).installed) for (const a of refs) assert.ok(!fs.existsSync(path.join(LOCAL_ROOT, 'recovery', a.path.slice(R.length))), a.path);
});

test('27 excluded files are absent: not in the asset folder, registry, inventory or local install', { skip: BLOCKED }, () => {
  assert.equal(M.exclusion_count, 27);
  assert.equal(M.excluded.length, 27);
  assert.equal(M.excluded.filter((x) => x.path.startsWith('T02_vertical_parallax_v0.3/')).length, 26);
  assert.ok(M.excluded.some((x) => x.path.endsWith('caveBg.png')));
  const invSha = new Set(Object.values(inventory.packs).flatMap((p) => p.files.map((f) => f.sha256)));
  const invText = JSON.stringify(inventory), fullSrc = fs.readFileSync(path.join(repo, 'tools/registry/hoja-assets-full.js'), 'utf8');
  for (const x of M.excluded) {
    assert.ok(!fs.existsSync(path.join(assets, R, x.path)), x.path + ' present in the asset folder');
    assert.ok(!allSha.has(x.sha256), x.path + ' registered');
    assert.ok(!invSha.has(x.sha256), x.path + ' in inventory');
    assert.ok(!invText.includes(x.path) && !fullSrc.includes(x.path), x.path + ' named');
    assert.ok(!fs.existsSync(path.join(LOCAL_ROOT, 'recovery', x.path)), x.path + ' installed');
  }
  assert.ok(!ids.some((id) => /vertical|caveBg/i.test(id)));
});

test('leak guard covers the recovery pack (bytes and hook path)', { skip: BLOCKED }, () => {
  const h = restrictedHashes();
  for (const a of active) assert.ok(h.has(a.sha256), a.path);
  const atlas = fs.readFileSync(path.join(assets, active[0].path));
  assert.ok(checkNoRestricted([['assets/terrain.png', atlas]]).some((p) => /제한 에셋 \(recovery:/.test(p)));
  assert.deepEqual(checkNoRestricted([['restricted/recovery/T01_terrain_v0.2/forest_atlas.png', atlas]], { allowRestricted: true }), []);
  assert.ok(checkNoRestricted([['js/x.js', Buffer.from("const u='restricted/recovery/T01_terrain_v0.2/forest_atlas.png'")]]).length > 0);
});

const builtRelease = ['dist-current', 'dist-current-test'].every((d) => fs.existsSync(path.join(repo, d, 'BUILD.json')));
test('release and test builds contain no recovery file', { skip: !haveAssets ? BLOCKED : builtRelease ? false : 'NOT RUN: build dist-current and dist-current-test first' }, () => {
  const sha = new Set(active.map((a) => a.sha256));
  for (const d of ['dist-current', 'dist-current-test']) {
    const info = JSON.parse(fs.readFileSync(path.join(repo, d, 'BUILD.json'), 'utf8'));
    assert.equal(info.restrictedLocal, false);
    for (const f of Object.keys(info.files)) {
      assert.ok(!f.startsWith('restricted/'), d + '/' + f);
      assert.ok(!sha.has(sha256(fs.readFileSync(path.join(repo, d, f)))), d + '/' + f);
    }
  }
});

const builtRestricted = fs.existsSync(path.join(repo, 'dist-current-restricted/BUILD.json'));
test('restricted local build: restricted/recovery/ holds exactly the 39 files', { skip: !haveAssets ? BLOCKED : !builtRestricted ? 'NOT RUN: restricted local build not present' : !packStatus('recovery', FULL).installed ? 'NOT RUN: recovery pack not installed (assets-local.mjs install)' : false }, () => {
  const d = path.join(repo, 'dist-current-restricted');
  const info = JSON.parse(fs.readFileSync(path.join(d, 'BUILD.json'), 'utf8'));
  assert.deepEqual(info.restrictedPacks.recovery, { installed: true, files: 39 });
  const files = Object.keys(info.files).filter((f) => f.startsWith('restricted/recovery/')).sort();
  assert.deepEqual(files, active.map((a) => 'restricted/recovery/' + a.path.slice(R.length)).sort());
  for (const a of active) assert.equal(sha256(fs.readFileSync(path.join(d, 'restricted/recovery', a.path.slice(R.length)))), a.sha256);
  const onDisk = fs.readdirSync(path.join(d, 'restricted/recovery'), { recursive: true }).filter((f) => String(f).endsWith('.png'));
  assert.equal(onDisk.length, 39);
});
