'use strict';
// HOJA 2.0 Phase D-1B — common sound registry (data only, deep-frozen).
// Separates three things:
//   events  — what happened in the game ('combat.stomp', 'enemy.death.robot')
//   sounds  — logical sound ids with their source + playback settings
//   sources — 'legacy:sfx_*' (the 36 samples embedded in arcade.html),
//             'synth:*' (generated in code), a canon asset path, or null.
// src === null means "not produced yet": the mixer stays silent and counts it.
// Volumes / rates / jitter / gaps of every legacy entry reproduce the values
// the original audio.js SFX.* methods used, so routing through the registry
// does not change what is heard. Temporary test sounds may only use
// status 'temp' with a 'temp:' or 'audio/temp/' source (see validate()).
// Shared by the game, Maker test pages and the Sound Lab. Plain script,
// also loadable via node:vm with a {window:{}} context.
(function(root){
  const BUSES=['sfx','ambient','ui','bgm'];
  const QUALITY=['essential','decor'];
  const STATUS=['legacy','approved','temp','unregistered'];
  const SYNTH=['waterSplash'];
  const MIN_GAP_MS=35; // original playSampleSfx default minimum interval per sample

  // The 36 embedded samples (arcade.html <audio id="sfx_*">) — key → element.
  // `sound` is the logical id used when the sample is played directly
  // (playSampleSfx(key,…) callers in arcade.html).
  const LEGACY=[
    ['step_grass1','mp3','move.step.grass'],['step_grass2','mp3','move.step.grass'],
    ['step_wood1','mp3','move.step.wood'],['step_wood2','mp3','move.step.wood'],
    ['step_sand1','mp3','move.step.sand'],['step_sand2','mp3','move.step.sand'],
    ['step_snow1','mp3','move.step.snow'],['step_snow2','mp3','move.step.snow'],
    ['sleep','wav','player.sleep'],['collect','mp3','reward.collect'],
    ['alert','mp3','enemy.alert.beep'],['glitch','mp3','machine.glitch'],
    ['blankey','mp3','enemy.alert.ghost'],['bonk','mp3','move.bonk'],
    ['clear','mp3','ui.stage.clear'],['correct','mp3','ui.correct'],
    ['hop','mp3','move.hop'],['jump','mp3','move.jump'],
    ['jumpy','mp3','move.enemy.jump'],['land','mp3','move.land'],
    ['owldash','mp3','move.dash'],['owlrise','mp3','move.fly.rise'],
    ['playerhurt','mp3','player.hurt'],['quiz','mp3','ui.quiz.open'],
    ['roach','mp3','enemy.alert.skitter'],['shell1','mp3','combat.hit.shell'],
    ['shell2','mp3','combat.hit.shell'],['shellkick','mp3','move.skid'],
    ['stagestart','mp3','ui.stage.start'],['stomp1','mp3','combat.stomp'],
    ['stomp2','mp3','combat.stomp'],['stone1','mp3','env.stone.crack'],
    ['stone2','mp3','env.stone.break'],['strong','mp3','combat.hit.strong'],
    ['strongstart','mp3','combat.strong.charge'],['wrong','mp3','ui.wrong']
  ];
  const legacySamples={};
  for(const [key,format,sound] of LEGACY)legacySamples[key]={key,element:'sfx_'+key,format,sound};

  const sounds={};
  const L=k=>'legacy:sfx_'+k;
  function S(id,src,o={}){
    const legacy=typeof src==='string'&&src.startsWith('legacy:');
    sounds[id]=Object.assign({
      id,src,bus:'sfx',priority:1,maxVoices:4,cooldownMs:MIN_GAP_MS,pitch:[1,1],rate:1,volume:.55,
      spatial:null,loop:false,quality:'essential',
      status:src===null?'unregistered':'legacy',
      license:src===null?'pending':legacy?'legacy-unknown':'synth-in-code'
    },o);
  }
  // Unregistered candidate: no audio yet → silent + counted.
  const U=(id,o={})=>S(id,null,o);

  // --- move ------------------------------------------------------------------
  S('move.jump',L('jump'),{priority:2,volume:.54,pitch:[.98,1.02]});
  S('move.land',L('land'),{volume:.34,pitch:[.975,1.025]});
  S('move.bonk',L('bonk'),{priority:2,volume:.54,rate:.96,pitch:[.97,1.03]});
  S('move.skid',L('shellkick'),{volume:.52,spatial:{maxDist:640}});
  for(const k of ['grass','wood','sand','snow'])
    S('move.step.'+k,L('step_'+k+'1'),{variants:[L('step_'+k+'1'),L('step_'+k+'2')],priority:0,maxVoices:3,cooldownMs:60,volume:.16,pitch:[.94,1.06],quality:'decor'});
  U('move.step.metal',{priority:0,maxVoices:3,cooldownMs:60,volume:.16,pitch:[.94,1.06],quality:'decor'});
  U('move.step.stone',{priority:0,maxVoices:3,cooldownMs:60,volume:.16,pitch:[.94,1.06],quality:'decor'});
  S('move.hop',L('hop'),{cooldownMs:60,volume:.40,pitch:[.96,1.04],spatial:{maxDist:640}});
  S('move.enemy.jump',L('jumpy'),{volume:.40,pitch:[.965,1.035],spatial:{maxDist:640}});
  S('move.fly.rise',L('owlrise'),{priority:2,volume:.48,spatial:{maxDist:720}});
  S('move.dash',L('owldash'),{priority:3,volume:.46,spatial:{maxDist:720}});
  U('move.swim.stroke',{priority:0,quality:'decor',volume:.2});
  U('move.slide.ice',{priority:0,quality:'decor',volume:.2});
  U('move.throw',{priority:2,volume:.45,spatial:{maxDist:640}});
  // --- player state -------------------------------------------------------------
  S('player.sleep',L('sleep'),{maxVoices:1,cooldownMs:1400,volume:.58,pitch:[.975,1.025],exclusive:true});
  S('player.hurt',L('playerhurt'),{priority:3,maxVoices:1,volume:.68,rate:.94});
  // --- combat ------------------------------------------------------------------
  S('combat.stomp',L('stomp1'),{variants:[L('stomp1'),L('stomp2')],priority:2,volume:.58,pitch:[.97,1.03]});
  S('combat.stomp.combo',L('hop'),{priority:2,cooldownMs:0,volume:.30});
  S('combat.hit.shell',L('shell1'),{variants:[L('shell1'),L('shell2')],priority:2,volume:.62,pitch:[.955,1.045],spatial:{maxDist:720}});
  S('combat.strong.charge',L('strongstart'),{priority:2,volume:.50,rate:.92});
  S('combat.hit.strong',L('strong'),{priority:3,volume:.72,rate:.94});
  U('combat.hit.normal',{priority:2,volume:.55,spatial:{maxDist:720}});
  U('combat.block',{priority:2,volume:.5,spatial:{maxDist:720}});
  U('combat.guard.break',{priority:2,volume:.55,spatial:{maxDist:720}});
  U('combat.knockback',{priority:1,volume:.4,spatial:{maxDist:640}});
  // --- death (shared by death class, not per character) --------------------------
  U('death.enemy.normal',{priority:2,volume:.55,spatial:{maxDist:720}});
  U('death.enemy.mechanical',{priority:2,volume:.55,spatial:{maxDist:720}});
  U('death.enemy.spirit',{priority:2,volume:.5,spatial:{maxDist:720}});
  // --- element attacks (shared by attribute; Percy and J5 share fire) ----------------
  for(const el of ['fire','ice','magic','electric','laser']){
    U('element.'+el+'.launch',{priority:3,volume:.5,spatial:{maxDist:720}});
    U('element.'+el+'.impact',{priority:2,volume:.5,spatial:{maxDist:720}});
  }
  U('element.fire.breath',{priority:3,volume:.45,spatial:{maxDist:720}});
  U('element.laser.charge',{priority:3,volume:.45,spatial:{maxDist:720}});
  // --- environment ----------------------------------------------------------------
  S('env.water.splash','synth:waterSplash',{cooldownMs:0,volume:1});
  S('env.stone.crack',L('stone1'),{priority:2,volume:.58,rate:.98});
  S('env.stone.break',L('stone2'),{priority:2,volume:.68,rate:.92});
  U('env.water.enter',{volume:.4});
  U('env.wind.loop',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.2});
  U('env.rain.loop',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.2});
  U('env.drip',{bus:'ambient',priority:0,maxVoices:2,quality:'decor',volume:.2,spatial:{maxDist:480}});
  U('env.object.fall',{priority:2,volume:.45,spatial:{maxDist:640}});
  // --- gimmicks (existing ones reuse legacy samples with pitch shifts) -------------------
  S('gimmick.spring',L('jumpy'),{priority:2,cooldownMs:60,volume:.62,rate:1.08});
  S('gimmick.raft.warn',L('land'),{priority:3,cooldownMs:120,volume:.20,rate:1.35});
  S('gimmick.crumble.warn',L('stone1'),{priority:3,cooldownMs:130,volume:.24,rate:1.46});
  S('gimmick.saw',L('owldash'),{bus:'ambient',priority:0,maxVoices:2,cooldownMs:900,volume:.15,rate:1.35,quality:'decor',spatial:{maxDist:520}});
  S('gimmick.pendulum',L('shellkick'),{bus:'ambient',priority:0,maxVoices:2,cooldownMs:900,volume:.16,rate:.80,quality:'decor',spatial:{maxDist:520}});
  S('gimmick.fan',L('owlrise'),{bus:'ambient',priority:0,maxVoices:2,cooldownMs:900,volume:.12,rate:.70,quality:'decor',spatial:{maxDist:520}});
  S('gimmick.flame',L('strongstart'),{priority:2,maxVoices:2,cooldownMs:400,volume:.28,rate:.85,spatial:{maxDist:520}});
  S('gimmick.blocks',L('stone1'),{bus:'ambient',priority:0,maxVoices:2,cooldownMs:250,volume:.18,rate:1.35,quality:'decor',spatial:{maxDist:520}});
  U('gimmick.conveyor.loop',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.15,spatial:{maxDist:520}});
  U('gimmick.piston',{priority:1,volume:.3,spatial:{maxDist:520}});
  U('gimmick.door',{priority:1,volume:.4,spatial:{maxDist:640}});
  U('gimmick.elevator',{priority:1,volume:.3,spatial:{maxDist:520}});
  // --- machines (factory) -----------------------------------------------------------
  S('machine.glitch',L('glitch'),{priority:3,cooldownMs:250,volume:.42,spatial:{maxDist:720}});
  S('machine.reboot',L('shell2'),{priority:2,volume:.36,rate:.78,spatial:{maxDist:720}});
  U('machine.hum.loop',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.15});
  U('machine.steam',{bus:'ambient',priority:0,maxVoices:2,quality:'decor',volume:.25,spatial:{maxDist:520}});
  U('machine.power.down',{priority:3,maxVoices:1,volume:.5});
  U('machine.power.up',{priority:3,maxVoices:1,volume:.5});
  U('machine.alarm',{priority:3,maxVoices:1,volume:.4});
  // --- enemy cues ----------------------------------------------------------------------
  S('enemy.alert.skitter',L('roach'),{priority:3,volume:.38,rate:1.12,spatial:{maxDist:720}});
  S('enemy.alert.ghost',L('blankey'),{priority:3,volume:.36,rate:1.08,spatial:{maxDist:720}});
  S('enemy.alert.beep',L('alert'),{priority:3,cooldownMs:250,volume:.40,rate:1.08,spatial:{maxDist:720}});
  // --- rewards -------------------------------------------------------------------------
  S('reward.collect',L('collect'),{priority:2,cooldownMs:40,volume:.55,rate:1.1});
  U('reward.coin',{priority:2,volume:.5});
  U('reward.fragment',{priority:2,volume:.5});
  U('reward.checkpoint',{priority:2,volume:.5});
  // --- boss ----------------------------------------------------------------------------
  U('boss.intro',{priority:3,maxVoices:1,volume:.6});
  U('boss.roar',{priority:3,maxVoices:1,volume:.6});
  U('boss.hit',{priority:3,maxVoices:2,volume:.6});
  U('boss.phase',{priority:3,maxVoices:1,volume:.6});
  U('boss.defeat',{priority:3,maxVoices:1,volume:.65});
  // --- UI ------------------------------------------------------------------------------
  S('ui.quiz.open',L('quiz'),{bus:'ui',priority:3,maxVoices:2,volume:.42});
  S('ui.correct',L('correct'),{bus:'ui',priority:3,maxVoices:2,volume:.55});
  S('ui.wrong',L('wrong'),{bus:'ui',priority:3,maxVoices:2,volume:.50});
  S('ui.stage.clear',L('clear'),{bus:'ui',priority:3,maxVoices:2,volume:.62});
  S('ui.stage.start',L('stagestart'),{bus:'ui',priority:3,maxVoices:2,volume:.48});
  U('ui.button',{bus:'ui',priority:2,maxVoices:2,volume:.4});
  U('ui.pause',{bus:'ui',priority:2,maxVoices:1,volume:.4});

  // ---------------------------------------------------------------------------
  // Phase D-2 (D-2A-2): canonical HOJA-GAME-ASSETS audio (registry/audio_manifest_20261204.json,
  // asset repo 94965e2). src 'canon:<ID>' resolves to the file listed in js/audio/sound-canon.js.
  // Distribution: private registration only (public licence review pending), so these
  // play only where a LOCAL restricted build installs the 'audio' pack; public builds stay
  // silent and count them. Volumes are not part of the canon: the D-1 placeholder values
  // are kept (tuning pending). Legacy bindings are never replaced here — events whose
  // canonical sound overlaps a legacy sound are listed in CANON_REVIEW for a decision.
  // ---------------------------------------------------------------------------
  const CANON_LICENSE='cc0-private-pending-public-review';
  // Existing silent slots → canonical sound (keeps bus/priority/volume of the slot).
  const CANON_SLOTS={
    'combat.hit.normal':'SP023','combat.block':'KI080','death.enemy.mechanical':'RT030',
    'element.fire.launch':'SP081','element.fire.impact':'RT090','element.fire.breath':'KS072',
    'element.ice.launch':'SP083','element.ice.impact':'SP053','element.magic.launch':'SP089',
    'element.magic.impact':['RP064','RP063'],'element.electric.impact':'EL003',
    'element.laser.launch':'SP140','element.laser.impact':'SP139','boss.phase':'SP138',
    'reward.coin':'SP125','reward.checkpoint':'SP094','env.object.fall':'SP057','env.drip':'SP111D',
    'env.water.enter':'SP118B','gimmick.door':'KS009','gimmick.elevator':'KS055','gimmick.piston':'SP056',
    'machine.steam':'SP092','machine.power.up':'SP137','machine.power.down':'SP142',
    'move.throw':'SP017','combat.guard.break':'SP047'
  };
  for(const [id,c] of Object.entries(CANON_SLOTS)){
    const ids=Array.isArray(c)?c:[c],cur=sounds[id];
    if(!cur||cur.src!==null)throw Error('canon slot must be an unregistered sound: '+id);
    sounds[id]=Object.assign({},cur,{src:'canon:'+ids[0],status:'approved',license:CANON_LICENSE},ids.length>1?{variants:ids.map(x=>'canon:'+x)}:{});
  }
  // New logical sounds for newly approved uses (no legacy equivalent).
  const CS=(id,canon,o={})=>S(id,'canon:'+canon,Object.assign({status:'approved',license:CANON_LICENSE},o));
  CS('combat.melee.swing','SP027',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.warn.hazard','SP093A',{priority:3,maxVoices:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.shockwave','SP019',{priority:3,maxVoices:2,volume:.55,spatial:{maxDist:720}});
  CS('combat.explosion.small','KS016F',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.explosion.large','KS017',{priority:3,maxVoices:2,volume:.55,spatial:{maxDist:720}});
  CS('combat.missile.launch','SP045',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.hit.ranged','RT314',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.damage.light','KI031',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('combat.damage.heavy','RT240',{priority:2,volume:.55,spatial:{maxDist:720}});
  CS('enemy.armand.jet','KS069',{priority:1,maxVoices:1,volume:.4,spatial:{maxDist:640}});
  CS('enemy.armand.shield','SP138',{priority:3,maxVoices:1,volume:.5,spatial:{maxDist:720}});
  CS('enemy.armand.shield.hit','KS021',{priority:2,volume:.5,spatial:{maxDist:720}});
  CS('enemy.drill.spin','KS015',{priority:1,maxVoices:1,volume:.4,spatial:{maxDist:640}});
  CS('enemy.ufo.hover','KS068',{priority:1,maxVoices:1,volume:.35,spatial:{maxDist:640}});
  CS('enemy.summon','SP090',{priority:2,maxVoices:2,volume:.5,spatial:{maxDist:720}});
  CS('enemy.slime','KS048S50',{priority:1,maxVoices:3,volume:.45,spatial:{maxDist:640}});
  CS('enemy.orc.vocal','CR035',{priority:2,maxVoices:2,volume:.5,spatial:{maxDist:720}});
  CS('enemy.grizzly.roar','SP031A_bear_roar_fade',{priority:3,maxVoices:1,volume:.55,spatial:{maxDist:720}});
  CS('player.revive','RT430',{priority:3,maxVoices:1,volume:.55});
  CS('player.special.charge','SP077',{priority:3,maxVoices:1,volume:.5});
  CS('reward.bonus','SP120',{priority:2,volume:.5});
  CS('reward.transform','SP132',{priority:3,maxVoices:1,volume:.55});
  CS('gimmick.pipe','PT002',{priority:2,maxVoices:1,volume:.5});
  CS('gimmick.raft','RF001',{priority:1,volume:.4,spatial:{maxDist:640}});
  CS('gimmick.button','SP060',{priority:2,volume:.45,spatial:{maxDist:640}});
  CS('env.water.effect','SP111',{priority:2,volume:.45,spatial:{maxDist:720}});
  CS('env.lava.loop','SP088S25',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.3,spatial:{maxDist:520}});
  CS('env.torch.loop','SP001',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.2,spatial:{maxDist:420}});
  CS('env.night.loop','SP007',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.2});
  CS('env.waterfall.loop','SP011',{bus:'ambient',priority:0,maxVoices:1,quality:'decor',loop:true,volume:.25,spatial:{maxDist:520}});
  // Canonical sounds whose use overlaps an existing legacy binding: NOT applied (legacy kept),
  // pending a supervisor decision. Listed so intake reports them as REVIEW, not missing.
  const CANON_REVIEW=Object.freeze({
    KS011S65:{event:'gimmick.saw',legacy:'owldash (pitch 1.35)',note:'Saw only; baked 0.65x'},
    SP109:{event:'player.land',legacy:'land',note:'landing; preserve legacy raft warning'},
    SP127:{event:'reward.collect',legacy:'collect',note:'fruit pickup'},
    SP104:{event:'ui.stage.clear',legacy:'clear',note:'map clear; UI cue preservation rule'},
    SP105:{event:'enemy.owl.dash',legacy:'owldash',note:'dash onset — which dash is not stated'},
    SR001:{event:'gimmick.spring',legacy:'jumpy (rate 1.08)',note:'spring short'},
    PF002:{event:'gimmick.crumble',legacy:'stone1 (rate 1.35)',note:'crumble trigger only'}
  });

  // ---------------------------------------------------------------------------
  // Events: event name → {sound, …per-event overrides}. Overrides: volume, rate,
  // pitch, cooldownMs (per source sample, like the original minGapMs),
  // eventCooldownMs (per event group), duck:[ms,factor] (parent-free BGM duck
  // performed by audio.js), by:{optKey:{value:{overrides}}}, ladder:{param,step,max}.
  // `legacy` names the original SFX method that emits it.
  // ---------------------------------------------------------------------------
  const events={};
  const E=(name,sound,o={})=>{events[name]=Object.assign({sound},o);};
  E('player.jump','move.jump',{legacy:'jump'});
  E('player.land','move.land',{legacy:'land'});
  E('player.bonk','move.bonk',{legacy:'bonk'});
  E('player.skid','move.skid',{legacy:'skid'});
  for(const k of ['grass','wood','sand','snow'])
    E('player.step.'+k,'move.step.'+k,{legacy:'step',by:{loud:{true:{volume:.30}}}});
  E('player.step.metal','move.step.metal',{by:{loud:{true:{volume:.30}}}});
  E('player.step.stone','move.step.stone',{by:{loud:{true:{volume:.30}}}});
  E('player.sleep','player.sleep',{legacy:'sleep'});
  E('player.death','player.hurt',{legacy:'death'});
  E('player.swim','move.swim.stroke');
  E('player.slide.ice','move.slide.ice');
  E('combat.stomp','combat.stomp',{legacy:'stomp'});
  E('combat.stomp.combo','combat.stomp.combo',{legacy:'stomp',ladder:{param:'level',step:.12,max:2}});
  E('combat.bounce.nice','move.hop',{volume:.42,rate:1.5,cooldownMs:0,direct:"playSampleSfx('hop',.42,1.5,0)"});
  E('combat.shell.hit','combat.hit.shell',{legacy:'shellHit',eventCooldownMs:60});
  E('combat.strong.start','combat.strong.charge',{legacy:'strongStart'});
  E('combat.strong.impact','combat.hit.strong',{legacy:'strongImpact',duck:[150,.63]});
  const WEIGHT={weight:{light:{pitch:[1.1,1.18]},heavy:{pitch:[.82,.9]}}};
  E('combat.hit','combat.hit.normal',{by:WEIGHT});
  E('combat.hit.strong','combat.hit.strong',{by:WEIGHT});
  E('combat.block','combat.block');
  E('combat.guard.break','combat.guard.break');
  E('combat.knockback','combat.knockback',{by:WEIGHT});
  E('combat.throw','move.throw',{by:WEIGHT});
  E('enemy.hop','move.hop',{legacy:'hop'});
  E('enemy.jump','move.enemy.jump',{legacy:'enemyJump'});
  E('enemy.hermie.wake','move.enemy.jump',{legacy:'hermieWake',volume:.30,rate:.82,pitch:[1,1]});
  E('enemy.owl.wake','move.fly.rise',{legacy:'owlWake'});
  E('enemy.owl.dash','move.dash',{legacy:'owlDash'});
  E('enemy.roach.alert','enemy.alert.skitter',{legacy:'roachAlert'});
  E('enemy.ghost.alert','enemy.alert.ghost',{legacy:'ghostAlert'});
  E('enemy.martian.alert','enemy.alert.beep',{legacy:'martianAlert'});
  E('enemy.martian.charge','move.skid',{legacy:'martianCharge',volume:.42,rate:1.18});
  E('enemy.robot.stun','combat.hit.shell',{legacy:'robotStun',volume:.60,pitch:[.96,1.04]});
  E('enemy.robot.reboot','machine.reboot',{legacy:'robotReboot'});
  E('enemy.circuit.alert','machine.glitch',{legacy:'circuitAlert'});
  E('enemy.death.normal','death.enemy.normal',{by:WEIGHT});
  E('enemy.death.robot','death.enemy.mechanical',{by:WEIGHT});
  E('enemy.death.mechanical','death.enemy.mechanical',{by:WEIGHT});
  E('enemy.death.spirit','death.enemy.spirit');
  E('enemy.percy.fire','element.fire.launch');
  E('enemy.percy.fire.impact','element.fire.impact');
  E('enemy.j5.fire','element.fire.launch');
  E('enemy.j5.fire.breath','element.fire.breath');
  E('enemy.j5.fire.impact','element.fire.impact');
  for(const el of ['ice','magic','electric','laser']){
    E('element.'+el+'.launch','element.'+el+'.launch');
    E('element.'+el+'.impact','element.'+el+'.impact');
  }
  E('element.fire.launch','element.fire.launch');
  E('element.fire.impact','element.fire.impact');
  E('element.laser.charge','element.laser.charge');
  E('env.water.splash','env.water.splash',{legacy:'waterSplash'});
  E('env.water.enter','env.water.enter');
  E('env.stone.crack','env.stone.crack',{legacy:'stoneCrack'});
  E('env.stone.break','env.stone.break',{legacy:'stoneBreak'});
  E('env.wind','env.wind.loop');
  E('env.rain','env.rain.loop');
  E('env.drip','env.drip');
  E('env.object.fall','env.object.fall');
  E('gimmick.spring','gimmick.spring',{legacy:'spring'});
  E('gimmick.raft.warning','gimmick.raft.warn',{legacy:'raftWarning'});
  E('gimmick.crumble.warning','gimmick.crumble.warn',{legacy:'crumbleWarning'});
  E('gimmick.crumble','env.stone.crack',{legacy:'crumble',volume:.32,rate:1.35,cooldownMs:120});
  E('gimmick.saw','gimmick.saw',{legacy:'gimmickSaw'});
  E('gimmick.pendulum','gimmick.pendulum',{legacy:'gimmickPendulum'});
  E('gimmick.fan','gimmick.fan',{legacy:'gimmickFan'});
  E('gimmick.flame','gimmick.flame',{legacy:'gimmickFlame'});
  E('gimmick.blocks','gimmick.blocks',{legacy:'gimmickBlocks'});
  E('gimmick.conveyor','gimmick.conveyor.loop');
  E('gimmick.piston','gimmick.piston');
  E('gimmick.door','gimmick.door');
  E('gimmick.elevator','gimmick.elevator');
  E('machine.hum','machine.hum.loop');
  E('machine.steam','machine.steam');
  E('machine.power.blackout','machine.power.down');
  E('machine.power.restore','machine.power.up');
  E('machine.alarm','machine.alarm');
  E('reward.collect','reward.collect',{legacy:'collect'});
  E('reward.combo.cue','reward.collect',{legacy:'comboCue',volume:.29,rate:1.20,cooldownMs:70,duck:[155,.64]});
  E('reward.combo.cue.big','reward.collect',{legacy:'comboCue',volume:.38,rate:1.52,cooldownMs:70,duck:[215,.50]});
  E('reward.coin','reward.coin');
  E('reward.fragment','reward.fragment');
  E('reward.checkpoint','reward.checkpoint');
  for(const b of ['intro','roar','hit','phase','defeat'])E('boss.'+b,'boss.'+b);
  E('ui.quiz.open','ui.quiz.open',{legacy:'quiz'});
  E('ui.correct','ui.correct',{legacy:'correct',duck:[190,.58]});
  E('ui.wrong','ui.wrong',{legacy:'wrong'});
  E('ui.stage.clear','ui.stage.clear',{legacy:'clear'});
  E('ui.stage.start','ui.stage.start',{legacy:'stageStart'});
  E('ui.button','ui.button');
  // D-2A-2 events for the new canonical sounds (emitted by D-2 features; event = sound id).
  for(const id of ['combat.melee.swing','combat.warn.hazard','combat.shockwave','combat.explosion.small','combat.explosion.large',
    'combat.missile.launch','combat.hit.ranged','combat.damage.light','combat.damage.heavy','enemy.armand.jet','enemy.armand.shield',
    'enemy.armand.shield.hit','enemy.drill.spin','enemy.ufo.hover','enemy.summon','enemy.slime','enemy.orc.vocal','enemy.grizzly.roar',
    'player.revive','player.special.charge','reward.bonus','reward.transform','gimmick.pipe','gimmick.raft','gimmick.button',
    'env.water.effect','env.lava','env.torch','env.night','env.waterfall'])
    E(id,sounds[id]?id:id+'.loop');
  E('ui.pause','ui.pause');

  // Every original SFX.* method → the events it emits (audio.js keeps the methods).
  const legacyMethods={};
  for(const [name,ev] of Object.entries(events))if(ev.legacy)(legacyMethods[ev.legacy]=legacyMethods[ev.legacy]||[]).push(name);

  const isNum=v=>typeof v==='number'&&Number.isFinite(v);
  function checkOverrides(where,o,errors){
    if('volume' in o&&!(isNum(o.volume)&&o.volume>=0&&o.volume<=1))errors.push(where+': volume 0..1');
    if('rate' in o&&!(isNum(o.rate)&&o.rate>=.5&&o.rate<=2))errors.push(where+': rate .5..2');
    if('pitch' in o&&!(Array.isArray(o.pitch)&&o.pitch.length===2&&o.pitch.every(isNum)&&o.pitch[0]>0&&o.pitch[0]<=o.pitch[1]))errors.push(where+': pitch [min,max]');
    for(const k of ['cooldownMs','eventCooldownMs'])if(k in o&&!(isNum(o[k])&&o[k]>=0))errors.push(where+': '+k+' >= 0');
  }
  function validate(){
    const errors=[];
    if(Object.keys(legacySamples).length!==36)errors.push('legacy samples must be 36');
    const usedSamples=new Set();
    const srcOk=(where,src)=>{
      if(src.startsWith('legacy:')){const k=src.slice(11);if(!src.startsWith('legacy:sfx_')||!legacySamples[k])errors.push(where+': unknown legacy sample '+src);else usedSamples.add(k);}
      else if(src.startsWith('synth:')){if(!SYNTH.includes(src.slice(6)))errors.push(where+': unknown synth '+src);}
      else if(src.startsWith('temp:')||src.startsWith('audio/temp/')){}
      else if(src.startsWith('canon:')){if(!/^canon:[A-Za-z0-9_]+$/.test(src))errors.push(where+': canon id '+src);}
      else if(!/^assets\/audio\/[a-z0-9_\-/]+\.(ogg|mp3|wav|m4a)$/.test(src))errors.push(where+': canon src must be assets/audio/*.ogg|mp3|wav|m4a');
    };
    for(const [key,s] of Object.entries(sounds)){
      const w='sound '+key;
      if(s.id!==key)errors.push(w+': id mismatch');
      if(!/^[a-z]+(\.[a-z0-9]+)+$/.test(key))errors.push(w+': id format');
      if(s.src===null){if(s.status!=='unregistered')errors.push(w+': null src must be unregistered');}
      else if(typeof s.src!=='string')errors.push(w+': src');
      else{
        if(s.status==='unregistered')errors.push(w+': unregistered must have null src');
        srcOk(w,s.src);
        const temp=s.src.startsWith('temp:')||s.src.startsWith('audio/temp/');
        if(temp!==(s.status==='temp'))errors.push(w+': temp sources only with status temp (and vice versa)');
        if(s.status==='temp'&&s.license!=='temp-test-only')errors.push(w+': temp license must be temp-test-only');
        if(s.src.startsWith('legacy:')&&s.status!=='legacy')errors.push(w+': legacy src needs status legacy');
        if(s.src.startsWith('canon:')!==(s.status==='approved'))errors.push(w+': canon src only with status approved (and vice versa)');
        if(s.status==='approved'&&s.license!==CANON_LICENSE)errors.push(w+': canon licence class');
      }
      if(s.variants!==undefined){
        if(!Array.isArray(s.variants)||!s.variants.length||!s.variants.includes(s.src))errors.push(w+': variants must include src');
        else for(const v of s.variants)if(typeof v!=='string'||!(v.startsWith('legacy:')||v.startsWith('canon:'))||v.split(':')[0]!==s.src.split(':')[0])errors.push(w+': variants same kind as src');else srcOk(w,v);
      }
      if(!BUSES.includes(s.bus))errors.push(w+': bus');
      if(!(Number.isInteger(s.priority)&&s.priority>=0&&s.priority<=3))errors.push(w+': priority 0..3');
      if(!(Number.isInteger(s.maxVoices)&&s.maxVoices>=1))errors.push(w+': maxVoices');
      checkOverrides(w,s,errors);
      if(s.spatial!==null&&!(s.spatial&&isNum(s.spatial.maxDist)&&s.spatial.maxDist>0))errors.push(w+': spatial');
      if(typeof s.loop!=='boolean')errors.push(w+': loop');
      if(!QUALITY.includes(s.quality))errors.push(w+': quality');
      if(!STATUS.includes(s.status))errors.push(w+': status');
      if(typeof s.license!=='string'||!s.license)errors.push(w+': license');
    }
    for(const k of Object.keys(legacySamples)){
      if(!usedSamples.has(k))errors.push('legacy sample not mapped: '+k);
      if(!sounds[legacySamples[k].sound])errors.push('legacy sample default sound missing: '+k);
    }
    for(const [name,ev] of Object.entries(events)){
      const w='event '+name;
      if(!sounds[ev.sound]){errors.push(w+': unknown sound '+ev.sound);continue;}
      checkOverrides(w,ev,errors);
      if(ev.duck!==undefined&&!(Array.isArray(ev.duck)&&isNum(ev.duck[0])&&isNum(ev.duck[1])))errors.push(w+': duck');
      if(ev.ladder!==undefined&&!(ev.ladder&&typeof ev.ladder.param==='string'&&isNum(ev.ladder.step)&&isNum(ev.ladder.max)))errors.push(w+': ladder');
      if(ev.by!==undefined)for(const [p,m] of Object.entries(ev.by))for(const [v,o] of Object.entries(m))checkOverrides(w+' by '+p+'='+v,o,errors);
    }
    return errors;
  }

  function deepFreeze(o){
    if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);for(const v of Object.values(o))deepFreeze(v);}
    return o;
  }
  root.HOJA_SOUND_REGISTRY=deepFreeze({
    version:1,buses:BUSES,quality:QUALITY,statuses:STATUS,synth:SYNTH,minGapMs:MIN_GAP_MS,
    legacySamples,sounds,events,legacyMethods,validate,canonReview:CANON_REVIEW,canonLicense:CANON_LICENSE,
    canonId(src){return typeof src==='string'&&src.startsWith('canon:')?src.slice(6):null;},
    soundFor(event){const e=events[event];return e?sounds[e.sound]||null:null;},
    legacyKey(src){return typeof src==='string'&&src.startsWith('legacy:sfx_')?src.slice(11):null;}
  });
})(typeof window!=='undefined'?window:globalThis);
