// Regression for the swim wall double-correction (arcade.html swim clamp).
// Before the fix Hoja bounced 2-5 px off the LEFT wall for ~0.5 s while still
// pushing into it, which made maker-water-exit fail intermittently.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('swimming into either wall settles without bouncing back', () => {
  const out = execFileSync(process.execPath, [fileURLToPath(new URL('./diag-water-left-wall.mjs', import.meta.url)), '3'], { encoding: 'utf8', timeout: 300000 });
  for (const r of JSON.parse(out)) {
    assert.ok(r.leftMax <= 186.01, `left wall: never pushed back past the clamp (max ${r.leftMax})`);
    assert.ok(r.rightSpan !== null && r.rightSpan < 1, `right wall stable (span ${r.rightSpan})`);
    assert.ok(r.leftBlockedFrames >= r.leftFrames - 2, `left wall blocked almost immediately (${r.leftBlockedFrames}/${r.leftFrames})`);
  }
});
