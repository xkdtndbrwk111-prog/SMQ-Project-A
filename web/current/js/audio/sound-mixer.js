'use strict';
// HOJA 2.0 Phase D-1B — sound mixer. window.HOJA_SOUND
//   emit(event, opts)  — game event → registry event → logical sound
//   play(id, opts)     — logical sound id directly
//   playLegacy(key, {volume, rate, gapMs}) — original playSampleSfx path
// Rules: global voice cap (16), per-id maxVoices, same id at most once per
// frame, per-source minimum gap (original 35 ms), event cooldowns, priority
// stealing (lowest-priority decor first; decor never steals), off-screen /
// distance attenuation via opts {x,y} and a camera provider, src null →
// silent + counted, suspend while the page is hidden, stopAll().
// The mixer owns no audio data: audio.js attaches a backend that supplies
// the AudioContext, master gain, decoded buffers and <audio> fallbacks.
// Optional quality hook: window.HOJA_QUALITY.factor('ambientSound') (0..1)
// scales decor / ambient voice caps.
// Phase D-2 (D-2A-1): four channels = the registry buses — bgm, ambient,
// sfx (game SFX), ui (UI SFX) — each with volume / mute / pause / resume /
// stop, voices tagged with an owner (scene) for cleanup, and setState() that
// applies the situation table (play / pause / quiz / hidden / transition / ended).
// Game SFX are stopped, never resumed from a past position; ambient loops are
// parked and restarted at their position; BGM belongs to the parent page and is
// forwarded through onBgmState(). stopAll() remains for a full stop only.
(function(root){
  const FRAME_MS=8;        // two requests closer than this are "the same frame"
  const DEFAULT_CAP=16;
  const DECOR_SHARE=.5;    // decor/ambient voices may use at most half the cap
  // D-2 sound restraint (supervisor decision 2026-12-05): one blow = one impact
  // sound. A canonical hit / damage / impact sound collapses only into another
  // impact of the SAME attack (same opts.blow key) that started less than
  // IMPACT_MS ago. Different attacks (different or no key), boss sounds, hazard
  // warnings and learning feedback (ui.*) are never collapsed by this rule.
  // The legacy player hurt carries the key 'hurt:player' so a canonical damage
  // sound of the same hit can pass that key. Legacy sounds are never collapsed.
  const IMPACT_MS=60;
  const IMPACT_RE=/^(combat\.(hit|damage)\.|combat\.block$|combat\.guard\.break$|element\.[a-z]+\.impact$|enemy\.armand\.shield\.hit$)/;
  const isCanon=s=>typeof s.src==='string'&&s.src.startsWith('canon:');
  const isImpact=s=>isCanon(s)&&IMPACT_RE.test(s.id);

  function create(options={}){
    const REG=options.registry||root.HOJA_SOUND_REGISTRY;
    if(!REG)throw Error('HOJA_SOUND: sound-registry.js must load first');
    let backend=options.backend||null;
    let voiceCap=options.voiceCap||DEFAULT_CAP;
    let camera=null;
    const qualityFn=options.quality||null;
    const busGain={sfx:1,ambient:1,ui:1,bgm:1};
    const CHANNELS=Object.keys(busGain);
    const chMuted={sfx:false,ambient:false,ui:false,bgm:false};
    const chPaused={sfx:false,ambient:false,ui:false,bgm:false};   // paused channel: no new voices; loops parked
    let parked=[];                                                  // paused looping voices to restart
    let owner=null;                                                 // current owner tag for new voices
    let gameState='play',hidden=false,bgmState='play',bgmListener=null;
    const lastSrcAt=Object.create(null);   // per source (legacy sample key / src)
    const lastIdAt=Object.create(null);    // per logical id (once per frame)
    const lastEventAt=Object.create(null); // per event (eventCooldownMs)
    const suspendReasons=new Set();
    let weSuspended=false;
    let voices=[];
    let stats;
    function resetStats(){
      stats={played:0,peak:0,dropped:0,stolen:0,collapsed:0,offscreen:0,suspended:0,failed:0,channelBlocked:0,stateChanges:0,unavailable:0,
        loopKept:0,impactCollapsed:0,loopUpdates:0,tuningMuted:0,
        unregistered:Object.create(null),unknown:Object.create(null),byId:Object.create(null)};
      stats.peak=voices.length;
    }
    resetStats();

    const now=()=>backend&&backend.now?backend.now():(typeof performance!=='undefined'?performance.now():Date.now());
    const rand=()=>backend&&backend.random?backend.random():Math.random();
    const muted=()=>!!(backend&&backend.muted&&backend.muted());

    function qualityFactor(){
      try{
        if(qualityFn)return clamp01(Number(qualityFn('ambientSound')));
        const Q=root.HOJA_QUALITY;
        if(Q&&typeof Q.factor==='function'){const f=Number(Q.factor('ambientSound'));return Number.isFinite(f)?clamp01(f):1;}
      }catch(_){}
      return 1;
    }
    function clamp01(v){return Number.isFinite(v)?Math.max(0,Math.min(1,v)):1;}
    const isDecor=s=>s.quality==='decor'||s.bus==='ambient';
    const rank=v=>v.priority*2+(v.decor?0:1);

    function purge(t){
      if(!voices.length)return;
      voices=voices.filter(v=>!v.done&&v.endAt>t);
    }
    function stopVoice(v,fadeMs){
      if(v.done)return;
      v.done=true;
      try{
        if(v.src){
          const ac=v.ctx,t=ac.currentTime,f=Math.max(.005,(fadeMs||20)/1000);
          v.gain.gain.cancelScheduledValues(t);
          v.gain.gain.setValueAtTime(v.gain.gain.value,t);
          v.gain.gain.linearRampToValueAtTime(0,t+f);
          v.src.stop(t+f+.005);
        }else if(v.el){v.el.pause();v.el.currentTime=0;}
        else if(v.nodes){for(const n of v.nodes)try{n.stop();}catch(_){}}
      }catch(_){}
    }

    // Resolve an event's settings (consumes randomness exactly like the
    // original SFX methods: variant choice first, then pitch jitter).
    function resolve(sound,ev,opts){
      const o={volume:sound.volume,rate:sound.rate,pitch:sound.pitch,cooldownMs:sound.cooldownMs};
      if(ev){for(const k of ['volume','rate','pitch','cooldownMs'])if(ev[k]!==undefined)o[k]=ev[k];
        if(ev.by)for(const [p,m] of Object.entries(ev.by)){
          if(opts[p]===undefined)continue;const ov=m[String(opts[p])];
          if(ov)for(const k of ['volume','rate','pitch','cooldownMs'])if(ov[k]!==undefined)o[k]=ov[k];
        }
        if(ev.ladder){const lv=Number(opts[ev.ladder.param])||0;o.rate=Math.min(ev.ladder.max,o.rate+lv*ev.ladder.step);}
      }
      if(opts.volume!==undefined)o.volume=opts.volume;
      if(opts.rate!==undefined)o.rate=opts.rate;
      let src=sound.src;
      if(sound.variants&&sound.variants.length>1)src=sound.variants[Math.floor(rand()*sound.variants.length)];
      const lo=o.pitch[0],hi=o.pitch[1];
      if(hi>lo){
        const c=Math.round((lo+hi)/2*1e6)/1e6,j=Math.round((hi-lo)/2*1e6)/1e6;
        o.rate=o.rate*(c*(1+(rand()*2-1)*j));
      }else if(lo!==1)o.rate=o.rate*lo;
      o.src=src;
      return o;
    }

    function countUnregistered(event){stats.unregistered[event]=(stats.unregistered[event]||0)+1;}

    function emit(event,opts={}){
      const ev=REG.events[event];
      if(!ev){stats.unknown[event]=(stats.unknown[event]||0)+1;countUnregistered(event);return false;}
      const sound=REG.sounds[ev.sound];
      if(!sound||sound.src===null||sound.status==='unregistered'){countUnregistered(event);return false;}
      if(ev.eventCooldownMs){
        const t=now();
        if(t-(lastEventAt[event]===undefined?-1e9:lastEventAt[event])<ev.eventCooldownMs){stats.collapsed++;return false;}
        lastEventAt[event]=t;
      }
      return start(sound,resolve(sound,ev,opts),opts,event);
    }
    function play(id,opts={}){
      const sound=REG.sounds[id];
      if(!sound||sound.src===null){countUnregistered('#'+id);return false;}
      return start(sound,resolve(sound,null,opts),opts,'#'+id);
    }
    // Original playSampleSfx(key,volume,rate,minGapMs): exact values, no jitter.
    function playLegacy(key,{volume=.55,rate=1,gapMs=REG.minGapMs}={}){
      const info=REG.legacySamples[key];
      const sound=info?REG.sounds[info.sound]:null;
      if(!sound){countUnregistered('legacy:'+key);return false;}
      return start(sound,{volume,rate,cooldownMs:gapMs,src:'legacy:sfx_'+key},{},'legacy:'+key);
    }

    function cameraDistance(x,y){
      if(!camera)return 0;
      let v=null;try{v=camera();}catch(_){}
      if(!v)return 0;
      const dx=x<v.x?v.x-x:x>v.x+v.width?x-(v.x+v.width):0;
      const dy=y<v.y?v.y-y:y>v.y+v.height?y-(v.y+v.height):0;
      return Math.hypot(dx,dy);
    }

    function start(sound,o,opts,label){
      if(muted())return false;
      if(suspendReasons.size){stats.suspended++;return false;}
      if(chMuted[sound.bus]||chPaused[sound.bus]){stats.channelBlocked++;return false;}
      // D-2A-2: a source this build does not serve (canonical audio without the local pack).
      if(backend&&backend.available&&!backend.available(o.src)){stats.unavailable++;return false;}
      const t=now();
      // D-2 restraint: an ambient loop already playing is kept, never restarted
      // or doubled by a repeated request (position and gain continue).
      if(sound.loop){const live=voices.find(v=>v.id===sound.id&&!v.done);
        if(live){stats.loopKept++;if(typeof opts.x==='number'&&typeof opts.y==='number')live.pos={x:opts.x,y:opts.y};return true;}}
      // D-2 restraint: one blow, one impact sound (canonical impacts only).
      if(isImpact(sound)&&opts.blow!=null){
        for(const v of voices)if(!v.done&&v.blow===opts.blow&&t-v.startedAt<IMPACT_MS){stats.impactCollapsed++;return true;}
      }
      // Live tuning (test / local builds only set it): muted, minimum interval per id.
      const tu=tuning.sounds[sound.id];
      if(tu&&tu.muted){stats.tuningMuted++;return false;}
      if(tu&&tu.minIntervalMs!=null&&t-(lastIdAt[sound.id]===undefined?-1e9:lastIdAt[sound.id])<tu.minIntervalMs){stats.collapsed++;return true;}
      // Same logical id twice in one frame → collapse.
      if(t-(lastIdAt[sound.id]===undefined?-1e9:lastIdAt[sound.id])<FRAME_MS){stats.collapsed++;return true;}
      // Same source within its minimum gap → collapse (original behaviour).
      const srcKey=o.src;
      if(t-(lastSrcAt[srcKey]===undefined?-1e9:lastSrcAt[srcKey])<o.cooldownMs){stats.collapsed++;return true;}
      // Distance / off-screen.
      let atten=1;
      const decor=isDecor(sound);
      if(sound.spatial&&typeof opts.x==='number'&&typeof opts.y==='number'){
        const d=cameraDistance(opts.x,opts.y);
        // Decorative one-shots off screen are dropped; a loop may start within
        // maxDist at an attenuated gain (update() follows the camera).
        if(d>0&&((decor&&!sound.loop)||d>=sound.spatial.maxDist)){stats.offscreen++;return false;}
        if(d>0)atten=1-d/sound.spatial.maxDist;
      }
      purge(t);
      // Voice limits.
      const f=decor?qualityFactor():1;
      const baseVoices=tu&&tu.maxVoices!=null?tu.maxVoices:sound.maxVoices;
      const idLimit=decor?Math.round(baseVoices*f):baseVoices;
      if(idLimit<=0){stats.dropped++;return false;}
      const same=voices.filter(v=>v.id===sound.id);
      if(sound.exclusive)for(const v of same)stopVoice(v,55);
      else if(same.length>=idLimit){stopVoice(same[0],20);stats.stolen++;}
      purgeDone();
      if(decor){
        const decorCap=Math.floor(voiceCap*DECOR_SHARE*f);
        if(voices.filter(v=>v.decor).length>=decorCap){stats.dropped++;return false;}
      }
      if(voices.length>=voiceCap){
        if(decor){stats.dropped++;return false;}
        const mine=sound.priority*2+1;
        let victim=null;
        for(const v of voices)if(!victim||rank(v)<rank(victim)||(rank(v)===rank(victim)&&v.startedAt<victim.startedAt))victim=v;
        if(!victim||rank(victim)>mine){stats.dropped++;return false;}
        stopVoice(victim,20);purgeDone();stats.stolen++;
      }
      lastIdAt[sound.id]=t;
      lastSrcAt[srcKey]=t;
      const vol=Math.max(0,Math.min(1,o.volume*(tu&&tu.gain!=null?tu.gain:1)*atten*(busGain[sound.bus]??1)));
      const voice=output(sound,srcKey,vol,o.rate,t,0);
      if(!voice){stats.failed++;return false;}
      voice.id=sound.id;voice.priority=sound.priority;voice.decor=decor;voice.startedAt=t;voice.label=label;
      voice.bus=sound.bus;voice.owner=opts.owner!==undefined?opts.owner:owner;voice.sound=sound;voice.vol=vol;voice.rate=o.rate;voice.srcKey=srcKey;
      voice.baseVol=o.volume*(tu&&tu.gain!=null?tu.gain:1);
      voice.blow=opts.blow!=null?opts.blow:(sound.id==='player.hurt'?'hurt:player':null);if(sound.loop&&sound.spatial&&typeof opts.x==='number'&&typeof opts.y==='number')voice.pos={x:opts.x,y:opts.y};
      voices.push(voice);
      stats.played++;stats.byId[sound.id]=(stats.byId[sound.id]||0)+1;
      if(voices.length>stats.peak)stats.peak=voices.length;
      return true;
    }
    function purgeDone(){voices=voices.filter(v=>!v.done);}
    function finish(voice){voice.done=true;voices=voices.filter(v=>v!==voice);}

    function output(sound,src,vol,rate,t,offsetS){
      if(!backend)return null;
      if(src.startsWith('synth:'))return synth(src.slice(6),vol);
      const r=Math.max(.5,Math.min(2,rate));
      const ac=backend.context?backend.context(false):null;
      const buf=backend.buffer?backend.buffer(src):null;
      if(ac&&buf){
        if(ac.state==='suspended')ac.resume().catch(()=>{});
        try{
          const s=ac.createBufferSource();
          s.buffer=buf;
          s.playbackRate.value=r;
          if(sound.loop)s.loop=true;
          const g=ac.createGain();
          g.gain.value=vol;
          s.connect(g).connect(backend.master());
          const off=sound.loop&&buf.duration?(offsetS||0)%buf.duration:0;
          const voice={src:s,gain:g,ctx:ac,endAt:sound.loop?Infinity:t+(buf.duration||2)/r*1000+50,ctxStart:ac.currentTime,offset:off,dur:buf.duration||0};
          s.onended=()=>finish(voice);
          s.start(0,off);
          return voice;
        }catch(_){}
      }
      // Fallback: HTMLAudio clone (no WebAudio / not decoded yet).
      const baseEl=backend.element?backend.element(src):null;
      if(!baseEl)return null;
      try{
        const el=baseEl.cloneNode(true);
        el.volume=vol*(backend.outputVolume?backend.outputVolume():1);
        el.playbackRate=r;
        if(sound.loop)el.loop=true;
        if(sound.loop&&offsetS)try{el.currentTime=offsetS;}catch(_){}
        if('preservesPitch' in el)el.preservesPitch=false;
        const voice={el,endAt:sound.loop?Infinity:t+(Number.isFinite(el.duration)&&el.duration>0?el.duration/r*1000+50:2000)};
        const p=el.play();
        if(p&&typeof p.catch==='function')p.catch(()=>{});
        el.addEventListener('ended',()=>{finish(voice);if(el.remove)el.remove();},{once:true});
        return voice;
      }catch(_){return null;}
    }

    const SYNTHS={
      // Original SFX.waterSplash: three short descending sine blips.
      waterSplash(ac,dest,vol){
        const nodes=[];
        for(let i=0;i<3;i++){
          const start=ac.currentTime+i*.055,osc=ac.createOscillator(),gain=ac.createGain();
          osc.type='sine';osc.frequency.setValueAtTime(360+i*90,start);
          osc.frequency.exponentialRampToValueAtTime(170+i*45,start+.11);
          gain.gain.setValueAtTime(.0001,start);gain.gain.linearRampToValueAtTime(.045*vol,start+.012);
          gain.gain.exponentialRampToValueAtTime(.0001,start+.14);
          osc.connect(gain);gain.connect(dest);osc.start(start);osc.stop(start+.15);
          nodes.push(osc);
        }
        return {nodes,ms:.26*1000+50};
      }
    };
    function synth(name,vol){
      const fn=SYNTHS[name];
      const ac=backend.context?backend.context(true):null;
      if(!fn||!ac||ac.state!=='running')return null;
      try{
        const r=fn(ac,backend.master(),vol);
        const voice={nodes:r.nodes,endAt:now()+r.ms};
        const last=r.nodes[r.nodes.length-1];
        if(last)last.onended=()=>finish(voice);
        return voice;
      }catch(_){return null;}
    }

    // ----- Live tuning (supervisor 2026-12-05) -------------------------------
    // Mixer settings only; sound files are never changed. Per sound id: gain
    // (0..2 × registry volume), minIntervalMs (minimum gap between starts of
    // that id), maxVoices (1..16), muted. Per channel: volume 0..1 (bgm is
    // forwarded to the parent page, which owns the music). Nothing here reads
    // or writes storage: only the test / local-build tuning panel calls it.
    const TUNING_FORMAT='HOJA_SOUND_TUNING';
    let tuning={sounds:{},channels:{}};
    let tuningListener=null;
    const num=(v,lo,hi)=>{v=Number(v);return Number.isFinite(v)?Math.max(lo,Math.min(hi,v)):null;};
    function setTuning(t){
      const out={sounds:{},channels:{}},ignored=[];
      const src=t&&typeof t==='object'?t:{};
      for(const [id,o] of Object.entries(src.sounds||{})){
        if(!REG.sounds[id]||!o||typeof o!=='object'){ignored.push(id);continue;}
        const e={};
        if(o.gain!=null){const g=num(o.gain,0,2);if(g!=null)e.gain=g;}
        if(o.minIntervalMs!=null){const g=num(o.minIntervalMs,0,5000);if(g!=null)e.minIntervalMs=Math.round(g);}
        if(o.maxVoices!=null){const g=num(o.maxVoices,1,16);if(g!=null)e.maxVoices=Math.round(g);}
        if(o.muted===true)e.muted=true;
        if(Object.keys(e).length)out.sounds[id]=e;
      }
      for(const [ch,v] of Object.entries(src.channels||{})){
        if(!CHANNELS.includes(ch)){ignored.push('channel:'+ch);continue;}
        const g=num(v,0,1);if(g!=null)out.channels[ch]=g;
      }
      tuning=out;
      for(const ch of CHANNELS)busGain[ch]=out.channels[ch]!=null?out.channels[ch]:1;
      // Audible at once while playing: muted ids stop; running loops take the new gain.
      for(const v of voices){
        if(v.done||!v.sound)continue;
        const e=out.sounds[v.id];
        if(e&&e.muted){stopVoice(v,40);continue;}
        if(v.sound.loop){v.baseVol=v.sound.volume*(e&&e.gain!=null?e.gain:1);
          const vol=Math.max(0,Math.min(1,v.baseVol*(busGain[v.bus]??1)));v.vol=vol;
          try{if(v.gain)v.gain.gain.setTargetAtTime(vol,v.ctx.currentTime,.05);else if(v.el)v.el.volume=vol*(backend&&backend.outputVolume?backend.outputVolume():1);}catch(_){}}
      }
      purgeDone();update();
      if(tuningListener)try{tuningListener(getTuning());}catch(_){}
      return {applied:Object.keys(out.sounds).length,channels:Object.keys(out.channels).length,ignored};
    }
    function getTuning(){return {format:TUNING_FORMAT,version:1,channels:Object.assign({},tuning.channels),sounds:JSON.parse(JSON.stringify(tuning.sounds))};}
    function tuningDefaults(){
      return {channels:Object.fromEntries(CHANNELS.map(ch=>[ch,1])),
        sounds:Object.fromEntries(Object.values(REG.sounds).map(s=>[s.id,{bus:s.bus,volume:s.volume,cooldownMs:s.cooldownMs,maxVoices:s.maxVoices,src:s.src,status:s.status||null,loop:!!s.loop}]))};
    }

    /** D-2 restraint: distance attenuation of positioned ambient loops follows
     *  the camera (called once per frame by the game; no randomness, no new voices). */
    function update(){
      if(!camera)return 0;let n=0;
      for(const v of voices){
        if(v.done||!v.pos||!v.sound||!v.sound.spatial)continue;
        const d=cameraDistance(v.pos.x,v.pos.y),md=v.sound.spatial.maxDist;
        const atten=d<=0?1:d>=md?0:1-d/md;
        const vol=Math.max(0,Math.min(1,v.baseVol*atten*(busGain[v.bus]??1)));
        if(Math.abs(vol-v.vol)<1e-3)continue;
        v.vol=vol;n++;
        try{if(v.gain){const t=v.ctx.currentTime;v.gain.gain.cancelScheduledValues(t);v.gain.gain.setTargetAtTime(vol,t,.05);}
          else if(v.el)v.el.volume=vol*(backend&&backend.outputVolume?backend.outputVolume():1);}catch(_){}
      }
      stats.loopUpdates+=n;return n;
    }
    function stopId(id,{fadeMs=55}={}){
      let n=0;for(const v of voices)if(v.id===id&&!v.done){stopVoice(v,fadeMs);n++;}
      purgeDone();return n;
    }
    function stopAll({fadeMs=20}={}){
      const n=voices.length;for(const v of voices)stopVoice(v,fadeMs);voices=[];parked=[];return n;
    }
    function suspend(reason='manual'){
      suspendReasons.add(reason);
      const ac=backend&&backend.context?backend.context(false):null;
      if(ac&&ac.state==='running'&&typeof ac.suspend==='function'){weSuspended=true;ac.suspend().catch(()=>{});}
    }
    function resume(reason='manual'){
      suspendReasons.delete(reason);
      if(suspendReasons.size||!weSuspended)return;
      weSuspended=false;
      const ac=backend&&backend.context?backend.context(false):null;
      if(ac&&ac.state==='suspended')ac.resume().catch(()=>{});
    }
    if(options.autoVisibility&&typeof document!=='undefined'&&document&&typeof document.addEventListener==='function'){
      document.addEventListener('visibilitychange',()=>{
        // D-2A-1: stop game/UI SFX and park ambient loops first, then suspend the context.
        if(document.visibilityState==='hidden'){setHidden(true);suspend('hidden');}else{resume('hidden');setHidden(false);}
      });
    }

    // ----- Channels (D-2A-1) ---------------------------------------------------
    const chOk=ch=>{if(!CHANNELS.includes(ch))throw Error('unknown sound channel: '+ch);return ch;};
    function position(v){
      if(v.src&&v.dur){const p=v.offset+(v.ctx.currentTime-v.ctxStart)*(v.rate||1);return p%v.dur;}
      if(v.el)return v.el.currentTime||0;
      return 0;
    }
    /** Stop every voice of a channel (no resume). Parked loops of the channel are dropped too. */
    function stopChannel(ch,{fadeMs=40}={}){
      chOk(ch);let n=0;
      for(const v of voices)if(v.bus===ch&&!v.done){stopVoice(v,fadeMs);n++;}
      purgeDone();parked=parked.filter(p=>p.bus!==ch);
      return n;
    }
    /** Pause: no new voices; looping voices are parked at their position, one-shots stop. */
    function pauseChannel(ch,{fadeMs=40}={}){
      chOk(ch);chPaused[ch]=true;
      for(const v of voices)if(v.bus===ch&&!v.done){
        if(v.sound&&v.sound.loop&&!parked.some(p=>p.voice===v))parked.push({voice:v,bus:ch,sound:v.sound,srcKey:v.srcKey,vol:v.vol,rate:v.rate,owner:v.owner,id:v.id,priority:v.priority,decor:v.decor,label:v.label,offset:position(v),pos:v.pos,baseVol:v.baseVol});
        stopVoice(v,fadeMs);
      }
      purgeDone();
    }
    /** Resume: allow new voices; parked loops restart once at their position (never duplicated). */
    function resumeChannel(ch){
      chOk(ch);if(!chPaused[ch])return 0;
      chPaused[ch]=false;
      if(chMuted[ch]||suspendReasons.size)return 0;
      let n=0;const keep=[];
      for(const p of parked){
        if(p.bus!==ch){keep.push(p);continue;}
        if(voices.some(v=>v.id===p.id&&v.owner===p.owner&&!v.done))continue; // already playing: no duplicate
        const v=output(p.sound,p.srcKey,p.vol,p.rate,now(),p.offset);
        if(!v)continue;
        Object.assign(v,{id:p.id,priority:p.priority,decor:p.decor,startedAt:now(),label:p.label,bus:p.bus,owner:p.owner,sound:p.sound,vol:p.vol,rate:p.rate,srcKey:p.srcKey,pos:p.pos,baseVol:p.baseVol});
        voices.push(v);n++;
      }
      parked=keep;return n;
    }
    function muteChannel(ch,on=true){
      chOk(ch);chMuted[ch]=!!on;
      if(on)for(const v of voices)if(v.bus===ch&&!v.done){if(v.sound&&v.sound.loop)parked.push({voice:v,bus:ch,sound:v.sound,srcKey:v.srcKey,vol:v.vol,rate:v.rate,owner:v.owner,id:v.id,priority:v.priority,decor:v.decor,label:v.label,offset:position(v),pos:v.pos,baseVol:v.baseVol});stopVoice(v,30);}
      purgeDone();
      if(!on&&!chPaused[ch]){chPaused[ch]=true;resumeChannel(ch);} // restarts parked loops only when the state allows the channel
    }
    /** Stop and forget every voice (and parked loop) tagged with this owner. */
    function cleanupOwner(tag,{fadeMs=40}={}){
      let n=0;for(const v of voices)if(v.owner===tag&&!v.done){stopVoice(v,fadeMs);n++;}
      purgeDone();parked=parked.filter(p=>p.owner!==tag);return n;
    }
    // Situation table (directive D-2A-1). bgm: what the parent page should do with its music.
    const STATES=Object.freeze({
      play:      {ambient:'play',  sfx:'play',  ui:'play',  bgm:'play'},
      pause:     {ambient:'pause', sfx:'stop',  ui:'play',  bgm:'pause'},
      quiz:      {ambient:'pause', sfx:'stop',  ui:'play',  bgm:'duck'},
      hidden:    {ambient:'pause', sfx:'stop',  ui:'stop',  bgm:'pause'},
      transition:{ambient:'clear', sfx:'clear', ui:'play',  bgm:'stop'},
      ended:     {ambient:'clear', sfx:'clear', ui:'play',  bgm:'stop'}
    });
    function applyChannels(){
      const st=STATES[hidden?'hidden':gameState];
      for(const ch of ['ambient','sfx','ui']){
        const a=st[ch];
        if(a==='play')resumeChannel(ch);
        else if(a==='pause')pauseChannel(ch);
        else{chPaused[ch]=true;stopChannel(ch);if(a==='clear')parked=parked.filter(p=>p.bus!==ch);}
        if(a==='clear')chPaused[ch]=false; // cleared channels accept the next scene's sounds
      }
      // A cleared/stopped game SFX channel stays closed until play (no sounds from the past).
      if(st.sfx==='stop')chPaused.sfx=true;
      if(st.ui==='stop')chPaused.ui=true;
      if(st.bgm!==bgmState){bgmState=st.bgm;if(bgmListener)try{bgmListener(bgmState);}catch(_){}}
    }
    /** Game state: 'play' | 'pause' | 'quiz' | 'transition' | 'ended'. Hidden is tracked separately. */
    function setState(state){
      if(!STATES[state]||state==='hidden')throw Error('unknown sound state: '+state);
      if(state===gameState)return false;
      gameState=state;stats.stateChanges++;applyChannels();return true;
    }
    function setHidden(on){
      on=!!on;if(on===hidden)return false;
      hidden=on;stats.stateChanges++;applyChannels();return true;
    }

    function snapshot(){
      purge(now());
      const copy=o=>Object.assign({},o);
      return {active:voices.length,peak:stats.peak,played:stats.played,dropped:stats.dropped,stolen:stats.stolen,
        collapsed:stats.collapsed,loopKept:stats.loopKept,impactCollapsed:stats.impactCollapsed,loopUpdates:stats.loopUpdates,tuningMuted:stats.tuningMuted,offscreen:stats.offscreen,suspended:stats.suspended,failed:stats.failed,
        voiceCap,qualityFactor:qualityFactor(),suspendedBy:[...suspendReasons],
        state:gameState,hidden,bgmState,channelBlocked:stats.channelBlocked,unavailable:stats.unavailable,stateChanges:stats.stateChanges,
        channels:Object.fromEntries(CHANNELS.map(ch=>[ch,{volume:busGain[ch],muted:chMuted[ch],paused:chPaused[ch],active:voices.filter(v=>v.bus===ch).length,parked:parked.filter(p=>p.bus===ch).length}])),
        unregistered:copy(stats.unregistered),unknown:copy(stats.unknown),byId:copy(stats.byId),
        voices:voices.map(v=>({id:v.id,priority:v.priority,decor:v.decor,bus:v.bus,owner:v.owner}))};
    }

    return {
      registry:REG,emit,play,playLegacy,stopId,update,IMPACT_MS,
      setTuning,getTuning,resetTuning(){return setTuning(null);},tuningDefaults,TUNING_FORMAT,
      onTuning(fn){tuningListener=typeof fn==='function'?fn:null;},
      channelVolume(ch){chOk(ch);return busGain[ch];},stopAll,suspend,resume,
      CHANNELS,STATES,setState,setHidden,stopChannel,pauseChannel,resumeChannel,muteChannel,cleanupOwner,
      setOwner(tag){owner=tag==null?null:tag;},
      setChannelVolume(ch,v){chOk(ch);busGain[ch]=clamp01(Number(v));},
      onBgmState(fn){bgmListener=typeof fn==='function'?fn:null;if(bgmListener)try{bgmListener(bgmState);}catch(_){}},
      get state(){return gameState;},get bgmState(){return bgmState;},
      attach(b){backend=b;return this;},
      setCamera(fn){camera=typeof fn==='function'?fn:null;},
      setVoiceCap(n){voiceCap=Math.max(1,n|0);},
      setBusVolume(bus,v){if(bus in busGain)busGain[bus]=clamp01(Number(v));},
      stats:snapshot,resetStats,
      get suspended(){return suspendReasons.size>0;}
    };
  }

  const mixer=create({autoVisibility:true});
  mixer.create=create;
  mixer.FRAME_MS=FRAME_MS;
  mixer.DEFAULT_CAP=DEFAULT_CAP;
  root.HOJA_SOUND=mixer;
})(typeof window!=='undefined'?window:globalThis);
