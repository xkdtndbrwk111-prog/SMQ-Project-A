'use strict';
// Phase D-1: per-scene object pools for short-lived decorative/feedback
// objects (dust, bursts, sparkles, later VFX sprites). Objects are created on
// demand up to a cap, hidden instead of destroyed, and dropped with the scene
// on shutdown (Phaser destroys scene children itself). A pool never changes
// what is drawn: callers set every visual property they rely on.
(function(root){
  function poolsFor(scene){
    if(scene.__hojaPools)return scene.__hojaPools;
    const pools=new Map(),stats={created:0,reused:0,released:0,overCap:0};
    scene.__hojaPools={pools,stats};
    // A restart reuses the scene object and fires only 'shutdown': remove the
    // paired listener too, or 'destroy' listeners pile up per restart.
    const done=()=>{scene.events.off('shutdown',done);scene.events.off('destroy',done);pools.clear();scene.__hojaPools=null;};
    scene.events.once('shutdown',done);
    scene.events.once('destroy',done);
    return scene.__hojaPools;
  }
  /** Get (or create) a named pool. make() builds a fresh object; cap bounds idle+live objects. */
  function pool(scene,key,make,cap=256){
    const P=poolsFor(scene);
    let p=P.pools.get(key);
    if(!p){p={free:[],live:0,cap,make};P.pools.set(key,p);}
    return {
      acquire(){
        let o=p.free.pop();
        if(o&&o.scene){P.stats.reused++;}
        else{o=p.make();o.__hojaPoolKey=key;P.stats.created++;if(p.live+p.free.length>=p.cap)P.stats.overCap++;}
        p.live++;
        o.setActive(true).setVisible(true);
        return o;
      },
      release(o){
        if(!o||!o.scene)return;
        scene.tweens.killTweensOf(o);
        o.setActive(false).setVisible(false);
        p.live=Math.max(0,p.live-1);P.stats.released++;
        if(p.free.length+p.live<p.cap)p.free.push(o);else o.destroy();
      }
    };
  }
  /** Pooled filled rectangle with every property reset. */
  function rect(scene,x,y,w,h,color,alpha,depth){
    const pl=pool(scene,'rect',()=>scene.add.rectangle(0,0,1,1,0xffffff,1),384);
    const r=pl.acquire();
    r.setPosition(x,y).setSize(w,h).setDisplaySize(w,h).setOrigin(.5).setFillStyle(color,alpha).setAlpha(1).setScale(1).setAngle(0).setDepth(depth).setScrollFactor(1);
    if(r.isStroked)r.isStroked=false;
    r.__hojaRelease=()=>pl.release(r);
    return r;
  }
  function stats(scene){
    const P=scene.__hojaPools;if(!P)return {pools:{},created:0,reused:0,released:0,overCap:0};
    const pools={};for(const [k,p] of P.pools)pools[k]={live:p.live,free:p.free.length,cap:p.cap};
    return {...P.stats,pools};
  }
  root.HOJA_POOL=Object.freeze({pool,rect,stats});
})(typeof window!=='undefined'?window:globalThis);
