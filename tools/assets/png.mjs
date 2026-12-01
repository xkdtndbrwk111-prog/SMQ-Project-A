// Dependency-free PNG decoder used by the HOJA asset audits (Phase A).
// Fully decodes pixel data (CRC, zlib, scanline filters) so a file that only
// has a valid header but corrupt image data is reported as a failure.
import zlib from 'node:zlib';

const SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/** Decode a PNG into RGBA8. Throws on any structural or data error. */
export function decodePng(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(SIG)) throw Error('PNG signature');
  let off = 8, ihdr = null, palette = null, trns = null;
  const idat = [];
  let sawEnd = false;
  while (off < buf.length) {
    if (off + 12 > buf.length) throw Error('truncated chunk');
    const len = buf.readUInt32BE(off), type = buf.toString('latin1', off + 4, off + 8);
    if (off + 12 + len > buf.length) throw Error('truncated chunk data');
    const data = buf.subarray(off + 8, off + 8 + len);
    if (crc32(buf.subarray(off + 4, off + 8 + len)) !== buf.readUInt32BE(off + 8 + len)) throw Error('CRC ' + type);
    if (type === 'IHDR') ihdr = {
      width: data.readUInt32BE(0), height: data.readUInt32BE(4), depth: data[8], color: data[9],
      interlace: data[12]
    };
    else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') trns = data;
    else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') { sawEnd = true; break; }
    off += 12 + len;
  }
  if (!ihdr) throw Error('no IHDR');
  if (!sawEnd) throw Error('no IEND');
  const { width, height, depth, color, interlace } = ihdr;
  if (!width || !height || width > 16384 || height > 16384) throw Error('bad size');
  if (!(color in CHANNELS)) throw Error('bad color type');
  if (color === 3 && !palette) throw Error('palette missing');
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const ch = CHANNELS[color], bpp = Math.max(1, (ch * depth) >> 3);
  const rgba = Buffer.alloc(width * height * 4);
  const passes = interlace
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  let p = 0;
  for (const [x0, y0, dx, dy] of passes) {
    const pw = Math.ceil((width - x0) / dx), ph = Math.ceil((height - y0) / dy);
    if (pw <= 0 || ph <= 0) continue;
    const stride = Math.ceil((pw * ch * depth) / 8);
    let prev = Buffer.alloc(stride);
    for (let y = 0; y < ph; y++) {
      if (p + 1 + stride > raw.length) throw Error('image data truncated');
      const f = raw[p], line = Buffer.from(raw.subarray(p + 1, p + 1 + stride));
      p += 1 + stride;
      for (let i = 0; i < stride; i++) {
        const a = i >= bpp ? line[i - bpp] : 0, b = prev[i], c = i >= bpp ? prev[i - bpp] : 0;
        let v;
        if (f === 0) v = 0;
        else if (f === 1) v = a;
        else if (f === 2) v = b;
        else if (f === 3) v = (a + b) >> 1;
        else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        else throw Error('bad filter ' + f);
        line[i] = (line[i] + v) & 0xff;
      }
      prev = line;
      const sample = (i) => {
        if (depth === 8) return line[i];
        if (depth === 16) return line[i * 2];
        const per = 8 / depth, byte = line[Math.floor(i / per)], shift = 8 - depth * ((i % per) + 1);
        return (byte >> shift) & ((1 << depth) - 1);
      };
      const scale = depth < 8 && color !== 3 ? 255 / ((1 << depth) - 1) : 1;
      for (let x = 0; x < pw; x++) {
        const o = (((y0 + y * dy) * width) + x0 + x * dx) * 4;
        let r, g, bl, al = 255;
        if (color === 0) { r = g = bl = sample(x) * scale; if (trns && trns.length >= 2 && sample(x) === trns.readUInt16BE(0) >> (depth === 16 ? 8 : 0)) al = 0; }
        else if (color === 2) { r = sample(x * 3); g = sample(x * 3 + 1); bl = sample(x * 3 + 2); }
        else if (color === 3) { const i = sample(x); if (i * 3 + 2 >= palette.length) throw Error('palette index'); r = palette[i * 3]; g = palette[i * 3 + 1]; bl = palette[i * 3 + 2]; al = trns && i < trns.length ? trns[i] : 255; }
        else if (color === 4) { r = g = bl = sample(x * 2); al = sample(x * 2 + 1); }
        else { r = sample(x * 4); g = sample(x * 4 + 1); bl = sample(x * 4 + 2); al = sample(x * 4 + 3); }
        rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = bl; rgba[o + 3] = al;
      }
    }
  }
  return { width, height, depth, color, interlace: !!interlace, rgba };
}

/** Summarise alpha usage of a decoded image. */
export function alphaStats(img) {
  let transparent = 0, partial = 0;
  for (let i = 3; i < img.rgba.length; i += 4) {
    if (img.rgba[i] === 0) transparent++;
    else if (img.rgba[i] < 255) partial++;
  }
  const total = img.width * img.height;
  return {
    hasAlphaChannel: img.color === 4 || img.color === 6 || (img.color === 3 && false),
    transparentPixels: transparent, partialAlphaPixels: partial, totalPixels: total,
    transparentRatio: +(transparent / total).toFixed(4)
  };
}

/** Count frames in a horizontal/grid sheet given a cell size; non-empty cells only. */
export function nonEmptyCells(img, fw, fh) {
  const cols = Math.floor(img.width / fw), rows = Math.floor(img.height / fh);
  let count = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    let any = false;
    for (let y = r * fh; y < (r + 1) * fh && !any; y++) for (let x = c * fw; x < (c + 1) * fw; x++) {
      if (img.rgba[(y * img.width + x) * 4 + 3]) { any = true; break; }
    }
    if (any) count++;
  }
  return { cols, rows, count };
}

/** Encode RGBA8 pixels as a PNG (filter 0, deflate). */
export function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) { raw[y * (width * 4 + 1)] = 0; rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4); }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([SIG, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
