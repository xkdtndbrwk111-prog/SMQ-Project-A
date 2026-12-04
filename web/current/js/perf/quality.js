'use strict';
// Phase D-1: Adaptive Quality — the ONE controller that watches frame time and
// decides the decorative quality level. Individual effects never measure FPS;
// they ask `HOJA_QUALITY.factor(name)` / `HOJA_QUALITY.count(name, base)`.
//
// Rules (supervisor directive §5, initial test values — not final balance):
//  - Only decorative output changes. Physics, collision, AI, damage, score,
//    attack/hazard telegraphs, projectiles, HUD and required glow never read this.
//  - Frames while hidden / quiz / pause / loading / transitions are excluded.
//  - Downgrade fast, upgrade cautiously, never flap.
//  - Changing level only changes counts, visibility and update rates: no
//    texture regeneration, no reload, no canvas resize.
// Plain script (no modules) so it also runs under node:vm for unit tests.
(function(root){
  const LEVELS=Object.freeze(['high','medium','low','minimal']);
  // factor[name][levelIndex]. Values follow the directive's §5-3 table; they
  // are initial design values to be tuned from measurements.
  const FACTORS=Object.freeze({
    ambientParticles:Object.freeze([1,.6,.3,0]),   // fireflies (P50), cave dust motes (P56)
    weather:Object.freeze([1,.7,.4,.15]),          // falling leaves / snow
    bgAnimation:Object.freeze([1,1,.5,0]),         // background decoration animation update rate
    halo:Object.freeze([1,.5,0,0]),                // decorative background light halos
    parallax:Object.freeze([1,1,1,.5]),            // parallax layer budget (low keeps layers; minimal trims)
    splash:Object.freeze([1,.7,.4,.2]),            // decorative splash / bubble particles
    moveDust:Object.freeze([1,.7,.5,.25]),         // run/jump/land dust
    decorParticles:Object.freeze([1,.7,.4,.2]),    // leaves from crumbles, celebration sparkles
    filters:Object.freeze([1,.5,0,0]),             // decorative filters
    ambientSound:Object.freeze([1,1,.7,.5])        // decorative ambient voices
  });
  const PROFILES=Object.freeze({
    60:Object.freeze({down:[[50,5000,1],[40,3000,1],[25,2000,2]],up:[58,30000]}),
    30:Object.freeze({down:[[27,5000,1],[22,3000,1],[15,2000,2]],up:[29.5,30000]})
  });
  const STORAGE_KEY='hoja.quality.v1';
  const WINDOW_MS=1000,CHANGE_GRACE_MS=2000,DOWN_COOLDOWN_MS=10000,STABLE_SAVE_MS=60000;
  const FLAP_WINDOW_MS=30000,BACKOFF_START_MS=60000,BACKOFF_MAX_MS=480000;
  const LOCK_WINDOW_MS=60000,LOCK_MAX_CHANGES=3,STALL_EXCLUDE_MS=500;
  const RING=512;

  function create(opts={}){
    const storage=opts.storage===undefined?safeStorage():opts.storage;
    const listeners=new Set();
    const deltas=new Float64Array(RING),stamps=new Float64Array(RING);
    let head=0,size=0,windowSum=0;
    let level=0,mode='auto',manualLevel=null,profile=60,profileLocked=false;
    let below=[null,null,null],above=null,ignoreUntil=0,downCooldownUntil=0,levelSince=0;
    let lastUpAt=-Infinity,lastUpFrom=-1;
    const upBlockedUntil=[0,0,0,0],upBackoff=[0,0,0,0];
    let changeTimes=[],locked=false,lastNow=0,refresh=[];
    const stats={transitions:0,downs:0,ups:0,excludedFrames:0,sampledFrames:0,profileSwitches:0,lockedAt:null,history:[]};

    const saved=load();
    if(saved){
      if(saved.mode==='manual'&&LEVELS.includes(saved.manualLevel)){mode='manual';manualLevel=saved.manualLevel;level=LEVELS.indexOf(saved.manualLevel);}
      else if(LEVELS.includes(saved.stableLevel))level=LEVELS.indexOf(saved.stableLevel);
      if(saved.profile===30)profile=30;
    }

    function load(){try{const v=storage&&JSON.parse(storage.getItem(STORAGE_KEY)||'null');return v&&v.v===1?v:null;}catch{return null;}}
    function save(extra){try{storage&&storage.setItem(STORAGE_KEY,JSON.stringify({v:1,mode,manualLevel,stableLevel:LEVELS[level],profile,...extra}));}catch{}}
    function clearWindow(){head=0;size=0;windowSum=0;below=[null,null,null];above=null;}
    function windowFps(){
      if(size<2||windowSum<WINDOW_MS*.5)return null;
      return 1000*size/windowSum;
    }
    function emit(reason,from,now){
      stats.transitions++;
      stats.history.push({t:Math.round(now),from:LEVELS[from],to:LEVELS[level],reason,profile});
      if(stats.history.length>50)stats.history.shift();
      for(const fn of listeners){try{fn(LEVELS[level],LEVELS[from],reason);}catch(e){setTimeout(()=>{throw e;});}}
    }
    function setLevel(next,reason,now){
      next=Math.max(0,Math.min(LEVELS.length-1,next));
      if(next===level)return false;
      const from=level;level=next;levelSince=now;ignoreUntil=now+CHANGE_GRACE_MS;clearWindow();
      if(mode==='auto'){
        changeTimes.push(now);changeTimes=changeTimes.filter(t=>now-t<=LOCK_WINDOW_MS);
        if(next>from){
          stats.downs++;downCooldownUntil=now+DOWN_COOLDOWN_MS;
          // Flap: an upgrade that fails quickly blocks that upgrade with growing backoff.
          // `from` is the level that could not be held after the last upgrade.
          if(lastUpFrom===next&&now-lastUpAt<FLAP_WINDOW_MS){
            upBackoff[from]=upBackoff[from]?Math.min(BACKOFF_MAX_MS,upBackoff[from]*2):BACKOFF_START_MS;
            upBlockedUntil[from]=now+upBackoff[from];
          }
        }else{stats.ups++;lastUpAt=now;lastUpFrom=from;}
        if(changeTimes.length>LOCK_MAX_CHANGES){locked=true;stats.lockedAt={t:Math.round(now),level:LEVELS[level]};}
      }
      emit(reason,from,now);
      return true;
    }
    function decide(now){
      const fps=windowFps();if(fps==null)return;
      const p=PROFILES[profile];
      for(let i=0;i<p.down.length;i++){
        const [thr]=p.down[i];
        if(fps<thr){if(below[i]==null)below[i]=now;}else below[i]=null;
      }
      if(fps>=p.up[0]){if(above==null)above=now;}else above=null;
      if(locked)return;
      // Severe path first (ignores the downgrade cooldown), then fast, then normal.
      for(let i=p.down.length-1;i>=0;i--){
        const [thr,hold,steps]=p.down[i];
        if(below[i]!=null&&now-below[i]>=hold){
          if(i<p.down.length-1&&now<downCooldownUntil)continue;
          if(level===LEVELS.length-1){
            // Already minimal and still under the 60 FPS profile: switch the
            // target to 30 FPS (rendering target only — physics stays fixed-step).
            if(profile===60&&!profileLocked){profile=30;stats.profileSwitches++;clearWindow();ignoreUntil=now+CHANGE_GRACE_MS;save();emit('profile-30',level,now);}
            else below[i]=now; // nothing lower; restart the hold timer
            return;
          }
          setLevel(level+steps,`fps<${thr} ${hold/1000}s`,now);
          return;
        }
      }
      if(above!=null&&now-above>=p.up[1]){
        if(level===0){
          if(profile===30&&!profileLocked&&fps>=PROFILES[60].up[0]){profile=60;stats.profileSwitches++;clearWindow();ignoreUntil=now+CHANGE_GRACE_MS;save();emit('profile-60',level,now);}
          else above=now;
          return;
        }
        const target=level-1;
        if(now<upBlockedUntil[target]){above=now;return;}
        setLevel(target,`fps>=${p.up[0]} ${p.up[1]/1000}s`,now);
      }
    }

    const api={
      LEVELS,FACTORS,STORAGE_KEY,
      get level(){return LEVELS[level];},
      get levelIndex(){return level;},
      get mode(){return mode;},
      get profile(){return profile;},
      get locked(){return locked;},
      /** Decorative scale factor 0..1 for a named effect class. */
      factor(name){const f=FACTORS[name];if(!f)throw Error('unknown quality factor: '+name);return f[level];},
      /** Decorative count for a base count; never below 0. */
      count(name,base){return Math.max(0,Math.round(base*api.factor(name)));},
      /** Same as count() but rounds randomly so small counts still average right (visual only). */
      countRandom(name,base,rnd=Math.random){const v=base*api.factor(name),n=Math.floor(v);return n+(rnd()<v-n?1:0);},
      onChange(fn){listeners.add(fn);return()=>listeners.delete(fn);},
      /** Feed one rendered frame. excluded=true for hidden/quiz/pause/loading/transition frames. */
      sample(deltaMs,now,excluded=false){
        lastNow=now;
        if(refresh.length<90&&!excluded&&deltaMs>0&&deltaMs<STALL_EXCLUDE_MS)refresh.push(deltaMs);
        if(excluded||!(deltaMs>0)||deltaMs>=STALL_EXCLUDE_MS||now<ignoreUntil){
          stats.excludedFrames++;
          if(excluded||deltaMs>=STALL_EXCLUDE_MS)clearWindow();
          return;
        }
        stats.sampledFrames++;
        if(size===RING){windowSum-=deltas[head];size--;}
        deltas[head]=deltaMs;stamps[head]=now;head=(head+1)%RING;size++;windowSum+=deltaMs;
        // Drop samples older than the window.
        let tail=(head-size+RING)%RING;
        while(size>0&&now-stamps[tail]>WINDOW_MS){windowSum-=deltas[tail];tail=(tail+1)%RING;size--;}
        if(mode==='auto')decide(now);
        if(mode==='auto'&&now-levelSince>=STABLE_SAVE_MS&&!locked){levelSince=now;save();}
      },
      /** Median refresh interval of the first unexcluded frames (display rate estimate). */
      refreshEstimate(){if(refresh.length<30)return null;const s=[...refresh].sort((a,b)=>a-b);const m=s[s.length>>1];return {intervalMs:+m.toFixed(2),hz:Math.round(1000/m)};},
      setManual(name){
        if(name==null){mode='auto';manualLevel=null;locked=false;changeTimes=[];save();return;}
        if(!LEVELS.includes(name))throw Error('unknown quality level: '+name);
        mode='manual';manualLevel=name;save();setLevel(LEVELS.indexOf(name),'manual',lastNow);
      },
      /** Test/lab only: force the FPS profile and keep it. */
      setProfile(p){if(p!==30&&p!==60)throw Error('profile');profile=p;profileLocked=true;clearWindow();},
      currentFps(){const f=windowFps();return f==null?null:+f.toFixed(1);},
      stats(){return {...stats,history:stats.history.slice(),level:LEVELS[level],mode,profile,locked,windowFps:api.currentFps(),refresh:api.refreshEstimate(),upBlockedUntil:upBlockedUntil.slice()};},
      reset(){clearWindow();level=0;mode='auto';manualLevel=null;profile=60;profileLocked=false;locked=false;changeTimes=[];ignoreUntil=0;downCooldownUntil=0;upBlockedUntil.fill(0);upBackoff.fill(0);refresh=[];try{storage&&storage.removeItem(STORAGE_KEY);}catch{}}
    };
    return api;
  }
  function safeStorage(){try{return root.localStorage||null;}catch{return null;}}
  root.HOJA_QUALITY_CREATE=create;
  root.HOJA_QUALITY=create();
})(typeof window!=='undefined'?window:globalThis);
