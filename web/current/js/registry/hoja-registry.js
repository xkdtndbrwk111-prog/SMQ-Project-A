'use strict';
// HOJA 2.0 common registry (Phase A). Loaded by BOTH the game (arcade.html) and
// the Maker. It is the single source for: Maker-placeable enemy types, gimmick
// placement presets, map themes, and the implementation/licensing status of
// everything the asset repository contains but the game does not run yet.
//
// What this file is NOT the source of:
//  - gimmick value ranges and fallback defaults -> js/gimmicks/model.js (normalize)
//  - per-enemy AI/physics bodies               -> js/enemies/<type>.js
// It references those modules by id instead of copying their values.
//
// `asset` paths are relative to the private HOJA-GAME-ASSETS repository and are
// verified by tools/registry/check_registry.mjs (hash-identical to the game's
// embedded copy where the game already ships the image). Nothing here makes the
// browser contact that repository.
//
// Status vocabulary (never upgrade a status without a passing browser test):
//   implemented   — runs in the game AND placeable in the Maker
//   graphics_only — approved graphics registered, no game behaviour yet
//   planned       — named in the design, no approved graphics linked yet
//   local_dev     — usable only with a locally installed restricted pack
window.HOJA_REGISTRY = (() => {
  const SCHEMA = 'hoja-common-registry-v1';
  const STATUSES = ['implemented', 'graphics_only', 'planned', 'local_dev'];
  const C = 'graphics/characters/';

  // ----- Ground connection atlas (shared by every ground theme) -------------
  // Contract of js/world/ground-autotile.js fromRectangles().pieces(): each 16px
  // world cell is assembled from four 8x8 quadrants taken from these atlas
  // cells, chosen from the 8 neighbours. Enumerated from the algorithm itself
  // (all 256 neighbourhoods) plus the hash-selected soil variants.
  const GROUND_ATLAS = {
    schema: 'hoja-ground-atlas-v1', tile: 16, quadrant: 8, columns: 17, rows: 7, width: 272, height: 112,
    cells: {
      '4,1': { use: '윗면(평지)', quadrants: 'TL TR BL BR' }, '3,1': { use: '윗면 왼쪽 모서리', quadrants: 'TL BL' }, '5,1': { use: '윗면 오른쪽 모서리', quadrants: 'TR BR' },
      '3,2': { use: '왼쪽 벽', quadrants: 'TL BL' }, '5,2': { use: '오른쪽 벽', quadrants: 'TR BR' },
      '4,2': { use: '내부 흙 변형 1', quadrants: 'TL TR BL BR' }, '4,3': { use: '내부 흙 변형 2', quadrants: 'TL TR BL BR' }, '4,4': { use: '내부 흙 변형 3', quadrants: 'TL TR BL BR' }, '4,5': { use: '내부 흙 변형 4', quadrants: 'TL TR BL BR' },
      '3,6': { use: '아랫면 왼쪽 모서리', quadrants: 'BL' }, '4,6': { use: '아랫면', quadrants: 'BL BR' }, '5,6': { use: '아랫면 오른쪽 모서리', quadrants: 'BR' },
      '3,3': { use: '안쪽 모서리(왼쪽 위가 빈 곳)', quadrants: 'TL' }, '5,3': { use: '안쪽 모서리(오른쪽 위가 빈 곳)', quadrants: 'TR' },
      '6,3': { use: '왼쪽에 더 높은 벽이 붙은 바닥', quadrants: 'TL BL' }, '2,3': { use: '오른쪽에 더 높은 벽이 붙은 바닥', quadrants: 'TR BR' },
      '9,3': { use: '1칸 높이 띠: 왼쪽 끝', quadrants: 'TL BL' }, '10,3': { use: '1칸 높이 띠: 중간(왼쪽 절반)', quadrants: 'TL BL' },
      '12,3': { use: '1칸 높이 띠: 중간(오른쪽 절반)', quadrants: 'TR BR' }, '13,3': { use: '1칸 높이 띠: 오른쪽 끝', quadrants: 'TR BR' },
      '15,3': { use: '1×1 단독 블록', quadrants: 'TL TR BL BR' }
    }
  };

  // ----- Map themes -------------------------------------------------------
  // engine: key in js/world/themes.js used for physics/weather/water internals.
  // skin:   optional visual skin drawn by the Maker and the game in place of
  //         the engine theme's terrain/background art.
  const themes = {
    grassland: { label: '초원', engine: 'grassland', status: 'implemented', distribution: 'release' },
    autumn:    { label: '가을', engine: 'autumn',    status: 'implemented', distribution: 'release' },
    tropics:   { label: '열대', engine: 'tropics',   status: 'implemented', distribution: 'release' },
    winter:    { label: '겨울', engine: 'winter',    status: 'implemented', distribution: 'release' },
    cave:      { label: '동굴', engine: 'cave',      status: 'implemented', distribution: 'release' },
    industrial: {
      label: '공장', engine: 'grassland', status: 'local_dev', distribution: 'restricted_local_only',
      // E-1 (2026-12-05): terrain and background come from the approved HOJA
      // Factory v0.39 graphics (asset registry pack 'factory', restricted_local,
      // release licence not yet classified). The third-party interim tiles are
      // no longer used by this skin (the 'industrial' pack still backs the
      // Maker "공장 장식" decor stamps below until those are retired).
      requiresPack: 'factory',
      skin: {
        // Logical asset IDs only (resolved through window.HOJA_ASSETS), so the
        // engine, Maker and saved project JSON never name a file.
        pack: 'factory', sky: '#2d3440',
        // HOJA factory materials (IDs are permanent; saved as map.industrialTerrainSet).
        // Same four IDs and meaning as before E-1: old maps load unchanged.
        terrainSets: ['steel', 'hazard', 'rust', 'girder'],
        terrainSetLabels: { steel: '기본 청회색 철제', hazard: '안전 경고선', rust: '녹슨 철제', girder: '철골 구조' },
        defaultTerrainSet: 'steel',
        // Ground uses the SAME connection system as the seasonal themes
        // (js/world/ground-autotile.js, GROUND_ATLAS below): one 272x112 sheet
        // per material in that atlas layout. Collision is unchanged (terrain
        // rectangles on the 16px grid); only the picture differs.
        groundAtlasId: 'factory:variant/industrial_ground_{set}',
        // One-way platform strip: v0.39 left/right end pieces + middle tile.
        platformIds: {
          left: 'factory:variant/industrial_platform_{set}_left',
          mid: 'factory:scene/{set}',
          right: 'factory:variant/industrial_platform_{set}_right'
        },
        platformPieces: ['left', 'mid', 'right'],
        // Parallax background variants (v0.39 scene manifest `backgroundVariants`).
        // Per-map choice is a later step (no Maker field yet): every map uses
        // `defaultBackground`. Layer order = far -> near.
        defaultBackground: 'mixed',
        backgrounds: {
          mixed:   { label: '기존 종합 공장', layers: ['factory:scene/parallax_far', 'factory:scene/parallax_machines', 'factory:scene/parallax_supports'] },
          pipe:    { label: '배관 정비 구역', layers: ['factory:scene/pipe_far', 'factory:scene/pipe_machines', 'factory:scene/pipe_supports'] },
          power:   { label: '발전 설비 구역', layers: ['factory:scene/power_far', 'factory:scene/power_machines', 'factory:scene/power_supports'] },
          furnace: { label: '용광로 구역', layers: ['factory:scene/furnace_far', 'factory:scene/furnace_machines', 'factory:scene/furnace_supports'] }
        },
        // TEST VALUES — the only place they are written. Horizontal parallax
        // ratio per layer relative to terrain (terrain = 1.00, i.e. 100%).
        // Source: Notion 04 (v0.39) test values 15/35/62/100% = scene manifest
        // controls.parallax. Not a confirmed design value; vertical parallax is
        // not designed, so layers stay vertically fixed (factor 0).
        parallaxTest: { status: 'test_value', x: [0.15, 0.35, 0.62], terrain: 1, y: [0, 0, 0] }
      }
    }
  };

  // ----- Map time of day (Maker map field `timeOfDay`) ---------------------
  // band = the game's existing palette band (0 day, 8 sunset, 16 night).
  // 'auto' (or absent) keeps the timer-driven day -> sunset -> night cycle.
  // Caves are always dark (band 16) regardless of this setting.
  const timesOfDay = {
    auto:   { label: '자동(시간 흐름)', band: null },
    day:    { label: '낮', band: 0 },
    sunset: { label: '석양', band: 8 },
    night:  { label: '밤', band: 16 }
  };
  function resolveTimeOfDay(raw) {
    const id = raw === undefined || raw === null || raw === '' ? 'auto' : raw;
    if (!timesOfDay[id]) throw Error(`지원하지 않는 시간대입니다: ${id}`);
    return { id, band: timesOfDay[id].band };
  }

  // ----- Restricted third-party packs -------------------------------------
  // Mirrors HOJA-GAME-ASSETS licenses/local_only.json. Never shipped.
  const packs = {
    industrial: {
      label: '공장·산업 타일셋 (제3자 제한 에셋)',
      sources: [
        { id: 'factory', file: 'Pixel_Platformer_Factory_and_Industrial_Tileset_v1.0.zip', license: 'LICENSE.txt: use/modify in projects; no redistribution as standalone assets or asset pack; no sublicensing; no AI training' },
        { id: 'atomic', file: '[FREE] Industrial Tileset.zip', license: '4. License.png: use/modify in projects; no repackaging, resale or redistribution, modified or not' }
      ],
      distribution: 'blocked',
      releaseApproved: false,
      // Asset ID namespace -> texture file. Only this table names files.
      // 'factory' = third-party original (restricted). A future HOJA remake
      // would be a new source (e.g. 'hoja_remake', distribution:'release')
      // selected here; IDs, sizes and collision stay unchanged.
      namespace: 'industrial',
      textureSource: 'factory',
      textureSources: {
        factory: { restricted: true, tileSize: 16, path: (local) => 'factory/PNG/native/' + local + '.png' }
      },
      installCommand: 'node tools/restricted/industrial.mjs install <HOJA-GAME-ASSETS>'
    },
    // Approved HOJA Factory v0.39. Files, sizes and distribution class are
    // described by the asset registry (js/registry/hoja-assets.js, pack
    // 'factory'); ids 'factory:*' resolve through window.HOJA_ASSETS, so this
    // entry names no files. restricted_local until the release licence check.
    factory: {
      label: 'HOJA 공장 그래픽 v0.39 (승인 그래픽 · 출시 라이선스 미분류)',
      distribution: 'blocked',
      releaseApproved: false,
      assetRegistry: true,
      installCommand: 'node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>'
    }
  };

  // Industrial decoration stamps (Maker "공장 장식" tab, 'asset' objects).
  // Decorative only: no collision, no behaviour. Machine physics -> Phase D.
  const industrialDecor = [
    'props/toolbox', 'props/barrel_oil', 'props/locker', 'props/ore_cart', 'props/pallet', 'props/robot_arm',
    'props/shelf', 'props/anvil', 'props/sign_caution_wet', 'machinery/boiler', 'machinery/control_panel',
    'machinery/generator', 'machinery/monitor', 'machinery/gear_large', 'machinery/gear_small', 'machinery/pipe_h',
    'machinery/pipe_v', 'machinery/pipe_valve', 'machinery/tank_vertical', 'machinery/vent_grate', 'machinery/smokestack',
    'hazards/warning_sign', 'hazards/hazard_stripes', 'lights/wall_lamp', 'lights/ceiling_lamp'
  ].map((p) => ({ id: 'industrial:' + p, size: [1, 1], collision: 'pass', anchor: 'top-left' }));

  // ----- Enemies -----------------------------------------------------------
  // runtime: window.HOJA_ENEMIES.types[id] (js/enemies/*.js).
  // textures: embedded <img id> in arcade.html -> canonical asset path.
  // makerProps: Maker-editable fields on an `enemy` object for this type.
  const enemies = {
    JUMPY:     { label: 'JUMPY', nameKo: '점피', status: 'implemented', behaviour: 'jumper', makerThumb: 'enJumpyIdle', makerProps: ['facing'],
      textures: { enJumpyIdle: C + 'jumpy/6 - Jumpy_Lumpy_Idle (32 x 32).png', enJumpyLeap: C + 'jumpy/6 - Jumpy_Lumpy_Leaping_&_Falling (32 x 32).png', enJumpyHurt: C + 'jumpy/6 - Jumpy_Lumpy_Hurt (32 x 32).png' } },
    OWL:       { label: 'OWL', nameKo: '부엉이', status: 'implemented', behaviour: 'perch_swoop', special: true, makerThumb: 'enOwlIdle', makerProps: ['facing'],
      textures: { enOwlIdle: C + 'owl/7 - Orchid_Owl_Idle (32 x 32).png', enOwlFly: C + 'owl/7 - Orchid_Owl_Flying (32 x 32).png', enOwlHurt: C + 'owl/7 - Orchid_Owl_Hurt (32 x 32).png' } },
    HERMIE:    { label: 'HERMIE', status: 'implemented', behaviour: 'shell_crawler', special: true, makerThumb: 'enHermieCrawl', makerProps: ['facing'],
      textures: { enHermieCrawl: C + 'hermie/3 - Hermie_Crawling (32 x 32).png', enHermieHide: C + 'hermie/3 - Hermie_Hiding_&_Peek (32 x 32).png', enHermieIdle: C + 'hermie/3 - Hermie_Idle (32 x 32).png' } },
    ROACH:     { label: 'ROACH', status: 'implemented', behaviour: 'runner', makerThumb: 'enRoachRun', makerProps: ['facing'],
      textures: { enRoachRun: C + 'roach/8 - Roach_Running (32 x 32).png', enRoachIdle: C + 'roach/8 - Roach_Idle (32 x 32).png', enRoachHurt: C + 'roach/8 - Roach_Hurt (32 x 32).png' } },
    BLANKEY:   { label: 'BLANKEY', status: 'implemented', behaviour: 'floater', makerThumb: 'enBlankeyFloat', makerProps: ['facing'],
      textures: { enBlankeyFloat: C + 'blankey/10 - Blankey_Floating (32 x 32).png', enBlankeyHurt: C + 'blankey/10 - Blankey_Hurt (32 x 32).png' } },
    BALLOONEY: { label: 'BALLOONEY', status: 'implemented', behaviour: 'balloon', makerThumb: 'enBallooneyFly', makerProps: ['facing'], textures: {} },
    MARTIAN:   { label: 'MARTIAN', nameKo: '마션', status: 'implemented', behaviour: 'runner', makerThumb: 'enMartianIdle', makerProps: ['facing'],
      textures: { enMartianIdle: C + 'martian/2 - Martian_Red_Idle (32 x 32).png', enMartianRun: C + 'martian/2 - Martian_Red_Running (32 x 32).png' } },
    ROBOT:     { label: 'ROBOT', nameKo: '로봇', status: 'implemented', behaviour: 'walker', makerThumb: 'enRobotIdle', makerProps: ['facing'],
      textures: { enRobotIdle: C + 'robot/5 - Robot_Walky_Idle (32 x 32).png', enRobotMove: C + 'robot/5 - Robot_Walky_Movement (32 x 32).png', enRobotHurt: C + 'robot/5 - Robot_Walky_Hurt (32 x 32).png' } },
    CIRCUIT:   { label: 'CIRCUIT', nameKo: '서킷', status: 'implemented', behaviour: 'runner', makerThumb: 'enCircuitIdle', makerProps: ['facing'],
      textures: { enCircuitIdle: C + 'circuit/9 - Mr._Circuit_Idle (32 x 32).png', enCircuitRun: C + 'circuit/9 - Mr._Circuit_Running (32 x 32).png' } }
  };
  // Legacy wire default: Maker V0.61 always wrote enemyType; an absent value
  // has always meant JUMPY. Unknown strings are rejected (never coerced).
  const DEFAULT_ENEMY = 'JUMPY';

  // ----- Gimmick placement presets (Maker palette) -------------------------
  // `config.kind` must be one of HOJA_GIMMICK_MODEL.types; every preset must
  // pass HOJA_GIMMICK_MODEL.normalize (checked by validate()). Value ranges
  // live only in model.js.
  const gimmicks = {
    g_spike_head:     { label: '낙하 가시 얼굴', status: 'implemented', size: [4, 4], image: 'Free/Traps/Spike Head/Idle.png', frame: [54, 52], config: { kind: 'spike_head', range: 400, drop: 4096, fallSpeed: 600, returnSpeed: 100, wait: 700 } },
    g_saw:            { label: '새 톱날', status: 'implemented', size: [4, 4], image: 'Free/Traps/Saw/On (38x38).png', frame: [38, 38], config: { kind: 'saw', axis: 'x', distance: 128, speed: 45, radius: 28, embedded: false } },
    g_pendulum:       { label: '진자 가시 공', status: 'implemented', size: [4, 2], image: 'Free/Traps/Spiked Ball/Spiked Ball.png', frame: [28, 28], config: { kind: 'pendulum', length: 84, amplitude: 35, speed: 1.5, radius: 28 } },
    g_fan:            { label: '송풍기', status: 'implemented', size: [12, 5], image: 'Free/Traps/Fan/On (24x8).png', frame: [24, 8], config: { kind: 'fan', direction: 'left', power: 780, period: 5000, on: 5000 } },
    g_flame:          { label: '불꽃 플랫폼 · 주기형', status: 'implemented', size: [2, 4], image: 'Free/Traps/Fire/Off.png', frame: [16, 32], config: { kind: 'flame', wait: 2200, warn: 1200, active: 3000, cool: 900, length: 5 } },
    g_reactive_flame: { label: '불꽃 플랫폼 · 밟기형', status: 'implemented', size: [2, 4], image: 'Free/Traps/Fire/Off.png', frame: [16, 32], config: { kind: 'flame', activation: 'on_step', wait: 0, warn: 2400, active: 3000, cool: 900, length: 5 } },
    g_stepping_blocks:{ label: '이어지는 벽돌 발판', status: 'implemented', size: [10, 2], image: 'Free/Traps/Blocks/Idle.png', frame: [22, 22], config: { kind: 'stepping_blocks', count: 5, activation: 'auto', interval: 1000, steps: 15, direction: 'right' } }
  };

  // ----- Existing non-gimmick Maker objects (wire `type` values) ------------
  // Recorded so the status table is complete; their editors stay where they are.
  const objects = {
    ground: 'implemented', platform: 'implemented', water: 'implemented', water_swim: 'implemented', brick: 'implemented',
    crumble: 'implemented', sinking: 'implemented', rising: 'implemented', moving: 'implemented', spring: 'implemented',
    saw: 'implemented', pipe: 'implemented', trigger: 'implemented', asset: 'implemented',
    maker_start: 'implemented', maker_goal: 'implemented', maker_checkpoint: 'implemented', enemy: 'implemented'
  };

  // ----- Registered content without game behaviour yet ----------------------
  // Never shown as a working Maker brush. `phase` = where behaviour is planned.
  const pending = {
    hoja_eye_layers:   { kind: 'player', label: '호자 몸체·눈 레이어 분리', status: 'graphics_only', phase: 'B', asset: C + 'hoja' },
    grizzly:           { kind: 'enemy', label: 'Grizzly', status: 'graphics_only', phase: 'C', group: 'grizzly_r2', asset: C + 'grizzly' },
    snip_snap_crab:    { kind: 'enemy', label: 'Snip Snap Crab', status: 'graphics_only', phase: 'C', group: 'snip_snap_crab_r1', asset: C + 'snip_snap_crab' },
    comrade_cheese_puff:{ kind: 'enemy', label: 'Cheese Puff', status: 'graphics_only', phase: 'C', group: 'cheese_puff_r2', asset: C + 'comrade_cheese_puff' },
    rolling_nero:      { kind: 'enemy', label: 'Rolling Nero', status: 'graphics_only', phase: 'C', group: 'rolling_nero_r1', asset: C + 'rolling_nero' },
    angie:             { kind: 'enemy', label: 'Angie', status: 'graphics_only', phase: 'C', asset: C + 'angie' },
    penguin:           { kind: 'boss', label: 'Penguin', status: 'graphics_only', phase: 'E', group: 'penguin_r3', asset: C + 'penguin' },
    lil_wiz:           { kind: 'boss', label: 'Lil Wiz', status: 'graphics_only', phase: 'E', asset: C + 'lil_wiz' },
    armand:            { kind: 'boss', label: 'Armand', status: 'graphics_only', phase: 'E', group: 'armand_r4', asset: C + 'armand' },
    percy:             { kind: 'boss', label: 'Percy', status: 'graphics_only', phase: 'E', asset: C + 'percy' },
    robo_retro:        { kind: 'boss', label: 'Robo Retro', status: 'graphics_only', phase: 'E', group: 'retro_laser_r3', asset: C + 'robo_retro' },
    princess_sera:     { kind: 'boss', label: 'Princess Sera', status: 'graphics_only', phase: 'E', asset: C + 'princess_sera' },
    vessa:             { kind: 'boss', label: 'Vessa', status: 'graphics_only', phase: 'E', asset: C + 'vessa' },
    transform_item:    { kind: 'item', label: '변신 아이템', status: 'graphics_only', phase: 'F', group: 'transform_item_r1', asset: 'graphics/items/transform/item_frame.png', frame: [16, 16] },
    shield:            { kind: 'item', label: '방어막', status: 'graphics_only', phase: 'F', group: 'armand_block_fx', asset: 'graphics/effects' },
    star:              { kind: 'item', label: '스타', status: 'planned', phase: 'F' },
    push_block:        { kind: 'gimmick', label: '밀기 블록', status: 'graphics_only', phase: 'D', group: 'push_blocks_r5', asset: 'graphics/objects/push_blocks' },
    drop_marker:       { kind: 'gimmick', label: '낙하 지점', status: 'graphics_only', phase: 'D', group: 'drop_marker_r4', asset: C + 'jumpy/jumpy_gold_idle.png' },
    industrial_machines:{ kind: 'gimmick', label: '공장 기계(컨베이어·크러셔·레이저 등)', status: 'planned', phase: 'D', pack: 'industrial' }
  };

  // ----- Environment (local restricted install) -----------------------------
  // A restricted local dev build defines window.HOJA_RESTRICTED_LOCAL before
  // this file. Release/normal builds never define it (enforced by the build).
  function packInstalled(id) {
    const env = typeof window !== 'undefined' ? window.HOJA_RESTRICTED_LOCAL : null;
    // Third-party packs sit at the top level of the hook; asset-registry packs
    // (e.g. 'factory') under `packs` (tools/build_current.mjs restricted hook).
    const p = env && (packs[id]?.assetRegistry ? env.packs?.[id] : env[id]);
    return !!(p && p.installed === true && typeof p.base === 'string');
  }
  function packBase(id) { return packInstalled(id) ? (packs[id]?.assetRegistry ? window.HOJA_RESTRICTED_LOCAL.packs[id].base : window.HOJA_RESTRICTED_LOCAL[id].base) : null; }

  /** Theme availability for the current environment. */
  function themeState(id) {
    const t = themes[id];
    if (!t) return { id, known: false, available: false, reason: `등록되지 않은 테마입니다: ${id}` };
    if (t.requiresPack && !packInstalled(t.requiresPack))
      return { id, known: true, available: false, theme: t, reason: `'${t.label}' 테마의 제한 에셋이 이 환경에 설치되지 않았습니다 (로컬 개발 전용). 프로젝트 데이터는 그대로 보존됩니다.` };
    return { id, known: true, available: true, theme: t };
  }
  /** Resolve a map's wire `theme` for the game. Absent -> grassland (V0.61 default). */
  function resolveMapTheme(raw) {
    const id = raw === undefined || raw === null || raw === '' ? 'grassland' : raw;
    const s = themeState(id);
    if (!s.available) throw Error(s.reason);
    return { id, engine: s.theme.engine, skin: s.theme.skin || null };
  }
  /** Resolve a Maker enemy object's type for the game. */
  function resolveEnemyType(raw) {
    const id = raw === undefined || raw === null || raw === '' ? DEFAULT_ENEMY : raw;
    const e = enemies[id];
    if (!e) throw Error(`지원하지 않는 적 종류입니다: ${id}`);
    if (e.status !== 'implemented') throw Error(`아직 게임에 구현되지 않은 적입니다: ${id}`);
    return id;
  }
  /** Resolve a logical asset ID ('industrial:props/toolbox') to its pack and file. */
  function textureFor(id) {
    if (typeof id !== 'string') return null;
    const k = id.indexOf(':');
    if (k < 1) return null;
    const ns = id.slice(0, k), local = id.slice(k + 1);
    const pack = Object.entries(packs).find(([, p]) => p.namespace === ns);
    if (!/^[a-z0-9_]+(\/[a-z0-9_]+)*$/.test(local)) return null;
    if (!pack) {
      // Asset-registry packs (approved HOJA graphics such as 'factory').
      const A = typeof window !== 'undefined' ? window.HOJA_ASSETS : null;
      const e = A && packs[ns]?.assetRegistry ? A.get(id) : null;
      const v = e && e.variants[e.defaultVariant];
      if (!v || !v.src) return null;
      return { id, pack: ns, source: 'asset_registry', restricted: e.license.distribution !== 'public_approved', path: v.src.slice(ns.length + 1) };
    }
    const src = pack[1].textureSources[pack[1].textureSource];
    return { id, pack: pack[0], source: pack[1].textureSource, restricted: !!src.restricted, path: src.path(local) };
  }
  function textureUrl(id) {
    const t = textureFor(id);
    if (t && t.source === 'asset_registry') return window.HOJA_ASSETS.url(id);
    const base = t && packBase(t.pack);
    return base ? base.replace(/\/?$/, '/') + t.path.split('/').map(encodeURIComponent).join('/') : null;
  }
  /** Logical IDs of a skin for one terrain set. `ground` = atlas recipe
   *  (composed sheets) or `groundSheet` (one ready-made GROUND_ATLAS sheet);
   *  `backgroundLayers` = parallax layers far -> near with their factors. */
  function skinFiles(skin, set) {
    const out = { background: skin.background || null, backgroundLayers: [], ground: [], platform: {} };
    const packSet = skin.interimPackSets?.[set] || set;
    if (skin.groundAtlasId) out.groundSheet = skin.groundAtlasId.replace('{set}', set);
    else {
      const piece = (p) => skin.groundPieceId.replace('{set}', packSet).replace('{piece}', p);
      for (const [cell, v] of Object.entries(skin.groundCompose)) out.ground.push({ cell: cell.split(',').map(Number), top: piece(Array.isArray(v) ? v[0] : v), bottom: piece(Array.isArray(v) ? v[1] : v) });
    }
    for (const p of skin.platformPieces) out.platform[p] = (skin.platformIds?.[p] || skin.platformId.replace('{piece}', p)).replace('{set}', packSet);
    const bg = skin.backgrounds?.[skin.defaultBackground];
    if (bg) out.backgroundLayers = bg.layers.map((id, i) => ({ id, xFactor: skin.parallaxTest.x[i], yFactor: skin.parallaxTest.y[i] }));
    return out;
  }
  function skinIds(files) {
    return [...new Set([files.background, ...(files.backgroundLayers || []).map((l) => l.id), files.groundSheet, ...files.ground.flatMap((g) => [g.top, g.bottom]), ...Object.values(files.platform)].filter(Boolean))];
  }
  /** Draw a skin's ground sheet in GROUND_ATLAS layout onto a 2D context
   *  (game and Maker share this). Returns the IDs whose image was missing. */
  function composeGroundAtlas(ctx, files, getImage) {
    const T = GROUND_ATLAS.tile, H = T / 2, missing = [];
    ctx.imageSmoothingEnabled = false;
    if (files.groundSheet) { const im = getImage(files.groundSheet); if (im) ctx.drawImage(im, 0, 0); else missing.push(files.groundSheet); return missing; }
    for (const g of files.ground) {
      const a = getImage(g.top), b = getImage(g.bottom);
      if (!a) missing.push(g.top); if (!b) missing.push(g.bottom);
      if (!a || !b) continue;
      ctx.drawImage(a, 0, 0, T, H, g.cell[0] * T, g.cell[1] * T, T, H);
      ctx.drawImage(b, 0, H, T, H, g.cell[0] * T, g.cell[1] * T + H, T, H);
    }
    return missing;
  }
  /** One-way platform strip (seasonal platforms are not autotiled either). */
  function platformPiece(files, cols, c) { return files.platform[cols === 1 ? 'mid' : c === 0 ? 'left' : c === cols - 1 ? 'right' : 'mid']; }
  /** Every restricted asset ID a project needs (preload list / missing report). */
  function projectRestrictedFiles(project) {
    const need = new Set();
    for (const m of project?.maps || []) {
      const t = themes[m?.theme];
      if (t?.skin) {
        const set = t.skin.terrainSets.includes(m.industrialTerrainSet) ? m.industrialTerrainSet : t.skin.defaultTerrainSet;
        for (const v of skinIds(skinFiles(t.skin, set))) need.add(v);
      }
      for (const o of m?.objects || []) if (o?.type === 'asset' && textureFor(o.assetPath)) need.add(o.assetPath);
    }
    return [...need].map((id) => { const t = textureFor(id); return { id, pack: t.pack, path: t.path, installed: packInstalled(t.pack) }; });
  }
  /** Human-readable missing-asset report for a project (empty when complete). */
  function missingReport(project) {
    const miss = projectRestrictedFiles(project).filter((x) => !x.installed);
    if (!miss.length) return [];
    const byPack = {};
    for (const x of miss) (byPack[x.pack] ||= []).push(x.path);
    return Object.entries(byPack).map(([pack, files]) => ({ pack, label: packs[pack]?.label || pack, files: files.length, message: `${packs[pack]?.label || pack}: ${files.length}개 파일이 이 환경에 없습니다. 해당 요소는 사용할 수 없으며 프로젝트 데이터는 삭제되지 않습니다.` }));
  }

  // ----- Validation ---------------------------------------------------------
  /** Structural validation. `model` = HOJA_GIMMICK_MODEL (optional, checked when given). */
  function validate(model, enemyRuntime) {
    const errors = [];
    const err = (m) => errors.push(m);
    for (const [id, t] of Object.entries(themes)) {
      if (!STATUSES.includes(t.status)) err(`theme ${id}: status`);
      if (typeof t.label !== 'string' || !t.label) err(`theme ${id}: label`);
      if (!['grassland', 'autumn', 'tropics', 'winter', 'cave'].includes(t.engine)) err(`theme ${id}: engine base`);
      if (t.requiresPack && !packs[t.requiresPack]) err(`theme ${id}: unknown pack`);
      if (t.requiresPack && t.distribution === 'release') err(`theme ${id}: restricted theme marked for release`);
      if (t.skin && !t.skin.terrainSets.includes(t.skin.defaultTerrainSet)) err(`theme ${id}: default terrain set`);
      if (t.skin && !t.skin.groundAtlasId) for (const cell of Object.keys(GROUND_ATLAS.cells)) if (!t.skin.groundCompose?.[cell]) err(`theme ${id}: ground atlas cell ${cell} not supplied`);
    }
    for (const [id, p] of Object.entries(packs)) if (p.distribution !== 'blocked' && !p.releaseApproved) err(`pack ${id}: distribution without approval`);
    for (const [id, e] of Object.entries(enemies)) {
      if (!/^[A-Z]+$/.test(id)) err(`enemy ${id}: id`);
      if (!STATUSES.includes(e.status)) err(`enemy ${id}: status`);
      if (e.status === 'implemented' && enemyRuntime && !enemyRuntime[id]) err(`enemy ${id}: implemented but no runtime module`);
      if (!Array.isArray(e.makerProps)) err(`enemy ${id}: makerProps`);
    }
    if (enemyRuntime) for (const id of Object.keys(enemyRuntime)) if (!enemies[id]) err(`runtime enemy ${id}: not registered`);
    for (const [id, g] of Object.entries(gimmicks)) {
      if (!/^g_[a-z_]+$/.test(id)) err(`gimmick ${id}: id`);
      if (!STATUSES.includes(g.status)) err(`gimmick ${id}: status`);
      if (!Array.isArray(g.size) || g.size.length !== 2 || !g.size.every((n) => Number.isInteger(n) && n > 0)) err(`gimmick ${id}: size`);
      if (model) {
        if (!model.types.includes(g.config?.kind)) err(`gimmick ${id}: kind ${g.config?.kind} not in model`);
        else try { model.normalize({ ...g.config, x: 0, y: 0, w: g.size[0] * 16, h: g.size[1] * 16 }); } catch (e) { err(`gimmick ${id}: preset rejected by model (${e.message})`); }
      }
    }
    for (const [id, p] of Object.entries(pending)) {
      if (!STATUSES.includes(p.status) || p.status === 'implemented') err(`pending ${id}: status must not be implemented`);
      if (!/^[A-H]$/.test(p.phase)) err(`pending ${id}: phase`);
    }
    for (const d of industrialDecor) if (!textureFor(d.id)) err(`decor ${d.id}: unresolvable asset id`);
    for (const [id, p] of Object.entries(packs)) if (!p.assetRegistry && !p.textureSources?.[p.textureSource]) err(`pack ${id}: texture source`);
    for (const [id, t] of Object.entries(themes)) {
      const sk = t.skin;
      if (!sk?.backgrounds) continue;
      if (!sk.backgrounds[sk.defaultBackground]) err(`theme ${id}: default background`);
      for (const [b, v] of Object.entries(sk.backgrounds)) if (v.layers.length !== sk.parallaxTest?.x?.length || v.layers.length !== sk.parallaxTest?.y?.length) err(`theme ${id}: background ${b} parallax factors`);
    }
    return errors;
  }

  const api = {
    SCHEMA, STATUSES, themes, packs, enemies, gimmicks, objects, pending, industrialDecor, DEFAULT_ENEMY,
    themeIds: () => Object.keys(themes),
    implementedEnemyIds: () => Object.keys(enemies).filter((k) => enemies[k].status === 'implemented'),
    GROUND_ATLAS, timesOfDay, resolveTimeOfDay, packInstalled, packBase, themeState, resolveMapTheme, resolveEnemyType, skinFiles, skinIds, composeGroundAtlas, platformPiece, textureFor, textureUrl,
    projectRestrictedFiles, missingReport, validate
  };
  const deepFreeze = (o) => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const v of Object.values(o)) deepFreeze(v); } return o; };
  return deepFreeze(api);
})();
