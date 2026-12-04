'use strict';
// Phase D-1: common VFX playback contract.
//   HOJA_VFX.play(scene, id, x, y, opts) -> handle | null
// `id` is a logical id from HOJA_ASSETS (e.g. 'vfx:P17'). Frame size, frame
// count, frame time, anchor, opacity and world scale come from the asset
// metadata — never from the caller — so a canon change is a data change.
// Visuals only: no damage, knockback, block or collision is decided here.
// Sprites are pooled per (texture) and textures are loaded on first use from
// the build that is allowed to serve them (restricted local build for packs
// not yet public). When a texture cannot be served, play() returns null and
// the miss is counted; gameplay continues unchanged.
//
// opts: {variant (e.g. 'strict'|'lit'; default = entry.defaultVariant), flipX, scale, depth, angle, row, alpha,
//        durationMs (loop length), fadeMs, clipBottomY (world y: hide pixels
//        below, used for ground-attached fire), onComplete}
(function(root){
  const stats={played:0,missingMeta:0,missingTexture:0,loading:0,released:0};
  const loadingKeys=new Set();
  const pending=new Map(); // texture key -> [callbacks]

  function assets(){return root.HOJA_ASSETS||null;}
  function textureKey(entry,vname){return 'hojaVfx:'+entry.id+':'+vname;}
  /** Frames per row (rows are directions/variants in some sheets). */
  function frameCount(entry,v){
    const f=entry.frame;if(f.rects)return f.count;
    const o=f.origin||[0,0],rows=v&&v.size?Math.max(1,Math.floor((v.size[1]-o[1])/f.h)):1;
    return Math.max(f.count,(f.columns||f.count)*rows);
  }

  // Textures load from the URL HOJA_ASSETS resolves for THIS build (local
  // restricted pack, or a public base once the file is public_approved).
  // Frames are cut with HOJA_ASSETS.frameRect so origin/rects layouts work.
  function ensureTexture(scene,entry,vname,cb){
    const A=assets(),key=textureKey(entry,vname);
    if(scene.textures.exists(key))return cb(key);
    const url=A.url(entry.id,vname),v=A.variant(entry.id,vname);
    if(!url||!v||!entry.frame||!entry.frame.w||!entry.frame.h){stats.missingTexture++;return cb(null);}
    if(!pending.has(key))pending.set(key,[]);
    pending.get(key).push(cb);
    if(loadingKeys.has(key))return;
    loadingKeys.add(key);stats.loading++;
    const raw=key+':src';
    const done=(ok)=>{
      loadingKeys.delete(key);
      if(ok&&!scene.textures.exists(key)){
        const img=scene.textures.get(raw).getSourceImage();
        const t=scene.textures.addImage(key,img);scene.textures.remove(raw);
        const n=frameCount(entry,v);
        for(let k=0;k<n;k++){
          // frameRect only answers inside `count`; rows beyond it reuse the grid rule.
          const f=entry.frame,cols=f.columns||f.count,o=f.origin||[0,0];
          const r=k<f.count?A.frameRect(entry.id,k,vname):{x:o[0]+(k%cols)*f.w,y:o[1]+Math.floor(k/cols)*f.h,w:f.w,h:f.h};
          if(r&&r.x+r.w<=img.width&&r.y+r.h<=img.height)t.add(k,0,r.x,r.y,r.w,r.h);
        }
      }
      const list=pending.get(key)||[];pending.delete(key);
      if(!ok)stats.missingTexture+=list.length;
      for(const f of list)f(ok?key:null);
    };
    scene.load.image(raw,url);
    scene.load.once('filecomplete-image-'+raw,()=>done(true));
    scene.load.once('loaderror',(file)=>{if(file&&file.key===raw)done(false);});
    if(!scene.load.isLoading())scene.load.start();
  }

  function ensureAnim(scene,key,entry,row){
    const ak=key+':r'+(row|0);
    if(scene.anims.exists(ak))return ak;
    const f=entry.frame,cols=f.columns||f.count,start=(row|0)*cols;
    const frames=[];
    for(let i=0;i<f.count;i++){
      if(!scene.textures.get(key).has(start+i))break;
      const ms=Array.isArray(f.ms)?f.ms[i]:f.ms;
      frames.push({key,frame:start+i,duration:ms>0?ms:60});
    }
    // frameRate is ignored when every frame carries its own duration.
    scene.anims.create({key:ak,frames,frameRate:1000/60,repeat:entry.loop?-1:0});
    return ak;
  }

  function spritePool(scene,key){
    return root.HOJA_POOL.pool(scene,'vfx:'+key,()=>scene.add.sprite(0,0,key),64);
  }

  function play(scene,id,x,y,opts={}){
    const A=assets(),entry=A&&A.get&&A.get(id);
    if(!entry){stats.missingMeta++;return null;}
    const vname=opts.variant&&entry.variants[opts.variant]?opts.variant:entry.defaultVariant;
    // Not served by this build (restricted pack absent, not public) or no scene: a counted no-op.
    if(!scene||!scene.textures||!entry.frame||!A.url(id,vname)){stats.missingTexture++;return null;}
    const handle={id,sprite:null,done:false,stop(){release(scene,handle);}};
    ensureTexture(scene,entry,vname,(key)=>{
      if(!key||handle.done||!scene.sys||!scene.sys.isActive()){handle.done=true;return;}
      const pl=spritePool(scene,key),s=pl.acquire();
      handle.sprite=s;handle.pool=pl;
      const f=entry.frame;
      const anchor=entry.anchor?(entry.anchorUnit==='normalized'?[entry.anchor[0]*f.w,entry.anchor[1]*f.h]:entry.anchor):[f.w/2,f.h/2];
      const flip=!!opts.flipX&&entry.flip!=='none';
      const ws=((entry.scale&&entry.scale.world)||1)*(opts.scale||1);
      s.setTexture(key).setPosition(x,y).setFlipX(flip).setFlipY(false)
        .setOrigin((flip?f.w-anchor[0]:anchor[0])/f.w,anchor[1]/f.h)
        .setScale(ws).setAngle((entry.rotation||0)+(opts.angle||0)).setDepth(opts.depth??60)
        .setAlpha(opts.alpha??(entry.opacity??1)).setScrollFactor(1);
      s.setCrop();
      if(opts.clipBottomY!=null){
        // Ground clip: hide frame pixels below the given world y (B-8: crop, not masks).
        const top=y-anchor[1]*ws,visible=Math.max(0,Math.min(f.h,(opts.clipBottomY-top)/ws));
        s.setCrop(0,0,f.w,visible);
      }
      const ak=ensureAnim(scene,key,entry,opts.row);
      s.off('animationcomplete');
      s.play(ak);
      stats.played++;
      const finish=()=>{if(!handle.done){release(scene,handle);opts.onComplete&&opts.onComplete();}};
      if(entry.loop){
        const dur=opts.durationMs;
        if(dur>0){
          const fade=Math.max(0,Math.min(dur,opts.fadeMs||0));
          scene.time.delayedCall(dur-fade,()=>{
            if(handle.done)return;
            if(fade>0)scene.tweens.add({targets:s,alpha:0,duration:fade,onComplete:finish});else finish();
          });
        }
      }else s.once('animationcomplete',finish);
    });
    return handle;
  }
  function release(scene,h){
    if(h.done)return;h.done=true;
    if(h.sprite&&h.pool){h.sprite.stop();h.sprite.setCrop();h.pool.release(h.sprite);stats.released++;}
  }
  root.HOJA_VFX=Object.freeze({play,stats:()=>({...stats})});
})(typeof window!=='undefined'?window:globalThis);
