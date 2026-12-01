// Minimal, defensive ZIP reader for restricted asset packs (Phase A).
// Reads the central directory only; rejects encrypted, zip64, path-escaping,
// absolute, symlink and oversized entries instead of trying to repair them.
import zlib from 'node:zlib';
import path from 'node:path';
import { crc32 } from './png.mjs';

const MAX_ENTRY = 64 * 1024 * 1024;

export function listZip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw Error('ZIP end record missing');
  const count = buf.readUInt16LE(eocd + 10), cdSize = buf.readUInt32LE(eocd + 12), cdOff = buf.readUInt32LE(eocd + 16);
  if (cdOff === 0xffffffff || count === 0xffff) throw Error('ZIP64 not supported');
  if (cdOff + cdSize > eocd) throw Error('central directory out of range');
  const entries = [];
  let p = cdOff;
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw Error('bad central header');
    const madeBy = buf.readUInt16LE(p + 4), flags = buf.readUInt16LE(p + 8), method = buf.readUInt16LE(p + 10);
    const crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), usize = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const extAttr = buf.readUInt32LE(p + 38), local = buf.readUInt32LE(p + 42);
    const rawName = buf.subarray(p + 46, p + 46 + nlen);
    const name = flags & 0x800 ? rawName.toString('utf8') : rawName.toString('utf8');
    const unixMode = (madeBy >> 8) === 3 ? extAttr >>> 16 : 0;
    entries.push({ name, flags, method, crc, csize, usize, local, isDir: name.endsWith('/'), symlink: (unixMode & 0o170000) === 0o120000 });
    p += 46 + nlen + xlen + clen;
  }
  return entries;
}

/** Return a problem string when an entry must not be extracted, else null. */
export function entryProblem(e) {
  if (e.flags & 1) return 'encrypted';
  if (e.symlink) return 'symlink';
  if (e.name.includes('\\')) return 'backslash path';
  if (e.name.startsWith('/') || /^[A-Za-z]:/.test(e.name)) return 'absolute path';
  const norm = path.posix.normalize(e.name);
  if (norm.startsWith('../') || norm === '..' || e.name.split('/').includes('..')) return 'path traversal';
  if (e.name.includes('\0')) return 'NUL in name';
  if (e.usize > MAX_ENTRY) return 'entry too large';
  if (!e.isDir && e.method !== 0 && e.method !== 8) return 'unsupported compression ' + e.method;
  if (!e.isDir && e.csize > 0 && e.usize / e.csize > 1000) return 'suspicious compression ratio';
  return null;
}

export function readEntry(buf, e) {
  const p = e.local;
  if (buf.readUInt32LE(p) !== 0x04034b50) throw Error('bad local header ' + e.name);
  const nlen = buf.readUInt16LE(p + 26), xlen = buf.readUInt16LE(p + 28);
  const start = p + 30 + nlen + xlen, data = buf.subarray(start, start + e.csize);
  const out = e.method === 0 ? Buffer.from(data) : zlib.inflateRawSync(data, { maxOutputLength: MAX_ENTRY });
  if (out.length !== e.usize) throw Error('size mismatch ' + e.name);
  if (crc32(out) !== e.crc >>> 0) throw Error('CRC mismatch ' + e.name);
  return out;
}
