'use strict';
// Phase D-1: shared animation clock for looping environment animation (water,
// lava, background machines, ambient VFX). One time base per scene update; a
// frame index is a pure function of (time, frameMs, frames, phase), so all
// tiles of the same surface stay in step and nothing needs its own timer.
// `rate` (from HOJA_QUALITY bgAnimation) slows only decorative loops; a rate
// of 0 freezes them on their current frame. Gameplay-relevant animation must
// pass rate 1.
(function(root){
  let now=0,lastReal=null,decorTime=0;
  const api={
    /** Advance once per scene update with the scene time (ms). */
    tick(time,decorRate=1){
      if(lastReal==null)lastReal=time;
      const d=Math.max(0,Math.min(250,time-lastReal));lastReal=time;
      now=time;decorTime+=d*Math.max(0,Math.min(1,decorRate));
    },
    get now(){return now;},
    get decorNow(){return decorTime;},
    /** Frame index for a loop. decor=true uses the quality-scaled time base. */
    frame(frameMs,frames,phaseMs=0,decor=false){
      if(!(frames>0)||!(frameMs>0))return 0;
      const t=(decor?decorTime:now)+phaseMs;
      return Math.floor(((t/frameMs)%frames+frames)%frames);
    },
    /** Pure form for tests and tools. */
    frameAt(time,frameMs,frames,phaseMs=0){return Math.floor((((time+phaseMs)/frameMs)%frames+frames)%frames);},
    reset(){now=0;lastReal=null;decorTime=0;}
  };
  root.HOJA_ANIM_CLOCK=api;
})(typeof window!=='undefined'?window:globalThis);
