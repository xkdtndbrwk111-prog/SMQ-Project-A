'use strict';
// Phase C — representative monsters for monster-lab (TEST BUILD ONLY, never shipped).
// Each one exercises a common movement type / combat case using ONLY the shared
// systems: HOJA_ENEMY_AI (movement), HOJA_COMBAT via scene.monsterHit (combat),
// catalog values (HP / weight / immunity), scene activation and death handling.
// Their individual AI (punch patterns, attacks, gimmicks) is NOT the approved final AI.
window.HOJA_MONSTER_PREVIEW = (() => {
  const AI = window.HOJA_ENEMY_AI;
  const base = 'monster-lab/assets/';
  // [key, file, frameW, frameH]
  const SHEETS = [
    ['pvNeroRoll', 'rolling_nero/rolling.png', 16, 16], ['pvNeroBurst', 'rolling_nero/death_burst.png', 48, 48],
    ['pvGrizWalk', 'grizzly/walking.png', 48, 32], ['pvGrizHurt', 'grizzly/hurt.png', 48, 32], ['pvGrizDeath', 'grizzly/death.png', 48, 32],
    ['pvDiverSwim', 'diver/swimming.png', 16, 16], ['pvDiverHurt', 'diver/hurt.png', 16, 16],
    ['pvDaikonHop', 'daikon/hopping.png', 16, 32], ['pvDaikonHurt', 'daikon/hurt.png', 16, 32],
    ['pvWispIdle', 'wispy_fire/idle.png', 32, 32], ['pvWispWeak', 'wispy_fire/weak.png', 32, 32], ['pvWispDeath', 'wispy_fire/death.png', 32, 32],
    ['pvSpikeyRun', 'spikey_bub/running.png', 16, 16], ['pvSpikeyHurt', 'spikey_bub/hurt.png', 16, 16],
    ['pvBlockyRun', 'blocky_bub/running.png', 16, 16], ['pvBlockyGuard', 'blocky_bub/bumped.png', 16, 16], ['pvBlockyHurt', 'blocky_bub/hurt.png', 16, 16],
    ['pvRedRun', 'big_red/running.png', 32, 32], ['pvRedIdle', 'big_red/idle.png', 32, 32], ['pvRedJump', 'big_red/jumping.png', 32, 32], ['pvRedHurt', 'big_red/hurt.png', 32, 32]
  ];
  const anim = (e, n, every) => Math.floor(e.step / every) % n;
  function playOnce(scene, e, key, frames, ms, done) {
    const spr = e.sprite; spr.setTexture(key, 0); let f = 0;
    scene.time.addEvent({ delay: ms, repeat: frames - 1, callback: () => { f++; if (f < frames) spr.setFrame(f); else done?.(); } });
  }
  const T = {
    ROLLING_NERO: { body: { w: 26, h: 26 }, texture: 'pvNeroRoll', hurtTexture: 'pvNeroRoll', scale: 2, assets: [],
      update(scene, e) { AI.groundB(scene, e, 70); e.sprite.setTexture('pvNeroRoll', anim(e, 6, 5)); },
      playDeath(scene, e) { // approved 8-direction orange burst, display only
        const spr = e.sprite, fx = scene.add.sprite(spr.x, e.bodyObj.y, 'pvNeroBurst', 0).setScale(2).setDepth(12);
        spr.setVisible(false); let f = 0;
        scene.time.addEvent({ delay: 50, repeat: 5, callback: () => { f++; if (f < 6) fx.setFrame(f); else fx.destroy(); } });
        return true; } },
    GRIZZLY: { body: { w: 60, h: 46 }, texture: 'pvGrizWalk', hurtTexture: 'pvGrizHurt', scale: 2, assets: [],
      update(scene, e) {
        const s = AI.sense(scene, e, 200, 90);
        if (s.near) { e.dir = s.toward; e.state = 'CHASE'; } else if (e.state === 'CHASE') e.state = 'IDLE';
        AI.groundA(scene, e, e.state === 'CHASE' ? 95 : 30);
        e.sprite.setTexture('pvGrizWalk', anim(e, 6, e.state === 'CHASE' ? 5 : 10)); },
      playDeath(scene, e) { playOnce(scene, e, 'pvGrizDeath', 3, 160, () => scene.tweens.add({ targets: e.sprite, alpha: 0, delay: 400, duration: 250, onComplete: () => e.sprite.setVisible(false) })); return true; } },
    DIVER: { body: { w: 26, h: 22 }, texture: 'pvDiverSwim', hurtTexture: 'pvDiverHurt', scale: 2, noGravity: true, assets: [],
      update(scene, e) { AI.swim(scene, e, 40); e.sprite.setTexture('pvDiverSwim', anim(e, 4, 8)); } },
    DAIKON: { body: { w: 22, h: 40 }, texture: 'pvDaikonHop', hurtTexture: 'pvDaikonHurt', scale: 2, noGravity: true, assets: [],
      update(scene, e) { AI.hover(scene, e, 45, { height: 6, descend: 70 }); e.sprite.setTexture('pvDaikonHop', anim(e, 2, 12)); } },
    WISPY_FIRE: { body: { w: 26, h: 40 }, texture: 'pvWispIdle', scale: 2, assets: [],
      init(scene, e) { e.state = 'FLICKER'; },
      update(scene, e) { AI.fixed(scene, e); e.sprite.setTexture(e.state === 'WEAK' ? 'pvWispWeak' : 'pvWispIdle', e.state === 'WEAK' ? anim(e, 5, 6) : anim(e, 21, 4)); },
      playDeath(scene, e) { playOnce(scene, e, 'pvWispDeath', 10, 60, () => e.sprite.setVisible(false)); return true; } },
    SPIKEY_BUB: { body: { w: 26, h: 26 }, texture: 'pvSpikeyRun', hurtTexture: 'pvSpikeyHurt', scale: 2, assets: [],
      update(scene, e) { AI.groundA(scene, e, 40); e.sprite.setTexture('pvSpikeyRun', anim(e, 6, 6)); } },
    BLOCKY_BUB: { body: { w: 26, h: 26 }, texture: 'pvBlockyRun', hurtTexture: 'pvBlockyHurt', scale: 2, assets: [],
      init(scene, e) { e.state = 'MOVE'; e.cycleAt = scene.time.now; },
      update(scene, e) { // approved initial values: 3s move / 2s guard
        const c = e.spec.cycle, now = scene.time.now;
        if (!e.labLockState && now - e.cycleAt >= (e.state === 'GUARD' ? c.guardMs : c.moveMs)) { e.state = e.state === 'GUARD' ? 'MOVE' : 'GUARD'; e.cycleAt = now; }
        if (e.state === 'GUARD') { AI.fixed(scene, e); e.sprite.setTexture('pvBlockyGuard', 0); }
        else { AI.groundA(scene, e, 40); e.sprite.setTexture('pvBlockyRun', anim(e, 6, 6)); } } },
    BIG_RED: { body: { w: 34, h: 46 }, texture: 'pvRedIdle', hurtTexture: 'pvRedHurt', scale: 2, assets: [],
      update(scene, e) {
        const s = AI.sense(scene, e, 220, 120);
        if (s.near) e.dir = s.toward;
        AI.groundC(scene, e, s.near ? 70 : 40, { reach: 112, rise: 64, drop: 128 });
        const air = !AI.grounded(e.bodyObj.body);
        e.sprite.setTexture(air ? 'pvRedJump' : 'pvRedRun', air ? (e.bodyObj.body.velocity.y < 0 ? 0 : 1) : anim(e, 3, 7)); } }
  };
  async function install(scene) {
    const todo = SHEETS.filter(([k]) => !scene.textures.exists(k));
    if (todo.length) {
      // The scene loader may still be busy right after a map import; queue and wait for the textures themselves.
      for (const [k, f, w, h] of todo) scene.load.spritesheet(k, base + f, { frameWidth: w, frameHeight: h });
      if (!scene.load.isLoading()) scene.load.start();
      const t0 = Date.now();
      await new Promise((res, rej) => { const k = () => { if (todo.every(([key]) => scene.textures.exists(key))) return res(); if (Date.now() - t0 > 20000) return rej(Error('preview textures')); if (!scene.load.isLoading() && scene.load.list.size) scene.load.start(); setTimeout(k, 50); }; k(); });
    }
    for (const [id, t] of Object.entries(T)) {
      if (!window.HOJA_MONSTER_CATALOG.get(id)) throw Error('preview monster not in catalog: ' + id);
      window.HOJA_ENEMIES.types[id] = Object.assign({ preview: true }, t);
    }
    return Object.keys(T);
  }
  return { install, ids: Object.keys(T) };
})();
