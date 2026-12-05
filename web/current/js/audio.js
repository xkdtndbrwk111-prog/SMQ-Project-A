'use strict';
window.HOJA_CREATE_AUDIO=function({activeScene,remainingMs}){
  // ---------------------------------------------------------------------------
  // SFX — V0.19
  // Every sound is an embedded, pre-compressed asset (mono 22.05kHz MP3).
  // Each <audio> data URI is decoded ONCE into a WebAudio buffer; playback
  // creates a cheap BufferSource with rate/volume variation. No synthesis.
  // HTMLAudio clone playback is kept only as a fallback for browsers without
  // WebAudio / decodeAudioData.
  // Phase D-1B: every SFX.* method keeps its name/signature but now emits a
  // registry event (js/audio/sound-registry.js) played by the common mixer
  // (js/audio/sound-mixer.js). Volumes, rates, jitter and minimum gaps are
  // the registry entries, identical to the values used here before.
  // ---------------------------------------------------------------------------
  const SOUND_REG=window.HOJA_SOUND_REGISTRY;
  const SOUND_MIX=window.HOJA_SOUND;
  if(!SOUND_REG||!SOUND_MIX)throw Error('js/audio/sound-registry.js and js/audio/sound-mixer.js must load before js/audio.js');
  let AUDIO_CTX=null;
  let AUDIO_MASTER=null;
  let AUDIO_MUTED=true;
  // V0.5.3: the parent screen owns BGM; only original gameplay SFX are local.
  window.addEventListener('message',function(evt){
   if(!evt.data||evt.data.type!=='HOJA_PARENT_AUDIO_STATE_V053')return;
   AUDIO_MUTED=!Boolean(evt.data.sfxOn);
   const gameMusic=document.getElementById('hojaBgm');if(gameMusic){gameMusic.muted=true;gameMusic.pause();}
  },false);
  let HOJA_STUDENT_VOLUME=1; // relative to original per-sound volumes
  const SAMPLE_BUFFERS=Object.create(null);
  const BGM_VOLUME=.25;
  // V0.59 — time-limited BGM ducking on milestones and major impacts.
  // Small duck only: no new audio files, no global mute/tempo changes.
  let HOJA_BGM_DUCK_UNTIL=0;
  let HOJA_BGM_DUCK_FACTOR=1;
  let HOJA_BGM_DUCK_TIMER=null;
  function hojaBgmDuck(ms=160,factor=.64){
    if(AUDIO_MUTED)return;
    const until=performance.now()+ms;
    if(until>HOJA_BGM_DUCK_UNTIL)HOJA_BGM_DUCK_UNTIL=until;
    HOJA_BGM_DUCK_FACTOR=Math.min(HOJA_BGM_DUCK_FACTOR,factor);
    const el=document.getElementById('hojaBgm');
    if(el)el.volume=BGM_VOLUME*HOJA_BGM_DUCK_FACTOR*HOJA_STUDENT_VOLUME;
    if(HOJA_BGM_DUCK_TIMER!==null)clearTimeout(HOJA_BGM_DUCK_TIMER);
    const restore=()=>{
      const remaining=HOJA_BGM_DUCK_UNTIL-performance.now();
      if(remaining>1){HOJA_BGM_DUCK_TIMER=setTimeout(restore,remaining);return;}
      HOJA_BGM_DUCK_UNTIL=0;HOJA_BGM_DUCK_FACTOR=1;HOJA_BGM_DUCK_TIMER=null;
      if(el)el.volume=BGM_VOLUME*HOJA_STUDENT_VOLUME;
    };
    HOJA_BGM_DUCK_TIMER=setTimeout(restore,ms);
  }
  function hojaBgmDuckReset(){
    if(HOJA_BGM_DUCK_TIMER!==null)clearTimeout(HOJA_BGM_DUCK_TIMER);
    HOJA_BGM_DUCK_TIMER=null;HOJA_BGM_DUCK_UNTIL=0;HOJA_BGM_DUCK_FACTOR=1;
    const el=document.getElementById('hojaBgm');if(el)el.volume=BGM_VOLUME*HOJA_STUDENT_VOLUME;
  }
  // V0.33: No hurry warning SFX. 100s only accelerates the existing BGM.
  function startBgm(){ const silentBgm=document.getElementById('hojaBgm');if(silentBgm){silentBgm.muted=true;silentBgm.pause();}return;

    const el=document.getElementById('hojaBgm');
    if(!el||AUDIO_MUTED)return;
    el.volume=BGM_VOLUME*HOJA_STUDENT_VOLUME*(performance.now()<HOJA_BGM_DUCK_UNTIL?HOJA_BGM_DUCK_FACTOR:1);
    // With pitch correction off this is the classic urgent chiptune double speed.
    const fast=remainingMs()<=100000;
    el.playbackRate=fast?1.5:1;
    if('preservesPitch' in el)el.preservesPitch=false;
    if('webkitPreservesPitch' in el)el.webkitPreservesPitch=false;
    if(!el.paused)return;
    const p=el.play();
    if(p&&typeof p.catch==='function')p.catch(()=>{}); // user gesture required by browsers
  }
  function syncBgm(){
    const el=document.getElementById('hojaBgm');
    if(!el)return;
    const scene=activeScene();
    const blocked=AUDIO_MUTED || (scene&&(
      scene.manualPaused||scene.timeUp||
      scene.clear&&scene.clearElapsedMs>7000));
    if(blocked){el.pause();return;}
    startBgm();
  }

  // The 36 embedded samples: key → <audio id="sfx_*"> (from the registry).
  const SAMPLE_SFX_IDS=Object.freeze(Object.fromEntries(
    Object.values(SOUND_REG.legacySamples).map(x=>[x.key,x.element])));

  function audioCtx(){
    if(!AUDIO_CTX){
      const Ctx=window.AudioContext||window.webkitAudioContext;
      if(!Ctx)return null;
      try{
        AUDIO_CTX=new Ctx();
        AUDIO_MASTER=AUDIO_CTX.createGain();
        AUDIO_MASTER.gain.value=HOJA_STUDENT_VOLUME;
        AUDIO_MASTER.connect(AUDIO_CTX.destination);
      }catch(_){AUDIO_CTX=null;return null;}
    }
    return AUDIO_CTX;
  }

  function dataUriToArrayBuffer(uri){
    const comma=uri.indexOf(',');
    const bin=atob(uri.slice(comma+1));
    const out=new Uint8Array(bin.length);
    for(let i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);
    return out.buffer;
  }

  function decodeBuffer(ac,ab){
    return new Promise((resolve,reject)=>{
      try{
        const p=ac.decodeAudioData(ab,resolve,reject);
        if(p&&typeof p.then==='function')p.then(resolve,reject);
      }catch(err){reject(err)}
    });
  }

  // D-2A-2: canonical HOJA audio, only where a LOCAL restricted build announces the
  // 'audio' pack (window.HOJA_RESTRICTED_LOCAL.packs.audio). Public builds: no URL,
  // nothing is fetched and canonical sounds stay silent (counted as failed/unavailable).
  const CANON=window.HOJA_SOUND_CANON||null;
  const CANON_BUFFERS=Object.create(null),CANON_LOADING=Object.create(null);
  function loadCanon(id){
    if(!CANON||CANON_BUFFERS[id]||CANON_LOADING[id])return CANON_LOADING[id]||Promise.resolve(CANON_BUFFERS[id]);
    const url=CANON.url(id),ac=audioCtx();
    if(!url||!ac)return Promise.resolve(null);
    return CANON_LOADING[id]=fetch(url).then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})
      .then(ab=>decodeBuffer(ac,ab)).then(b=>{CANON_BUFFERS[id]=b;return b;})
      .catch(err=>{console.warn('canonical audio unavailable',id,err);return null;})
      .finally(()=>{delete CANON_LOADING[id];});
  }
  async function preloadSampleSfx(){
    const ac=audioCtx();
    if(!ac)return;
    if(CANON)for(const id of Object.keys(CANON.files))if(CANON.url(id))loadCanon(id);
    await Promise.all(Object.entries(SAMPLE_SFX_IDS).map(async([key,id])=>{
      const el=document.getElementById(id);
      if(!el)return;
      try{
        SAMPLE_BUFFERS[key]=await decodeBuffer(ac,dataUriToArrayBuffer(el.getAttribute('src')));
      }catch(err){
        console.warn('SFX decode failed',key,err);
      }
    }));
  }

  function unlockAudio(){
    const ac=audioCtx();
    if(ac&&ac.state==='suspended')ac.resume().catch(()=>{});
  }
  window.addEventListener('keydown',()=>{unlockAudio();syncBgm();});
  window.addEventListener('pointerdown',()=>{unlockAudio();syncBgm();});

  // Backend for the shared mixer: this page's AudioContext, master gain,
  // decoded legacy buffers and <audio> elements (HTMLAudio fallback).
  SOUND_MIX.attach({
    context:create=>create?audioCtx():AUDIO_CTX,
    master:()=>AUDIO_MASTER,
    buffer:src=>{const k=SOUND_REG.legacyKey(src);if(k)return SAMPLE_BUFFERS[k];const c=SOUND_REG.canonId&&SOUND_REG.canonId(src);if(c){if(!CANON_BUFFERS[c])loadCanon(c);return CANON_BUFFERS[c];}return undefined;},
    element:src=>{const k=SOUND_REG.legacyKey(src),id=k&&SAMPLE_SFX_IDS[k];return id?document.getElementById(id):null;},
    available:src=>{const c=SOUND_REG.canonId&&SOUND_REG.canonId(src);return !c||!!(CANON&&CANON.url(c));},
    muted:()=>AUDIO_MUTED,
    outputVolume:()=>HOJA_STUDENT_VOLUME,
    now:()=>performance.now(),
    random:()=>Math.random()
  });

  function stopHojaSnore(){SOUND_MIX.stopId('player.sleep',{fadeMs:55});}
  // D-2A-1: the parent page owns BGM; tell it what the situation table wants
  // ('play' | 'duck' | 'pause' | 'stop'). Same-window pages (no parent) ignore it.
  if(SOUND_MIX.onBgmState&&window.parent&&window.parent!==window)SOUND_MIX.onBgmState(bgm=>{
    try{window.parent.postMessage({type:'HOJA_GAME_AUDIO_STATE_V1',bgm},'*');}catch(_){}
  });
  // D-2 live sound tuning (test / local builds only call setTuning): the BGM channel
  // volume belongs to the parent's music, so forward it with the current state.
  if(SOUND_MIX.onTuning&&window.parent&&window.parent!==window)SOUND_MIX.onTuning(t=>{
    try{window.parent.postMessage({type:'HOJA_GAME_AUDIO_STATE_V1',bgm:SOUND_MIX.bgmState,bgmGain:t.channels.bgm??1},'*');}catch(_){}
  });
  // Original direct sample API (arcade.html still calls it): exact values.
  function playSampleSfx(key,volume=.55,rate=1,minGapMs=35){
    return SOUND_MIX.playLegacy(key,{volume,rate,gapMs:minGapMs});
  }
  // Emit a registry event; the BGM duck an event defines follows the sound,
  // exactly like the original methods did.
  function emit(name,opts){
    const played=SOUND_MIX.emit(name,opts);
    const ev=SOUND_REG.events[name];
    if(ev&&ev.duck)hojaBgmDuck(ev.duck[0],ev.duck[1]);
    return played;
  }

  const SFX={
    jump(){emit('player.jump')},
    sleep(){return emit('player.sleep')},
    // Combo ladder: every extra stomp in one airtime raises the pitch a step.
    stomp(combo=1){
      const k=Math.max(0,Math.min(8,(combo|0)-1));
      emit('combat.stomp');
      if(k>0)emit('combat.stomp.combo',{level:k});
    },
    // A single shell may hit several enemies on one frame: the event has a
    // 60 ms group cooldown in the registry.
    shellHit(){emit('combat.shell.hit')},
    comboCue(level){emit(level>=3?'reward.combo.cue.big':'reward.combo.cue')},
    raftWarning(){emit('gimmick.raft.warning')},
    crumbleWarning(){emit('gimmick.crumble.warning')},
    bonk(){emit('player.bonk')},
    skid(){emit('player.skid')},
    strongStart(){emit('combat.strong.start')},
    strongImpact(){emit('combat.strong.impact')},
    stoneCrack(){emit('env.stone.crack')},
    stoneBreak(){emit('env.stone.break')},
    land(){emit('player.land')},
    quiz(){emit('ui.quiz.open')},
    correct(){emit('ui.correct')},
    wrong(){emit('ui.wrong')},
    death(){emit('player.death')},
    clear(){emit('ui.stage.clear')},
    hop(){emit('enemy.hop')},
    stageStart(){emit('ui.stage.start')},
    enemyJump(){emit('enemy.jump')},
    owlWake(){emit('enemy.owl.wake')},
    owlDash(){emit('enemy.owl.dash')},
    roachAlert(){emit('enemy.roach.alert')},
    ghostAlert(){emit('enemy.ghost.alert')},
    hermieWake(){emit('enemy.hermie.wake')},
    martianAlert(){emit('enemy.martian.alert')},
    martianCharge(){emit('enemy.martian.charge')},
    robotStun(){emit('enemy.robot.stun')},
    robotReboot(){emit('enemy.robot.reboot')},
    circuitAlert(){emit('enemy.circuit.alert')},
    // Reuse existing samples; these cues never consume gameplay randomness.
    gimmickSaw(){emit('gimmick.saw')},
    gimmickPendulum(){emit('gimmick.pendulum')},
    gimmickFan(){emit('gimmick.fan')},
    gimmickFlame(){emit('gimmick.flame')},
    gimmickBlocks(){emit('gimmick.blocks')},
    waterSplash(){emit('env.water.splash')},
    spring(){emit('gimmick.spring')},
    collect(){emit('reward.collect')},
    coin(){emit('reward.coin')},
    crumble(){emit('gimmick.crumble')},
    step(kind,loud=false){
      const name='player.step.'+kind;
      // Unknown surface: the original still drew variant + jitter randomness.
      if(!SOUND_REG.soundFor(name)?.src){Math.random();Math.random();}
      emit(name,{loud:!!loud});
    }
  };
  function toggleSound(){
      AUDIO_MUTED=!AUDIO_MUTED;
      if(AUDIO_MUTED)stopHojaSnore();
      const btn=document.getElementById('soundBtn');
      if(btn)btn.textContent=AUDIO_MUTED?'소리 끔':'소리 켬';
      if(!AUDIO_MUTED)audioCtx();
      syncBgm();
  }

  function setVolume(value){
      HOJA_STUDENT_VOLUME=Math.max(0,Math.min(1,value));
      if(AUDIO_MASTER)AUDIO_MASTER.gain.value=HOJA_STUDENT_VOLUME;
      const bgm=document.getElementById('hojaBgm');
      if(bgm)bgm.volume=BGM_VOLUME*HOJA_STUDENT_VOLUME*HOJA_BGM_DUCK_FACTOR;
  }

  return {SFX,hojaBgmDuckReset,syncBgm,unlockAudio,playSampleSfx,stopHojaSnore,preloadSampleSfx,
    toggleSound,setVolume,emit,stopAll:()=>SOUND_MIX.stopAll(),sound:SOUND_MIX,
    audioContext:()=>AUDIO_CTX,sampleBuffer:key=>SAMPLE_BUFFERS[key],loadedSamples:()=>Object.keys(SAMPLE_BUFFERS).length,
    get muted(){return AUDIO_MUTED;},get volume(){return HOJA_STUDENT_VOLUME;}};
};
