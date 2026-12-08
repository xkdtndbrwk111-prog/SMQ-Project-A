'use strict';
// HOJA 2.0 map asset check (supervisor decision 2026-12-08: no automatic
// fallback to older graphics, in any build, the release build included).
//
// Loaded by the game and the Maker (plain script; also runs under node:vm).
// Lists the canonical graphics a Maker map REALLY uses (the same lookups the
// game performs) and checks that this build serves them:
//   - essential (terrain, hazard, platform, gimmick, goal): a missing one
//     blocks the map's Play Test / start, with the asset ID and the reason;
//   - decoration: in a development Play Test a missing one is skipped with a
//     warning; the object stays in the map data;
//   - release validation: ANY missing canonical asset fails.
// It never names an older graphic and never changes physics, collision,
// hazard areas or display scale.
//
// Depends on window.HOJA_REGISTRY, HOJA_ASSETS, HOJA_THEME_DECOR, HOJA_COMPAT
// (read when called, so the load order of the scripts does not matter).
window.HOJA_MAP_ASSETS = (() => {
  // T01 v0.2 seasonal terrain (recovered canon) per registry theme id.
  const T01 = Object.freeze({ grassland: 'recovery:t01/terrain/forest', autumn: 'recovery:t01/terrain/autumn', tropics: 'recovery:t01/terrain/tropical', winter: 'recovery:t01/terrain/winter', cave: 'recovery:t01/terrain/cave' });
  const ROLE_LABEL = Object.freeze({ terrain: '지형', background: '배경', hazard: '함정', platform: '발판', gimmick: '기믹', goal: '도착 지점', decor: '장식' });
  const W = () => (typeof window !== 'undefined' ? window : globalThis);

  // A known theme whose restricted pack is not installed still names its
  // canonical files, so a missing pack is reported asset by asset.
  function themeOf(map) {
    const REG = W().HOJA_REGISTRY, raw = map && map.theme, id = raw === undefined || raw === null || raw === '' ? 'grassland' : raw;
    try {
      const s = REG.themeState ? REG.themeState(id) : null;
      if (s && s.known && s.theme) return { id, engine: s.theme.engine, skin: s.theme.skin || null };
      return REG.resolveMapTheme(raw);
    } catch (e) { return null; }
  }
  /** Canonical entry id for a themed family, or null when the theme has none. */
  function themed(kind, prefix, themeId) {
    const d = W().HOJA_THEME_DECOR, e = d && typeof d.themeEntry === 'function' ? d.themeEntry(kind, prefix, themeId) : null;
    return e ? e.id : null;
  }

  /** Canonical graphics the map uses: [{ id, family, role, essential, objects }]. */
  function requirements(map) {
    const REG = W().HOJA_REGISTRY, C = W().HOJA_COMPAT, out = new Map();
    const need = (id, family, role, essential, where) => {
      const key = id || family + '@' + (theme ? theme.id : map.theme);
      const r = out.get(key) || { id: id || null, family, role, essential: false, objects: [] };
      r.essential = r.essential || essential; if (where) r.objects.push(where);
      out.set(key, r);
    };
    const theme = themeOf(map);
    if (!theme) return [];
    const objects = Array.isArray(map.objects) ? map.objects : [], terrain = Array.isArray(map.terrain) ? map.terrain : [];
    // Terrain: a skin theme (factory) needs its skin files; other themes T01.
    if (theme.skin) {
      const sk = theme.skin, set = sk.terrainSets.includes(map.industrialTerrainSet) ? map.industrialTerrainSet : sk.defaultTerrainSet;
      const files = REG.skinFiles(sk, set);
      if (terrain.some((t) => t.kind === 'ground') && files.groundSheet) need(files.groundSheet, 'skin-ground', 'terrain', true);
      if (terrain.some((t) => t.kind === 'platform')) for (const id of Object.values(files.platform)) need(id, 'skin-platform', 'platform', true);
      for (const l of files.backgroundLayers) need(l.id, 'skin-background', 'background', true);
    } else if (terrain.some((t) => t.kind === 'ground' && [t.x, t.y, t.w, t.h].every(Number.isInteger))) {
      // The game draws grid-aligned ground with T01 (hojaMakerToStage); ground
      // off the grid keeps its legacy style by map data, not as a fallback.
      need(T01[theme.id] || null, 'T01 terrain', 'terrain', true);
    }
    for (const o of objects) {
      if (!o || typeof o !== 'object') continue;
      const where = o.id || o.type;
      // The goal house is looked up by the ENGINE theme, exactly as the game does.
      // Moving / sinking / rising platforms take the C03 platform art by the
      // ENGINE theme (moving-platforms.js). A theme without a C03 entry (the
      // factory) has no canonical moving platform: listed as unconnected art.
      if (['moving', 'sinking', 'rising'].includes(o.type) && theme.id !== 'industrial') {
        const c03 = themed('terrain', 'common:c03/platform/', theme.engine);
        if (c03) need(c03, 'C03 platform', 'platform', true, where);
      }
      if (o.type === 'maker_goal') need(themed('goal', 'common:c07/house/', theme.engine), 'C07 goal house', 'goal', true, where);
      else if (o.type === 'pipe') {
        need(themed('terrain', 'common:c05/pipe-head/', theme.id), 'C05 pipe head', 'gimmick', true, where);
        need(themed('terrain', 'common:c05/pipe-body/', theme.id), 'C05 pipe body', 'gimmick', true, where);
      } else if (o.type === 'spring') {
        need(themed('object', 'common:c05/spring-idle/', theme.id), 'C05 spring idle', 'gimmick', true, where);
        need(themed('object', 'common:c05/spring-jump/', theme.id), 'C05 spring jump', 'gimmick', true, where);
      } else if (o.type === 'asset' && typeof o.assetPath === 'string') {
        const dir = C && C.spikeDirection ? C.spikeDirection(o) : null;
        if (dir) need(themed('hazard', 'common:c06/spike-' + dir + '/', theme.id), 'C06 spike ' + dir, 'hazard', true, where);
        else if (o.assetPath.startsWith('recovery:t01/terrain/')) need(o.assetPath, 'T01 tile stamp', 'terrain', true, where);
        // A decoration may be skipped only when it is pure art: with collision
        // (solid / oneway / hazard) skipping it would change play; 'pass' is pure art, so it is essential.
        else if (/^[a-z0-9_]+:/.test(o.assetPath)) need(o.assetPath, 'decoration', 'decor', ['solid', 'oneway', 'hazard'].includes(o.collision), where);
      }
    }
    return [...out.values()];
  }

  /** URL this build serves for a canonical id, or null. */
  function served(id) {
    if (!id) return null;
    const A = W().HOJA_ASSETS, REG = W().HOJA_REGISTRY;
    if (A && A.get && A.get(id)) return A.url(id);
    const t = REG && REG.textureFor ? REG.textureFor(id) : null;
    return t ? REG.textureUrl(id) : null;
  }
  function notPublic(id) { const A = W().HOJA_ASSETS; return !!(A && A.get && A.get(id)) && !A.isPublic(id); }
  function describe(r, reason) {
    return { id: r.id || r.family + ' (' + reason.theme + ')', family: r.family, role: r.role, roleLabel: ROLE_LABEL[r.role] || r.role, essential: r.essential, objects: r.objects, reason: reason.text };
  }

  /**
   * mode 'dev': essential missing -> blocked; decoration missing -> warning (skipped).
   * mode 'release': any missing -> failed. `isServed(id, url)` (optional) can
   * replace the build's own answer, e.g. release = public-approved files only.
   */
  function check(project, { mode = 'dev', isServed } = {}) {
    const maps = project && Array.isArray(project.maps) ? project.maps : [project];
    const blocked = [], warnings = [];
    for (const map of maps) {
      if (!map) continue;
      const theme = themeOf(map);
      if (!theme) {
        let text = '등록되지 않은 테마입니다'; try { W().HOJA_REGISTRY.resolveMapTheme(map.theme); } catch (e) { text = e.message; }
        blocked.push({ map: map.id || map.name || null, id: 'theme:' + map.theme, family: 'theme', role: 'terrain', roleLabel: ROLE_LABEL.terrain, essential: true, objects: [], reason: text });
        continue;
      }
      for (const r of requirements(map)) {
        const url = r.id ? served(r.id) : null, ok = r.id && (isServed ? isServed(r.id, url) : !!url);
        if (ok) continue;
        const reason = { theme: theme ? theme.id : String(map.theme), text: !r.id ? `테마 '${theme ? theme.id : map.theme}'에 지정된 정본이 없습니다` : notPublic(r.id) && (mode === 'release' || url) ? '정식 배포 승인(public_approved)되지 않은 정본입니다' : '이 빌드에 정본 에셋이 없습니다' };
        const item = { map: map.id || map.name || null, ...describe(r, reason) };
        if (mode === 'release' || r.essential) blocked.push(item); else warnings.push(item);
      }
    }
    return { ok: blocked.length === 0, mode, blocked, warnings };
  }

  function message(result) {
    const list = (xs) => xs.map((x) => `${x.id} [${x.roleLabel}: ${x.reason}]`).join(', ');
    if (!result.ok) return (result.mode === 'release' ? '출시 검증 실패' : '실행 차단') + ': 정본 에셋 누락 — ' + list(result.blocked);
    return result.warnings.length ? '경고: 장식 정본 누락으로 Play Test에서 생략 — ' + list(result.warnings) : '';
  }

  return Object.freeze({ T01, ROLE_LABEL, requirements, served, check, message });
})();
