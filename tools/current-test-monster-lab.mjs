// Test-only monster lab (Phase C). Injected into dist-current-test only; never in the
// release build. Drives the REAL in-game monster system: spawn (HOJA_ENEMIES.spawn),
// hits (scene.monsterHit -> HOJA_COMBAT), AI (each type's update / HOJA_ENEMY_AI),
// activation (updateEnemyStreaming) and death (killEnemy / playEnemyDefeat).
export const monsterLabMethods = `  monsterLabSpawn(type,x,y,opts={}){
    this.monsterHitLogMax=this.monsterHitLogMax||5000;
    if(!ENEMY_TYPES[type])throw Error('unknown monster runtime: '+type);
    this.__labSeq=(this.__labSeq||0)+1;
    const s={type,x,y,min:opts.min??0,max:opts.max??WORLD_W,makerMode:'native',makerSpeed:80,makerFacing:opts.facing||null,memKey:'lab'+this.__labSeq};
    const e=window.HOJA_ENEMIES.spawn(this,s,this.__labSeq,standingSurfaceBelow);
    if(e&&opts.state){e.state=opts.state;}
    return e?this.enemies.indexOf(e):-1;
  }
  // Lab safety: contact that would kill Hoja is counted instead (keeps the lab running).
  monsterLabSafe(on){
    if(on&&!this.__labRealDeath){this.__labRealDeath=this.startDeath;this.startDeath=function(r){this.__labDeaths=(this.__labDeaths||0)+1;this.__labLastDeath=r||'enemy';};}
    else if(!on&&this.__labRealDeath){this.startDeath=this.__labRealDeath;this.__labRealDeath=null;}
    return !!this.__labRealDeath;
  }
  monsterLabClear(){
    for(const e of this.enemies||[]){if(e.type==='BALLOONEY')continue;e.alive=false;e.dormant=false;e.killed=true;e.bodyObj.body.enable=false;e.bodyObj.destroy();e.sprite.destroy();}
    this.enemies=(this.enemies||[]).filter(e=>e.type==='BALLOONEY');
    this.monsterHitLog=[];this.enemyActivationStats={sleeps:0,wakes:0};
    return true;
  }
  monsterLabHit(i,name,over={}){
    const e=this.enemies[i];if(!e)throw Error('no monster '+i);
    const side=over.side||'left';delete over.side;
    const fromX=side==='left'?e.bodyObj.x-40:e.bodyObj.x+40;
    return this.monsterHit(e,window.HOJA_COMBAT.attack(name,{fromX,...over}),over.cause);
  }
  // Hold a monster at a point without gravity (e.g. inside a hazard area).
  monsterLabPlace(i,x,bottom){const e=this.enemies[i],b=e.bodyObj.body;e.aiHold=true;b.setAllowGravity(false);b.setAcceleration(0,0);b.reset(x,bottom-b.height/2);b.setVelocity(0,0);return true;}
  monsterLabSet(i,patch){const e=this.enemies[i];Object.assign(e,patch);return true;}
  // C-8: lowest opaque row of a texture frame (cached), for foot-baseline checks.
  monsterLabOpaqueBottom(key,frameName){
    const C=this.__labOpaque||(this.__labOpaque=new Map()),id=key+'|'+frameName;
    if(C.has(id))return C.get(id);
    const f=this.textures.getFrame(key,frameName);if(!f)return null;
    const c=document.createElement('canvas');c.width=f.cutWidth;c.height=f.cutHeight;const x=c.getContext('2d',{willReadFrequently:true});
    x.drawImage(f.source.image,f.cutX,f.cutY,f.cutWidth,f.cutHeight,0,0,f.cutWidth,f.cutHeight);
    const d=x.getImageData(0,0,c.width,c.height).data;let row=-1;
    for(let y=c.height-1;y>=0&&row<0;y--)for(let k=0;k<c.width;k++)if(d[(y*c.width+k)*4+3]>0){row=y;break;}
    const r={w:f.cutWidth,h:f.cutHeight,opaqueBottom:row};C.set(id,r);return r;
  }
  monsterLabScaleAudit(){
    const cam=this.cameras.main,ob=(spr,body)=>{if(!spr||!spr.frame)return null;const o=this.monsterLabOpaqueBottom(spr.texture.key,spr.frame.name);if(!o)return null;
      const top=spr.y-spr.originY*o.h*spr.scaleY,feet=top+(o.opaqueBottom+1)*spr.scaleY;
      return {key:spr.texture.key,frame:spr.frame.name,source:[o.w,o.h],scale:+spr.scaleX.toFixed(3),world:[o.w*spr.scaleX,o.h*spr.scaleY],screen:[o.w*spr.scaleX*cam.zoom,o.h*spr.scaleY*cam.zoom],
        feetY:+feet.toFixed(2),bodyBottom:body?+body.bottom.toFixed(2):null,footGap:body?+(feet-body.bottom).toFixed(2):null};};
    const tile=this.children.list.find(o=>o.__hojaV2Solid&&o.frame&&o.frame.cutWidth===16);
    const h=this.hoja,eye=this.hojaEye;
    return {cameraZoom:cam.zoom,
      hoja:{...ob(h,this.playerBody.body),eyeScale:eye?+eye.scaleX.toFixed(3):null,eyeSameScale:!!eye&&eye.scaleX===h.scaleX&&eye.scaleY===h.scaleY},
      tile:tile?{key:tile.texture.key,source:[tile.frame.cutWidth,tile.frame.cutHeight],scale:+tile.scaleX.toFixed(3),world:[tile.displayWidth,tile.displayHeight]}:{key:'(지형 청크 렌더)',source:[16,16],scale:1,world:[TILE,TILE],note:'게임 타일 격자 TILE px'},
      monsters:(this.enemies||[]).filter(e=>e.alive&&!e.dormant&&e.type!=='BALLOONEY').map(e=>({type:e.type,i:this.enemies.indexOf(e),grounded:!!(e.bodyObj.body.blocked.down||e.bodyObj.body.touching.down),...ob(e.sprite,e.bodyObj.body)}))};
  }
  monsterLabBaselines(on){
    if(this.__labBase){this.events.off('postupdate',this.__labBase.fn);this.__labBase.g.destroy();this.__labBase=null;}
    if(!on)return false;
    const g=this.add.graphics().setDepth(400),fn=()=>{g.clear();
      const line=(spr,body,col)=>{if(!spr||!spr.visible||!body)return;g.lineStyle(1,0x40ff70,1).strokeRect(body.left,body.top,body.width,body.height);
        const a=this.monsterLabScaleAuditOne(spr);if(a!==null){g.lineStyle(1,col,1).lineBetween(body.left-6,a,body.right+6,a);}};
      line(this.hoja,this.playerBody.body,0xff4060);
      for(const e of this.enemies||[])if(e.alive&&!e.dormant)line(e.sprite,e.bodyObj.body,0xffd040);};
    this.events.on('postupdate',fn);this.__labBase={g,fn};return true;
  }
  monsterLabScaleAuditOne(spr){const o=this.monsterLabOpaqueBottom(spr.texture.key,spr.frame.name);if(!o)return null;return spr.y-spr.originY*o.h*spr.scaleY+(o.opaqueBottom+1)*spr.scaleY;}
  monsterLabMoveHoja(x,y){const b=this.playerBody.body;b.reset(x,y??(standingSurfaceBelow(x,0)-24));b.setVelocity(0,0);return {x:this.playerBody.x,y:this.playerBody.y};}
  monsterLabState(opts){
    const now=this.time.now,C=window.HOJA_COMBAT;
    const w=e=>{const sp=e.spec||{};return (sp.weightByState&&sp.weightByState[e.state])||sp.weight||'-';};
    const list=(this.enemies||[]).map((e,i)=>({i,type:e.type,name:e.spec?.name||e.type,hp:e.hp,maxHp:e.maxHp,weight:w(e),move:e.spec?.move||'-',disposition:e.spec?.disposition||'-',
      state:e.state,alive:e.alive,dormant:!!e.dormant,dying:!!e.dying,killed:!!e.killed,despawned:!!e.despawned,deathKind:e.deathKind||null,
      invulnMs:Math.max(0,Math.round((e.invulnUntil||0)-now)),knockbackMs:Math.max(0,Math.round((e.kbUntil||0)-now)),
      x:Math.round(e.bodyObj.x*10)/10,y:Math.round(e.bodyObj.y*10)/10,bottom:Math.round(e.bodyObj.body.bottom),vx:Math.round(e.bodyObj.body.velocity.x),vy:Math.round(e.bodyObj.body.velocity.y),
      grounded:!!(e.bodyObj.body.blocked.down||e.bodyObj.body.touching.down),dir:e.dir,faceDir:e.faceDir,texture:e.sprite?.texture?.key,frame:e.sprite?.frame?.name,visible:!!e.sprite?.visible,alpha:e.sprite?.alpha,
      hoverGap:e.aiHoverGap??null,kbTravel:e.kbTravel??null,sleepPos:e.sleepPos||null,wakePos:e.wakePos||null,fallCount:e.labFalls||0,leaps:e.aiLeaps||0,microMoved:e.microMoved||0,microClamped:e.microClamped||0,step:e.step,lastHit:e.lastHit||null,scored:!!e.scored,rewarded:!!e.rewarded}));
    const live=list.filter(m=>m.alive&&m.type!=='BALLOONEY');
    return {now:Math.round(now),hoja:{x:Math.round(this.playerBody.x),y:Math.round(this.playerBody.y),dying:!!this.dying,safe:!!this.__labRealDeath,blockedDeaths:this.__labDeaths||0},score:this.score,kills:[...this.mem.kills],
      activation:{...this.enemyActivation},stats:{...this.enemyActivationStats,total:live.length,active:live.filter(m=>!m.dormant).length,dormant:live.filter(m=>m.dormant).length},
      fps:Math.round(this.game.loop.actualFps*10)/10,heapMB:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576*100)/100:null,
      config:{...C.CONFIG,weightFactor:{...C.CONFIG.weightFactor}},monsters:list,log:(this.monsterHitLog||[]).slice(-20),logAll:opts&&opts.all?(this.monsterHitLog||[]):undefined};
  }
`;
export const monsterLabProbe =
  'monsterLabSpawn(t,x,y,o){return ACTIVE_SCENE.monsterLabSpawn(t,x,y,o);},' +
  'monsterLabClear(){return ACTIVE_SCENE.monsterLabClear();},' +
  'monsterLabSafe(on){return ACTIVE_SCENE.monsterLabSafe(on);},' +
  'monsterLabHit(i,n,o){return ACTIVE_SCENE.monsterLabHit(i,n,o||{});},' +
  'monsterLabSet(i,p){return ACTIVE_SCENE.monsterLabSet(i,p);},' +
  'monsterLabPlace(i,x,b){return ACTIVE_SCENE.monsterLabPlace(i,x,b);},' +
  'monsterLabMoveHoja(x,y){return ACTIVE_SCENE.monsterLabMoveHoja(x,y);},' +
  'monsterLabState(o){return ACTIVE_SCENE?.monsterLabState?.(o)||null;},' +
  'monsterLabCatalog(){return window.HOJA_MONSTER_CATALOG.list.map(m=>({...m,runtimeReady:!!window.HOJA_ENEMIES.types[m.runtime||m.id]}));},' +
  'monsterLabAttacks(){return window.HOJA_COMBAT.ATTACKS;},' +
  'monsterLabLoadPreview(){return new Promise((res,rej)=>{if(window.HOJA_MONSTER_PREVIEW)return res(window.HOJA_MONSTER_PREVIEW.install(ACTIVE_SCENE));const s=document.createElement("script");s.src="monster-lab/preview-monsters.js";s.onload=()=>window.HOJA_MONSTER_PREVIEW.install(ACTIVE_SCENE).then(res,rej);s.onerror=()=>rej(Error("preview script"));document.head.appendChild(s);});},' +
  'monsterLabScaleAudit(){return ACTIVE_SCENE.monsterLabScaleAudit();},' +
  'monsterLabBaselines(on){return ACTIVE_SCENE.monsterLabBaselines(on);},' +
  'monsterLabPause(on){const s=ACTIVE_SCENE;if(on)s.physics.pause();else s.physics.resume();return true;},';
