'use strict';
// HOJA 2.0 Phase C — common movement AI primitives for general monsters.
// Ground types (02. 게임 시스템 최종 설계): A 안전 순찰, B 무조건 전진, C 착지 가능 시 능동 점프.
// Plus fly / hover / swim / fixed / float, and dispositions
// (indifferent · aggressive · evasive · chase). Existing per-type modules keep
// their own update(); these primitives reuse the scene's existing helpers
// (ledgeAhead / shouldTurnAround) and add only what was missing.
// Terrain queries go through scene.enemyTerrain (bridged in arcade.html):
//   supports(x,y) static surface at (x,y) · water(x,y) any water at point · swimZones[]
window.HOJA_ENEMY_AI = (() => {
  const GRAVITY = 900;
  const grounded = (b) => b.blocked.down || b.touching.down;

  // C-type: is there a safe landing within a leap ahead? Scans the gap for a
  // supporting surface not lower than `drop` px and not in water.
  function safeLanding(scene, e, dir, o = {}) {
    const T = scene.enemyTerrain, b = e.bodyObj.body;
    const reach = o.reach ?? 96, rise = o.rise ?? 56, drop = o.drop ?? 96, step = 8;
    const half = b.width / 2 - 2;
    for (let d = b.width + 4; d <= reach; d += step) {
      const x = e.bodyObj.x + dir * d;
      for (let y = b.bottom - rise; y <= b.bottom + drop; y += 4) {
        // the whole body must stand on the landing surface, out of water
        if (T.supports(x - half, y) && T.supports(x + half, y) && !T.water(x, y - 4)) return { x, y, dx: d, dy: y - b.bottom };
      }
    }
    return null;
  }
  // Velocity for a ballistic leap reaching dx horizontally, landing dy below (negative = above).
  function leapVelocity(dx, dy, o = {}) {
    const apex = Math.max(o.minApex ?? 40, -dy + 28);
    const vy = -Math.sqrt(2 * GRAVITY * apex);
    const tUp = -vy / GRAVITY, tDown = Math.sqrt(2 * Math.max(1, apex + dy) / GRAVITY);
    return { vx: dx / (tUp + tDown), vy };
  }
  function wallAhead(e, dir) { const b = e.bodyObj.body; return (dir < 0 && b.blocked.left) || (dir > 0 && b.blocked.right); }
  function rangeEdge(e, dir) { return (dir < 0 && e.bodyObj.x <= e.min) || (dir > 0 && e.bodyObj.x >= e.max); }

  // A: patrol and turn at walls, range limits and ledges (existing scene helper).
  function groundA(scene, e, speed) {
    const b = e.bodyObj.body; b.setAllowGravity(true); b.setAccelerationY(GRAVITY);
    if (grounded(b) && scene.shouldTurnAround(e)) e.dir *= -1;
    b.setVelocityX(e.dir * speed); e.faceDir = e.dir;
  }
  // B: always forward; turns only at walls; falls off ledges (approved).
  function groundB(scene, e, speed) {
    const b = e.bodyObj.body; b.setAllowGravity(true); b.setAccelerationY(GRAVITY);
    if (wallAhead(e, e.dir)) e.dir *= -1;
    b.setVelocityX(e.dir * speed); e.faceDir = e.dir;
  }
  // C: walks; at a ledge or wall leaps when a safe landing exists, else turns.
  function groundC(scene, e, speed, o = {}) {
    const b = e.bodyObj.body; b.setAllowGravity(true); b.setAccelerationY(GRAVITY);
    // The leap frame still reports the old ground contact: ignore it briefly.
    if (!grounded(b) || scene.time.now - (e.aiLeapAt || -1e9) < 120) { if (scene.time.now - (e.aiLeapAt || -1e9) >= 120) e.aiAir = true; if (e.aiLeapVX) b.setVelocityX(e.dir * e.aiLeapVX); return; }
    if (e.aiAir) { e.aiAir = false; e.aiLeapVX = 0; b.setVelocityX(0); e.aiLandAt = scene.time.now; }
    if (scene.time.now - (e.aiLandAt || 0) < (o.landPauseMs ?? 120)) return;
    const blocked = wallAhead(e, e.dir) || scene.ledgeAhead(e, e.dir);
    if (blocked || o.alwaysLeap) {
      const land = safeLanding(scene, e, e.dir, o);
      if (land) { const v = leapVelocity(land.dx, land.dy, o); b.setVelocity(e.dir * v.vx, v.vy); e.aiAir = true; e.aiLeapAt = scene.time.now; e.aiLeapVX = v.vx; e.aiLeaps = (e.aiLeaps || 0) + 1; e.faceDir = e.dir; return; }
      if (blocked) e.dir *= -1;
    } else if (rangeEdge(e, e.dir)) e.dir *= -1;
    b.setVelocityX(o.alwaysLeap ? 0 : e.dir * speed); e.faceDir = e.dir;
  }
  // Fly: no gravity, straight velocity (vx, vy).
  function fly(scene, e, vx, vy = 0) {
    const b = e.bodyObj.body; b.setAllowGravity(false); b.setAcceleration(0, 0); b.setVelocity(vx, vy);
    if (vx) e.faceDir = Math.sign(vx);
  }
  // Hover: keeps `height` px above the ground below, descends at constant speed when
  // ground drops, never free-falls and never enters water or a bottomless gap (turns).
  function hover(scene, e, speed, o = {}) {
    const T = scene.enemyTerrain, b = e.bodyObj.body;
    const height = o.height ?? 6, descend = o.descend ?? 70, look = b.width / 2 + 6;
    b.setAllowGravity(false); b.setAcceleration(0, 0);
    const groundUnder = (x) => { for (let y = b.bottom - 40; y <= b.bottom + (o.scan ?? 160); y += 2) { if (T.water(x, y)) return { water: true, y }; if (T.supports(x, y)) return { y }; } return null; };
    const ahead = groundUnder(e.bodyObj.x + e.dir * look);
    if (!ahead || ahead.water || wallAhead(e, e.dir) || rangeEdge(e, e.dir)) e.dir *= -1;
    const under = groundUnder(e.bodyObj.x);
    let vy = 0;
    if (under && !under.water) {
      const want = under.y - height;
      vy = b.bottom < want - 1 ? Math.min(descend, (want - b.bottom) * 8) : b.bottom > want + 1 ? -Math.min(descend, (b.bottom - want) * 8) : 0;
    }
    b.setVelocity(e.dir * speed, vy); e.faceDir = e.dir;
    e.aiHoverGap = under ? Math.round(under.y - b.bottom) : null;
  }
  // Swim: stays inside its swim zone; turns at zone edges; gentle bob.
  function swim(scene, e, speed, o = {}) {
    const b = e.bodyObj.body; b.setAllowGravity(false); b.setAcceleration(0, 0);
    const z = e.aiZone || (e.aiZone = (scene.enemyTerrain.swimZones || []).find((q) => e.bodyObj.x >= q.x && e.bodyObj.x < q.x + q.width && e.bodyObj.y >= q.y - 8 && e.bodyObj.y < q.y + q.height));
    if (!z) { b.setVelocity(0, 0); e.aiOutOfWater = true; return; }
    const pad = b.width / 2 + 2;
    if (e.bodyObj.x <= z.x + pad) e.dir = 1; else if (e.bodyObj.x >= z.x + z.width - pad) e.dir = -1;
    if (wallAhead(e, e.dir)) e.dir *= -1;
    const top = z.y + b.height / 2 + 6, bottom = z.y + z.height - b.height / 2 - 2;
    const want = Math.max(top, Math.min(bottom, e.baseSwimY ?? (e.baseSwimY = e.bodyObj.y)));
    const bob = Math.sin((scene.time.now / 600) + (e.phase || 0)) * (o.bob ?? 10);
    b.setVelocity(e.dir * speed, ((want + bob) - e.bodyObj.y) * 3);
    e.faceDir = e.dir;
  }
  function fixed(scene, e) { const b = e.bodyObj.body; b.setVelocityX(0); if (b.allowGravity) b.setAccelerationY(GRAVITY); }

  // Dispositions: returns desired horizontal direction or 0 (no override).
  function sense(scene, e, radius = 150, vertical = 80) {
    const px = scene.playerBody.x, py = scene.playerBody.body.bottom;
    const dx = px - e.bodyObj.x, dy = py - e.bodyObj.body.bottom;
    return { dx, dy, near: Math.abs(dx) < radius && Math.abs(dy) < vertical, toward: dx < 0 ? -1 : 1 };
  }
  // Evasive flight from Hoja respects ledges unless the type may fall while fleeing.
  function flee(scene, e, speed, mayFall) {
    const s = sense(scene, e), away = -s.toward, b = e.bodyObj.body;
    e.dir = away; e.faceDir = s.toward;
    b.setVelocityX(!mayFall && scene.ledgeAhead(e, away) ? 0 : away * speed);
  }

  return Object.freeze({ GRAVITY, grounded, safeLanding, leapVelocity, groundA, groundB, groundC, fly, hover, swim, fixed, sense, flee, wallAhead });
})();
