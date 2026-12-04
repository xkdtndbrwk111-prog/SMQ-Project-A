// R4 measurement: hoja-assets.js before (D-1 849db34) vs after (runtime profile).
// Size, gzip, in-browser script evaluation time, JS heap after GC with the registry loaded.
// Alternating runs, fresh page each time, headless Chrome. Not a device measurement.
//   node verification/phaseD2/registry-size.mjs [runs=9]
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const runs = Number(process.argv[2] || 9);
const files = {
  before: execFileSync('git', ['-C', repo, 'show', '849db34:web/current/js/registry/hoja-assets.js']),
  after: fs.readFileSync(path.join(repo, 'web/current/js/registry/hoja-assets.js'))
};
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const res = { before: [], after: [] };
for (let i = 0; i < runs * 2; i++) {
  const which = i % 2 ? 'after' : 'before';
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>r</title>');
  const cdp = await page.context().newCDPSession(page);
  const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize; };
  const h0 = await heap();
  const ms = await page.evaluate((src) => { const t = performance.now(); const s = document.createElement('script'); s.textContent = src; document.head.appendChild(s); const n = window.HOJA_ASSETS.ids().length; return { ms: performance.now() - t, n }; }, files[which].toString('utf8'));
  const h1 = await heap();
  res[which].push({ evalMs: +ms.ms.toFixed(2), ids: ms.n, heapDeltaKB: Math.round((h1 - h0) / 1024) });
  await page.close();
}
await browser.close();
const med = (a) => { const s = [...a].sort((x, y) => x - y); return s[s.length >> 1]; };
const sum = (k) => Object.fromEntries(Object.entries(res).map(([w, r]) => [w, { median: med(r.map((x) => x[k])), range: [Math.min(...r.map((x) => x[k])), Math.max(...r.map((x) => x[k]))] }]));
const out = {
  measuredAt: new Date().toISOString(), runs, env: 'headless Chrome, this machine; compare before/after only',
  bytes: { before: files.before.length, after: files.after.length }, gzip9: { before: zlib.gzipSync(files.before, { level: 9 }).length, after: zlib.gzipSync(files.after, { level: 9 }).length },
  ids: { before: res.before[0].ids, after: res.after[0].ids }, evalMs: sum('evalMs'), heapDeltaKB: sum('heapDeltaKB'), raw: res
};
fs.writeFileSync(path.join(repo, 'verification/phaseD2/registry-size-results.json'), JSON.stringify(out, null, 1) + '\n');
console.log(JSON.stringify({ bytes: out.bytes, gzip9: out.gzip9, ids: out.ids, evalMs: out.evalMs, heapDeltaKB: out.heapDeltaKB }));
