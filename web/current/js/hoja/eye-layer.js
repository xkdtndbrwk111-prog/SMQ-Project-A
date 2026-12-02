'use strict';
// HOJA 2.0 Phase B — Hoja body + independent eye layer.
//
// Approved canon (HOJA-GAME-ASSETS registry/hoja_eye_layers.json, 2026-12-01):
//   eyeless body sheets + transparent eye/expression pixels only. The former
//   "paint the eyes over with body colour, then redraw" overlay is retired.
// Lighting: body frames keep their texture keys (hoja_<GROUP>_<i>) and the eye
// atlases are named hoja_eyes_<GROUP>, so the game's existing
// recolorHojaCanvases() applies the SAME palette transform to both, once per
// band change (no per-frame texture upload).
// Emissive extension: a texture flagged __hojaEmissive is skipped by
// environment recolouring (reserved for future self-lit layers such as
// factory-blackout robot eyes). Hoja's eyes are NOT emissive.
window.HOJA_EYE_LAYER = (() => {
  const SIZE = 64, PATTERN = 8, PATTERN_ANCHOR_X = 2;
  // Game animation group -> approved asset motion name. SLEEP keeps its original art.
  const GROUPS = Object.freeze({ IDLE: 'idle', WALK: 'walk', RUN: 'run', JUMP: 'jump', SIT: 'sit', break: 'break' });
  const EXPRESSIONS = Object.freeze(['straight face2', 'straight face copy', 'smile', 'angry', 'twinkle1', 'twinkle2', 'twinkle3', 'close eye', 'heart']);
  const ROWS = Object.freeze(['default', ...EXPRESSIONS]);
  const file = (name) => name.replace(/ /g, '_');
  // B-9: all approved layer PNGs arrive as ONE lossless build atlas + region map.
  const bodyKey = (m) => 'body/' + m, eyesKey = (m) => 'eyes/' + m, patternKey = (e) => 'pattern/' + file(e);
  const atlasKey = (group) => 'hoja_eyes_' + group;
  const frameName = (i, expr) => i + ':' + (expr || 'default');

  function preload(scene) {
    scene.load.image('hojaLayers', 'assets/hoja/hoja-layers.png');
    scene.load.json('hojaLayersMap', 'assets/hoja/hoja-layers.json');
  }
  /** Region of the build atlas: { img, x, y, w, h }. */
  const source = (scene, key) => {
    const img = scene.textures.exists('hojaLayers') && scene.textures.get('hojaLayers').getSourceImage();
    const r = scene.cache.json.get('hojaLayersMap')?.regions?.[key];
    if (!img || !img.width || !r) throw new Error('Hoja layer source missing: ' + key);
    return { img, x: r.x, y: r.y, w: r.w, h: r.h };
  };
  const pixels = (img, sx, sy, w, h) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, sx, sy, w, h, 0, 0, w, h);
    return ctx.getImageData(0, 0, w, h);
  };
  /** Eyeless body frame canvas (approved sheet). */
  function bodyCanvas(scene, group, i) {
    const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const b = source(scene, bodyKey(GROUPS[group]));
    ctx.drawImage(b.img, b.x + i * SIZE, b.y, SIZE, SIZE, 0, 0, SIZE, SIZE);
    return c;
  }
  /** Per-frame eye anchor = top-left of the default eye pixels (registry definition). */
  function anchors(scene, group, frames) {
    const e = source(scene, eyesKey(GROUPS[group])), out = [];
    for (let i = 0; i < frames; i++) {
      const d = pixels(e.img, e.x + i * SIZE, e.y, SIZE, SIZE).data; let x0 = Infinity, y0 = Infinity;
      for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) if (d[(y * SIZE + x) * 4 + 3]) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); }
      out.push(Number.isFinite(x0) ? [x0, y0] : null);
    }
    return out;
  }
  /** Build hoja_eyes_<GROUP>: rows = default + 9 expressions, columns = frames. */
  function buildAtlas(scene, group, frames) {
    const key = atlasKey(group);
    if (scene.textures.exists(key)) return key;
    const c = document.createElement('canvas'); c.width = frames * SIZE; c.height = ROWS.length * SIZE;
    const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
    const de = source(scene, eyesKey(GROUPS[group]));
    ctx.drawImage(de.img, de.x, de.y, frames * SIZE, SIZE, 0, 0, frames * SIZE, SIZE);
    const a = anchors(scene, group, frames);
    EXPRESSIONS.forEach((e, r) => {
      const pr = source(scene, patternKey(e)), patch = pixels(pr.img, pr.x, pr.y, PATTERN, PATTERN).data;
      const out = ctx.createImageData(frames * SIZE, SIZE);
      for (let i = 0; i < frames; i++) {
        if (!a[i]) continue;
        for (let y = 0; y < PATTERN; y++) for (let x = 0; x < PATTERN; x++) {
          const s = (y * PATTERN + x) * 4; if (!patch[s + 3]) continue;
          const xx = a[i][0] + x - PATTERN_ANCHOR_X, yy = a[i][1] + y;
          if (xx < 0 || yy < 0 || xx >= SIZE || yy >= SIZE) continue;
          const d = (yy * frames * SIZE + i * SIZE + xx) * 4;
          out.data[d] = patch[s]; out.data[d + 1] = patch[s + 1]; out.data[d + 2] = patch[s + 2]; out.data[d + 3] = patch[s + 3];
        }
      }
      ctx.putImageData(out, 0, (r + 1) * SIZE);
    });
    const tex = scene.textures.addCanvas(key, c);
    if (!tex) throw new Error('Hoja eye atlas failed: ' + key);
    addFrames(tex, frames);
    tex.__hojaEmissive = false;
    if (tex.setFilter && Phaser.Textures?.FilterMode) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    buildComposites(scene, group, frames);
    return key;
  }
  /** Body+eye composite atlas, same frame names. Translucent duplicates (swim
   *  ghost at .38, lamp copy at k) must be ONE layer: two stacked translucent
   *  sprites would leak eyeless-body skin into the eyes by k*(1-k).
   *  hoja_comp_<G>: recoloured with the scene palette like every hoja_ canvas.
   *  hojaLamp_<G>: daylight original (no hoja_ prefix: never recoloured). */
  function buildComposites(scene, group, frames) {
    const make = (key) => {
      if (scene.textures.exists(key)) return;
      const eyes = scene.textures.get(atlasKey(group)).getSourceImage(), body = source(scene, bodyKey(GROUPS[group]));
      const c = document.createElement('canvas'); c.width = frames * SIZE; c.height = ROWS.length * SIZE;
      const ctx = c.getContext('2d'); ctx.imageSmoothingEnabled = false;
      for (let r = 0; r < ROWS.length; r++) ctx.drawImage(body.img, body.x, body.y, frames * SIZE, SIZE, 0, r * SIZE, frames * SIZE, SIZE);
      ctx.drawImage(eyes, 0, 0);
      const tex = scene.textures.addCanvas(key, c); addFrames(tex, frames);
      if (tex.setFilter && Phaser.Textures?.FilterMode) tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
    };
    make('hoja_comp_' + group); make('hojaLamp_' + group);
  }
  function addFrames(tex, frames) {
    ROWS.forEach((e, r) => { for (let i = 0; i < frames; i++) tex.add(frameName(i, e === 'default' ? null : e), 0, i * SIZE, r * SIZE, SIZE, SIZE); });
  }
  /** Flip-safe crop shared by the body and its eyes: Phaser mirrors crop
   *  geometry and UVs on flip; keep the world-space edge and matching pixels. */
  function applyCrop(sprite, x, y, cw, ch) {
    sprite.__hojaCrop = [x, y, cw, ch];
    sprite.setCrop(Math.max(0, x), Math.max(0, y), Math.max(0, cw), Math.max(0, ch));
    const uv = { u0: sprite._crop.u0, u1: sprite._crop.u1, v0: sprite._crop.v0, v1: sprite._crop.v1 };
    if (sprite.flipX) x = SIZE - x - cw; if (sprite.flipY) y = SIZE - y - ch;
    sprite.setCrop(Math.max(0, x), Math.max(0, y), Math.max(0, cw), Math.max(0, ch));
    Object.assign(sprite._crop, uv);
  }
  const parse = (key) => { const m = /^hoja_(IDLE|WALK|RUN|JUMP|SIT|break)_(\d+)(__caveDay)?$/.exec(key || ''); return m ? { group: m[1], i: Number(m[2]) } : null; };

  /**
   * Attach eye sprites to the scene's Hoja and its duplicates.
   * opts.expression(now) -> expression name or null (default eyes).
   * opts.originalPixels: Map used by recolorHojaCanvases (daylight source).
   */
  function attach(scene, opts) {
    if (typeof scene.hojaEyeLayerCleanup === 'function') scene.hojaEyeLayerCleanup();
    const main = scene.add.sprite(0, 0, atlasKey('IDLE'), frameName(0)).setOrigin(.5, 61 / 64).setVisible(false);
    scene.hojaEye = main;
    let disposed = false;
    const onUpdate = () => {
      if (disposed) return;
      const h = scene.hoja, parsed = parse(h?.texture?.key);
      // hojaEyeExpressionOverride: review/test hook (undefined = normal rules, null = default eyes).
      const expr = !parsed ? null : scene.hojaEyeExpressionOverride !== undefined ? scene.hojaEyeExpressionOverride : opts.expression(performance.now());
      // 1. Real Hoja: eyeless body + independent eye sprite (approved canon).
      if (!h || !h.active || !h.visible || !parsed) { if (main.visible) main.setVisible(false); }
      else {
        const key = atlasKey(parsed.group), frame = frameName(parsed.i, expr);
        if (main.texture.key !== key || main.frame.name !== frame) main.setTexture(key, frame);
        main.setPosition(h.x, h.y).setFlip(h.flipX, h.flipY).setScale(h.scaleX, h.scaleY).setRotation(h.rotation)
          .setOrigin(h.originX, h.originY).setAlpha(h.alpha).setScrollFactor(h.scrollFactorX, h.scrollFactorY).setDepth(h.depth + .005);
        if (h.isCropped && h.__hojaCrop) applyCrop(main, ...h.__hojaCrop); else if (main.isCropped) main.setCrop();
        if (!main.visible) main.setVisible(true);
      }
      // 2. Translucent duplicates: single composite frame of the same pose.
      const dup = (sprite, prefix) => {
        const d = parse(sprite?.texture?.key) || (sprite && /^(hoja_comp_|hojaLamp_)/.test(sprite.texture.key) && parsed);
        // Skip a destroyed duplicate (no scene): a restarted scene may still hold a stale reference.
        if (!sprite || !sprite.scene || !d) return;
        const key = prefix + d.group, frame = frameName(d.i, expr);
        if (sprite.texture.key !== key || sprite.frame.name !== frame) sprite.setTexture(key, frame);
        // A texture switch recomputes crop UVs: re-apply the owner's clip (e.g. swim ghost).
        if (sprite.__hojaClip) applyCrop(sprite, ...sprite.__hojaClip); else if (sprite.isCropped) sprite.setCrop();
      };
      dup(scene.lampHero, 'hojaLamp_');
      dup(scene.hojaSwimGhost, 'hoja_comp_');
    };
    const cleanup = () => {
      if (disposed) return; disposed = true;
      scene.events.off('postupdate', onUpdate); scene.events.off('shutdown', cleanup); scene.events.off('destroy', cleanup);
      if (main.active) main.destroy();
      if (scene.hojaEyeLayerCleanup === cleanup) scene.hojaEyeLayerCleanup = null;
    };
    scene.hojaEyeLayerCleanup = cleanup;
    scene.hojaEyeLayerUpdate = onUpdate;
    scene.events.on('postupdate', onUpdate);
    scene.events.once('shutdown', cleanup); scene.events.once('destroy', cleanup);
    return { main, update: onUpdate };
  }
  return Object.freeze({ applyCrop, SIZE, GROUPS, EXPRESSIONS, ROWS, atlasKey, frameName, preload, bodyCanvas, anchors, buildAtlas, attach, parse });
})();
