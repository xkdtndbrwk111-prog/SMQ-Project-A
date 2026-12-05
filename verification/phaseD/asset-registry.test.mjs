// Phase D-1A: asset metadata registry, licence classification, restricted
// local install and leak guards.
// Prerequisites for the build/browser parts (each is skipped as BLOCKED when absent):
//   node tools/build_current.mjs
//   HOJA_TEST_PROBE=1 node tools/build_current.mjs
//   node tools/restricted/industrial.mjs install <HOJA-GAME-ASSETS>
//   node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>
//   HOJA_TEST_PROBE=1 HOJA_RESTRICTED_LOCAL=1 node tools/build_current.mjs
// HOJA-GAME-ASSETS: HOJA_ASSETS_DIR or ../HOJA-GAME-ASSETS next to the repository.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadAssetRegistry, PACKS, LOCAL_ROOT, sha256, resolveAssetsDir } from '../../tools/registry/asset-packs.mjs';
import { packStatus, wantedFiles } from '../../tools/restricted/assets-local.mjs';
import { checkNoRestricted, restrictedHashes, retiredPaths } from '../../tools/restricted/guard.mjs';
import { status as industrialStatus } from '../../tools/restricted/industrial.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const assets = resolveAssetsDir();
const haveAssets = fs.existsSync(path.join(assets, PACKS.vfx.manifest));
const A = loadAssetRegistry();
// Registry objects come from a node:vm realm: compare by value, not by prototype.
const J = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const deq = (a, b, m) => assert.deepEqual(J(a), J(b), m);
const inventory = JSON.parse(fs.readFileSync(path.join(repo, 'tools/registry/restricted-inventory.json'), 'utf8'));
const licences = JSON.parse(fs.readFileSync(path.join(repo, 'tools/registry/asset-licenses.json'), 'utf8'));
const EFFECTS = ['P08', 'P09', 'P10', 'P11', 'P12', 'P13', 'P15', 'P17', 'P19', 'P20', 'P23', 'P24', 'P25', 'P26', 'P27', 'P29', 'P30', 'P34', 'P35', 'P36', 'P37', 'P38', 'P39', 'P40', 'P41', 'P42', 'P43', 'P44', 'P45', 'P46', 'P47', 'P48', 'P50', 'P52', 'P53', 'P54', 'P56', 'W09', 'P43_ground'];
const THEMES = ['forest', 'autumn', 'tropics', 'winter', 'cave', 'underwater'];
const installed = Object.fromEntries(Object.keys(PACKS).map((p) => [p, packStatus(p, A).installed]));
const allInstalled = Object.values(installed).every(Boolean);

test('generator --check: committed registry and inventory match the asset manifests', { skip: haveAssets ? false : 'BLOCKED: HOJA-GAME-ASSETS not available (set HOJA_ASSETS_DIR)' }, () => {
  const r = spawnSync(process.execPath, ['tools/registry/build_asset_meta.mjs', '--check', assets], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /PASS asset metadata is current/);
  // A stale file is detected.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-meta-'));
  try {
    for (const d of ['web/current/js/registry', 'tools/registry', 'web/current/assets/gimmicks', 'web/current/assets/monsters']) fs.cpSync(path.join(repo, d), path.join(tmp, d), { recursive: true });
    // R4: both generated profiles are checked (full: tools/registry, runtime: web/current).
    for (const [rel, from, to] of [['tools/registry/hoja-assets-full.js', '"id":"vfx:P17"', '"id":"vfx:P17x"'], ['web/current/js/registry/hoja-assets.js', '["vfx:P17",', '["vfx:P17x",']]) {
      const f = path.join(tmp, rel), orig = fs.readFileSync(f, 'utf8');
      assert.ok(orig.includes(from), rel + ' ' + from);
      fs.writeFileSync(f, orig.replace(from, to));
      const s = spawnSync(process.execPath, ['tools/registry/build_asset_meta.mjs', '--check', assets], { cwd: tmp, encoding: 'utf8' });
      assert.equal(s.status, 1, rel);
      assert.match(s.stderr, new RegExp('STALE.*' + path.basename(rel).replace('.', '\\.')));
      fs.writeFileSync(f, orig);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('HOJA_ASSETS: deep-frozen, valid, every entry carries the full schema', () => {
  deq(A.validate(), []);
  assert.ok(Object.isFrozen(A) && Object.isFrozen(A.entries) && Object.isFrozen(A.get('vfx:P17').variants.strict));
  const ids = A.ids();
  assert.ok(ids.length > 400, 'entry count ' + ids.length);
  for (const id of ids) {
    const e = A.get(id);
    for (const k of A.fields) assert.ok(k in e, `${id}: ${k}`);
    // Track A (2026-12-05) added the restricted 'recovery' pack (39 recovered environment graphics).
    assert.ok(['vfx', 'common', 'factory', 'recovery'].includes(e.pack));
    assert.ok(e.theme === null || A.engineThemes.includes(e.theme), id);
    for (const v of Object.values(e.variants)) {
      assert.match(v.sha256, /^[0-9a-f]{64}$/);
      assert.ok(v.src.startsWith(e.pack + '/') && !v.src.includes('restricted/'), v.src);
      assert.ok(v.bytes > 0);
    }
    assert.ok(['class', 'source', 'distribution'].every((k) => typeof e.license[k] === 'string'), id);
    assert.equal(e.required, e.quality !== 'decor' && !['atlas', 'reference'].includes(e.kind), id);
  }
  // Every PNG of the four packs is reachable from the registry (recovery: 39 approved_current only).
  const srcs = new Set(ids.flatMap((id) => Object.values(A.get(id).variants).map((v) => v.src)));
  assert.equal([...srcs].filter((s) => s.startsWith('vfx/')).length, 81);
  assert.equal([...srcs].filter((s) => s.startsWith('common/')).length, 199);
  assert.equal([...srcs].filter((s) => s.startsWith('factory/')).length, 301);
  assert.equal([...srcs].filter((s) => s.startsWith('recovery/')).length, 39);
  assert.equal(srcs.size, 81 + 199 + 301 + 39);
  // A broken registry is rejected by validate() (full profile; runtime below).
  const src = fs.readFileSync(path.join(repo, 'tools/registry/hoja-assets-full.js'), 'utf8');
  const bad = (from, to) => { assert.ok(src.includes(from), from); return loadAssetRegistry(src.replace(from, to)).validate(); };
  assert.ok(bad('"id":"vfx:P17","kind":"effect","quality":"essential"', '"id":"vfx:P17","kind":"effect","quality":"shiny"').length > 0);
  assert.ok(bad('"id":"vfx:P43_ground"', '"id":"vfx:P43_groundX"').length > 0);
  assert.ok(bad('"frame":{"w":38,"h":38,"count":32', '"frame":{"w":38,"h":38,"count":33').length > 0);
});

test('canon: 39 approved VFX effect ids, retired/never-activated ids absent', () => {
  const effects = A.list({ pack: 'vfx', kind: 'effect' }).map((e) => e.effect).sort();
  deq(effects, [...EFFECTS].sort());
  assert.equal(new Set(A.list({ pack: 'vfx' }).map((e) => e.effect).filter(Boolean)).size, 39);
  for (const fx of ['P16', 'P18', 'P28', 'P31']) {
    assert.equal(A.get('vfx:' + fx), null, fx);
    assert.ok(!A.list({ pack: 'vfx' }).some((e) => e.effect === fx), fx);
  }
  assert.equal(A.list({ pack: 'vfx', kind: 'particle' }).length, 11, 'movement 11');
});

test('canon: frame layouts of known items', () => {
  const dir = A.get('vfx:P35_16dir');
  deq([dir.frame.w, dir.frame.h, dir.frame.count, dir.frame.columns, dir.frame.ms], [112, 112, 96, 6, 70]);
  assert.equal(dir.frame.count / dir.frame.columns, 16, '16 directions');
  assert.equal(dir.canon.frames_per_direction, 6);
  assert.equal(dir.flip, 'directional16');
  deq(A.frameRect('vfx:P35_16dir', 95), { x: 560, y: 1680, w: 112, h: 112, ms: 70 });
  assert.equal(A.frameRect('vfx:P35_16dir', 96), null);
  const p35 = A.get('vfx:P35');
  deq([p35.frame.w, p35.frame.h, p35.frame.count], [68, 32, 6]);
  const g = A.get('vfx:P43_ground');
  deq([g.frame.w, g.frame.h, g.frame.count, g.frame.ms], [52, 72, 6, 70]);
  deq(g.anchor, [26, 63]);
  assert.equal(g.defaultVariant, 'lit');
  assert.equal(g.canon.loop_duration_ms, 2000);
  assert.equal(g.canon.fade_out_ms, 250);
  for (const t of THEMES) {
    const s = A.get('common:c06/saw/' + t);
    deq([s.frame.w, s.frame.h, s.frame.count, s.frame.ms], [38, 38, 32, 25], t);
    deq(s.anchor, [19, 19]);
    const j = A.get('common:c05/spring-jump/' + t);
    deq([j.frame.w, j.frame.h, j.frame.count, j.frame.ms], [28, 28, 8, 50], t);
    assert.equal(A.get('common:c05/spring-idle/' + t).frame.count, 1);
  }
  deq(A.get('vfx:P17').anchor, [17, 21]);
  assert.equal(A.get('vfx:P41').opacity, 0.4);
  assert.equal(A.get('vfx:P56').opacity, 0.25);
  assert.equal(A.get('vfx:P25').rotation, -90);
  assert.equal(A.get('vfx:P08').opacity, null, 'not invented: P08 opacity is only in note text');
  const conv = A.get('factory:scene/conv1');
  deq([conv.frame.w, conv.frame.h, conv.frame.count, conv.scale.world], [32, 32, 32, 2]);
  const robot = A.get('factory:actor/robot__movement');
  deq(Object.keys(robot.variants).sort(), ['emissive', 'normal']);
  assert.equal(robot.frame.count, 4);
  assert.equal(A.get('factory:actor/hoja__walk').scale.world, 1, 'factory Hoja 1x, world 2x');
});

test('theme normalisation and quality rules', () => {
  const want = { forest: 'grassland', grassland: 'grassland', autumn: 'autumn', tropics: 'tropics', tropical: 'tropics', winter: 'winter', cave: 'cave', underwater: 'underwater' };
  for (const [a, k] of Object.entries(want)) assert.equal(A.normalizeTheme(a), k, a);
  assert.equal(A.normalizeTheme('industrial'), null);
  assert.equal(A.get('common:c07/house/tropical').theme, 'tropics');
  assert.equal(A.get('vfx:move/dust/tropical').theme, 'tropics');
  assert.equal(A.get('common:c03/platform/grassland').theme, 'grassland');
  assert.equal(A.get('common:c06/saw/forest').theme, 'grassland');
  for (const id of ['vfx:P17', 'vfx:P19', 'vfx:P43', 'vfx:P43_ground', 'vfx:P29', 'vfx:P30', 'common:c06/saw/forest', 'common:c02/lava/lava_surface_8f', 'common:c07/vending-full/cave']) assert.equal(A.get(id).quality, 'essential', id);
  for (const id of ['vfx:P50', 'vfx:P56', 'vfx:P53', 'vfx:P15', 'vfx:move/dust/forest', 'vfx:move/leaf/red', 'vfx:move/snow/large']) { assert.equal(A.get(id).quality, 'decor', id); assert.equal(A.get(id).required, false, id); }
});

test('licence table: per-file classes, nothing public_approved yet', () => {
  assert.ok(!licences.rules.some((r) => r.distribution === 'public_approved'));
  const lic = (id) => A.get(id).license;
  deq([lic('vfx:P17').class, lic('vfx:P17').distribution], ['cc0-derived', 'public_candidate']);
  deq([lic('vfx:W09').class, lic('vfx:W09').distribution], ['hoja-original', 'public_candidate']);
  deq([lic('vfx:P43_ground').class, lic('vfx:P43_ground').distribution], ['cc0-derived', 'public_candidate']);
  deq([lic('vfx:move/dust/forest').class, lic('vfx:move/dust/forest').distribution], ['unknown', 'restricted_local']);
  assert.equal(lic('common:c06/saw/forest').distribution, 'restricted_local');
  assert.equal(lic('common:c01/water/swim_surface_8f').class, 'hoja-original');
  assert.equal(lic('factory:scene/conv1').distribution, 'restricted_local');
  assert.ok(licences.rules.some((r) => r.class === 'third-party-restricted' && r.match.some((m) => m.endsWith('.zip'))));
  for (const id of A.ids()) assert.equal(A.isPublic(id), false, id);
  // Without a local restricted install no URL is produced (public builds load nothing).
  assert.equal(A.url('vfx:P17'), null);
  assert.equal(A.packAvailable('vfx'), false);
  // Approving a class later is a data change only: the same code then serves it from the public base.
  const src = fs.readFileSync(path.join(repo, 'tools/registry/hoja-assets-full.js'), 'utf8');
  const from = '"vfx-pvfx":{"class":"cc0-derived","source":"PVFX Foundry 1.0.0 (CC0 1.0) with HOJA palette/crop edits; pixelfx toolkit MIT notice","distribution":"public_candidate"}';
  assert.ok(src.includes(from));
  const B = loadAssetRegistry(src.replace(from, from.replace('public_candidate', 'public_approved')));
  deq(B.validate(), []);
  assert.equal(B.isPublic('vfx:P17'), true);
  assert.equal(B.url('vfx:P17'), 'assets/packs/vfx/P17_melee_hit_strict.png');
  assert.equal(B.isPublic('vfx:move/dust/forest'), false, 'movement stays restricted');
  assert.equal(B.url('vfx:move/dust/forest'), null);
  assert.equal(B.isPublic('common:c06/saw/forest'), false);
  // Inventory: 90 VFX + 224 common + 301 factory files are all guarded.
  // Track A (2026-12-05): + 39 recovery files (approved_current), all guarded (expectation change).
  deq(Object.fromEntries(Object.entries(inventory.packs).map(([p, v]) => [p, [v.total, v.guarded]])), { vfx: [90, 90], common: [224, 224], factory: [301, 301], recovery: [39, 39] });
  const h = restrictedHashes();
  for (const p of Object.values(inventory.packs)) for (const f of p.files) assert.ok(h.has(f.sha256), f.path);
});

test('retired asset paths: 11, each mapped to an existing replacement', () => {
  const r = retiredPaths();
  assert.equal(r.length, 11);
  for (const p of r) { const info = A.retiredInfo(p); assert.ok(info && info.replacementIds.every((id) => A.get(id)), p); }
  deq(A.retiredInfo('graphics/effects/penguin/ice_shard_16dir.png').replacementIds, ['vfx:P35_16dir']);
  deq(A.retiredInfo('graphics/characters/robot_j5/Fire_Burning (32 x 32).png').replacementIds, ['vfx:P43_ground']);
});

test('leak guard: planted restricted bytes, hook text and retired paths are detected', () => {
  const tramp = fs.readFileSync(path.join(repo, 'web/current/assets/gimmicks/trampoline-idle.png'));
  // Byte-identical to an already-public game file: exempt ONLY at its public path.
  deq(checkNoRestricted([['assets/gimmicks/trampoline-idle.png', tramp]]), []);
  assert.ok(checkNoRestricted([['assets/decoration/spring.png', tramp]]).length > 0);
  assert.ok(checkNoRestricted([['js/x.js', Buffer.from("const u='restricted/vfx/P17_melee_hit_strict.png'")]]).length > 0);
  assert.ok(checkNoRestricted([['js/x.js', Buffer.from("const u='restricted/common/x.png'")]]).length > 0);
  deq(checkNoRestricted([['js/x.js', Buffer.from("const u='restricted/vfx/x.png'")]], { allowRestricted: true }), []);
  for (const p of retiredPaths()) {
    assert.ok(checkNoRestricted([['js/x.js', Buffer.from(`load('${p}')`)]]).length > 0, p);
    assert.ok(checkNoRestricted([['js/x.js', Buffer.from(`load('${encodeURI(p)}')`)]], { allowRestricted: true }).length > 0, p);
  }
  // The FULL registry (tools only) may name each retired path once (its `retired` table), not more.
  const reg = fs.readFileSync(path.join(repo, 'tools/registry/hoja-assets-full.js'));
  deq(checkNoRestricted([['tools/registry/hoja-assets-full.js', reg]]), []);
  assert.ok(checkNoRestricted([['tools/registry/hoja-assets-full.js', Buffer.concat([reg, Buffer.from('\n// ' + retiredPaths()[0])])]]).length > 0);
  assert.ok(checkNoRestricted([['js/other.js', reg]]).length > 0, 'retired table copied elsewhere');
  assert.ok(checkNoRestricted([['js/registry/hoja-assets.js', reg]]).length > 0, 'full table shipped as the runtime registry');
  // R4: the shipped runtime registry names no retired path at all.
  const rt = fs.readFileSync(path.join(repo, 'web/current/js/registry/hoja-assets.js'));
  deq(checkNoRestricted([['js/registry/hoja-assets.js', rt]]), []);
  assert.ok(checkNoRestricted([['js/registry/hoja-assets.js', Buffer.concat([rt, Buffer.from('\n// ' + retiredPaths()[0])])]]).length > 0);

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-guard-d1-'));
  try {
    fs.writeFileSync(path.join(tmp, 'BUILD.json'), JSON.stringify({ restrictedLocal: false }));
    fs.mkdirSync(path.join(tmp, 'assets'));
    fs.writeFileSync(path.join(tmp, 'assets/ok.txt'), 'fine');
    const clean = spawnSync(process.execPath, ['tools/restricted/guard.mjs', 'dir', tmp], { cwd: repo, encoding: 'utf8' });
    assert.equal(clean.status, 0, clean.stderr);
    fs.writeFileSync(path.join(tmp, 'assets/planted.png'), tramp);
    let r = spawnSync(process.execPath, ['tools/restricted/guard.mjs', 'dir', tmp], { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /planted\.png: 제한 에셋/);
    fs.rmSync(path.join(tmp, 'assets/planted.png'));
    if (installed.vfx) {
      fs.copyFileSync(path.join(LOCAL_ROOT, 'vfx/P17_melee_hit_strict.png'), path.join(tmp, 'assets/fx.png'));
      r = spawnSync(process.execPath, ['tools/restricted/guard.mjs', 'dir', tmp], { cwd: repo, encoding: 'utf8' });
      assert.equal(r.status, 1);
      assert.match(r.stderr, /fx\.png: 제한 에셋 \(vfx:/);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('local install: every installed file matches the registry hash', { skip: allInstalled ? false : 'BLOCKED: run node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>' }, () => {
  let n = 0;
  for (const pack of Object.keys(PACKS)) {
    for (const [rel, w] of wantedFiles(pack, A)) {
      const b = fs.readFileSync(path.join(LOCAL_ROOT, pack, rel));
      assert.equal(sha256(b), w.sha256, pack + '/' + rel);
      assert.equal(b.length, w.bytes);
      n++;
    }
  }
  // Track A: + 39 recovery files when that pack is installed (expectation change, not weakened).
  assert.equal(n, 81 + 199 + 301 + 39);
  // .local-restricted is never tracked.
  const ign = spawnSync('git', ['check-ignore', '-q', '.local-restricted/vfx/P17_melee_hit_strict.png'], { cwd: repo });
  assert.equal(ign.status, 0);
});

const builtRelease = fs.existsSync(path.join(repo, 'dist-current/BUILD.json')) && fs.existsSync(path.join(repo, 'dist-current-test/BUILD.json'));
test('release and test builds: no restricted bytes, no hook, no restricted paths', { skip: builtRelease ? false : 'BLOCKED: build dist-current and dist-current-test first' }, () => {
  const h = restrictedHashes();
  for (const d of ['dist-current', 'dist-current-test']) {
    const info = JSON.parse(fs.readFileSync(path.join(repo, d, 'BUILD.json'), 'utf8'));
    assert.equal(info.restrictedLocal, false);
    assert.ok(info.files['js/registry/hoja-assets.js'], 'registry shipped as metadata');
    const entries = Object.keys(info.files).map((f) => [f, fs.readFileSync(path.join(repo, d, f))]);
    deq(checkNoRestricted(entries), [], d);
    for (const [f, b] of entries) {
      assert.ok(!f.startsWith('restricted/'), f);
      const s = sha256(b), hit = h.get(s);
      if (hit) assert.ok(inventory.alreadyPublic.some((a) => a.sha256 === s && a.public.includes('web/current/' + f)), `${d}/${f}: ${hit.label}`);
      if (/\.(html|js|json)$/.test(f)) assert.ok(!/window\.HOJA_RESTRICTED_LOCAL\s*=|industrial-local\.js|restricted\/(vfx|common|factory|recovery|industrial)\//.test(b.toString('utf8')), `${d}/${f}: hook text`);
    }
  }
});

const builtRestricted = fs.existsSync(path.join(repo, 'dist-current-restricted/BUILD.json'));
test('restricted local build: packs copied under restricted/<pack>/ and announced by the hook', { skip: builtRestricted ? false : 'BLOCKED: restricted local build not present' }, () => {
  const d = path.join(repo, 'dist-current-restricted');
  const info = JSON.parse(fs.readFileSync(path.join(d, 'BUILD.json'), 'utf8'));
  assert.equal(info.restrictedLocal, true);
  const hook = fs.readFileSync(path.join(d, 'restricted/industrial-local.js'), 'utf8');
  assert.ok(hook.includes("industrial:Object.freeze({installed:true,base:'restricted/industrial/'})"), 'industrial hook unchanged');
  const ctx = { window: {} };
  new Function('window', hook)(ctx.window);
  const env = ctx.window.HOJA_RESTRICTED_LOCAL;
  for (const pack of Object.keys(PACKS)) {
    assert.equal(info.restrictedPacks[pack].installed, installed[pack], pack);
    if (!installed[pack]) { assert.ok(env.missingPacks.includes(pack)); continue; }
    deq({ ...env.packs[pack] }, { installed: true, base: `restricted/${pack}/` });
    for (const [rel, w] of wantedFiles(pack, A)) assert.equal(info.files[`restricted/${pack}/${rel}`]?.sha256, w.sha256, rel);
  }
  for (const page of ['maker-compat.html', 'maker-compat-arcade.html']) assert.match(fs.readFileSync(path.join(d, page), 'utf8'), /<script src="restricted\/industrial-local\.js"><\/script>/);
});

test('restricted local build without the new packs still builds and reports them missing', { skip: industrialStatus().installed ? false : 'BLOCKED: industrial pack not installed locally' }, () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-restricted-missing-'));
  try {
    for (const d of ['web', 'tools', 'verification/phaseA', 'verification/phase4d', 'verification/phase4e/fragments', '.local-restricted/industrial']) fs.cpSync(path.join(repo, d), path.join(tmp, d), { recursive: true });
    const b = spawnSync(process.execPath, ['tools/build_current.mjs'], { cwd: tmp, encoding: 'utf8', env: { ...process.env, HOJA_TEST_PROBE: '1', HOJA_RESTRICTED_LOCAL: '1' } });
    assert.equal(b.status, 0, b.stderr);
    // D-2A-2 (R5) added the restricted 'audio' pack (64 canonical sounds): four packs, all
    // reported missing here. Same assertions, one more pack (expectation change, not weakened).
    // Track A (2026-12-05) added the restricted 'recovery' pack: five packs, all reported
    // missing here. Same assertions, one more pack (expectation change, not weakened).
    assert.match(b.stderr, /제한 에셋 팩 미설치.*vfx.*common.*factory.*recovery.*audio/);
    const info = JSON.parse(fs.readFileSync(path.join(tmp, 'dist-current-restricted/BUILD.json'), 'utf8'));
    deq(Object.keys(info.restrictedPacks), ['vfx', 'common', 'factory', 'recovery', 'audio']);
    deq(Object.values(info.restrictedPacks).map((s) => s.installed), [false, false, false, false, false]);
    assert.ok(!Object.keys(info.files).some((f) => /^restricted\/(vfx|common|factory|recovery|audio)\//.test(f)));
    const hook = fs.readFileSync(path.join(tmp, 'dist-current-restricted/restricted/industrial-local.js'), 'utf8');
    assert.match(hook, /packs:Object\.freeze\(\{\}\),missingPacks:Object\.freeze\(\["vfx","common","factory","recovery","audio"\]\)/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

// ----- Browser ---------------------------------------------------------------
let chromium = null;
try { ({ chromium } = await import('../phase2/harness/node_modules/playwright/index.mjs')); } catch {}
async function serve(dir) {
  const root = path.join(repo, dir);
  const server = createServer(async (req, res) => {
    try {
      const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (!f.startsWith(root + path.sep)) throw Error();
      res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png' })[path.extname(f)] || 'text/html');
      res.end(await readFile(f));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const close = async () => { await browser.close(); server.closeAllConnections(); await new Promise((r) => server.close(r)); };
  return { page, origin, errors, close };
}
const hashInPage = async (page, url) => page.evaluate(async (u) => {
  const r = await fetch(u);
  if (!r.ok) return { status: r.status };
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.arrayBuffer()));
  return { status: r.status, sha256: [...d].map((b) => b.toString(16).padStart(2, '0')).join('') };
}, url);

test('browser: restricted build serves restricted/vfx/P17_* and HOJA_ASSETS validates', { skip: !chromium ? 'BLOCKED: Playwright not installed' : !builtRestricted || !installed.vfx ? 'BLOCKED: restricted build with the vfx pack not present' : false }, async () => {
  const { page, origin, errors, close } = await serve('dist-current-restricted');
  try {
    await page.goto(origin + '/maker-compat.html');
    await page.waitForFunction(() => !!window.HOJA_REGISTRY);
    await page.addScriptTag({ url: 'js/registry/hoja-assets.js' });
    const r = await page.evaluate(() => ({ errors: window.HOJA_ASSETS.validate(), url: window.HOJA_ASSETS.url('vfx:P17', 'strict'), lit: window.HOJA_ASSETS.url('vfx:P17', 'lit'), profile: window.HOJA_ASSETS.profile, pageSha: window.HOJA_ASSETS.get('vfx:P17').variants.strict.sha256 ?? null, vfx: window.HOJA_ASSETS.packAvailable('vfx'), industrial: window.HOJA_REGISTRY.packInstalled('industrial') }));
    deq(r.errors, []);
    // R4: the page has the runtime profile (no hashes); bytes are checked against the full registry.
    assert.equal(r.profile, 'runtime'); assert.equal(r.pageSha, null);
    r.sha = A.get('vfx:P17').variants.strict.sha256;
    assert.match(r.sha, /^[0-9a-f]{64}$/);
    assert.equal(r.url, 'restricted/vfx/P17_melee_hit_strict.png');
    assert.equal(r.vfx, true);
    assert.equal(r.industrial, true, 'industrial hook unchanged');
    const got = await hashInPage(page, r.url);
    deq(got, { status: 200, sha256: r.sha });
    assert.equal((await hashInPage(page, r.lit)).status, 200);
    for (const id of ['common:c06/saw/forest', 'factory:scene/conv1']) {
      const u = await page.evaluate((i) => window.HOJA_ASSETS.url(i), id);
      if (u === null) continue; // pack not installed
      const want = A.variant(id).sha256;
      deq(await hashInPage(page, u), { status: 200, sha256: want }, id);
    }
    deq(errors, []);
  } finally { await close(); }
});

test('browser: release build loads HOJA_ASSETS as metadata only (no URLs, no restricted files)', { skip: !chromium ? 'BLOCKED: Playwright not installed' : builtRelease ? false : 'BLOCKED: dist-current not built' }, async () => {
  const { page, origin, errors, close } = await serve('dist-current');
  try {
    await page.goto(origin + '/BUILD.json');
    await page.addScriptTag({ url: origin + '/js/registry/hoja-assets.js' });
    const r = await page.evaluate(() => ({ errors: window.HOJA_ASSETS.validate(), url: window.HOJA_ASSETS.url('vfx:P17'), pub: window.HOJA_ASSETS.list({ public: true }).length, hook: 'HOJA_RESTRICTED_LOCAL' in window }));
    deq(r, { errors: [], url: null, pub: 0, hook: false });
    assert.equal((await hashInPage(page, origin + '/restricted/vfx/P17_melee_hit_strict.png')).status, 404);
    deq(errors, []);
  } finally { await close(); }
});
