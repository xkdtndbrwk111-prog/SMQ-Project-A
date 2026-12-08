'use strict';
window.HOJA_CREATE_SPRING_SYSTEM = function (SFX) {
  // The runtime and Maker resolve the same logical asset by theme. Canonical
  // art has the same dimensions, anchor and timing as the existing spring.
  function visualFor(theme){
    const decor=window.HOJA_THEME_DECOR,a=window.HOJA_ASSETS;
    if(!theme||!decor||!a)return null;
    const idle=decor.themeEntry('object','common:c05/spring-idle/',theme);
    const jump=decor.themeEntry('object','common:c05/spring-jump/',theme);
    const idleUrl=idle&&a.url(idle.id),jumpUrl=jump&&a.url(jump.id);
    if(!idleUrl||!jumpUrl||idle.frame?.w!==28||idle.frame?.h!==28||jump.frame?.w!==28||jump.frame?.h!==28||jump.frame?.count!==8||jump.frame?.ms!==50)return null;
    return {idle,jump,idleUrl,jumpUrl,idleKey:'hojaSpring:'+idle.id,jumpKey:'hojaSpring:'+jump.id};
  }
  function preload(scene,theme){
    const v=visualFor(theme);if(!v)return;
    if(!scene.textures.exists(v.idleKey))scene.load.image(v.idleKey,v.idleUrl);
    if(!scene.textures.exists(v.jumpKey))scene.load.spritesheet(v.jumpKey,v.jumpUrl,{frameWidth:28,frameHeight:28});
  }
  function createSprings(scene, springs, theme){
    const visual=visualFor(theme),canonical=!!visual&&scene.textures?.exists(visual.idleKey)&&scene.textures?.exists(visual.jumpKey);
    // Maker maps (theme given): canonical C05 spring only. No fallback to the
    // older trampoline art (supervisor decision 2026-12-08). Built-in
    // development maps (no theme) keep their own spring art.
    if(theme&&springs.length&&!canonical)throw Error('실행 차단: 스프링 정본 누락 — '+(visual?visual.idle.id+' / '+visual.jump.id:'common:c05/spring ('+theme+')'));
    const original=canonical||(!!scene.textures?.exists('hojaMakerSpringIdle')&&!!scene.textures?.exists('hojaMakerSpringJump'));
    const idleKey=canonical?visual.idleKey:'hojaMakerSpringIdle',jumpKey=canonical?visual.jumpKey:'hojaMakerSpringJump',bounceKey=canonical?'hojaSpringBounce:'+visual.jump.id:'hojaMakerSpringBounce';
    if(original&&!scene.anims.exists(bounceKey))scene.anims.create({key:bounceKey,frames:scene.anims.generateFrameNumbers(jumpKey,{start:0,end:7}),frameRate:20,repeat:0});
    scene.springs=springs.map(p=>{
      const img=(original?scene.add.sprite(p.x+16,p.y,idleKey):scene.add.image(p.x+16,p.y,'spring',0)).setOrigin(.5,1).setScale(2).setDepth(6);
      if(canonical)img.__hojaThemeAsset=visual.idle.id;
      return {x:p.x+16,y:p.y,strength:p.strength||'normal',until:0,original,idleKey,bounceKey,img};
    });
  }

  function updateSprings(scene, time){
    const pb=scene.playerBody.body;
    for(const sp of scene.springs){
      if(sp.until&&time>sp.until){sp.until=0;if(sp.original){sp.img.stop();sp.img.setTexture(sp.idleKey);}else sp.img.setFrame(0);}
      if(pb.velocity.y<0)continue;
      if(pb.right<=sp.x-14||pb.left>=sp.x+14)continue;
      if(pb.bottom<sp.y-34||pb.bottom>sp.y-6)continue;
      scene.strongStomp=false;
      scene.bounce(({weak:480,normal:560,strong:640})[sp.strength]??560,'spring');
      scene.coyoteMs=0;
      if(sp.original){sp.img.play(sp.bounceKey,true);sp.until=time+400;}else{sp.img.setFrame(1);sp.until=time+150;}
      scene.squash(.76,1.28,220);
      scene.emitDust(sp.x,sp.y-2,6,30);
      scene.emitBurst(sp.x,sp.y-28,6,0xffd2c2,-.6);
      // Spring launch must not alter camera zoom (manual zoom stays fixed).
      SFX.spring();
    }
  }

  return {preload,visualFor,createSprings,updateSprings};
};
