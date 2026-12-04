// D-2A-2: canonical audio intake (asset repo registry/audio_manifest_20261204.json).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolveAssetsDir } from '../../tools/registry/asset-packs.mjs';
import { MANIFEST, loadSoundRegistry } from '../../tools/registry/build_sound_canon.mjs';
import { checkNoRestricted } from '../../tools/restricted/guard.mjs';
import { status as audioStatus, AUDIO_DIR } from '../../tools/restricted/audio-local.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const assets = resolveAssetsDir();
const haveAssets = fs.existsSync(path.join(assets, MANIFEST));
const full = JSON.parse(fs.readFileSync(path.join(repo, 'tools/registry/sound-canon-full.json'), 'utf8'));
const runtimeSrc = fs.readFileSync(path.join(repo, 'web/current/js/audio/sound-canon.js'), 'utf8');
const REG = loadSoundRegistry();
const canonRt = (env = {}) => { const c = { window: { ...env } }; vm.createContext(c); vm.runInContext(runtimeSrc, c); return c.window.HOJA_SOUND_CANON; };

test('generator --check: committed canon files match the asset manifest', { skip: haveAssets ? false : 'BLOCKED: HOJA-GAME-ASSETS not available' }, () => {
  const r = spawnSync(process.execPath, ['tools/registry/build_sound_canon.mjs', '--check', assets], { cwd: repo, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
});

test('intake: 64 current = 57 READY + 7 REVIEW (legacy overlap), 2 history, nothing unassigned; 12-04 finals mapped', () => {
  assert.deepEqual(full.counts, { READY: 57, REVIEW: 7, REGISTER: 0, HISTORY: 2 });
  const by = Object.fromEntries(full.assets.map((a) => [a.id, a]));
  assert.deepEqual([...by.SP088S25.registrySounds], ['env.lava.loop']);
  assert.deepEqual([...by.KS048S50.registrySounds], ['enemy.slime']);
  assert.deepEqual([...by.EL003.registrySounds], ['element.electric.impact']);
  for (const id of ['SP031', 'SP039']) assert.equal(by[id].intake, 'HISTORY');
  for (const id of full.explicitRejected.concat(full.notAdoptedLava)) assert.ok(!by[id] || by[id].intake === 'HISTORY', 'rejected not runtime: ' + id);
  for (const a of full.assets) assert.equal(a.distribution, 'restricted_local');
  // Legacy bindings untouched for every REVIEW overlap.
  for (const [id, r] of Object.entries(REG.canonReview)) {
    const ev = REG.events[r.event]; assert.ok(ev, r.event);
    assert.match(String(REG.sounds[ev.sound].src), /^legacy:/, `${id}: ${r.event} still legacy`);
  }
});

test('registry: every canonical src exists in the runtime list; approved status/licence; validate clean', () => {
  assert.equal(JSON.stringify(REG.validate()), '[]');
  const C = canonRt();
  for (const s of Object.values(REG.sounds)) for (const src of [s.src, ...(s.variants || [])]) {
    const id = REG.canonId(src); if (!id) continue;
    assert.ok(C.files[id], src); assert.equal(s.status, 'approved'); assert.equal(s.license, REG.canonLicense);
  }
  assert.equal(REG.sounds['env.lava.loop'].loop, true); assert.equal(REG.sounds['env.lava.loop'].bus, 'ambient');
  assert.deepEqual([...REG.sounds['element.magic.impact'].variants], ['canon:RP064', 'canon:RP063']);
});

test('runtime list: no hashes; URL only with the local audio pack', () => {
  assert.doesNotMatch(runtimeSrc, /[0-9a-f]{64}/);
  assert.equal(canonRt().url('SP023'), null);
  assert.equal(canonRt({ HOJA_RESTRICTED_LOCAL: { packs: { audio: { installed: true, base: 'restricted/audio/' } } } }).url('EL003'), 'restricted/audio/EL003.wav');
});

test('guard: canonical audio bytes are restricted outside restricted/audio/', { skip: audioStatus().installed ? false : 'BLOCKED: node tools/restricted/audio-local.mjs install <HOJA-GAME-ASSETS>' }, () => {
  const b = fs.readFileSync(path.join(AUDIO_DIR, 'SP088S25.ogg'));
  assert.ok(checkNoRestricted([['assets/audio/x.ogg', b]]).length > 0);
  assert.deepEqual(checkNoRestricted([['restricted/audio/SP088S25.ogg', b]], { allowRestricted: true }), []);
  assert.ok(checkNoRestricted([['js/x.js', Buffer.from("fetch('restricted/audio/SP023.ogg')")]]).length > 0);
});

test('builds: release/test ship no canonical audio; restricted build ships all 64 and announces the pack', { skip: !fs.existsSync(path.join(repo, 'dist-current/BUILD.json')) ? 'NOT RUN: build first' : false }, () => {
  for (const d of ['dist-current', 'dist-current-test']) {
    const all = fs.readdirSync(path.join(repo, d), { recursive: true }).map(String);
    assert.ok(!all.some((p) => p.startsWith('restricted')), d);
  }
  const r = path.join(repo, 'dist-current-restricted');
  if (!fs.existsSync(path.join(r, 'BUILD.json')) || !audioStatus().installed) return;
  const info = JSON.parse(fs.readFileSync(path.join(r, 'BUILD.json'), 'utf8'));
  assert.deepEqual(info.restrictedPacks.audio, { installed: true, files: 64 });
  assert.equal(fs.readdirSync(path.join(r, 'restricted/audio')).length, 64);
  assert.match(fs.readFileSync(path.join(r, 'restricted/industrial-local.js'), 'utf8'), /audio:Object\.freeze\(\{installed:true,base:'restricted\/audio\/'\}\)/);
});
