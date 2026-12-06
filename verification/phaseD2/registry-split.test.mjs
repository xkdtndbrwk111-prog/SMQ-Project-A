// R4: runtime registry (shipped) and full registry (tools only) come from one generator run.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAssetRegistry, ASSETS_JS, FULL_JS } from '../../tools/registry/asset-packs.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const rtSrc = fs.readFileSync(ASSETS_JS, 'utf8'), fullSrc = fs.readFileSync(FULL_JS, 'utf8');
const RT = loadAssetRegistry(rtSrc), FULL = loadAssetRegistry(fullSrc);
const J = (v) => JSON.stringify(v);
const RUNTIME_FIELDS = ['id', 'pack', 'theme', 'themeSource', 'kind', 'defaultVariant', 'frame', 'anchor', 'anchorUnit', 'loop', 'opacity', 'rotation', 'scale', 'flip', 'layer', 'emissive', 'quality', 'required', 'effect', 'grid'];

test('profiles, same API code outside the generated DATA block', () => {
  assert.equal(RT.profile, 'runtime'); assert.equal(FULL.profile, 'full');
  const strip = (s) => s.replace(/(\/\/ @generated-begin[^\n]*\n)[\s\S]*?(\n {2}\/\/ @generated-end)/, '$1$2');
  assert.equal(strip(rtSrc), strip(fullSrc));
  assert.equal(J(RT.validate()), '[]'); assert.equal(J(FULL.validate()), '[]');
});

test('every id, runtime field, variant path/size, frame rect and URL decision is identical', () => {
  assert.equal(J(RT.ids()), J(FULL.ids()));
  assert.ok(RT.ids().length > 400);
  for (const id of FULL.ids()) {
    const a = FULL.get(id), b = RT.get(id);
    for (const k of RUNTIME_FIELDS) assert.equal(J(b[k]), J(a[k]), `${id}.${k}`);
    assert.equal(b.license.distribution, a.license.distribution, id);
    assert.equal(RT.isPublic(id), FULL.isPublic(id)); assert.equal(RT.url(id), FULL.url(id));
    for (const [n, v] of Object.entries(a.variants)) {
      assert.equal(b.variants[n].src, v.src); assert.equal(J(b.variants[n].size), J(v.size));
      if (a.frame) for (let i = 0; i <= a.frame.count; i++) assert.equal(J(RT.frameRect(id, i, n)), J(FULL.frameRect(id, i, n)), `${id}/${n}#${i}`);
    }
  }
  // URL decisions also match with a local restricted install announced.
  const env = { HOJA_RESTRICTED_LOCAL: { packs: { vfx: { installed: true, base: 'restricted/vfx/' }, common: { installed: true, base: 'restricted/common/' }, factory: { installed: true, base: 'restricted/factory/' }, recovery: { installed: true, base: 'restricted/recovery/' } } } };
  const RTL = loadAssetRegistry(rtSrc, env), FL = loadAssetRegistry(fullSrc, env);
  for (const id of FL.ids()) assert.equal(RTL.url(id), FL.url(id), id);
});

test('runtime profile carries no hashes, byte sizes, licence source/class, retired paths or canon notes', () => {
  assert.doesNotMatch(rtSrc, /[0-9a-f]{64}/);
  const data = rtSrc.slice(rtSrc.indexOf('    dirs:'), rtSrc.indexOf('// @generated-end'));
  assert.ok(data.length > 50000);
  assert.doesNotMatch(data, /"canon"|"retired"|licenseOrder|"source"|"class"|"rule"/);
  for (const p of Object.keys(FULL.retired)) assert.ok(!rtSrc.includes(p), p);
  const e = RT.get('vfx:P17');
  assert.equal(e.variants.strict.sha256, undefined); assert.equal(e.variants.strict.bytes, undefined);
  assert.deepEqual(Object.keys(e.license), ['distribution']);
  assert.equal(RT.retired, null); assert.equal(RT.licenses, null); assert.equal(RT.retiredInfo(Object.keys(FULL.retired)[0]), null);
  assert.ok(FULL.retiredInfo(Object.keys(FULL.retired)[0]));
});

test('runtime file is smaller than the full file', () => {
  assert.ok(Buffer.byteLength(rtSrc) < Buffer.byteLength(fullSrc) * 0.6, `${Buffer.byteLength(rtSrc)} vs ${Buffer.byteLength(fullSrc)}`);
  assert.ok(!fs.existsSync(path.join(repo, 'dist-current/tools')) );
});

test('release/test builds ship the runtime profile only', { skip: !fs.existsSync(path.join(repo, 'dist-current/js/registry/hoja-assets.js')) ? 'NOT RUN: build dist-current first' : false }, () => {
  for (const d of ['dist-current', 'dist-current-test']) {
    const f = path.join(repo, d, 'js/registry/hoja-assets.js');
    if (!fs.existsSync(f)) continue;
    assert.equal(fs.readFileSync(f, 'utf8'), rtSrc, d);
    const all = fs.readdirSync(path.join(repo, d), { recursive: true });
    assert.ok(!all.some((p) => String(p).includes('hoja-assets-full')), d);
  }
});
