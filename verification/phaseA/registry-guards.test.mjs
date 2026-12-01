// Phase A-3/A-5: registry validation and restricted-asset guards (no browser).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkRegistry } from '../../tools/registry/check_registry.mjs';
import { checkNoRestricted } from '../../tools/restricted/guard.mjs';
import { status, LOCAL_DIR } from '../../tools/restricted/industrial.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const regSrc = fs.readFileSync(path.join(repo, 'web/current/js/registry/hoja-registry.js'), 'utf8');
const mutate = (from, to) => { assert.ok(regSrc.includes(from), 'fixture anchor: ' + from); return regSrc.replace(from, to); };

test('registry is consistent with model.js, enemy modules, game and Maker', () => {
  const r = checkRegistry();
  assert.deepEqual(r.errors, []);
  assert.equal(r.links.length, 21);
});

test('invalid registry definitions are rejected', () => {
  const cases = {
    'preset out of model range': mutate("distance: 128, speed: 45", "distance: 99999, speed: 45"),
    'unknown gimmick kind': mutate("config: { kind: 'fan'", "config: { kind: 'conveyor'"),
    'implemented enemy without runtime': mutate("const enemies = {", "const enemies = {\n    GRIZZLY: { label: 'G', status: 'implemented', makerThumb: 'enJumpyIdle', makerProps: [], textures: {} },"),
    'restricted theme marked release': mutate("distribution: 'restricted_local_only'", "distribution: 'release'"),
    'pending content marked implemented': mutate("label: 'Grizzly', status: 'graphics_only'", "label: 'Grizzly', status: 'implemented'"),
    'pack released without approval': mutate("distribution: 'blocked',", "distribution: 'release',"),
    'bad asset id': mutate("'props/toolbox',", "'props/Tool Box',"),
    'runtime enemy missing from registry': mutate("    CIRCUIT:", "    XCIRCUIT:")
  };
  for (const [name, src] of Object.entries(cases)) assert.ok(checkRegistry({ registrySource: src }).errors.length > 0, name);
});

test('duplicated hardcoded definitions in consumers are detected', () => {
  const maker = fs.readFileSync(path.join(repo, 'tools/maker_compat/maker.html'), 'utf8');
  const r = checkRegistry({ makerSource: maker.replace('const enemyTypes=REG.implementedEnemyIds();', "const enemyTypes=['JUMPY','OWL'];") });
  assert.ok(r.errors.some((e) => /hardcoded enemy/.test(e)));
});

test('leak guard blocks restricted bytes, ZIPs and the local hook', { skip: status().installed ? false : 'BLOCKED: industrial pack not installed locally' }, () => {
  const png = fs.readFileSync(path.join(LOCAL_DIR, 'factory/PNG/native/props/toolbox.png'));
  assert.ok(checkNoRestricted([['assets/x.png', png]]).length > 0);
  assert.ok(checkNoRestricted([['restricted/industrial/factory/PNG/native/props/toolbox.png', png]], { allowRestricted: true }).length === 0);
  assert.ok(checkNoRestricted([['assets/elsewhere.png', png]], { allowRestricted: true }).length > 0);
  assert.ok(checkNoRestricted([['js/a.js', Buffer.from("window.HOJA_RESTRICTED_LOCAL={}")]]).length > 0);
  assert.ok(checkNoRestricted([['pack.zip', Buffer.from('PK')]]).length > 0);
  assert.deepEqual(checkNoRestricted([['js/ok.js', Buffer.from('console.log(1)')]]), []);
});

test('production build refuses restricted mode and build fails if restricted bytes enter the source', { skip: status().installed ? false : 'BLOCKED: industrial pack not installed locally' }, () => {
  const r = spawnSync(process.execPath, ['tools/build_current.mjs'], { cwd: repo, env: { ...process.env, HOJA_RESTRICTED_LOCAL: '1', HOJA_TEST_PROBE: '' }, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /시험 빌드/);
  // Copy the build inputs into a temp tree, plant one restricted PNG in the source, expect a refusal.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'hoja-guard-'));
  try {
    for (const d of ['web', 'tools', 'verification/phaseA', 'verification/phase4d', 'verification/phase4e/fragments']) fs.cpSync(path.join(repo, d), path.join(tmp, d), { recursive: true });
    fs.copyFileSync(path.join(LOCAL_DIR, 'factory/PNG/native/props/toolbox.png'), path.join(tmp, 'web/current/assets/decoration/toolbox.png'));
    const b = spawnSync(process.execPath, ['tools/build_current.mjs'], { cwd: tmp, encoding: 'utf8' });
    assert.notEqual(b.status, 0);
    assert.match(b.stderr, /제한 에셋 혼입 차단/);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
});

test('repository guard: public repo holds no restricted bytes and ignores local-only folders', () => {
  const out = execFileSync(process.execPath, ['tools/restricted/guard.mjs', 'repo'], { cwd: repo, encoding: 'utf8' });
  assert.match(out, /PASS/);
});

test('release output has no test probe, no restricted hook, no restricted files', () => {
  const dir = path.join(repo, 'dist-current');
  const info = JSON.parse(fs.readFileSync(path.join(dir, 'BUILD.json'), 'utf8'));
  assert.equal(info.testProbe, false);
  assert.equal(info.restrictedLocal, false);
  for (const f of Object.keys(info.files)) {
    assert.ok(!/^(maker-compat|teacher-review|restricted\/)/.test(f), f);
    if (/\.(html|js)$/.test(f)) {
      const t = fs.readFileSync(path.join(dir, f), 'utf8');
      assert.ok(!/HOJA_TEST_PROBE\s*=/.test(t), 'probe in ' + f);
      assert.ok(!/industrial-local\.js|window\.HOJA_RESTRICTED_LOCAL\s*=/.test(t), 'hook in ' + f);
      assert.ok(!/ghp_|gho_|github_pat_|Authorization:/.test(t), 'credential-like string in ' + f);
    }
  }
  const out = execFileSync(process.execPath, ['tools/restricted/guard.mjs', 'dir', dir], { cwd: repo, encoding: 'utf8' });
  assert.match(out, /PASS/);
});
