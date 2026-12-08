import {fpsInit,fpsWall,fpsWorst,fpsUi} from './current-test-fps.mjs';
import {visionMetricsMethods,visionMetricsInit} from './current-test-vision-metrics.mjs';
import {controlMethods,c1ButtonUpdate,seamTimer} from './current-test-control-methods.mjs';
import {dialogueButtons,dialoguePreviewBindings} from './current-test-dialogue.mjs';
import {controlsBeforeSound,controlsAfterSound,controlButtons} from './current-test-controls.mjs';
import {actionHandlers,emergencyReturnMethod} from './current-test-actions.mjs';
import {profilerSource,profilerHandler} from './current-test-profiler.mjs';
import {caveRenderTestSource,caveRenderProductionSource} from './current-test-cave-render.mjs';
import {benchmarkSource,benchmarkHandlers} from './current-test-benchmarks.mjs';
import {hojaLabMethods} from './current-test-hoja-lab.mjs';
import {monsterLabMethods,monsterLabProbe} from './current-test-monster-lab.mjs';
import {soundTunerHtml} from './current-test-sound-tuner.mjs';
// Test-only instrumentation for the materialized Phase 2B source. Never emitted to a production build.
export function instrumentArcade(input, {keepProductionCave=false}={}) {
  let arcade = input;
  const A = {
    edit(before, after) {
      const i=arcade.indexOf(before);
      if(i<0 || arcade.indexOf(before,i+before.length)>=0)throw new Error('Test probe anchor must occur exactly once: '+before.slice(0,80));
      arcade=arcade.slice(0,i)+after+arcade.slice(i+before.length);
    },
    beforeBodyEnd(html) {const i=arcade.lastIndexOf('</body>');if(i<0)throw new Error('arcade body missing');arcade=arcade.slice(0,i)+html+'\n'+arcade.slice(i);}
  };
  A.edit('  if(!HOJA_MAKER_MODE)return false;\n  const next=', '  const next=');
  A.edit('window.HOJA_V2_NEXT_STAGE=function(...args){if(HOJA_MAKER_MODE)HOJA_RANK_TEST_MODE_=true;return original.apply(this,args);};',
    'window.HOJA_V2_NEXT_STAGE=function(...args){HOJA_RANK_TEST_MODE_=true;return original.apply(this,args);};');

  if(!keepProductionCave){
    A.edit("this.caveVisionMode='terrain';","this.caveVisionMode=window.HOJA_V046_PREFERRED_VISION||'terrain';");
    A.edit('this.caveFovSoft=true;','this.caveFovSoft=window.HOJA_V047_FOV_SOFT!==false;');
  }
  // Legacy reference is selected only inside the instrumented test build.
  A.edit("    const isGround=(!HOJA_MAKER_MODE||s.hojaGroundStyle==='seasonal')&&!isCave&&s.kind==='ground'&&!s.cave;","    const isGround=(!HOJA_MAKER_MODE||s.hojaGroundStyle==='seasonal')&&!isCave&&s.kind==='ground'&&!s.cave&&sessionStorage.getItem('HOJA_TEST_OLD_GROUND')!=='1';");
  A.edit("function startStage(index,fresh,spawn='start',durationSeconds=900){", "function startStage(index,fresh,spawn='start',durationSeconds=sessionStorage.getItem('HOJA_TEST_LEGACY_TIME')==='1'?600:900){");
  A.edit('RUN_TIME_SETTINGS=hojaCreateTimeSettings(durationSeconds);', "RUN_TIME_SETTINGS=sessionStorage.getItem('HOJA_TEST_LEGACY_TIME')==='1'?Object.freeze({durationSeconds:600,sunsetSeconds:100,nightSeconds:50,guideSeconds:50}):hojaCreateTimeSettings(durationSeconds);");
  A.edit('    RUN.deaths=(RUN.deaths||0)+1;', '    this.__phase4cDeathReason=reason;RUN.deaths=(RUN.deaths||0)+1;');
  A.edit('let PENDING_SEED=null;', "let PENDING_SEED=sessionStorage.getItem('HOJA_TEST_SEED')===null?null:Number(sessionStorage.getItem('HOJA_TEST_SEED'));");
  A.edit('    this.showStageBanner();\n    this.updateHUD();\n    syncBgm();', '    this.showStageBanner();\n    this.updateHUD();\n    syncBgm();\n    this.__phase4cReadyStage=STAGE_INDEX;this.__phase4cReadySeed=RUN.seed;\n    if(sessionStorage.getItem(\'HOJA_TEST_PAUSE_START\')===\'1\')this.scene.pause();');
  A.edit('const arcadeHud=window.HOJA_CREATE_HUD({', benchmarkSource+'\nconst arcadeHud=window.HOJA_CREATE_HUD({');
  A.edit('    this.hojaDoubleTap=hojaNewDoubleTapState();','    this.hojaDoubleTap=hojaNewDoubleTapState();\n'+benchmarkHandlers+profilerHandler+actionHandlers+controlsBeforeSound);
  A.edit("    document.getElementById('soundBtn').onclick=()=>this.toggleSound();", "    document.getElementById('soundBtn').onclick=()=>this.toggleSound();"+controlsAfterSound);
  A.edit('async function boot(){',profilerSource+'async function boot(){');
  A.edit('  respawnNow(){',emergencyReturnMethod+'  respawnNow(){');
  A.edit('  prepareStaticCulling(){',controlMethods+'\n  prepareStaticCulling(){');
  A.edit('  applyUrgencyState(){',visionMetricsMethods+'\n  applyUrgencyState(){');
  A.edit('  applyLightBackground(){',hojaLabMethods+monsterLabMethods+'\n  applyLightBackground(){');
  A.edit('  initCaveFov(){','  initCaveFov(){\n'+visionMetricsInit);
  A.edit('    this.updateFps(time,delta);','    this.updateFps(time,delta);\n    this.updateVisionBenchmark(time,delta);');

  A.edit('class HojaScene extends Phaser.Scene{',c1ButtonUpdate+'\nclass HojaScene extends Phaser.Scene{');
  A.edit('    this.createQuestionRadar();',seamTimer+'    this.createQuestionRadar();');
  A.edit('    this.createHUD();','    this.createHUD();\n'+fpsInit);
  A.edit('    if(!FPS_VISIBLE||time<this.fpsShownAt)return;',fpsWall+'    if(!FPS_VISIBLE||time<this.fpsShownAt)return;');
  A.edit('    const fps=Math.round(1000/Math.max(1,avg));','    const fps=Math.round(1000/Math.max(1,avg));\n'+fpsWorst);
  A.edit('  }\n\n  applyTextResolution(){',fpsUi+'\n  }\n\n  applyTextResolution(){');

  A.edit('    cam.setZoom(current);\n    this.applyC1ManualCamera();','    cam.setZoom(current);\n    this.hojaUpdatePixelExperimentStatus();\n    this.applyC1ManualCamera();');
  A.edit('    <div id="phaserRoot"></div>','    <div id="phaserRoot"></div>\n    <canvas id="hojaSeamMeasureCanvas" aria-hidden="true"></canvas>');

  A.edit('<main>',dialogueButtons+'\n<main>');
  A.edit("  nextEl.addEventListener('click',advance);",dialoguePreviewBindings+"  nextEl.addEventListener('click',advance);");

  A.edit('// V0.32 PALETTE SHIFTS', `window.HOJA_V2_TOGGLE_CAVE_VISIBILITY=function(){
    if(STAGE.theme!=='cave'||!ACTIVE_SCENE)return;
    const scene=ACTIVE_SCENE;
    scene.caveVisionEnabled=!scene.caveVisionEnabled;
    document.getElementById('gameViewport')?.classList.toggle('caveVisionOff',!scene.caveVisionEnabled);
    if(scene.caveVisionEnabled)scene.updateCaveVisibility(true);
  };
  // V0.32 PALETTE SHIFTS`);
  A.edit('window.HOJA_CONNECT_ARCADE_HOST({', 'window.HOJA_STEP134_DIAG=HOJA_STEP134_DIAG;window.HOJA_STEP135_DIAG=HOJA_STEP135_DIAG;window.HOJA_STEP136_DIAG=HOJA_STEP136_DIAG;\nwindow.HOJA_CONNECT_ARCADE_HOST({');
  if(!keepProductionCave)A.edit(caveRenderProductionSource,caveRenderTestSource);
  A.edit('let ACTIVE_SCENE=null;', 'let ACTIVE_SCENE=null;window.HOJA_TEST_PROBE=Object.freeze({' +
    'sceneRef(){return ACTIVE_SCENE;},stageRef(){return STAGE;},makerImagesRef(){return HOJA_MAKER_IMAGES;},' +
    'timePolicy(n){return hojaCreateTimeSettings(n);},timeSettings(){return {...RUN_TIME_SETTINGS};},setDuration(n){startStage(0,true,"start",n);},palette(ms){return hojaPaletteBand(ms,STAGE.theme);},' +
    'clockStep(ms,kind){const s=ACTIVE_SCENE,old=[s.manualPaused,s.quizActive,s.dying];s.manualPaused=kind==="pause";s.quizActive=kind==="quiz";s.dying=kind==="death";try{s.update(s.time.now,ms);return {ms:s.remainingMs,timeUp:s.timeUp,reason:RUN.endReason||null};}finally{[s.manualPaused,s.quizActive,s.dying]=old;}},' +
    'clockVisual(sec){const s=ACTIVE_SCENE;s.remainingMs=sec*1000;RUN.remainingMs=s.remainingMs;s.radarLastDrawAt=-1e9;s.updateQuestionRadar(s.time.now);s.updateSurfaceStreetLamps();return {radar:s.questionRadarRoot?.style.display,lamps:(s.surfaceStreetLamps||[]).map(x=>({key:x.art.texture.key,visible:x.glow.visible}))};},' +
    'stopLoop(){ACTIVE_SCENE.game.loop.stop();},step(){ACTIVE_SCENE.game.step(performance.now(),16);},' +
    'coverSites(){return CAVES.map(([a,b])=>({a,b,floor:F,stage:STAGE_INDEX,solids:SOLIDS.filter(o=>o.x<b&&o.x+o.w>a).map(o=>({x:o.x,y:o.y,w:o.w,h:o.h,slab:o.slab,cave:o.cave,kind:o.kind}))}));},' +
    'moveForCover(x,y){const s=ACTIVE_SCENE;clearInterval(window.__coverHold);window.__coverHold=setInterval(()=>s.playerBody.body.reset(x,y),16);},' +
    'freezeCover(){clearInterval(window.__coverHold);ACTIVE_SCENE.scene.pause();},' +
    'inHiddenCave(){return ACTIVE_SCENE.inCave();},' +
    'goalInfo(){const d=ACTIVE_SCENE?.doors?.find(d=>d.kind!=="entry");if(!d)return null;return {x:d.x,y:d.y,kind:d.kind,goal:GOAL_X,worldWidth:WORLD_W,frame:d.house?.frame?.name,houseHasBody:!!d.house?.body,flipped:!!d.house?.flipX,bubble:!!d.bubble,text:d.comeIn?.text,textVisible:d.comeIn?.visible,bubbleAlpha:d.bubble?.alpha};},' +
    'caveVision(){return !!ACTIVE_SCENE?.caveVisionEnabled;},' +
    'visionSamples(){return ACTIVE_SCENE?.visionFrameStats?.terrain?.length||0;},' +
    'fpsDiagnostic(){return {count:ACTIVE_SCENE?.hojaFps5sSamples?.length||0,display:!!ACTIVE_SCENE?.fpsDisplay};},' +
    'caveSettings(){return {mode:ACTIVE_SCENE?.caveVisionMode,soft:ACTIVE_SCENE?.caveFovSoft};},' +
    'caveRandom(){return CAVE_EXPERIMENT_ENABLED;},' +
    'caveRenderState(){const s=ACTIVE_SCENE;return {stage:STAGE_INDEX,collision:(s.hojaStep136CollisionOnly||[]).filter(o=>o?.active).map(o=>!!o.visible),culled:(s.hojaStep136Cullables||[]).filter(o=>o?.active).length};},' +

    'cloudStart(){return ACTIVE_SCENE.hojaCloudStartAt;},rebuildBackground(){ACTIVE_SCENE.createBackground();},cameraSafe(o){return hojaCameraSafeView(o);},visualAt(ms){const s=ACTIVE_SCENE,mode=s.hojaZoomProbeMode;s.hojaZoomProbeMode="idle";s.updateCamera(s.hojaCloudStartAt+ms);s.hojaZoomProbeMode=mode;return (s.bgLayers||[]).map(l=>({key:l.key,x:l.sprite.tilePositionX,y:l.sprite.y,tileY:l.sprite.tilePositionY,texture:l.sprite.texture.key,sourceHeight:l.sprite.texture.getSourceImage().height,drift:l.cloudDrift,visible:l.sprite.visible,displayWidth:l.sprite.displayWidth,displayHeight:l.sprite.displayHeight}));},' +
    'moveVisual(x,y){ACTIVE_SCENE.playerBody.body.reset(x,y);ACTIVE_SCENE.updateCamera(ACTIVE_SCENE.time.now);},' +
    'wallDiagnostic(){const s=ACTIVE_SCENE,b=s.playerBody.body;return {stage:STAGE_INDEX,position:{x:s.playerBody.x,y:s.playerBody.y},body:{x:b.x,y:b.y,left:b.left,right:b.right,top:b.top,bottom:b.bottom,vx:b.velocity.x,vy:b.velocity.y,blocked:{...b.blocked},touching:{...b.touching},enabled:b.enable},input:window.HOJA_P1C_INPUT.state(),paused:s.manualPaused,scenePaused:s.scene.isPaused(),dying:s.dying,quiz:s.quizActive,clear:s.clear,timeUp:s.timeUp,transitioning:s.transitioning,focus:document.hasFocus(),activeElement:document.activeElement?.tagName,overlaps:SOLIDS.filter(o=>b.right>o.x&&b.left<o.x+o.w&&b.bottom>o.y&&b.top<o.y+o.h).map(o=>({x:o.x,y:o.y,w:o.w,h:o.h,kind:o.kind})),seed:RUN?.seed??null,lastDeathReason:s.__phase4cDeathReason||null,enemies:(s.enemies||[]).filter(e=>e.alive&&e.bodyObj&&Math.abs(e.bodyObj.x-s.playerBody.x)<200).map(e=>({type:e.type,x:e.bodyObj.x,y:e.bodyObj.y,vx:e.bodyObj.body?.velocity.x,vy:e.bodyObj.body?.velocity.y}))};},' +
    'cameraInfo(){const c=ACTIVE_SCENE.cameras.main;return {scrollX:c.scrollX,scrollY:c.scrollY,zoom:c.zoom,width:c.width,height:c.height};},' +
    'bankInfo(){return (ACTIVE_SCENE.waterBankForeground||[]).map(o=>({x:o.x,y:o.y,w:o.width,h:o.height,depth:o.depth,visible:o.visible}));},' +
    'observeWaterSfx(){window.__hojaTestSplashCount=0;const previous=SFX.waterSplash;SFX.waterSplash=function(){window.__hojaTestSplashCount++;return previous.call(this)};},' +
    'swimMotion(){const s=ACTIVE_SCENE;return {x:s.playerBody.x,vx:s.playerBody.body.velocity.x,blocked:!!s.hojaSwimWallBlocked,active:!!s.hojaSwimActive,visual:s.visualState,rate:s.hoja.anims.timeScale,cameraX:s.cameras.main.scrollX,cameraY:s.cameras.main.scrollY,zoom:s.cameras.main.zoom};},' +
    'makerBottomArt(){const s=ACTIVE_SCENE;return {terrain:(s.children?.list||[]).filter(o=>o.__hojaV2Solid).map(o=>({x:o.x,y:o.y,w:o.width,h:o.height})),water:(s.waterFillObjects||[]).map(o=>({x:o.x-o.width/2,y:o.y-o.height/2,w:o.width,h:o.height})),custom:(s.children?.list||[]).filter(o=>o.__hojaMakerCustomTerrain).map(o=>({x:o.x,y:o.y,w:o.width,h:o.height})),tiles:(s.makerGeneric||[]).filter(o=>o.type==="TileSprite").map(o=>({x:o.x,y:o.y,w:o.width,h:o.height})),zones:s.waterZones||[],swim:s.hojaSwimZones||[]};},' +
    'waterInfo(){return {visuals:(ACTIVE_SCENE.waterVisuals||[]).map(x=>({...x})),zones:(ACTIVE_SCENE.waterZones||[]).map(x=>({...x})),surfaces:(ACTIVE_SCENE.waterObjects||[]).map(o=>({x:o.x,y:o.y,width:o.width,height:o.height,depth:o.depth})),swim:(ACTIVE_SCENE.hojaSwimZones||[]).map(x=>({...x})),fillAlpha:(ACTIVE_SCENE.waterFillObjects||[]).map(x=>x.alpha),ripples:!!ACTIVE_SCENE.hojaSwimRipples,ghostAlpha:ACTIVE_SCENE.hojaSwimGhost?.alpha??null,ghostDepth:ACTIVE_SCENE.hojaSwimGhost?.depth??null,ambientBubbles:(ACTIVE_SCENE.hojaAmbientBubbles||[]).map(p=>({...p})),transitionBubbles:(ACTIVE_SCENE.children?.list||[]).filter(p=>p.__hojaWaterBubble).length,transitionBubbleYs:(ACTIVE_SCENE.children?.list||[]).filter(p=>p.__hojaWaterBubble).map(p=>p.y),splashCount:window.__hojaTestSplashCount??null};},' +
    'movingInfo(){const s=ACTIVE_SCENE,b=s?.playerBody?.body;if(!b)return null;return {x:s.playerBody.x,y:s.playerBody.y,bottom:b.bottom,vy:b.velocity.y,grounded:b.touching.down||b.blocked.down,platforms:(s.movingPlatforms||[]).map(p=>({x:p.bodyObj.x,y:p.bodyObj.y,top:p.bodyObj.body.top,left:p.bodyObj.body.left,right:p.bodyObj.body.right}))};},' +
    'raftInfo(){const s=ACTIVE_SCENE;if(!s?.playerBody?.body)return null;const b=s.playerBody.body;return {stage:STAGE_INDEX,dying:s.dying,player:{x:s.playerBody.x,y:s.playerBody.y,bottom:b.bottom,vx:b.velocity.x,vy:b.velocity.y,down:b.blocked.down||b.touching.down},rafts:(s.rafts||[]).map(r=>({x:r.bodyObj.x,top:r.bodyObj.body.top,vy:r.bodyObj.body.velocity.y,left:r.bodyObj.body.left,right:r.bodyObj.body.right,occupied:!!r.occupied,sunk:!!r.sunk,waterY:r.waterY??null,enabled:!r.bodyObj.body.checkCollision.none,artY:r.tiles[0]?.y,floatArt:r.floatArt?{x:r.floatArt.x,y:r.floatArt.y,body:!!r.floatArt.body,depth:r.floatArt.depth}:null}))};},' +
    'terrainInfo(){const s=ACTIVE_SCENE;return {theme:STAGE.theme,solids:SOLIDS.map(o=>({x:o.x,y:o.y,w:o.w,h:o.h,kind:o.kind,cave:!!o.cave,slab:!!o.slab})),physics:s.solidGroup.getChildren().map(o=>({x:o.x-o.width/2,y:o.y-o.height/2,w:o.width,h:o.height})),art:(s._v055TerrainArt||[]).filter(o=>o.__hojaV2Solid).map(o=>({x:o.x,y:o.y,w:o.width,h:o.height,kind:o.__hojaTerrainKind,ground:!!o.__hojaGroundRenderer}))};},' +
    'coverInfo(){return (ACTIVE_SCENE.caveCovers||[]).map(({cover})=>{const source=cover.texture.getSourceImage();const ctx=source.getContext("2d");const pixels=ctx.getImageData(0,0,source.width,source.height).data;let transparent=0;for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==255)transparent++;return {x:cover.x,y:cover.y,w:source.width,h:source.height,alpha:cover.alpha,transparent};});},' +
    'gameNow(){return ACTIVE_SCENE?ACTIVE_SCENE.time.now:null;},' +
    // Phase D-1 (test build only): adaptive quality / frame monitor / pools / VFX.
    'perfInfo(){const s=ACTIVE_SCENE;return {quality:window.HOJA_QUALITY.stats(),monitor:window.HOJA_FRAME_MONITOR.summary(),totals:window.HOJA_FRAME_MONITOR.totals(),pool:s?window.HOJA_POOL.stats(s):null,vfx:window.HOJA_VFX.stats(),weather:s?.weather?{total:s.weather.length,visible:s.weather.filter(p=>p.obj.visible).length}:null,lampMode:s?.hojaQualityLampMode??null,children:s?.children?.list?.length??0,textures:s?Object.keys(s.textures.list).length:0,tweens:s?s.tweens.getTweens().length:0};},' +
    'perfFx(kind,n){const s=ACTIVE_SCENE,x=s.playerBody.x,y=s.playerBody.body.bottom;for(let i=0;i<(n||1);i++){if(kind==="dust")s.emitDust(x,y,6,34);else if(kind==="burst")s.emitBurst(x,y-20,6);else if(kind==="sparkle")s.emitClearSparkle(x,y-30,10);else if(kind==="leaf")s.emitLeaf(x,y-20);}return window.HOJA_POOL.stats(s);},' +
    'perfPause(on){ACTIVE_SCENE.manualPaused=!!on;},' +
    'b3Info(){const s=ACTIVE_SCENE;if(!s)return null;const L=l=>({id:l.id??null,x:l.x,y:l.y,radius:l.radius??175,intensity:l.intensity??1,color:l.color??null,maker:!!l.maker,glowAlpha:l.glow?+l.glow.alpha.toFixed(3):null,glowVisible:l.glow?l.glow.visible:null,glowSize:l.glow?Math.round(l.glow.displayWidth):null,glowTint:l.glow?l.glow.tintTopLeft:null});return {theme:STAGE.theme,maker:HOJA_MAKER_MODE,stageLights:(STAGE.makerLights||[]).map(l=>({...l})),stageWalls:(STAGE.makerSecretWalls||[]).map(w=>({...w})),caveLanterns:(s.caveLanterns||[]).map(L),surfaceLights:(s.makerSurfaceLights||[]).map(L),falseWalls:(s.caveFalseWalls||[]).map(w=>({id:w.id??null,x:w.x,y:w.y,w:w.w,h:w.h,alpha:(w.objs||[w.obj]).map(o=>o?+o.alpha.toFixed(3):null),keys:(w.objs||[w.obj]).map(o=>o?.texture?.key||null),groundSheet:(w.objs||[]).map(o=>o.__hojaGroundSheet||null),depth:(w.objs||[w.obj]).map(o=>o?.depth??null)})),lampIntensity:s.lampIntensity??0,baseLight:HOJA_MAKER_CAVE_BASE_LIGHT,caveExtras:(s.hojaStep135Extras||[]).length,solids:SOLIDS.map(q=>[q.x,q.y,q.w,q.h,q.kind]),customTerrain:(STAGE.makerTerrainCustom||[]).map(t=>t.id)};},' +
    'stageReady(){const s=ACTIVE_SCENE;return !!s&&s.hojaStageRef===STAGE&&!!s.playerBody?.body;},' +
    'spikeInfo(){const s=ACTIVE_SCENE,b=(o)=>o.body?{x:o.body.x,y:o.body.y,w:o.body.width,h:o.body.height}:null;return {images:s.children.list.filter(o=>o.__hojaAssetPath===\'Free/Traps/Spikes/Idle.png\').map(o=>({x:o.x,y:o.y,angle:o.angle,originX:o.originX,dir:o.__hojaSpikeDirection||\'up\',body:b(o)})),zones:s.children.list.filter(o=>o.__hojaSpikeHazard).map(o=>({dir:o.__hojaSpikeHazard,body:b(o)})),dying:!!s.dying,deaths:s.deaths??null,hit:s.hojaGimmickHit};},' +
    // 2026-12-08: the game's canonical-or-old sound selector, for the graphics-independent sound test.
    'pipeSound(){hojaCanonOr("gimmick.pipe",()=>SFX.hop());return true;},' +
    'placeHero(x,y){const s=ACTIVE_SCENE;s.invulnUntil=0;s.playerBody.body.reset(x,y);s.playerBody.body.setVelocity(0,0);return true;},' +
    'decorInfo(){const s=ACTIVE_SCENE;return {stats:window.HOJA_THEME_DECOR.stats(),requests:window.HOJA_THEME_DECOR.requests(),vfx:window.HOJA_VFX.stats(),houses:(s.doors||[]).filter(d=>d.house).map(d=>({key:d.house.texture.key,frame:d.house.frame.name,w:d.house.displayWidth,h:d.house.displayHeight,originX:+d.house.originX.toFixed(4),originY:d.house.originY,flipX:d.house.flipX,frames:Object.fromEntries([\'closed\',\'open\'].map(n=>{const f=d.house.texture.get(n);return [n,f&&f.name===n?[f.cutX,f.cutY,f.cutWidth,f.cutHeight]:null];})),x:d.house.x,y:d.house.y,asset:d.house.__hojaThemeAsset||null,request:d.house.__hojaDecorRequest??null}))};},' +
    'vfxPlay(id,o){const s=ACTIVE_SCENE,h=window.HOJA_VFX.play(s,id,s.playerBody.x,s.playerBody.y,o||{});window.__vfxLast=h;return !!h;},vfxState(){const h=window.__vfxLast,sp=h&&h.sprite;return {done:!!h?.done,sprite:sp?{visible:sp.visible,frame:sp.frame?.name,anim:sp.anims?.currentAnim?.key,frames:sp.anims?.currentAnim?.frames?.length,w:sp.frame?.width,h:sp.frame?.height,originX:+sp.originX.toFixed(4),originY:+sp.originY.toFixed(4),scale:sp.scaleX,flipX:sp.flipX,alpha:sp.alpha,crop:sp.isCropped?{h:sp._crop?.height}:null}:null,stats:window.HOJA_VFX.stats(),pool:window.HOJA_POOL.stats(ACTIVE_SCENE)};},' +
    'validateProject(p){try{return hojaMakerValidateProject(p);}catch(e){return e.message;}},' +
    'driveScript(frameMs,totalMs,events,opts){opts=opts||{};const S=ACTIVE_SCENE,g=S.game,L=g.loop,P=window.HOJA_TEST_PROBE;const KEY={right:["KeyD","d"],left:["KeyA","a"],jump:[\"Period\",\".\"],up:["KeyW","w"]};const press=(k,down)=>window.dispatchEvent(new KeyboardEvent(down?"keydown":"keyup",{code:KEY[k][0],key:KEY[k][1],bubbles:true}));window.HOJA_P1C_INPUT.releaseAll();L.stop();let t=opts.t0??L.lastTime;if(opts.restart){for(let i=0;i<L.deltaHistory.length;i++)L.deltaHistory[i]=frameMs;L._coolDown=0;let created=false;S.sys.events.once("create",()=>{created=true;});S.scene.restart();let n=0;while((!created||!S.playerBody?.body)&&n++<600){t+=frameMs;L.step(t);}if(!created){L.wake();throw Error("restart not reached");}}const w0=P.gameNow();while(P.gameNow()-w0<(opts.warmMs??400)){t+=frameMs;L.step(t);}L.resetDelta();L.time=t;L.lastTime=t;S.physics.world._elapsed=0;const anchor=()=>{L.time=t;L.lastTime=t;};const p0=P.physicsNow(),g0=P.gameNow(),f0=L.frame,st0=P.state(),rem0=S.remainingMs;const ev=(events||[]).slice().sort((a,b)=>a.t-b.t);let ei=0;const trace=[];const enemies=()=>(S.enemies||[]).filter(e=>e&&e.bodyObj).slice(0,4).map(e=>[Math.round(e.bodyObj.x*10)/10,Math.round(e.bodyObj.y*10)/10]);let guard=0;while(P.gameNow()-g0<totalMs&&guard++<40000){const el=P.gameNow()-g0;let stall=0;while(ei<ev.length&&ev[ei].t<=el){const e=ev[ei++];if(e.type==="down")press(e.key,true);else if(e.type==="up")press(e.key,false);else if(e.type==="stall")stall+=e.ms;else if(e.type==="blur"){window.dispatchEvent(new Event("blur"));g.onBlur&&g.onBlur();}else if(e.type==="focus"){window.dispatchEvent(new Event("focus"));g.onFocus&&g.onFocus();anchor();}else if(e.type==="hide"){g.onHidden();t+=e.ms;g.onVisible();anchor();}else if(e.type==="pause"){if(!S.manualPaused)S.toggleManualPause();}else if(e.type==="unpause"){if(S.manualPaused)S.toggleManualPause();}else if(e.type==="quiz"){S.quizActive=true;}else if(e.type==="quizEnd"){S.quizActive=false;}}t+=frameMs+stall;L.step(t);const s=P.state();trace.push({g:Math.round((P.gameNow()-g0)*10)/10,p:Math.round((P.physicsNow()-p0)*10)/10,x:s.x,y:s.y,vy:s.vy,gr:s.grounded,rem:Math.round(S.remainingMs),en:opts.enemies?enemies():undefined,stall:stall||undefined});}window.HOJA_P1C_INPUT.releaseAll();const out={frames:L.frame-f0,game:P.gameNow()-g0,physics:P.physicsNow()-p0,x0:st0.x,y0:st0.y,remUsed:rem0-S.remainingMs,trace};L.resetDelta();L.wake();return out;},' +
    'driveRestart(frameMs,totalMs){const S0=ACTIVE_SCENE,L=S0.game.loop,P=window.HOJA_TEST_PROBE;window.HOJA_P1C_INPUT.releaseAll();L.stop();let t=L.lastTime;for(let i=0;i<L.deltaHistory.length;i++)L.deltaHistory[i]=frameMs;L._coolDown=0;let created=false;S0.sys.events.once("create",()=>{created=true;});S0.scene.restart();let n=0;while((!created||!ACTIVE_SCENE?.playerBody?.body)&&n++<600){t+=frameMs;L.step(t);}if(!created){L.wake();throw Error("restart not reached");}const S=ACTIVE_SCENE,g0=S.time.now,trace=[];S.physics.world._elapsed=0;const en=()=>(S.enemies||[]).filter(e=>e&&e.bodyObj).map(e=>[e.type,Math.round(e.bodyObj.x*10)/10,Math.round(e.bodyObj.y*10)/10]);const first=en();while(S.time.now-g0<totalMs&&n++<40000){t+=frameMs;L.step(t);trace.push({g:Math.round((S.time.now-g0)*10)/10,en:en(),hero:[Math.round(S.playerBody.x),Math.round(S.playerBody.y)]});}L.resetDelta();L.wake();return {first,trace};},' +
    'burnFrames(ms){const g=ACTIVE_SCENE.game;if(g.__burn)g.events.off("prestep",g.__burn);g.__burn=null;if(ms>0){g.__burn=()=>{const e=performance.now()+ms;while(performance.now()<e){}};g.events.on("prestep",g.__burn);}return true;},' +
    'legacyLoop(){const L=ACTIVE_SCENE.game.loop;L.panicMax=120;L.resetDelta=Phaser.Core.TimeStep.prototype.resetDelta;L.blur=Phaser.Core.TimeStep.prototype.blur;},' +
    'driveLoop(frameMs,totalMs){const L=ACTIVE_SCENE.game.loop,P=window.HOJA_TEST_PROBE;L.stop();let t=L.lastTime;const w0=P.gameNow();while(P.gameNow()-w0<400){t+=frameMs;L.step(t);}L.resetDelta();L.time=t;L.lastTime=t;const p0=P.physicsNow(),g0=P.gameNow(),x0=P.state().x,f0=L.frame,trace=[];while(P.gameNow()-g0<totalMs){t+=frameMs;L.step(t);trace.push([Math.round(P.gameNow()-g0),Math.round((P.physicsNow()-p0)*10)/10,P.state().x]);if(trace.length>20000)break;}const out={frames:L.frame-f0,game:P.gameNow()-g0,physics:P.physicsNow()-p0,dx:P.state().x-x0,trace};L.wake();return out;},' +
    'makerTextures(){const k=ACTIVE_SCENE.textures.getTextureKeys().filter(x=>x.startsWith("v061MakerAsset:")).sort();return {keys:k,total:ACTIVE_SCENE.textures.getTextureKeys().length,anims:ACTIVE_SCENE.anims.toJSON().anims.map(a=>a.key).filter(x=>x.startsWith("v061MakerAsset:")).sort()};},' +
    'setMakerAssetData(path,fromPath){HOJA_V061_PA1_ASSETS[path]=HOJA_V061_PA1_ASSETS[fromPath];return !!HOJA_V061_PA1_ASSETS[path];},' +
    'makerAssetImages(){return ACTIVE_SCENE.children.list.filter(o=>o.__hojaAssetPath).map(o=>{const src=o.texture.getSourceImage().src||"";const want=(HOJA_MAKER_IMAGES.get(o.__hojaAssetPath)||{}).src||"";return {path:o.__hojaAssetPath,key:o.texture.key,match:src===want,same:o.texture.getSourceImage()===HOJA_MAKER_IMAGES.get(o.__hojaAssetPath),anim:o.anims?.currentAnim?.key||null,fps:o.anims?.currentAnim?.frameRate||null,srcTail:src.slice(-24),wantTail:want.slice(-24)};});},' +
    'caveFovAt(px,py,cells){const s=ACTIVE_SCENE;s.playerBody.body.reset(px,py);s.updateCamera(s.time.now);s.updateCaveVisibility(true);const f=s.caveFov;if(!f)return null;const w=f.map.width;const view=s.cameraWorldView(),sw=f.screen.width,sh=f.screen.height;return {w,h:f.map.height,hero:[Math.floor(s.playerBody.x/TILE),Math.floor(s.playerBody.y/TILE)],cells:cells.map(([x,y])=>{const sx=Math.floor(((x+.5)*TILE-view.left)/view.width*sw),sy=Math.floor(((y+.5)*TILE-view.top)/view.height*sh);const on=sx>=0&&sx<sw&&sy>=0&&sy<sh;return {x,y,alpha:x<w?f.maskAlpha[y*w+x]:null,screen:on?f.ctx.getImageData(sx,sy,1,1).data[3]:null};})};},' +
    'caveFovStats(n){const s=ACTIVE_SCENE,f=s.caveFov;if(!f)return null;const t=[];for(let i=0;i<n;i++){s.recomputeTerrainVision(true);t.push(f.lastComputeMs);}t.sort((a,b)=>a-b);const w=f.map.width,h=f.map.height;return {w,h,medianMs:+t[t.length>>1].toFixed(2),maxMs:+t[t.length-1].toFixed(2),bytes:{grid:f.map.cells.byteLength,maskAlpha:f.maskAlpha.byteLength,maskCanvas:f.mask.width*f.mask.height*4},heap:performance.memory?performance.memory.usedJSHeapSize:null};},' +
    'worldInfo(){const s=ACTIVE_SCENE,w=s.physics.world;return {bodies:w.bodies.size,staticBodies:w.staticBodies.size,colliders:w.colliders.getActive().length,enemies:(s.enemies||[]).filter(e=>e&&e.alive!==false).length,deaths:RUN.deaths||0,dying:!!s.dying};},' +
    'leakInfo(){const s=ACTIVE_SCENE,g=s.game,c=s.time,ln=(e)=>e?e.eventNames().reduce((n,k)=>n+e.listenerCount(k),0):0;const snd=window.HOJA_SOUND?window.HOJA_SOUND.stats():null;const pool=window.HOJA_POOL?window.HOJA_POOL.stats(s):null;return {scenes:g.scene.scenes.length,children:s.children.list.length,timers:(c._active||[]).length+(c._pendingInsertion||[]).length,tweens:s.tweens.getTweens().length,anims:s.anims.toJSON().anims.length,textures:s.textures.getTextureKeys().length,gameListeners:ln(g.events),sceneListeners:ln(s.sys.events),sceneListenersBy:Object.fromEntries(s.sys.events.eventNames().map(k=>[String(k),s.sys.events.listenerCount(k)])),inputListeners:ln(s.input),keyboardListeners:s.input.keyboard?ln(s.input.keyboard):0,soundVoices:snd?snd.voices.length:null,soundPlayed:snd?snd.played:null,sound:snd?{played:snd.played,dropped:snd.dropped,suspended:snd.suspended,failed:snd.failed,collapsed:snd.collapsed,offscreen:snd.offscreen,byId:Object.keys(snd.byId||{}).length}:null,pool:pool?{created:pool.created,reused:pool.reused,released:pool.released,live:Object.values(pool.pools||{}).reduce((n,p)=>n+(p.live||0),0)}:null,vfx:window.HOJA_VFX&&window.HOJA_VFX.stats?window.HOJA_VFX.stats():null};},' +
    'childKinds(){const m={};for(const o of ACTIVE_SCENE.children.list){const k=o.type+":"+(o.texture?.key||"")+(o.__hojaRelease?":pool":"")+(o.visible?"":":hidden");m[k]=(m[k]||0)+1;}return m;},' +
    'loopWatch(){const L=ACTIVE_SCENE.game.loop,w={};for(const k of ["resetDelta","focus","blur","resume","pause"]){const o=L[k].bind(L);w[k]={n:0,stacks:{}};L[k]=(...a)=>{w[k].n++;const st=(new Error().stack||"").split("\\n").slice(2,6).join(" | ");w[k].stacks[st]=(w[k].stacks[st]||0)+1;return o(...a);};}window.__loopWatch=w;return true;},' +
    'loopInfo(){const L=ACTIVE_SCENE.game.loop,W=ACTIVE_SCENE.physics.world;return {frame:L.frame,inFocus:L.inFocus,coolDown:L._coolDown,target:L._target,min:L._min,delta:+L.delta.toFixed(2),raw:+L.rawDelta.toFixed(2),actualFps:+L.actualFps.toFixed(1),smooth:L.smoothStep,steps:W.stepsLastFrame,hist:[...L.deltaHistory].map(x=>+x.toFixed(1))};},' +
    'physicsNow(){const s=ACTIVE_SCENE;if(!s)return null;const w=s.physics.world;if(s.__physW!==w){s.__physW=w;s.__physT=0;w.on("worldstep",d=>{s.__physT+=d*1000;});}return s.__physT;},' +
    'state(){const s=ACTIVE_SCENE;if(!s?.playerBody?.body)return null;const b=s.playerBody.body;return {x:Math.round(s.playerBody.x),y:Math.round(s.playerBody.y),vx:Math.round(b.velocity.x),vy:Math.round(b.velocity.y),' +
    'grounded:!!(b.blocked.down||b.touching.down),sitting:!!s.hojaIsSitting,quiz:!!s.quizActive,paused:!!s.manualPaused,timeUp:!!s.timeUp,clear:!!s.clear,sec:Math.ceil(s.remainingMs/1000),found:RUN.found,stage:STAGE_INDEX};},' +
    'primeAnswers(n){const s=ACTIVE_SCENE;for(let i=0;i<n;i++){const q=drawQuestion();if(!q||!hojaStep09_3Open_(q))throw Error("prime question failed");const wrong=(q.answer+1)%q.choices.length;hojaStep09_3Answer_(q,false,0,wrong);RUN.found++;s.quizAnswered++;}return hojaStep09_3Metrics_();},' +
    'endReason(){return RUN.endReason||null;},raceEnd(){ACTIVE_SCENE.startTimeUp();ACTIVE_SCENE.startClear();},' +
    'setQuizFlag(v){ACTIVE_SCENE.quizActive=!!v;return ACTIVE_SCENE.quizActive;},' +
    'quiz(){const s=ACTIVE_SCENE;const e=(s.enemies||[]).find(x=>x&&x.type===\'BALLOONEY\'&&!x.dead&&x.bodyObj&&x.bodyObj.active!==false);if(!e)return false;s.showQuiz(e);return true;},' +
    'setTime(sec){const s=ACTIVE_SCENE;s.remainingMs=sec*1000;RUN.remainingMs=s.remainingMs;},' +
    'death(){ACTIVE_SCENE.startDeath(\'pit\');},' +
    'quizNext(){const s=ACTIVE_SCENE;const e=(s.enemies||[]).find(x=>x.type===\'BALLOONEY\'&&x.alive&&!x.consumed&&x.bodyObj?.active);if(!e)return false;s.showQuiz(e);return true;},' +
    'collectFruit(){const s=ACTIVE_SCENE,f=s.flowerObjs.find(x=>!x.got);if(!f)return false;const p=s.playerBody,b=p.body,x=p.x,y=p.y;b.reset(f.x,f.img.y);s.updateFlowers(s.time.now);b.reset(x,y);return f.got;},' +
    'phase4dInfo(){const s=ACTIVE_SCENE,r=s?.hojaGimmicks,b=s?.playerBody?.body;if(!r||!b)return null;return {elapsed:r.elapsed,states:r.snapshot(),config:r.entries.map(e=>e.cfg),warnings:r.entries.map(e=>e.warnShown),dying:!!s.dying,visual:{state:s.visualState,texture:s.hoja?.texture?.key,rate:s.hoja?.anims?.timeScale,wind:s.hojaHorizontalWind||0},player:{x:s.playerBody.x,y:s.playerBody.y,vx:b.velocity.x,vy:b.velocity.y,enable:b.enable}};},' +
    'deathVisual(){const s=ACTIVE_SCENE;const v=o=>o?{x:o.x,y:o.y,visible:o.visible,alpha:o.alpha,texture:o.texture?.key}:null;return {dying:!!s.dying,hero:v(s.hoja),water:v(s.hojaSwimGhost),lamp:v(s.lampHero)};},' +
    'makerCheckpointInfo(){const s=ACTIVE_SCENE;return {id:s?.makerCheckpointId??null,start:s?.makerStartAnchor??null,machines:(s?.makerCheckpoints||[]).map(c=>({id:c.id,x:c.x,y:c.y}))};},' +
    'reactiveFlameInfo(){const s=ACTIVE_SCENE;return (s?.hojaGimmicks?.entries||[]).filter(e=>e.reactive).map(e=>({phase:e.reactive.phase,ms:e.reactive.ms,cycle:e.reactive.cycle,button:e.art.button.visible,main:e.art.main.texture.key,frame:e.art.main.frame.name,extension:e.art.flameExtension?.visible??false,top:e.art.platform.body.top,x:e.cfg.x,w:e.cfg.w}));},' +
    'placeFlameEnemy(type,x,y){const e=ACTIVE_SCENE.enemies.find(e=>e.type===type&&e.alive);if(!e)throw Error("enemy missing");e.bodyObj.body.reset(x,y);},' +
    'flameEnemies(){return (ACTIVE_SCENE?.enemies||[]).map(e=>({type:e.type,alive:e.alive,x:e.bodyObj.x,y:e.bodyObj.body.bottom}));},' +
    'makerEnemyFacing(){return (ACTIVE_SCENE?.enemies||[]).map(e=>({type:e.type,spawnDir:e.spawnDir,dir:e.dir,faceDir:e.faceDir,configured:e.makerFacing,flip:e.sprite.flipX,state:e.state}));},' +
    'makerHazards(){return (ACTIVE_SCENE?.makerHazards||[]).map(h=>({id:h.id,x:h.img.x,y:h.img.y,path:h.path.length}));},' +
    'phase4b(){const s=ACTIVE_SCENE,c=s?.hojaCheckpoint;return c?{spawn:s.spawnKind,stage:c.stage,start:c.start,mid:c.mid,line:c.line,midY:c.midY,end:c.end,active:c.active,machineBody:!!c.machine.body,machineAngle:c.machine.angle,lightAlpha:c.light.alpha,props:(s.hojaPhase4bProps||[]).map(p=>({...p}))}:null;},' +
    'phase4bConflicts(){const s=ACTIVE_SCENE,c=s?.hojaCheckpoint;if(!c)return null;return {machineBlocked:hojaRectsHit(c.mid-34,c.midY-68,c.mid+34,c.midY),machineDepth:c.machine.depth,lamps:(s.surfaceStreetLamps||[]).map(l=>({x:l.x,depth:l.art.depth,blocked:hojaRectsHit(l.x-18,groundTopAt(l.x)-136,l.x+18,groundTopAt(l.x)),overlapMachine:Math.abs(l.x-c.mid)<66}))};},' +
    'phase4bMove(x){const s=ACTIVE_SCENE,c=s.hojaCheckpoint;s.playerBody.body.reset(x,groundTopAt(x)-21);s.updateCheckpointAndHazards();return c.active;},' +
    'phase4cStage(i){ACTIVE_SCENE.__phase4cReadyStage=-1;startStage(i,false,i===4?"fromSurface:0":"start");},' +
    'phase4cAudit(){const s=ACTIVE_SCENE;if(!s||s.__phase4cReadyStage!==STAGE_INDEX||s.__phase4cReadySeed!==RUN.seed)return null;const sc=s.hojaCheckpoint,cc=s.hojaCaveCheckpoint;return {seed:RUN.seed,stage:STAGE_INDEX,theme:STAGE.theme,lastDeathReason:s.__phase4cDeathReason||null,start:START_X,goal:GOAL_X,segmentOrder:STAGE.segmentOrder||null,caveStatus:CAVE_EXPERIMENT_RESULT.status,solids:SOLIDS.map(x=>({...x})),water:WATER_SPANS.map(x=>[...x]),caves:CAVES.map(x=>[...x]),moving:MOVING_PLATFORMS.map(x=>({...x})),crumbles:CRUMBLES.map(x=>({...x})),rafts:RAFTS.map(x=>({...x})),springs:SPRINGS.map(x=>({...x})),flowers:FLOWERS.map(x=>({...x})),secrets:SECRETS.map(x=>({...x})),bricks:BREAKABLE_BLOCKS.map(x=>({...x})),enemies:(s.enemies||[]).map(e=>({type:e.type,x:e.spawnX,y:e.spawnY,min:e.min,max:e.max,body:{...window.HOJA_ENEMIES.types[e.type].body}})),surfaceCheckpoint:sc?{start:sc.start,line:sc.line,mid:sc.mid,midY:sc.midY,end:sc.end,active:sc.active}:null,caveCheckpoints:cc?{portals:cc.portals.map(p=>({x:p.x,groundY:p.groundY,anchor:{...p.anchor}})),machines:cc.machines.map(m=>({x:m.x,groundY:m.groundY,room:m.room}))}:null,pipes:(s.pipes||[]).map(p=>({x:p.x,groundY:p.groundY,target:p.target}))};},' +
    'caveFixedStart(){USE_FIXED_MAPS=true;PENDING_SEED=314159;startStage(4,true,"fromSurface:0");},' +
    'caveCheckpoints(){const s=ACTIVE_SCENE,c=s?.hojaCaveCheckpoint;if(!c)return null;return {spawn:s.spawnKind,stage:STAGE_INDEX,active:c.active,machines:c.machines.map(m=>({id:m.id,x:m.x,groundY:m.groundY,room:m.room,support:m.support,scale:m.scale,machineBody:!!m.machine.body,lightAlpha:m.light.alpha,glowAlpha:m.glow.alpha,glowKey:m.glow.texture.key})),portals:c.portals.map(p=>({...p,anchor:{...p.anchor}})),anchor:{...s.caveRespawnAnchor},vision:!!s.caveVisionEnabled,solids:SOLIDS.map(o=>({x:o.x,y:o.y,w:o.w,h:o.h,kind:o.kind})),flowers:FLOWERS.map(o=>({...o})),enemies:ENEMY_SPAWNS.map(o=>({...o}))};},' +
    'caveCheckpointMove(x,feet){const s=ACTIVE_SCENE;s.playerBody.body.reset(x,feet-21);s.updateCaveCheckpoint();return {active:s.hojaCaveCheckpoint.active,anchor:{...s.caveRespawnAnchor}};},' +
    'caveCheckpointRespawn(){const s=ACTIVE_SCENE;s.respawnNow();return {x:s.playerBody.x,y:s.playerBody.y,enabled:s.playerBody.body.enable,dying:!!s.dying,transitioning:!!s.transitioning};},' +
    'phase4bPipes(){const s=ACTIVE_SCENE;return {stage:STAGE_INDEX,spawn:s?.spawnKind,pipes:(s?.pipes||[]).map(p=>({x:p.x,top:p.top,target:p.target,orientation:p.orientation,portalId:p.portalId,targetPortalId:p.targetPortalId}))};},' +
    'enemyAiInfo(){return (ACTIVE_SCENE?.enemies||[]).map(e=>({type:e.type,mode:e.makerMoveMode,min:e.min,max:e.max}));},' +
    monsterLabProbe +
    'hojaLab(cfg){return ACTIVE_SCENE.hojaLabApply(cfg);},' +
    'hojaLayerState(){return ACTIVE_SCENE?.hojaLayerState?.()||null;},' +
    'hojaLayerComposite(g,i,e){return ACTIVE_SCENE.hojaLayerComposite(g,i,e);},' +
    'hojaRenderSample(){return ACTIVE_SCENE.hojaRenderSample();},' +
    'hojaPaletteMap(list,band,theme){return list.map(([r,g,b])=>{const v=hojaCachedPaletteRGB(r,g,b,band,"foreground",theme);return [(v>>16)&255,(v>>8)&255,v&255];});},' +
    'hojaLabCrop(a){const h=ACTIVE_SCENE.hoja;if(a)window.HOJA_EYE_LAYER.applyCrop(h,...a);else h.setCrop();ACTIVE_SCENE.hojaEyeLayerUpdate?.();return {body:h.isCropped,eye:ACTIVE_SCENE.hojaEye.isCropped};},' +
    'hojaOverHoja(){return ACTIVE_SCENE.hojaOverHoja();},' +
    'hojaLabFrames(){return Object.fromEntries(Object.entries(RAW_GROUPS).map(([k,v])=>[k,v.length]));},' +
    'pipeEntryReady(){const s=ACTIVE_SCENE;return !!s&&!s.transitioning&&s.time.now>=(s.pipeArrivalCooldownUntil||0);},' +
    'groundPieces(cells){const g=ACTIVE_SCENE?.hojaMakerGroundGrid;return g?cells.map(([x,y])=>g.pieces(x,y)):null;},' +
    'registryInfo(){const s=ACTIVE_SCENE;const kids=s?.children?.list||[];const ind=[...HOJA_MAKER_IMAGES.keys()].filter(k=>window.HOJA_REGISTRY.textureFor(k));return {registry:window.HOJA_REGISTRY.SCHEMA,themeId:STAGE.makerThemeId||null,engineTheme:STAGE.theme,skin:STAGE.makerSkin?{pack:STAGE.makerSkin.pack,set:STAGE.makerSkin.terrainSet}:null,skinBackground:s?.hojaSkinBg?{visible:s.hojaSkinBg.visible,w:s.hojaSkinBg.width,h:s.hojaSkinBg.height}:null,skinSolids:kids.filter(o=>o.__hojaSkinSolid).length,defaultSolids:kids.filter(o=>o.__hojaV2Solid&&!o.__hojaSkinSolid).length,groundSheets:[...new Set(kids.filter(o=>o.__hojaGroundSheet).map(o=>o.__hojaGroundSheet))],industrialTextures:ind.length,industrialDecor:kids.filter(o=>!o.__hojaV2Solid&&o!==s.hojaSkinBg&&o.texture?.key?.startsWith?.("v061MakerAsset:")&&ind.some(k=>o.texture.getSourceImage()===HOJA_MAKER_IMAGES.get(k))).length,bgLayers:(s?.bgLayers||[]).length,enemies:(s?.enemies||[]).map(e=>e.type),gimmicks:(STAGE.gimmicks||[]).map(g=>g.kind)};},' +
    'sinkPlatformInfo(){const s=ACTIVE_SCENE;return (s?.movingPlatforms||[]).filter(p=>p.cfg.makerSink).map(p=>({top:p.bodyObj.body.top,base:p.cfg.y,vy:p.bodyObj.body.velocity.y,occupied:p.occupied,rising:!!p.cfg.makerRise,texture:p.tiles[0]?.image.texture?.key,frame:p.tiles[0]?.image.frame?.name,active:!!p.tiles[0]?.image.anims?.isPlaying}));},' +
    'springArtInfo(){return (ACTIVE_SCENE?.springs||[]).map(p=>({x:p.x,y:p.y,texture:p.img.texture?.key,frame:p.img.frame?.name,playing:!!p.img.anims?.isPlaying}));},' +
    'pipeArrival(){const s=ACTIVE_SCENE,a=s?.makerPipeArrival;return {arrival:a?{...a}:null,transitioning:!!s?.transitioning,bodyEnabled:!!s?.playerBody?.body?.enable,x:s?.hoja?.x,y:s?.hoja?.y,flipX:s?.hoja?.flipX,anim:s?.hoja?.anims?.currentAnim?.key,depth:s?.hoja?.depth,masked:!!s?.hoja?.isCropped,crop:s?.hoja?._crop?{...s.hoja._crop}:null,ghostExists:!!s?.hojaSwimGhost,ghostVisible:!!s?.hojaSwimGhost?.visible};},' +
    'makerBackgroundInfo(){const s=ACTIVE_SCENE;if(!s?.cameras?.main)return null;const c=s.cameras.main;return {theme:STAGE.theme,width:WORLD_W,height:STAGE.makerHeight,expectedKey:THEME.bg?.[0]?.key,anchor:STAGE.makerParallaxAnchorY,initialY:s.bgInitialScrollY,camera:{x:c.scrollX,y:c.scrollY,zoom:c.zoom},layers:(s.bgLayers||[]).map(l=>({key:l.key,x:l.sprite.x,y:l.sprite.y,w:l.sprite.displayWidth,h:l.sprite.displayHeight,visible:l.sprite.visible})),cave:s.caveBackground?{w:s.caveBackground.width,h:s.caveBackground.height}:null};},' +
    'makerFloorBoundary(){const s=ACTIVE_SCENE;return {height:STAGE.makerHeight,authored:STAGE.makerAuthoredHeight,anchor:STAGE.makerFloorAnchorY,bounds:s.physics.world.bounds.height,bottom:s.cameraWorldView().bottom,top:s.cameraWorldView().top,zoom:s.cameras.main.zoom,solids:SOLIDS.map(t=>({y:t.y,h:t.h})),stored:HOJA_MAKER_PROJECT.maps[0].terrain[0].h};},' +
    'makerFruitSettlement(){const s=ACTIVE_SCENE,before=s.score,a=s.finalizeFlowerBonus(),middle=s.score,c=s.finalizeFlowerBonus();return {before,middle,after:s.score,a,c};},' +
    'makerPickupInfo(){const s=ACTIVE_SCENE;if(!s?.mem)return null;return {score:s.score,specialGauge:Number(RUN.specialGauge)||0,coins:(s.makerCoins||[]).map(c=>({id:c.id,x:c.x,y:c.y,got:c.got,visible:c.img.visible})),fruits:(s.flowerObjs||[]).map(f=>({id:f.id,x:f.x,y:f.y,got:f.got,visible:f.img.visible})),springs:(s.springs||[]).map(p=>({x:p.x,y:p.y,strength:p.strength})),storedCoins:[...(s.mem.coins||[])],storedFruits:[...s.mem.flowers]};},' +
    'makerNodes(){const s=ACTIVE_SCENE;return {stage:STAGE_INDEX,map:STAGE.makerId,theme:STAGE.theme,doors:(s?.doors||[]).map(d=>({x:d.x,y:d.y,kind:d.kind,id:d.node?.id,target:d.node?.targetMapId})),checkpoints:(s?.makerCheckpoints||[]).map(c=>({id:c.id,x:c.x,y:c.y,texture:c.machine?.texture?.key,frame:c.machine?.frame?.name,glow:!!c.glow})),active:s?.makerCheckpointId,lamps:(s?.surfaceStreetLamps||[]).map(l=>({x:l.x})),player:s?.playerBody?{x:s.playerBody.x,y:s.playerBody.y}:null};},' +
    'makerPipeBodies(){return (ACTIVE_SCENE?.pipeGroup?.getChildren()||[]).filter(p=>p.__makerPipeId).map(p=>({id:p.__makerPipeId,x:p.x,y:p.y,width:p.width,height:p.height}));},' +
    'makerPipeArt(){return (ACTIVE_SCENE?.children?.list||[]).filter(p=>p.texture?.key===\'pipeMint\').map(p=>({x:p.x,y:p.y,w:p.displayWidth,h:p.displayHeight,angle:p.angle,frame:p.frame.name,visible:p.visible}));},' +
    'makerPipePixels(){const t=ACTIVE_SCENE?.textures?.get(\'hojaMakerPipeBody\'),c=t?.getSourceImage();if(!c?.getContext)return null;const d=c.getContext(\'2d\').getImageData(0,0,32,16).data,row=Array.from(d.slice(0,128)),tmp=document.createElement(\'canvas\');tmp.width=32;tmp.height=1;const ctx=tmp.getContext(\'2d\');ctx.drawImage(ACTIVE_SCENE.textures.get(\'pipeMint\').getSourceImage(),0,31,32,1,0,0,32,1);const orig=ctx.getImageData(0,0,32,1).data;return {width:c.width,height:c.height,matchesBottom:row.every((v,i)=>v===orig[i]),rowsEqual:Array.from({length:16},(_,i)=>Array.from(d.slice(i*128,(i+1)*128)).every((v,j)=>v===row[j])).every(Boolean)};},' +
    'phase4bWater(){const s=ACTIVE_SCENE,z=s.waterZones[0];if(!z)throw Error("no water zone");const x=z.x+z.width/2,b=s.playerBody.body,view=s.cameraWorldView().bottom;b.reset(x,z.y-b.height/2);s.updateCheckpointAndHazards();const atSurface=!!s.dying;b.reset(x,view+66-b.height/2);s.updateCheckpointAndHazards();return {atSurface,belowScreen:!!s.dying,surface:z.y,screenBottom:view};},' +
    'phase4bRespawn(){const s=ACTIVE_SCENE;s.respawnNow();return {x:s.playerBody.x,y:s.playerBody.y};},' +
    'phase4bCamera(x){const s=ACTIVE_SCENE;s.playerBody.body.reset(x,groundTopAt(x)-21);s.updateCamera(s.time.now);},' +
    'phase4bStage(i,spawn){startStage(i,false,spawn);},' +
    'stage(i){startStage(i,false);},' +
    'finish(){const s=ACTIVE_SCENE,d=s.doors.find(x=>x.kind===\'finish\');if(!d)return false;const b=s.playerBody.body;b.reset(d.x,d.y-b.height/2);const a=s.updateDoors(s.time.now,true,true);const c=s.updateDoors(s.time.now,true,true);return a&&c;},' +
    'repeatSettlement(){const s=ACTIVE_SCENE;s.startClear();s.startTimeUp();s.finalizeFlowerBonus();return hojaStep09_3Metrics_(s);},' +
    'metrics(){return {...hojaStep09_3Metrics_()};},resume(){ACTIVE_SCENE.scene.resume();},' +
    'snapshot(){const s=ACTIVE_SCENE;if(!s?.playerBody?.body)return null;const b=s.playerBody.body;return {' +
    'seed:RUN.seed,stage:STAGE_INDEX,remainingMs:s.remainingMs,score:s.score,found:RUN.found,deaths:RUN.deaths,' +
    'player:{x:s.playerBody.x,y:s.playerBody.y,vx:b.velocity.x,vy:b.velocity.y,blocked:{...b.blocked},touching:{...b.touching}},' +
    'enemies:(s.enemies||[]).map(e=>({type:e.type,key:e.memKey,state:e.state,alive:e.alive,consumed:e.consumed,x:e.bodyObj?.x,y:e.bodyObj?.y,vx:e.bodyObj?.body?.velocity.x,vy:e.bodyObj?.body?.velocity.y})),' +
    'quiz:!!s.quizActive,dying:!!s.dying,clear:!!s.clear,timeUp:!!s.timeUp,records:window.HOJA_RUN_RECORD(),metrics:hojaStep09_3Metrics_()};}});');
  // Separate, visibly marked controls for focused manual regression tests.
  // These call actual game paths; they do not establish that a natural route is reachable.
  A.beforeBodyEnd(`<div id="hojaTestControls" style="position:fixed;left:0;bottom:0;z-index:2147483647;background:#fff;color:#000;padding:8px">
    TEST ONLY · <button id="hojaTestDeath">쓰러짐 유도</button>
    <div id="hojaFpsDisplay" role="status" aria-live="off"></div>
    <style>#hojaFpsDisplay[style*="block"]{display:block!important;pointer-events:none}</style>
    <span id="visionMetric">시야 A/B</span>
    <div id="hojaSeamMeasurePanel" style="display:none" role="status"></div>
    <style>#hojaSeamMeasurePanel[style*="block"]{display:block!important;pointer-events:none}</style>
    ${controlButtons}
    <button id="resetBtn" type="button">처음부터</button>
    <button id="escapeCaveBtn" type="button">동굴 비상 복귀</button>
    <button id="caveRandomBtn" type="button">동굴: 랜덤 실험</button>
    <button id="hojaCpuProfileBtn" type="button" aria-pressed="false">CPU 성능 진단: 끔</button>
    <div id="hojaPerfPanel" style="display:none" aria-label="상세 성능 분석"></div>
    <style>#hojaPerfPanel[style*="block"]{display:block!important;white-space:pre-wrap;color:#000;background:#fff;pointer-events:none}</style>
    <button id="v055BenchBtn" type="button">지형 청크 자동 비교</button>
    <button id="scaleBenchBtn" type="button">배율 자동 측정</button>
    <button id="scaleQuickBtn" type="button">배율 수동 비교</button>
    <button id="renderBenchBtn" type="button">지상 렌더 비교</button>
    <div id="hojaV053Panel" style="display:none" role="status" aria-live="polite"></div>
    <style>#hojaV053Panel[style*="block"]{display:block!important;white-space:pre-wrap;color:#000;background:#fff;pointer-events:none}</style>
    <button id="hojaTestCaveVision">동굴 시야 전환</button>
    <button id="hojaTestNextStage">시험 맵 전환</button>
    <button id="hojaTestQuiz">문제 열기</button>
    <button id="hojaTestTimeout">2초 후 종료</button>
  </div><script>
  document.getElementById('hojaTestDeath').onclick=()=>window.HOJA_TEST_PROBE.death();
  document.getElementById('hojaTestCaveVision').onclick=()=>window.HOJA_V2_TOGGLE_CAVE_VISIBILITY();
  document.getElementById('hojaTestNextStage').onclick=()=>window.HOJA_V2_NEXT_STAGE();
  document.getElementById('hojaTestQuiz').onclick=()=>window.HOJA_TEST_PROBE.quiz();
  document.getElementById('hojaTestTimeout').onclick=()=>window.HOJA_TEST_PROBE.setTime(2);
  </script>`);
  // D-2: live sound tuning panel (test / local builds only).
  A.beforeBodyEnd(soundTunerHtml);
  return arcade;
}
