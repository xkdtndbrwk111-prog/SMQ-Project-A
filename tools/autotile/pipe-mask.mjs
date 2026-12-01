// Reference implementation of the proposed pipe overlay connection rule
// (docs/PIPE_OVERLAY_SPEC.md). Pure and deterministic; at implementation time
// the same function moves to web/current/js/world/pipe-autotile.js and is
// shared by the game and the Maker. Independent of ground pieces().
export const N = 1, E = 2, S = 4, W = 8;
export const SHAPES = {
  0: '단독(양끝 막힘)', 1: '끝(위로 열림)', 2: '끝(오른쪽 열림)', 4: '끝(아래 열림)', 8: '끝(왼쪽 열림)',
  5: '세로 직선', 10: '가로 직선', 3: '곡선 위-오른쪽', 6: '곡선 오른쪽-아래', 12: '곡선 아래-왼쪽', 9: '곡선 왼쪽-위',
  7: 'T(왼쪽 막힘)', 14: 'T(위 막힘)', 13: 'T(오른쪽 막힘)', 11: 'T(아래 막힘)', 15: '십자'
};
/** cells: iterable of [x,y] (one layer + group). Returns Map "x,y" -> mask. */
export function pipeMasks(cells) {
  const set = new Set([...cells].map(([x, y]) => x + ',' + y)), out = new Map();
  for (const k of set) {
    const [x, y] = k.split(',').map(Number);
    out.set(k, (set.has(x + ',' + (y - 1)) ? N : 0) | (set.has((x + 1) + ',' + y) ? E : 0) | (set.has(x + ',' + (y + 1)) ? S : 0) | (set.has((x - 1) + ',' + y) ? W : 0));
  }
  return out;
}
/** Expand Maker rectangles ({x,y,w,h} in tiles) to cells. */
export function rectCells(rects) { const c = []; for (const r of rects) for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) c.push([x, y]); return c; }
/** Sheet position of a mask: 4x4 grid of 16px cells, index = mask. */
export const cellOf = (mask) => [mask % 4, Math.floor(mask / 4)];
