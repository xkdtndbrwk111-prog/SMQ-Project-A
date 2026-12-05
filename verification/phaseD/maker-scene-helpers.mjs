// D-2C stabilisation: shared helpers for Maker Play Test browser tests.
//
// 1. New-scene wait. The game sets the new project (HOJA_V061_STATUS().project)
//    before startStage() restarts the scene, so for a short time the status names
//    the new project while the OLD scene still runs. Waiting for the title alone can
//    read the old scene (Q17 failure) or start input before the new scene exists
//    (Maker switching: hero stop position varied). markScene() tags every display
//    object of the current scene; newScene() then waits until the scene's display
//    list holds none of them (the restart destroyed the old list).
// 2. Position-driven input. Holding keys for wall-clock durations made the hero stop
//    anywhere in x 487-543, across the water map owl's wake distance (|dx| < 150 from
//    x 656, i.e. hero x > 506), so the snapshot state differed per cycle. drive()
//    holds keys until the hero reaches a map position instead.
//
// Test-only instrumentation: exposes the Phaser game object as window.__hojaGame by
// wrapping Game.prototype.step (same hook as verification/phaseD/perf-longrun.mjs).
export async function installGameHook(ctx) {
  await ctx.addInitScript(() => {
    let P;
    Object.defineProperty(window, 'Phaser', { configurable: true, get: () => P, set: (v) => {
      P = v;
      try { const st = v.Game.prototype.step; v.Game.prototype.step = function (...a) { window.__hojaGame = this; return st.apply(this, a); }; } catch {}
    } });
  });
}

const SCENE = 'window.__hojaGame && window.__hojaGame.scene.getScenes(true)[0]';

// Tag the current scene's display objects (call right before starting a new load).
export async function markScene(game) {
  if (!game) return;
  await game.evaluate(`(() => { const s = ${SCENE}; if (s) for (const o of s.children.list) o.__hojaStaleScene = true; return true; })()`);
}

// Wait until a scene created after markScene() is running and `extra` (a function
// source evaluated in the page, returning truthy) holds.
export async function newScene(game, extra = '() => true', arg = null, timeout = 60000) {
  await game.waitForFunction(([sceneExpr, extraSrc, a]) => {
    const s = (0, eval)(sceneExpr);
    if (!s || !s.children || !s.children.list.length) return false;
    if (s.children.list.some((o) => o.__hojaStaleScene)) return false;
    return !!(0, eval)('(' + extraSrc + ')')(a);
  }, [SCENE, extra, arg], { timeout });
}

const heroX = (game) => game.evaluate(() => window.HOJA_TEST_PROBE.state());

// Hold `key` until the hero's x reaches `x` (polls the game state, so the result
// does not depend on frame timing), with a wall-clock safety limit.
export async function holdUntil(game, key, x, { limitMs = 8000, grounded = false } = {}) {
  await game.keyboard.down(key);
  const t0 = Date.now();
  try {
    for (;;) {
      const s = await heroX(game);
      if (s && s.x >= x && (!grounded || s.grounded)) return s;
      if (Date.now() - t0 > limitMs) throw Error(`hero did not reach x ${x} (at ${s && s.x})`);
      await game.waitForTimeout(10);
    }
  } finally { await game.keyboard.up(key); }
}

// Wait until the hero has stopped: zero velocity on 3 consecutive polls (in a water
// area the hero is not "grounded", so velocity is the condition).
export async function settle(game, limitMs = 5000) {
  const t0 = Date.now(); let still = 0;
  for (;;) {
    const s = await heroX(game);
    still = s && s.vx === 0 && s.vy === 0 ? still + 1 : 0;
    if (still >= 3) return s;
    if (Date.now() - t0 > limitMs) throw Error('hero did not settle ' + JSON.stringify(s));
    await game.waitForTimeout(20);
  }
}

// Run right with jumps at map positions and release at `stopX`; then wait until the
// hero has stopped. `strict` throws if a position is not reached (the snapshot map);
// otherwise a blocked run (e.g. a death on a map with enemies) just ends at the limit.
export async function runRight(game, { jumps = [], stopX, strict = false, limitMs = 6000 }) {
  const t0 = Date.now(); const reached = [];
  const until = async (x) => {
    for (;;) {
      const s = await heroX(game);
      if (s && s.x >= x) { reached.push(s.x); return true; }
      if (Date.now() - t0 > limitMs) { if (strict) throw Error(`hero did not reach x ${x} (at ${s && s.x})`); reached.push(null); return false; }
      await game.waitForTimeout(10);
    }
  };
  await game.keyboard.down('KeyD');
  try {
    for (const j of jumps) {
      if (j.atX != null && !(await until(j.atX))) return { reached, stopped: null };
      await game.keyboard.down('Period'); await game.waitForTimeout(j.holdMs); await game.keyboard.up('Period');
    }
    if (!(await until(stopX))) return { reached, stopped: null };
  } finally { await game.keyboard.up('KeyD'); }
  return { reached, stopped: strict ? await settle(game) : await settle(game).catch(() => null) };
}
