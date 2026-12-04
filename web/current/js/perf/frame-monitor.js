'use strict';
// Phase D-1: the single frame-time recorder. The game calls `frame()` once per
// rendered frame; it feeds HOJA_QUALITY and keeps allocation-free statistics
// (FPS, p95/p99 frame time, long stalls, sustained low-FPS streaks) for the
// test-build performance panel and probes. No per-frame allocation.
(function(root){
  const N=1800; // ~30 s at 60 Hz
  function create(quality){
    const buf=new Float32Array(N);
    let head=0,size=0,frames=0,excluded=0,stalls50=0,stalls100=0,stalls250=0;
    let lowStreakMs=0,longestLowMs=0,lastExcluded=false;
    const reasons=Object.create(null);
    const api={
      /** delta = ms since previous frame; reason = falsy when the frame counts, else why it is excluded. */
      frame(delta,now,reason){
        const ex=!!reason||(typeof document!=='undefined'&&document.hidden);
        if(ex){excluded++;const r=reason||'hidden';reasons[r]=(reasons[r]||0)+1;}
        quality&&quality.sample(delta,now,ex);
        lastExcluded=ex;
        if(ex||!(delta>0)||delta>=500)return;
        frames++;
        buf[head]=delta;head=(head+1)%N;if(size<N)size++;
        if(delta>50)stalls50++;if(delta>100)stalls100++;if(delta>250)stalls250++;
        if(delta>20){lowStreakMs+=delta;if(lowStreakMs>longestLowMs)longestLowMs=lowStreakMs;}else lowStreakMs=0;
      },
      /** Summary over the last `windowFrames` counted frames (allocates; call from panels/probes only). */
      summary(windowFrames=N){
        const n=Math.min(size,windowFrames);
        if(!n)return {frames:0};
        const a=new Float32Array(n);
        for(let i=0;i<n;i++)a[i]=buf[(head-1-i+N)%N];
        let sum=0;for(let i=0;i<n;i++)sum+=a[i];
        a.sort();
        const q=(p)=>+a[Math.min(n-1,Math.floor(p*(n-1)))].toFixed(1);
        return {frames:n,fps:+(1000*n/sum).toFixed(1),meanMs:+(sum/n).toFixed(2),p50Ms:q(.5),p95Ms:q(.95),p99Ms:q(.99),maxMs:+a[n-1].toFixed(1)};
      },
      totals(){return {frames,excluded,excludedBy:{...reasons},stalls50,stalls100,stalls250,longestLowStreakMs:Math.round(longestLowMs),lastExcluded};},
      reset(){head=0;size=0;frames=0;excluded=0;stalls50=stalls100=stalls250=0;lowStreakMs=longestLowMs=0;for(const k in reasons)delete reasons[k];}
    };
    return api;
  }
  root.HOJA_FRAME_MONITOR_CREATE=create;
  root.HOJA_FRAME_MONITOR=create(root.HOJA_QUALITY||null);
})(typeof window!=='undefined'?window:globalThis);
