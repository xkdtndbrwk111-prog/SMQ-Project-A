'use strict';
// Phase D-2C: approved canonical theme graphics applied over existing game
// objects. Visual only: positions, origins, scales, collision and timing stay
// with the caller. A graphic is applied only when THIS build serves the file
// (HOJA_ASSETS.url: local restricted pack, or a public base once approved);
// otherwise the existing graphic stays and the miss is counted.
//
//   HOJA_THEME_DECOR.goalHouse(scene, image, theme) -> true when a themed
//     canonical house exists for the theme (applied asynchronously).
//     C07-3 v0.1: same 240×96 sheet layout as assets/goal/house.png
//     (closed 0,0,112,96 / open 128,0,112,96), so origin, flip and the x2
//     display scale of the existing house are kept unchanged.
(function(root){
  const stats={requested:0,applied:0,unavailable:0,failed:0,discarded:0};
  // Per-request outcome log (bounded): one entry per goalHouse() call, so a
  // duplicate request or a silent apply failure is visible individually,
  // not hidden inside a cumulative counter. outcome: pending | applied |
  // unavailable (this build does not serve the file) | failed (load error) |
  // discarded (object destroyed, e.g. scene restarted, before the file arrived).
  const requests=[];let seq=0;
  function record(r){requests.push(r);if(requests.length>64)requests.shift();return r;}
  const pending=new Map(); // texture key -> [cb]
  function A(){return root.HOJA_ASSETS||null;}

  /** First registry entry of `kind` whose id starts with `prefix` for the engine theme. */
  function themeEntry(kind,prefix,theme){
    const a=A();if(!a||typeof a.normalizeTheme!=='function')return null;
    const t=a.normalizeTheme(theme);if(!t)return null;
    return a.list((e)=>e.kind===kind&&e.id.startsWith(prefix)&&e.theme===t)[0]||null;
  }

  /** Load the entry's default variant once per scene texture manager and name its frames. */
  function texture(scene,entry,names,cb){
    const a=A(),key='hojaDecor:'+entry.id;
    if(scene.textures.exists(key))return cb(key);
    const url=a.url(entry.id);
    if(!url){stats.unavailable++;return cb(null);}
    if(pending.has(key)){pending.get(key).push(cb);return;}
    pending.set(key,[cb]);
    const raw=key+':src';
    const done=(ok)=>{
      const list=pending.get(key)||[];pending.delete(key);
      if(ok&&scene.sys&&scene.textures&&!scene.textures.exists(key)){
        const img=scene.textures.get(raw).getSourceImage();
        const t=scene.textures.addImage(key,img);scene.textures.remove(raw);
        names.forEach((n,i)=>{const r=a.frameRect(entry.id,i);if(r&&r.x+r.w<=img.width&&r.y+r.h<=img.height)t.add(n,0,r.x,r.y,r.w,r.h);});
      }
      if(!ok)stats.failed++;
      for(const f of list)f(ok?key:null);
    };
    scene.load.image(raw,url);
    scene.load.once('filecomplete-image-'+raw,()=>done(true));
    scene.load.once('loaderror',(file)=>{if(file&&file.key===raw)done(false);});
    if(!scene.load.isLoading())scene.load.start();
  }

  // One shared calculation keeps Maker's preview aligned with the game.
  // Coordinates are engine pixels; arrays have the engine's existing shape.
  function goalHouseFlipped(x,y,solids,enemies){
    const overlap=(left,right)=>{
      const platformArea=solids.filter(s=>s.kind!=='ground').reduce((n,s)=>{
        const w=Math.max(0,Math.min(right,s.x+s.w)-Math.max(left,s.x));
        const h=Math.max(0,Math.min(y-48,s.y+s.h)-Math.max(y-192,s.y));return n+w*h;
      },0);
      const enemyCount=enemies.filter(e=>e.x>=left&&e.x<right&&e.y>=y-224&&e.y<y-48).length;
      return platformArea+enemyCount*100000;
    };
    return overlap(x-160,x+64)<overlap(x-64,x+160);
  }

  function goalHouse(scene,image,theme){
    stats.requested++;
    const e=themeEntry('goal','common:c07/house/',theme);
    const r=record({seq:++seq,kind:'goalHouse',theme,asset:e?e.id:null,outcome:'pending'});
    image.__hojaDecorRequest=r.seq;
    if(!e||!A().url(e.id)){stats.unavailable++;r.outcome='unavailable';return false;}
    texture(scene,e,['closed','open'],(key)=>{
      if(!key){r.outcome='failed';return;}
      // The scene may have restarted (Maker Play Test) before the file arrived.
      if(!image.scene||!image.active){stats.discarded++;r.outcome='discarded';return;}
      const name=image.frame&&image.frame.name==='open'?'open':'closed';
      image.setTexture(key,name);
      image.__hojaThemeAsset=e.id;
      stats.applied++;r.outcome='applied';
    });
    return true;
  }

  root.HOJA_THEME_DECOR=Object.freeze({goalHouse,goalHouseFlipped,themeEntry,stats:()=>({...stats}),requests:()=>requests.map((r)=>({...r}))});
})(typeof window!=='undefined'?window:globalThis);
