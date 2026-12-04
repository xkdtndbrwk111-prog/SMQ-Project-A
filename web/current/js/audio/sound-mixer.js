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
(function(root){
  const FRAME_MS=8;        // two requests closer than this are "the same frame"
  const DEFAULT_CAP=16;
  const DECOR_SHARE=.5;    // decor/ambient voices may use at most half the cap

  function create(options={}){
    const REG=options.registry||root.HOJA_SOUND_REGISTRY;
    if(!REG)throw Error('HOJA_SOUND: sound-registry.js must load first');
    let backend=options.backend||null;
    let voiceCap=options.voiceCap||DEFAULT_CAP;
    let camera=null;
    const qualityFn=options.quality||null;
    const busGain={sfx:1,ambient:1,ui:1,bgm:1};
    const lastSrcAt=Object.create(null);   // per source (legacy sample key / src)
    const lastIdAt=Object.create(null);    // per logical id (once per frame)
    const lastEventAt=Object.create(null); // per event (eventCooldownMs)
    const suspendReasons=new Set();
    let weSuspended=false;
    let voices=[];
    let stats;
    function resetStats(){
      stats={played:0,peak:0,dropped:0,stolen:0,collapsed:0,offscreen:0,suspended:0,failed:0,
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
      const t=now();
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
        if(d>0&&(decor||d>=sound.spatial.maxDist)){stats.offscreen++;return false;}
        if(d>0)atten=1-d/sound.spatial.maxDist;
      }
      purge(t);
      // Voice limits.
      const f=decor?qualityFactor():1;
      const idLimit=decor?Math.round(sound.maxVoices*f):sound.maxVoices;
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
      const vol=Math.max(0,Math.min(1,o.volume*atten*(busGain[sound.bus]??1)));
      const voice=output(sound,srcKey,vol,o.rate,t);
      if(!voice){stats.failed++;return false;}
      voice.id=sound.id;voice.priority=sound.priority;voice.decor=decor;voice.startedAt=t;voice.label=label;
      voices.push(voice);
      stats.played++;stats.byId[sound.id]=(stats.byId[sound.id]||0)+1;
      if(voices.length>stats.peak)stats.peak=voices.length;
      return true;
    }
    function purgeDone(){voices=voices.filter(v=>!v.done);}
    function finish(voice){voice.done=true;voices=voices.filter(v=>v!==voice);}

    function output(sound,src,vol,rate,t){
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
          const g=ac.createGain();
          g.gain.value=vol;
          s.connect(g).connect(backend.master());
          const voice={src:s,gain:g,ctx:ac,endAt:t+(buf.duration||2)/r*1000+50};
          s.onended=()=>finish(voice);
          s.start();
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
        if('preservesPitch' in el)el.preservesPitch=false;
        const voice={el,endAt:t+(Number.isFinite(el.duration)&&el.duration>0?el.duration/r*1000+50:2000)};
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

    function stopId(id,{fadeMs=55}={}){
      let n=0;for(const v of voices)if(v.id===id&&!v.done){stopVoice(v,fadeMs);n++;}
      purgeDone();return n;
    }
    function stopAll({fadeMs=20}={}){
      const n=voices.length;for(const v of voices)stopVoice(v,fadeMs);voices=[];return n;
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
        if(document.visibilityState==='hidden')suspend('hidden');else resume('hidden');
      });
    }

    function snapshot(){
      purge(now());
      const copy=o=>Object.assign({},o);
      return {active:voices.length,peak:stats.peak,played:stats.played,dropped:stats.dropped,stolen:stats.stolen,
        collapsed:stats.collapsed,offscreen:stats.offscreen,suspended:stats.suspended,failed:stats.failed,
        voiceCap,qualityFactor:qualityFactor(),suspendedBy:[...suspendReasons],
        unregistered:copy(stats.unregistered),unknown:copy(stats.unknown),byId:copy(stats.byId),
        voices:voices.map(v=>({id:v.id,priority:v.priority,decor:v.decor}))};
    }

    return {
      registry:REG,emit,play,playLegacy,stopId,stopAll,suspend,resume,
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
