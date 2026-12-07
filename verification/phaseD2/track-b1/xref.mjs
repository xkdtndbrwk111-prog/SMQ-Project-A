#!/usr/bin/env node
// Track B1 (read-only): cross-reference of random-map symbols in the game sources.
// Reads files only; writes nothing. Usage: node verification/phaseD2/track-b1/xref.mjs [--json]
// For each symbol: definition line(s) and every referencing line in arcade.html and
// web/current/js/**. Also lists every Math.random() line with its enclosing function.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const WEB = join(ROOT, 'web', 'current');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}
const files = [join(WEB, 'arcade.html'), ...walk(join(WEB, 'js'))];
const text = new Map(files.map(f => [f, readFileSync(f, 'utf8').split('\n')]));

const SYMBOLS = [
  // arcade.html generation / built-in cave
  'STAGES', 'RUN_STAGES', 'CAVE_STAGE', 'CAVE_PORTALS', 'CAVE_LAMPS', 'CAVE_SECRET_WALLS',
  'CAVE_SIDE', 'CAVE_NAV_AUDIT', 'CAVE_FIXED_PORTALS', 'CAVE_FIXED_LAMPS', 'CAVE_FIXED_SECRETS',
  'CAVE_EXPERIMENT_ENABLED', 'CAVE_EXPERIMENT_RESULT', 'CAVE_EXPERIMENT_SPAWN_OFFSETS',
  'buildExpeditionCaveSolids', 'clearSpringTakeoff', 'caveSplitLedgesOutsideRects', 'caveRectOverlap',
  'caveBlockedItem', 'caveHasWalkableSupport', 'caveNormalizeCollectibles', 'caveConnectivityAudit',
  'hojaRestoreFixedCave', 'hojaFastCaveTopology', 'hojaMakeRandomCave', 'hojaChooseCaveStage',
  'generateRunStages', 'capSurfaceQuestions', 'mulberry32', 'USE_FIXED_MAPS', 'PENDING_SEED',
  'stageQuestionCount', 'TOTAL_QUESTIONS',
  // Maker / shared
  'hojaMakerToStage', 'hojaMakerImport', 'hojaMakerReturnBase', 'applyStage', 'startStage',
  'createCaveTerrain', 'createCaveCheckpoint', 'createStageDecorAndCheckpoint', 'updateCaveLanternLight',
  'caveLanterns', 'caveFalseWalls', 'makerCave',
  // module globals
  'HojaCave43', 'HojaCave44', 'HOJA_CREATE_SURFACE_TEMPLATES', 'HOJA_CREATE_SURFACE_GENERATOR',
  'HOJA_CAVE_CHECKPOINTS', 'HOJA_STAGE_DECOR', 'HOJA_GROUND_AUTOTILE', 'HOJA_THEME_DECOR', 'HOJA_CREATE_THEMES',
];

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const DEF = s => new RegExp(`(?:^|[\\s;{}])(?:function\\s+|const\\s+|let\\s+|var\\s+)${esc(s)}\\b|^\\s{2}${esc(s)}\\s*\\([^)]*\\)\\s*\\{|(?:window|root|globalThis)\\.${esc(s)}\\s*=`);

function refs(sym) {
  const re = new RegExp(`\\b${esc(sym)}\\b`);
  const def = DEF(sym), out = { defs: [], uses: [] };
  for (const [f, lines] of text) {
    const rel = relative(ROOT, f);
    lines.forEach((l, i) => {
      if (!re.test(l)) return;
      (def.test(l) ? out.defs : out.uses).push(`${rel}:${i + 1}`);
    });
  }
  return out;
}

// Enclosing function: nearest preceding line that opens a function or class method.
const FN = /^\s*(?:async\s+)?function\s+([A-Za-z0-9_$]+)|^\s{2}([A-Za-z_$][A-Za-z0-9_$]*)\s*\([^)]*\)\s*\{|^\s*(?:const|let)\s+([A-Za-z0-9_$]+)\s*=\s*(?:\([^)]*\)|[A-Za-z0-9_$]+)\s*=>/;
function enclosing(lines, idx) {
  for (let i = idx; i >= 0; i--) {
    const m = lines[i].match(FN);
    if (m) return `${m[1] || m[2] || m[3]} (line ${i + 1})`;
  }
  return '(top level)';
}
const randoms = [];
for (const [f, lines] of text) lines.forEach((l, i) => {
  if (/Math\.random\s*\(/.test(l)) randoms.push({ at: `${relative(ROOT, f)}:${i + 1}`, in: enclosing(lines, i), code: l.trim().slice(0, 110) });
});

const report = { symbols: Object.fromEntries(SYMBOLS.map(s => [s, refs(s)])), mathRandom: randoms };
if (process.argv.includes('--json')) { console.log(JSON.stringify(report, null, 1)); process.exit(0); }
for (const [s, r] of Object.entries(report.symbols)) {
  console.log(`\n## ${s}  (defs ${r.defs.length}, uses ${r.uses.length})`);
  if (r.defs.length) console.log('  def : ' + r.defs.join(', '));
  if (r.uses.length) console.log('  uses: ' + r.uses.join(', '));
}
console.log(`\n## Math.random (${randoms.length})`);
for (const r of randoms) console.log(`  ${r.at}  in ${r.in}  | ${r.code}`);
