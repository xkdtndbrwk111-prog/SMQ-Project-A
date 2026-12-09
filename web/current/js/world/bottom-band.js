// Bottom band rule shared by the game (hojaMakerToStage) and the Maker (floor guide marks).
// Supervisor decisions 2026-12-08:
// - The rows from the ground under the spawn (anchor) down to the runtime boundary (anchor + 3)
//   may hold atlas terrain, water (waterfalls), empty space and pipe bodies.
// - Platform gimmicks (moving, sinking, rising, crumbling platforms, stepping blocks), doors
//   (connection door, goal house) and event areas are also allowed there and kept whole.
// - Anything else there, a pipe head included (the 4x4 pipe object), becomes default ground on
//   the cells it covers inside the band. Parts below the boundary are cut.
// Supervisor decisions 2026-12-09:
// - Springs and vending checkpoints are not allowed in the band either, but they are not
//   replaced: they are lifted so that their bottom stands on the top of the band, and the
//   band under them (their width, band top to boundary) is filled with default ground.
// - Terrain and objects that a lifted vending checkpoint then overlaps are removed.
(function () {
  'use strict';
  const EXEMPT_TYPES = ['moving', 'sinking', 'rising', 'crumble', 'maker_start', 'maker_goal', 'trigger'];
  const LIFT_TYPES = ['spring', 'maker_checkpoint'];
  // Water and atlas (recovery T01) terrain tiles: kept, cut at the boundary.
  function allowed(o) {
    return o?.type === 'water' || (o?.type === 'asset' && typeof o.assetPath === 'string' && o.assetPath.startsWith('recovery:t01/terrain/'));
  }
  // Platform gimmicks, doors and event areas: kept whole.
  function exempt(o) {
    return EXEMPT_TYPES.includes(o?.type) || (o?.type === 'gimmick' && o.gimmick?.kind === 'stepping_blocks');
  }
  function lifted(o) {
    return LIFT_TYPES.includes(o?.type);
  }
  // 'keep' | 'cut' (kept, clipped at the boundary) | 'drop' (wholly below the boundary) |
  // 'replace' (cells inside the band become ground: fill = {x, y, w, h}) |
  // 'lift' (moved up to y, standing on the band; fill = ground under it, or null).
  function classify(o, band, bottom) {
    if (lifted(o) && o.y + o.h > band) {
      return { action: 'lift', y: Math.max(0, band - o.h), fill: bottom > band ? { x: o.x, y: band, w: o.w, h: bottom - band } : null };
    }
    if (allowed(o)) return o.y >= bottom ? { action: 'drop' } : { action: o.y + o.h > bottom ? 'cut' : 'keep' };
    if (exempt(o)) return o.y >= bottom ? { action: 'drop' } : { action: 'keep' };
    if (o.y + o.h <= band) return { action: 'keep' };
    const y0 = Math.max(o.y, band), y1 = Math.min(o.y + o.h, bottom);
    return y1 > y0 ? { action: 'replace', fill: { x: o.x, y: y0, w: o.w, h: y1 - y0 } } : { action: 'drop' };
  }
  const overlaps = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  // Terrain and objects overlapped by a lifted vending checkpoint, judged on what the runtime keeps
  // (objects after classify: cut height, lifted y; terrain cut at the boundary).
  // Returns { objects: ids, terrain: indexes into the terrain array }.
  function liftRemovals(objects, terrain, band, bottom) {
    const placed = [], machines = [];
    for (const o of objects || []) {
      const c = classify(o, band, bottom);
      if (c.action === 'keep') placed.push(o);
      else if (c.action === 'cut') placed.push({ ...o, h: bottom - o.y });
      else if (c.action === 'lift') { placed.push({ ...o, y: c.y }); if (o.type === 'maker_checkpoint') machines.push({ ...o, y: c.y }); }
    }
    // Lifted machines never remove each other.
    const hit = (q) => !machines.some((r) => r.id === q.id) && machines.some((r) => overlaps(r, q));
    return {
      objects: placed.filter(hit).map((o) => o.id),
      // Terrain by index (terrain ids are optional).
      terrain: (terrain || []).flatMap((t, i) => { const h = Math.min(t.h, bottom - t.y); return h > 0 && hit({ ...t, id: undefined, h }) ? [i] : []; })
    };
  }
  window.HOJA_BOTTOM_BAND = Object.freeze({ allowed, exempt, lifted, classify, liftRemovals, EXEMPT_TYPES: Object.freeze(EXEMPT_TYPES.slice()), LIFT_TYPES: Object.freeze(LIFT_TYPES.slice()) });
})();
