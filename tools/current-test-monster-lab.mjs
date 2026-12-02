// Test-only monster lab (Phase C). Injected into dist-current-test only; never in the
// release build. Drives the REAL in-game monster system: spawn (HOJA_ENEMIES.spawn),
// hits (scene.monsterHit -> HOJA_COMBAT), AI (each type's update / HOJA_ENEMY_AI),
// activation (updateEnemyStreaming) and death (killEnemy / playEnemyDefeat).
export const monsterLabMethods = `  monsterLabSpawn(type,x,y,opts={}){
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
  monsterLabSet(i,patch){const e=this.enemies[i];Object.assign(e,patch);return true;}
  monsterLabMoveHoja(x,y){const b=this.playerBody.body;b.reset(x,y??(standingSurfaceBelow(x,0)-24));b.setVelocity(0,0);return {x:this.playerBody.x,y:this.playerBody.y};}
  monsterLabState(){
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
      config:{...C.CONFIG,weightFactor:{...C.CONFIG.weightFactor}},monsters:list,log:(this.monsterHitLog||[]).slice(-20)};
  }
`;
export const monsterLabProbe =
  'monsterLabSpawn(t,x,y,o){return ACTIVE_SCENE.monsterLabSpawn(t,x,y,o);},' +
  'monsterLabClear(){return ACTIVE_SCENE.monsterLabClear();},' +
  'monsterLabSafe(on){return ACTIVE_SCENE.monsterLabSafe(on);},' +
  'monsterLabHit(i,n,o){return ACTIVE_SCENE.monsterLabHit(i,n,o||{});},' +
  'monsterLabSet(i,p){return ACTIVE_SCENE.monsterLabSet(i,p);},' +
  'monsterLabMoveHoja(x,y){return ACTIVE_SCENE.monsterLabMoveHoja(x,y);},' +
  'monsterLabState(){return ACTIVE_SCENE?.monsterLabState?.()||null;},' +
  'monsterLabCatalog(){return window.HOJA_MONSTER_CATALOG.list.map(m=>({...m,runtimeReady:!!window.HOJA_ENEMIES.types[m.runtime||m.id]}));},' +
  'monsterLabAttacks(){return window.HOJA_COMBAT.ATTACKS;},' +
  'monsterLabLoadPreview(){return new Promise((res,rej)=>{if(window.HOJA_MONSTER_PREVIEW)return res(window.HOJA_MONSTER_PREVIEW.install(ACTIVE_SCENE));const s=document.createElement("script");s.src="monster-lab/preview-monsters.js";s.onload=()=>window.HOJA_MONSTER_PREVIEW.install(ACTIVE_SCENE).then(res,rej);s.onerror=()=>rej(Error("preview script"));document.head.appendChild(s);});},' +
  'monsterLabPause(on){const s=ACTIVE_SCENE;if(on)s.physics.pause();else s.physics.resume();return true;},';
