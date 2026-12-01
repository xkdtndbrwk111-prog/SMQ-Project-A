// B-9: pack the 21 approved Hoja layer PNGs into ONE lossless atlas at build time.
// Source of truth stays the individual hash-locked files in web/current/assets/hoja
// (tools/assets/general-assets.lock.json). Packing is deterministic, uncompressed
// in content (PNG/deflate is lossless), keeps every pixel incl. alpha, and is
// verified byte-for-byte region by region before it is returned.
import fs from 'node:fs';
import path from 'node:path';
import { decodePng, encodePng } from './png.mjs';

export function buildHojaAtlas(webRoot) {
  const dir = path.join(webRoot, 'assets/hoja');
  const entries = [];
  for (const m of ['idle', 'walk', 'run', 'jump', 'sit', 'break']) {
    entries.push({ key: 'body/' + m, file: `body/${m}.png` });
    entries.push({ key: 'eyes/' + m, file: `eyes/default/${m}.png` });
  }
  for (const f of fs.readdirSync(path.join(dir, 'eyes/patterns')).filter((f) => f.endsWith('.png')).sort())
    entries.push({ key: 'pattern/' + f.replace(/\.png$/, ''), file: `eyes/patterns/${f}` });
  for (const e of entries) e.img = decodePng(fs.readFileSync(path.join(dir, e.file)));
  // Shelf packing: 64px-high sheets one per row (<=512 wide), 8x8 patterns in one final row.
  const W = Math.max(...entries.map((e) => e.img.width));
  let y = 0, px = 0, rowH = 0;
  for (const e of entries) {
    if (e.img.height === 64) { if (px) { y += rowH; px = 0; rowH = 0; } e.x = 0; e.y = y; y += 64; }
    else { if (px + e.img.width > W) { y += rowH; px = 0; rowH = 0; } e.x = px; e.y = y; px += e.img.width; rowH = Math.max(rowH, e.img.height); }
  }
  const H = y + rowH;
  const rgba = Buffer.alloc(W * H * 4);
  for (const e of entries) for (let r = 0; r < e.img.height; r++) e.img.rgba.copy(rgba, ((e.y + r) * W + e.x) * 4, r * e.img.width * 4, (r + 1) * e.img.width * 4);
  const png = encodePng(W, H, rgba);
  // Verify: decode the encoded atlas and compare every region with its source.
  const back = decodePng(png);
  for (const e of entries) for (let r = 0; r < e.img.height; r++) {
    const a = back.rgba.subarray(((e.y + r) * W + e.x) * 4, ((e.y + r) * W + e.x + e.img.width) * 4), b = e.img.rgba.subarray(r * e.img.width * 4, (r + 1) * e.img.width * 4);
    if (Buffer.compare(Buffer.from(a), Buffer.from(b))) throw Error('Hoja atlas region mismatch: ' + e.key);
  }
  const map = { schema: 'hoja-layer-atlas-v1', width: W, height: H, regions: Object.fromEntries(entries.map((e) => [e.key, { x: e.x, y: e.y, w: e.img.width, h: e.img.height }])) };
  return { png, json: Buffer.from(JSON.stringify(map) + '\n'), map, sources: entries.map((e) => 'assets/hoja/' + e.file) };
}
