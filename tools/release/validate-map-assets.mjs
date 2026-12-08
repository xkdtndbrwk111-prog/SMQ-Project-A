#!/usr/bin/env node
// Release validation of map graphics (supervisor decision 2026-12-08).
//
// Every canonical graphic a release-target map uses must be served by the
// RELEASE build: registered in the asset registry as public_approved and
// present in dist-current. Any miss — essential or decoration — fails.
// There is no fallback to older graphics, so nothing else can stand in.
//
//   node tools/release/validate-map-assets.mjs <project.json> [...]
//   node tools/release/validate-map-assets.mjs --json <project.json> [...]
//
// Exit 0: every map passes. Exit 1: a canonical asset is missing (or no
// project was given). Exit 2: a file could not be read or parsed.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const web = path.join(root, 'web/current');

/** The same registry modules the game loads, in a VM (no browser). */
export function loadMapAssets() {
  const ctx = { window: {}, console };
  vm.createContext(ctx);
  for (const f of ['js/gimmicks/model.js', 'js/enemies/system.js', ...fs.readdirSync(path.join(web, 'js/enemies')).filter((f) => f !== 'system.js').sort().map((f) => 'js/enemies/' + f),
    'js/registry/hoja-assets.js', 'js/registry/hoja-registry.js', 'js/registry/hoja-compat.js', 'js/world/theme-decor.js', 'js/registry/hoja-map-assets.js'])
    vm.runInContext(fs.readFileSync(path.join(web, f), 'utf8'), ctx, { filename: f });
  return ctx.window;
}

/**
 * Release answer for one id: public_approved in the asset registry and the
 * file present in the release build (distDir); registry textures (skin files
 * that are not asset-registry entries) only need to be present.
 */
export function releaseServed(w, distDir) {
  const A = w.HOJA_ASSETS, REG = w.HOJA_REGISTRY;
  return (id) => {
    if (A.get(id)) {
      if (!A.isPublic(id)) return false;
      const u = A.url(id);
      return !distDir || (typeof u === 'string' && fs.existsSync(path.join(distDir, u.replace(/^\.?\//, ''))));
    }
    const t = REG.textureFor ? REG.textureFor(id) : null;
    if (!t) return false;
    const u = REG.textureUrl(id);
    return !distDir || (typeof u === 'string' && fs.existsSync(path.join(distDir, u.replace(/^\.?\//, ''))));
  };
}

export function validateProjects(projects, { distDir = path.join(root, 'dist-current') } = {}) {
  const w = loadMapAssets(), M = w.HOJA_MAP_ASSETS, isServed = releaseServed(w, fs.existsSync(distDir) ? distDir : null);
  return projects.map(({ file, project }) => {
    const r = M.check(project, { mode: 'release', isServed });
    return { file, ok: r.ok, blocked: r.blocked, message: M.message(r) };
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.includes('--json'), files = args.filter((a) => a !== '--json');
  if (!files.length) { console.error('출시 검증: 출시 대상 맵(프로젝트 JSON)을 지정하십시오.'); process.exit(1); }
  const projects = [];
  for (const f of files) {
    try { projects.push({ file: f, project: JSON.parse(fs.readFileSync(f, 'utf8')) }); } catch (e) { console.error(`읽기 실패: ${f}: ${e.message}`); process.exit(2); }
  }
  const results = validateProjects(projects);
  if (json) console.log(JSON.stringify(results, null, 2));
  else for (const r of results) console.log(r.ok ? `PASS ${r.file}` : `FAIL ${r.file}\n  ${r.message}`);
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
