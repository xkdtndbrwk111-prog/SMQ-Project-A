#!/usr/bin/env node
// Local trial server for a build folder (127.0.0.1 only, read-only, no listing).
//   node tools/serve_dist.mjs dist-current-test 18210
//   node tools/serve_dist.mjs dist-current-restricted 18211   (local restricted build: never expose)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = path.resolve(process.argv[2] || 'dist-current-test');
const port = Number(process.argv[3] || 18210);
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg', '.css': 'text/css', '.txt': 'text/plain; charset=utf-8' };
createServer(async (req, res) => {
  try {
    let rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (rel.endsWith('/')) rel += 'index.html';
    const f = path.resolve(root, '.' + rel);
    if (!f.startsWith(root + path.sep)) throw Error('outside');
    const body = await readFile(f);
    res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch { res.writeHead(404).end('not found'); }
}).listen(port, '127.0.0.1', () => console.log(`serving ${root} at http://127.0.0.1:${port}/maker-compat.html`));
