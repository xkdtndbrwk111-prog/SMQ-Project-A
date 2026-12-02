#!/usr/bin/env node
// Phase C: deterministic, hash-locked copy of approved monster graphics from HOJA-GAME-ASSETS.
//   game    -> web/current/assets/monsters/...      (shipped: death/hurt sheets of monsters already in the game)
//   preview -> tools/monster_lab/assets/...         (TEST BUILD ONLY: representative monsters for monster-lab)
//   node tools/assets/sync_monsters.mjs lock <HOJA-GAME-ASSETS>
//   node tools/assets/sync_monsters.mjs sync <HOJA-GAME-ASSETS>
//   node tools/assets/sync_monsters.mjs check
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const LOCK = path.join(root, 'tools/assets/monster-assets.lock.json');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const C = 'graphics/characters/';
const GAME = 'web/current/assets/monsters/', PREVIEW = 'tools/monster_lab/assets/';
// [source, destination, approval basis]
const SELECTION = [
  [C + 'jumpy/squished.png', GAME + 'jumpy/squished.png', 'death_assets_r3 Squished (12/1 승인)'],
  [C + 'roach/squished.png', GAME + 'roach/squished.png', 'death_assets_r3 Squished (12/1 승인)'],
  [C + 'robot/monitor_death.png', GAME + 'robot/monitor_death.png', 'death_assets_r3 모니터 낙하·소등 6프레임'],
  [C + 'circuit/monitor_death.png', GAME + 'circuit/monitor_death.png', 'death_assets_r3 모니터 낙하·소등 6프레임'],
  [C + 'circuit/9 - Mr._Circuit_Hurt (32 x 32).png', GAME + 'circuit/hurt.png', '원본 Hurt'],
  [C + 'martian/2 - Martian_Red_Hurt (32 x 32).png', GAME + 'martian/hurt.png', '원본 Hurt'],
  [C + 'rolling_nero/Rolling (16 x 16).png', PREVIEW + 'rolling_nero/rolling.png', '원본'],
  [C + 'rolling_nero/death_burst.png', PREVIEW + 'rolling_nero/death_burst.png', 'rolling_nero_r1 8방향 폭발'],
  [C + 'grizzly/Walking_(48 x 32).png', PREVIEW + 'grizzly/walking.png', '원본'],
  [C + 'grizzly/hurt.png', PREVIEW + 'grizzly/hurt.png', 'grizzly_r2 Hurt'],
  [C + 'grizzly/death.png', PREVIEW + 'grizzly/death.png', 'grizzly_r2 사망'],
  [C + 'diver/Swimming (16 x 16).png', PREVIEW + 'diver/swimming.png', '원본'],
  [C + 'diver/Hurt (16 x 16).png', PREVIEW + 'diver/hurt.png', '원본'],
  [C + 'daikon/Hopping (16 x 32).png', PREVIEW + 'daikon/hopping.png', '원본'],
  [C + 'daikon/Hurt (16 x 32).png', PREVIEW + 'daikon/hurt.png', '원본'],
  [C + 'wispy_fire/Idle_Flicker_(32 x 32).png', PREVIEW + 'wispy_fire/idle.png', '원본'],
  [C + 'wispy_fire/Weak_Flicker_(32 x 32).png', PREVIEW + 'wispy_fire/weak.png', '원본'],
  [C + 'wispy_fire/Death_(32 x 32).png', PREVIEW + 'wispy_fire/death.png', '원본 Death'],
  [C + 'spikey_bub/Running (16 x 16).png', PREVIEW + 'spikey_bub/running.png', '원본'],
  [C + 'spikey_bub/Hurt (16 x 16).png', PREVIEW + 'spikey_bub/hurt.png', '원본'],
  [C + 'blocky_bub/Running (16 x 16).png', PREVIEW + 'blocky_bub/running.png', '원본'],
  [C + 'blocky_bub/Bumped (16 x 16).png', PREVIEW + 'blocky_bub/bumped.png', '원본(방어)'],
  [C + 'blocky_bub/blocky_hurt.png', PREVIEW + 'blocky_bub/hurt.png', 'hurt_and_pilot_r1 (후속 승인)'],
  [C + 'big_red/Running_(32 x 32).png', PREVIEW + 'big_red/running.png', '원본'],
  [C + 'big_red/Idle_(32 x 32).png', PREVIEW + 'big_red/idle.png', '원본'],
  [C + 'big_red/Jumping_&_Falling_(32 x 32).png', PREVIEW + 'big_red/jumping.png', '원본'],
  [C + 'big_red/Hurt_(32 x 32).png', PREVIEW + 'big_red/hurt.png', '원본']
];

const [cmd, dir] = process.argv.slice(2);
if (cmd === 'lock') {
  const assets = path.resolve(dir);
  const head = execFileSync('git', ['-C', assets, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  const manifest = JSON.parse(fs.readFileSync(path.join(assets, 'registry/graphics_manifest.json'), 'utf8'));
  const known = new Map(manifest.files.map((f) => [f.path, f.sha256]));
  const files = SELECTION.map(([src, dest, basis]) => {
    if (src.startsWith('restricted/')) throw Error('not eligible: ' + src);
    const s = sha(fs.readFileSync(path.join(assets, src)));
    if (known.has(src) && known.get(src) !== s) throw Error('manifest mismatch: ' + src);
    return { src, dest, basis, scope: dest.startsWith(GAME) ? 'game' : 'test_only', sha256: s, inManifest: known.has(src) };
  });
  fs.writeFileSync(LOCK, JSON.stringify({ schema: 'hoja-monster-assets-lock-v1', assetRepoHead: head, source: 'HOJA-GAME-ASSETS', note: 'Approved project-owned monster graphics. test_only files never reach the release build.', files }, null, 1) + '\n');
  console.log(`lock: ${files.length} files @ ${head}`);
} else if (cmd === 'sync' || cmd === 'check') {
  const lock = JSON.parse(fs.readFileSync(LOCK, 'utf8'));
  const problems = [];
  for (const f of lock.files) {
    const dest = path.join(root, f.dest);
    if (cmd === 'sync') {
      const b = fs.readFileSync(path.join(path.resolve(dir), f.src));
      if (sha(b) !== f.sha256) { problems.push('source changed: ' + f.src); continue; }
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, b);
    }
    if (!fs.existsSync(dest)) problems.push('missing: ' + f.dest);
    else if (sha(fs.readFileSync(dest)) !== f.sha256) problems.push('modified: ' + f.dest);
  }
  if (problems.length) { console.error('FAIL\n' + problems.join('\n')); process.exit(1); }
  console.log(`${cmd}: ${lock.files.length}/${lock.files.length} OK @ ${lock.assetRepoHead}`);
} else { console.error('usage: lock|sync|check'); process.exit(2); }
