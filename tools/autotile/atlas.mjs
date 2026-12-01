#!/usr/bin/env node
// HOJA ground atlas tooling (graphics production + verification).
// Everything is derived from the shipped algorithm (web/current/js/world/ground-autotile.js)
// and HOJA_REGISTRY.GROUND_ATLAS — nothing here is a second connection system.
//
//   node tools/autotile/atlas.mjs spec                     # docs/autotile/* (spec JSON/MD, template SVG, guide PNG)
//   node tools/autotile/atlas.mjs check <atlas.png> [out]  # validate + connection preview PNG
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { decodePng, encodePng } from '../assets/png.mjs';
import { pipeMasks, rectCells, cellOf, SHAPES, N, E, S as SOUTH, W } from './pipe-mask.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const AUTOTILE = require(path.join(root, 'web/current/js/world/ground-autotile.js'));
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'web/current/js/registry/hoja-registry.js'), 'utf8'), ctx);
const ATLAS = ctx.window.HOJA_REGISTRY.GROUND_ATLAS;
const T = ATLAS.tile, Q = ATLAS.quadrant, QN = ['TL', 'TR', 'BL', 'BR'];
const NB = ['UL', 'U', 'UR', 'L', 'R', 'DL', 'D', 'DR'];
const NB_POS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];

/** pieces() for every one of the 256 neighbourhoods around a centre cell. */
export function neighbourhoodTable() {
  const rows = [];
  for (let m = 0; m < 256; m++) {
    const cells = [[0, 0], ...NB_POS.filter((_, i) => m >> i & 1)];
    const g = AUTOTILE.fromRectangles(cells.map(([x, y]) => ({ kind: 'ground', x: (x + 10) * T, y: (y + 10) * T, w: T, h: T })));
    const p = g.pieces(10, 10);
    rows.push({ mask: m, neighbours: Object.fromEntries(NB.map((n, i) => [n, !!(m >> i & 1)])), quadrants: Object.fromEntries(QN.map((q, i) => [q, p[i].join(',')])) });
  }
  return rows;
}
const isSoil = (c) => ['4,2', '4,3', '4,4', '4,5'].includes(c);

function buildSpec() {
  const table = neighbourhoodTable();
  // DL/DR never influence pieces(): prove it and collapse to 64 rows.
  const key = (r) => ['UL', 'U', 'UR', 'L', 'R', 'D'].map((n) => r.neighbours[n] ? 1 : 0).join('');
  const collapsed = new Map();
  for (const r of table) {
    const k = key(r), q = QN.map((x) => isSoil(r.quadrants[x]) ? 'soil' : r.quadrants[x]).join(' ');
    if (collapsed.has(k) && collapsed.get(k).q !== q) throw Error('DL/DR affect pieces(): ' + k);
    collapsed.set(k, { k, q, r });
  }
  const used = {};
  for (const r of table) for (const q of QN) { const c = isSoil(r.quadrants[q]) ? '4,2' : r.quadrants[q]; (used[c] ||= new Set()).add(q); }
  for (const c of ['4,3', '4,4', '4,5']) used[c] = new Set(QN);
  for (const c of Object.keys(ATLAS.cells)) if (!used[c]) throw Error('registry cell never used: ' + c);
  for (const c of Object.keys(used)) if (!ATLAS.cells[c]) throw Error('algorithm uses unregistered cell: ' + c);
  const cells = [];
  for (let r = 0; r < ATLAS.rows; r++) for (let c = 0; c < ATLAS.columns; c++) {
    const id = c + ',' + r, info = ATLAS.cells[id];
    cells.push({ cell: id, col: c, row: r, index: r * ATLAS.columns + c, x: c * T, y: r * T, w: T, h: T, required: !!info, use: info?.use || null,
      quadrants: info ? QN.filter((q) => used[id].has(q)).map((q) => ({ q, x: c * T + (q[1] === 'R' ? Q : 0), y: r * T + (q[0] === 'B' ? Q : 0), w: Q, h: Q })) : [] });
  }
  return { schema: 'hoja-ground-atlas-spec-v1', atlas: { width: ATLAS.width, height: ATLAS.height, columns: ATLAS.columns, rows: ATLAS.rows, tile: T, quadrant: Q, note: 'Sheets may be taller (seasonal sheets are 272x160); rows >= 7 are ignored.' },
    soil: { cells: ['4,2', '4,3', '4,4', '4,5'], rule: 'soil[ hash(i, floor(row/2)) % 4 ], i = worldColumn - (leftmost ground column - 1), hash(a,b) = (imul(a+13,198491317) ^ imul(b+3,6542989)) >>> 0' },
    cells, neighbourhoods: table, collapsed: [...collapsed.values()].map((x) => ({ neighbours: x.k, quadrants: x.q })) };
}

const ROLE = (c) => !c ? null : isSoil(c) ? 'soil' : ['3,1', '4,1', '5,1'].includes(c) ? 'top' : ['3,2', '5,2'].includes(c) ? 'wall' : ['3,6', '4,6', '5,6'].includes(c) ? 'bottom' : ['3,3', '5,3', '6,3', '2,3'].includes(c) ? 'inner' : 'strip';
const COLORS = { top: [90, 190, 110], wall: [210, 150, 70], soil: [140, 110, 80], bottom: [110, 130, 200], inner: [220, 90, 160], strip: [80, 190, 200] };

function writeSpec() {
  const spec = buildSpec(), dir = path.join(root, 'docs/autotile');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'atlas-spec.json'), JSON.stringify(spec, null, 1) + '\n');
  // Native-size guide PNG: required quadrants filled by role colour, rest transparent.
  const px = Buffer.alloc(ATLAS.width * ATLAS.height * 4);
  for (const c of spec.cells) for (const q of c.quadrants) {
    const [r, g, b] = COLORS[ROLE(c.cell)], dark = (q.q === 'TL' || q.q === 'BR') ? 0 : 25;
    for (let y = q.y; y < q.y + Q; y++) for (let x = q.x; x < q.x + Q; x++) { const i = (y * ATLAS.width + x) * 4; px[i] = r - dark; px[i + 1] = g - dark; px[i + 2] = b - dark; px[i + 3] = 255; }
  }
  fs.writeFileSync(path.join(dir, 'atlas-guide-272x112.png'), encodePng(ATLAS.width, ATLAS.height, px));
  // Annotated template SVG (x4).
  const S = 4, W = ATLAS.width * S, H = ATLAS.height * S, L = 170;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W + 40}" height="${H + 40 + L}" viewBox="-20 -20 ${W + 40} ${H + 40 + L}" font-family="monospace">\n<rect x="-20" y="-20" width="${W + 40}" height="${H + 40 + L}" fill="#1d2430"/>\n`;
  for (const c of spec.cells) {
    const x = c.x * S, y = c.y * S;
    if (c.required) {
      for (const q of c.quadrants) { const [r, g, b] = COLORS[ROLE(c.cell)]; svg += `<rect x="${q.x * S}" y="${q.y * S}" width="${Q * S}" height="${Q * S}" fill="rgb(${r},${g},${b})" fill-opacity="0.75"/>`; }
      svg += `<line x1="${x + 32}" y1="${y}" x2="${x + 32}" y2="${y + 64}" stroke="#fff" stroke-opacity="0.45" stroke-dasharray="3 3"/><line x1="${x}" y1="${y + 32}" x2="${x + 64}" y2="${y + 32}" stroke="#fff" stroke-opacity="0.45" stroke-dasharray="3 3"/>`;
    }
    svg += `<rect x="${x}" y="${y}" width="64" height="64" fill="none" stroke="${c.required ? '#fff' : '#4a5566'}" stroke-width="${c.required ? 1.5 : 0.6}"/>`;
    svg += `<text x="${x + 3}" y="${y + 12}" font-size="10" fill="${c.required ? '#fff' : '#6b778a'}">${c.cell}</text><text x="${x + 3}" y="${y + 60}" font-size="8" fill="${c.required ? '#e8eef7' : '#59647a'}">${c.x},${c.y}</text>\n`;
  }
  const legend = [['top', '윗면'], ['wall', '벽'], ['soil', '내부(흙 변형 4)'], ['bottom', '아랫면'], ['inner', '안쪽 모서리·벽 붙은 바닥'], ['strip', '1칸 높이 띠·단독']];
  legend.forEach(([k, label], i) => { const [r, g, b] = COLORS[k]; svg += `<rect x="${(i % 3) * 360}" y="${H + 24 + Math.floor(i / 3) * 30}" width="18" height="18" fill="rgb(${r},${g},${b})"/><text x="${(i % 3) * 360 + 26}" y="${H + 38 + Math.floor(i / 3) * 30}" font-size="14" fill="#fff">${label}</text>`; });
  svg += `<text x="0" y="${H + 92}" font-size="13" fill="#cfd8e3">HOJA ground atlas v1 · 272×112 px · 17 columns × 7 rows · 16 px cells, 8×8 quadrants (dashed)</text>`;
  svg += `<text x="0" y="${H + 110}" font-size="13" fill="#cfd8e3">Top label = col,row · bottom label = pixel x,y · coloured = quadrants the engine reads · grey = never read</text>`;
  svg += `<text x="0" y="${H + 128}" font-size="13" fill="#cfd8e3">Draw at 1× (this template is 4×). Opaque or fully transparent pixels only. Taller sheets OK (rows ≥ 7 ignored).</text>`;
  svg += `<text x="0" y="${H + 146}" font-size="13" fill="#cfd8e3">Verify: node tools/autotile/atlas.mjs check &lt;sheet.png&gt; &lt;preview.png&gt;</text>`;
  svg += `\n</svg>\n`;
  fs.writeFileSync(path.join(dir, 'atlas-template.svg'), svg);
  // Markdown tables.
  const md = ['# 지면 아틀라스 좌표·인접 조합 표 (자동 생성)', '', '`node tools/autotile/atlas.mjs spec` 로 생성. 근거: 실제 `pieces()` 실행 결과. 설명·제작 지침은 [../AUTOTILE_SPEC.md](../AUTOTILE_SPEC.md).', '',
    '## 1. 전체 좌표 (17열 × 7행, 셀 16×16)', '', '셀 번호 = 행×17+열. 필수 셀만 엔진이 읽는다.', '', '| 셀(열,행) | 번호 | x,y (px) | 필수 | 용도 | 읽는 사분면 (x,y,8×8) |', '|---|---:|---|---|---|---|',
    ...spec.cells.filter((c) => c.required).map((c) => `| ${c.cell} | ${c.index} | ${c.x},${c.y} | ✔ | ${c.use} | ${c.quadrants.map((q) => `${q.q}@${q.x},${q.y}`).join(' ')} |`),
    '', `나머지 ${spec.cells.filter((c) => !c.required).length}개 셀은 읽지 않음(투명 가능): ` + spec.cells.filter((c) => !c.required).map((c) => c.cell).join(' '), '',
    '## 2. 인접 조합 → 사분면 참조 (DL·DR은 결과에 영향 없음이 256조합 전수로 확인되어 64행으로 축약)', '', '이웃 비트 순서 UL U UR L R D (1=지면). soil = 흙 변형 4셀 중 해시 선택.', '',
    '| UL U UR L R D | TL | TR | BL | BR |', '|---|---|---|---|---|',
    ...spec.collapsed.sort((a, b) => a.neighbours.localeCompare(b.neighbours)).map((x) => `| ${x.neighbours.split('').join(' ')} | ${x.quadrants.split(' ').join(' | ')} |`),
    '', '256조합 전체(마스크별 원값)는 `atlas-spec.json`의 `neighbourhoods`.', ''];
  fs.writeFileSync(path.join(dir, 'ATLAS_TABLES.md'), md.join('\n'));
  return spec;
}

// ---------- check ----------
export function checkAtlas(file, out) {
  const img = decodePng(fs.readFileSync(file)), problems = [], warnings = [], report = [];
  if (img.width !== ATLAS.width) problems.push(`폭 ${img.width}px (필수 ${ATLAS.width}px)`);
  if (img.height < ATLAS.height) problems.push(`높이 ${img.height}px (최소 ${ATLAS.height}px)`);
  if (img.height % T) problems.push(`높이가 16의 배수가 아님`);
  let partial = 0; for (let i = 3; i < img.rgba.length; i += 4) if (img.rgba[i] > 0 && img.rgba[i] < 255) partial++;
  if (partial) warnings.push(`반투명 픽셀 ${partial}개 (불투명/완전투명만 권장)`);
  const spec = buildSpec();
  if (!problems.length) for (const c of spec.cells) for (const q of c.quadrants) {
    let op = 0; for (let y = q.y; y < q.y + Q; y++) for (let x = q.x; x < q.x + Q; x++) if (img.rgba[(y * img.width + x) * 4 + 3]) op++;
    const ratio = op / (Q * Q); report.push({ cell: c.cell, q: q.q, opaque: +ratio.toFixed(3) });
    if (ratio === 0) problems.push(`${c.cell} ${q.q}: 비어 있음 (${c.use})`);
    if (isSoil(c.cell) && ratio < 1) problems.push(`${c.cell} ${q.q}: 내부 흙은 완전 불투명이어야 함 (${(ratio * 100).toFixed(0)}%)`);
  }
  if (out && !problems.length) writePreview(img, out);
  return { file, size: [img.width, img.height], ok: !problems.length, problems, warnings, quadrants: report };
}

function writePreview(img, out) {
  // Scene 1: shapes that exercise every rule. Scene 2: all 64 distinct neighbourhoods.
  const scene = [[0, 10, 40, 4], [4, 7, 8, 3], [16, 5, 3, 5], [19, 8, 6, 2], [28, 6, 1, 1], [31, 6, 5, 1], [38, 3, 2, 7], [26, 2, 4, 2], [33, 1, 1, 3]];
  const cols = 42, rowsScene = 15, blocks = 8, gap = 1, bw = 3, grid = buildSpec().collapsed;
  const gw = blocks * (bw + gap), gh = Math.ceil(grid.length / blocks) * (bw + gap);
  const W = Math.max(cols, gw) * T, H = (rowsScene + gh + 1) * T;
  const px = Buffer.alloc(W * H * 4);
  for (let i = 0; i < px.length; i += 4) { const g = ((i / 4) % W >> 3 ^ Math.floor(i / 4 / W) >> 3) & 1; px[i] = px[i + 1] = px[i + 2] = g ? 58 : 48; px[i + 3] = 255; }
  const blit = (pieces, wx, wy) => pieces.forEach((cell, qi) => {
    const sx = cell[0] * T + (qi % 2) * Q, sy = cell[1] * T + Math.floor(qi / 2) * Q, dx = wx * T + (qi % 2) * Q, dy = wy * T + Math.floor(qi / 2) * Q;
    for (let y = 0; y < Q; y++) for (let x = 0; x < Q; x++) {
      const s = ((sy + y) * img.width + sx + x) * 4, d = ((dy + y) * W + dx + x) * 4;
      if (img.rgba[s + 3]) img.rgba.copy(px, d, s, s + 4);
    }
  });
  const draw = (rects, ox, oy) => {
    const g = AUTOTILE.fromRectangles(rects.map(([x, y, w, h]) => ({ kind: 'ground', x: x * T, y: y * T, w: w * T, h: h * T })));
    for (const [x, y, w, h] of rects) for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { const p = g.pieces(xx, yy); if (p) blit(p, xx - ox, yy - oy); }
  };
  draw(scene.map(([x, y, w, h]) => [x + 1, y + 1, w, h]), 0, 0);
  grid.forEach((row, i) => {
    const bx = (i % blocks) * (bw + gap), by = rowsScene + 1 + Math.floor(i / blocks) * (bw + gap), bits = row.neighbours.split('').map(Number);
    const cells = [[1, 1], ...[[0, 0], [1, 0], [2, 0], [0, 1], [2, 1], [1, 2]].filter((_, k) => bits[k])].map(([x, y]) => [x + 100, y + 100, 1, 1]);
    draw(cells, 100 - bx, 100 - by);
  });
  const S = 2, big = Buffer.alloc(W * S * H * S * 4);
  for (let y = 0; y < H * S; y++) for (let x = 0; x < W * S; x++) px.copy(big, (y * W * S + x) * 4, (Math.floor(y / S) * W + Math.floor(x / S)) * 4, (Math.floor(y / S) * W + Math.floor(x / S)) * 4 + 4);
  fs.writeFileSync(out, encodePng(W * S, H * S, big));
}


// ---------- pipe overlay sheet (docs/PIPE_OVERLAY_SPEC.md) ----------
const PIPE = { tile: 16, columns: 4, rows: 4, width: 64, height: 64 };
function writePipeSpec() {
  const dir = path.join(root, 'docs/autotile');
  const px = Buffer.alloc(PIPE.width * PIPE.height * 4);
  const paint = (x, y, c) => { const i = (y * PIPE.width + x) * 4; px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; px[i + 3] = 255; };
  for (let m = 0; m < 16; m++) {
    const [cx, cy] = cellOf(m), ox = cx * 16, oy = cy * 16, col = [80 + (m * 9) % 120, 160, 200 - (m * 7) % 100];
    for (let y = 6; y < 10; y++) for (let x = 6; x < 10; x++) paint(ox + x, oy + y, col);           // hub 4x4
    if (m & N) for (let y = 0; y < 6; y++) for (let x = 6; x < 10; x++) paint(ox + x, oy + y, col);
    if (m & SOUTH) for (let y = 10; y < 16; y++) for (let x = 6; x < 10; x++) paint(ox + x, oy + y, col);
    if (m & W) for (let y = 6; y < 10; y++) for (let x = 0; x < 6; x++) paint(ox + x, oy + y, col);
    if (m & E) for (let y = 6; y < 10; y++) for (let x = 10; x < 16; x++) paint(ox + x, oy + y, col);
  }
  fs.writeFileSync(path.join(dir, 'pipe-guide-64x64.png'), encodePng(PIPE.width, PIPE.height, px));
  fs.writeFileSync(path.join(dir, 'pipe-transparent-64x64.png'), encodePng(PIPE.width, PIPE.height, Buffer.alloc(PIPE.width * PIPE.height * 4)));
  const Z = 10, Wd = PIPE.width * Z, Hd = PIPE.height * Z;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Wd + 160}" height="${Hd + 140}" viewBox="-20 -20 ${Wd + 160} ${Hd + 140}" font-family="monospace">\n<rect x="-20" y="-20" width="${Wd + 160}" height="${Hd + 140}" fill="#1d2430"/>\n`;
  for (let m = 0; m < 16; m++) {
    const [cx, cy] = cellOf(m), x = cx * 160, y = cy * 160, c = 80, w = 40;
    svg += `<rect x="${x}" y="${y}" width="160" height="160" fill="none" stroke="#fff" stroke-width="1.5"/>`;
    const bar = (bx, by, bw, bh) => `<rect x="${x + bx}" y="${y + by}" width="${bw}" height="${bh}" fill="#5aa9c8" fill-opacity="0.8"/>`;
    svg += bar(c - w / 2, c - w / 2, w, w);
    if (m & N) svg += bar(c - w / 2, 0, w, c - w / 2); if (m & SOUTH) svg += bar(c - w / 2, c + w / 2, w, 160 - c - w / 2);
    if (m & W) svg += bar(0, c - w / 2, c - w / 2, w); if (m & E) svg += bar(c + w / 2, c - w / 2, 160 - c - w / 2, w);
    svg += `<text x="${x + 5}" y="${y + 16}" font-size="13" fill="#fff">mask ${m} · ${cx},${cy}</text><text x="${x + 5}" y="${y + 152}" font-size="11" fill="#cfd8e3">${SHAPES[m]}</text><text x="${x + 108}" y="${y + 16}" font-size="11" fill="#9fb0c4">${cx * 16},${cy * 16}</text>\n`;
  }
  svg += `<text x="0" y="${Hd + 26}" font-size="13" fill="#cfd8e3">HOJA pipe overlay sheet v1 · 64×64 px · 4×4 cells of 16 px</text>`;
  svg += `<text x="0" y="${Hd + 45}" font-size="13" fill="#cfd8e3">cell = mask (N=1 E=2 S=4 W=8) · col = mask % 4 · row = floor(mask / 4)</text>`;
  svg += `<text x="0" y="${Hd + 64}" font-size="13" fill="#cfd8e3">Transparent background (overlay on terrain).</text>`;
  svg += `<text x="0" y="${Hd + 83}" font-size="13" fill="#cfd8e3">Open sides reach the cell edge in the middle band; closed sides end in a cap.</text>`;
  svg += `<text x="0" y="${Hd + 102}" font-size="13" fill="#cfd8e3">Draw at 1× (template is 10×). Verify: node tools/autotile/atlas.mjs check-pipe &lt;sheet.png&gt;</text>`;
  svg += `\n</svg>\n`;
  fs.writeFileSync(path.join(dir, 'pipe-template.svg'), svg);
}
export function checkPipe(file, out) {
  const img = decodePng(fs.readFileSync(file)), problems = [], warnings = [];
  if (img.width !== PIPE.width || img.height < PIPE.height) problems.push(`크기 ${img.width}×${img.height} (필수 64×64)`);
  const op = (x, y) => img.rgba[(y * img.width + x) * 4 + 3] > 0;
  if (!problems.length) for (let m = 0; m < 16; m++) {
    const [cx, cy] = cellOf(m), ox = cx * 16, oy = cy * 16;
    let any = false; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (op(ox + x, oy + y)) any = true;
    if (!any) { problems.push(`mask ${m} (${SHAPES[m]}): 비어 있음`); continue; }
    const edge = { [N]: (i) => op(ox + i, oy), [SOUTH]: (i) => op(ox + i, oy + 15), [W]: (i) => op(ox, oy + i), [E]: (i) => op(ox + 15, oy + i) };
    for (const [bit, name] of [[N, '위'], [E, '오른쪽'], [SOUTH, '아래'], [W, '왼쪽']]) {
      const touches = [4, 5, 6, 7, 8, 9, 10, 11].some((i) => edge[bit](i));
      if ((m & bit) && !touches) problems.push(`mask ${m} (${SHAPES[m]}): ${name} 연결부가 셀 가장자리 중앙에 닿지 않음`);
      if (!(m & bit) && touches) warnings.push(`mask ${m} (${SHAPES[m]}): 막힌 ${name} 쪽이 가장자리에 닿음(이웃 셀과 붙어 보일 수 있음)`);
    }
  }
  if (out && !problems.length) {
    // Sample network: run, branches, cross, elbows, isolated piece.
    const rects = [{ x: 1, y: 2, w: 12, h: 1 }, { x: 4, y: 0, w: 1, h: 7 }, { x: 4, y: 6, w: 6, h: 1 }, { x: 9, y: 3, w: 1, h: 3 }, { x: 12, y: 3, w: 1, h: 4 }, { x: 15, y: 5, w: 1, h: 1 }, { x: 14, y: 0, w: 3, h: 1 }];
    const Wc = 18, Hc = 8, S2 = 3, px = Buffer.alloc(Wc * 16 * Hc * 16 * 4);
    for (let i = 0; i < px.length; i += 4) { px[i] = 70; px[i + 1] = 78; px[i + 2] = 92; px[i + 3] = 255; }
    for (const [k, m] of pipeMasks(rectCells(rects))) {
      const [x, y] = k.split(',').map(Number), [cx, cy] = cellOf(m);
      for (let yy = 0; yy < 16; yy++) for (let xx = 0; xx < 16; xx++) { const s = ((cy * 16 + yy) * img.width + cx * 16 + xx) * 4; if (img.rgba[s + 3]) img.rgba.copy(px, (((y + 1) * 16 + yy) * Wc * 16 + (x + 1) * 16 + xx) * 4, s, s + 4); }
    }
    const big = Buffer.alloc(px.length * S2 * S2), W2 = Wc * 16 * S2;
    for (let y = 0; y < Hc * 16 * S2; y++) for (let x = 0; x < W2; x++) px.copy(big, (y * W2 + x) * 4, (Math.floor(y / S2) * Wc * 16 + Math.floor(x / S2)) * 4, (Math.floor(y / S2) * Wc * 16 + Math.floor(x / S2)) * 4 + 4);
    fs.writeFileSync(out, encodePng(W2, Hc * 16 * S2, big));
  }
  return { file, ok: !problems.length, problems, warnings };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, file, out] = process.argv.slice(2);
  if (cmd === 'spec') { writePipeSpec(); const s = writeSpec(); console.log(`docs/autotile 생성: 필수 셀 ${s.cells.filter((c) => c.required).length}, 인접 조합 ${s.neighbourhoods.length} (고유 ${s.collapsed.length})`); }
  else if (cmd === 'check') { const r = checkAtlas(path.resolve(file), out && path.resolve(out)); console.log(JSON.stringify({ ...r, quadrants: undefined }, null, 1)); if (out && r.ok) console.log('미리보기: ' + out); process.exit(r.ok ? 0 : 1); }
  else if (cmd === 'check-pipe') { const r = checkPipe(path.resolve(file), out && path.resolve(out)); console.log(JSON.stringify(r, null, 1)); process.exit(r.ok ? 0 : 1); }
  else { console.error('usage: atlas.mjs spec | check <atlas.png> [preview.png] | check-pipe <pipe-sheet.png> [preview.png]'); process.exit(2); }
}
