// B-9: build-time single atlas for the 21 approved Hoja layer PNGs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { decodePng } from '../../tools/assets/png.mjs';
import { buildHojaAtlas } from '../../tools/assets/hoja_atlas.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

test('B-9 atlas: every region is pixel-identical to its hash-locked source; deterministic; only the atlas ships', () => {
  const lock = JSON.parse(fs.readFileSync(path.join(repo, 'tools/assets/general-assets.lock.json'), 'utf8'));
  for (const dist of ['dist-current', 'dist-current-test']) {
    const dir = path.join(repo, dist, 'assets/hoja');
    const files = fs.readdirSync(dir, { recursive: true }).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();
    assert.deepEqual(files, ['hoja-layers.json', 'hoja-layers.png'], `${dist}: only the atlas ships`);
    const atlas = decodePng(fs.readFileSync(path.join(dir, 'hoja-layers.png')));
    const map = JSON.parse(fs.readFileSync(path.join(dir, 'hoja-layers.json'), 'utf8'));
    assert.equal(Object.keys(map.regions).length, 21);
    let pixels = 0, alphaKinds = new Set();
    for (const f of lock.files) {
      const src = fs.readFileSync(path.join(repo, 'web/current', f.dest));
      assert.equal(sha(src), f.sha256, 'source still matches lock: ' + f.dest);
      const img = decodePng(src);
      const key = f.dest.replace('assets/hoja/', '').replace('eyes/default/', 'eyes/').replace('eyes/patterns/', 'pattern/').replace(/\.png$/, '');
      const r = map.regions[key]; assert.ok(r, 'region for ' + key);
      assert.deepEqual([r.w, r.h], [img.width, img.height], key + ' size');
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        const s = (y * img.width + x) * 4, a = ((r.y + y) * atlas.width + r.x + x) * 4;
        for (let c = 0; c < 4; c++) assert.equal(atlas.rgba[a + c], img.rgba[s + c], `${key} pixel ${x},${y} channel ${c}`);
        alphaKinds.add(img.rgba[s + 3]); pixels++;
      }
    }
    console.log(dist, 'atlas', atlas.width + 'x' + atlas.height, 'pixels compared', pixels, 'alpha values', [...alphaKinds].sort((a, b) => a - b).join(','));
  }
  const a = buildHojaAtlas(path.join(repo, 'web/current')), b = buildHojaAtlas(path.join(repo, 'web/current'));
  assert.equal(sha(a.png), sha(b.png), 'deterministic');
  assert.equal(sha(a.png), sha(fs.readFileSync(path.join(repo, 'dist-current/assets/hoja/hoja-layers.png'))), 'shipped atlas = fresh pack');
});
