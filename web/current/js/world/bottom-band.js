// Bottom band rule shared by the game (hojaMakerToStage) and the Maker (floor guide marks).
// Supervisor decisions 2026-12-08:
// - The rows from the ground under the spawn (anchor) down to the runtime boundary (anchor + 3)
//   may hold atlas terrain, water (waterfalls), empty space and pipe bodies.
// - Platform gimmicks (moving, sinking, rising, crumbling platforms, stepping blocks), doors
//   (connection door, goal house) and event areas are also allowed there and kept whole.
// - Anything else there, a pipe head included (the 4x4 pipe object), becomes default ground on
//   the cells it covers inside the band. Parts below the boundary are cut.
(function () {
  'use strict';
  const EXEMPT_TYPES = ['moving', 'sinking', 'rising', 'crumble', 'maker_start', 'maker_goal', 'trigger'];
  // Water and atlas (recovery T01) terrain tiles: kept, cut at the boundary.
  function allowed(o) {
    return o?.type === 'water' || (o?.type === 'asset' && typeof o.assetPath === 'string' && o.assetPath.startsWith('recovery:t01/terrain/'));
  }
  // Platform gimmicks, doors and event areas: kept whole.
  function exempt(o) {
    return EXEMPT_TYPES.includes(o?.type) || (o?.type === 'gimmick' && o.gimmick?.kind === 'stepping_blocks');
  }
  // 'keep' | 'cut' (kept, clipped at the boundary) | 'drop' (wholly below the boundary) |
  // 'replace' (cells inside the band become ground: fill = {x, y, w, h}).
  function classify(o, band, bottom) {
    if (allowed(o)) return o.y >= bottom ? { action: 'drop' } : { action: o.y + o.h > bottom ? 'cut' : 'keep' };
    if (exempt(o)) return o.y >= bottom ? { action: 'drop' } : { action: 'keep' };
    if (o.y + o.h <= band) return { action: 'keep' };
    const y0 = Math.max(o.y, band), y1 = Math.min(o.y + o.h, bottom);
    return y1 > y0 ? { action: 'replace', fill: { x: o.x, y: y0, w: o.w, h: y1 - y0 } } : { action: 'drop' };
  }
  window.HOJA_BOTTOM_BAND = Object.freeze({ allowed, exempt, classify, EXEMPT_TYPES: Object.freeze(EXEMPT_TYPES.slice()) });
})();
