// Test-only Hoja graphics lab (Phase B). Injected into dist-current-test only;
// never part of the release build. Poses the real in-game Hoja (same textures,
// palette bands, lamp copy, swim ghost and eye layer) for review and tests.
export const hojaLabMethods = `  hojaLabApply(cfg={}){
    const L=this.hojaLab||(this.hojaLab={motion:null,frame:0,playing:false,fps:8,facing:'right',acc:0});
    Object.assign(L,cfg);
    if('expression' in cfg)this.hojaEyeExpressionOverride=cfg.expression==='auto'?undefined:(cfg.expression==='default'?null:cfg.expression);
    if(cfg.timeOfDay)STAGE.makerTimeOfDay=window.HOJA_REGISTRY.resolveTimeOfDay(cfg.timeOfDay);
    if('lamp' in cfg){
      const lights=STAGE.theme==='cave'?(this.caveLanterns||(this.caveLanterns=[])):(this.surfaceStreetLamps||(this.surfaceStreetLamps=[]));
      for(const arr of [this.caveLanterns,this.surfaceStreetLamps])if(arr){const i=arr.indexOf(this.__labLight);if(i>=0)arr.splice(i,1);}
      this.__labLight=null;
      if(cfg.lamp){const stub={setTexture(){return this;},setDisplaySize(){return this;},setAlpha(){return this;},setVisible(){return this;}};this.__labLight={x:this.playerBody.x,y:this.playerBody.y,art:stub,glow:stub,__lab:true};lights.push(this.__labLight);this.lampLastCalc=-1e9;this.lampSurfaceMode=null;}
    }
    if('freeze' in cfg){if(cfg.freeze)this.physics.pause();else this.physics.resume();}
    if(!this.__labFn||!this.events.listeners('postupdate').includes(this.__labFn)){this.__labFn=()=>this.hojaLabPose();this.events.on('postupdate',this.__labFn);}
    return this.hojaLayerState();
  }
  hojaLabPose(){
    const L=this.hojaLab;if(!L||!L.motion||!this.hoja)return;
    const frames=RAW_GROUPS[L.motion];if(!frames)return;
    if(L.playing){L.acc+=this.game.loop.delta;const step=1000/Math.max(1,L.fps);while(L.acc>=step){L.acc-=step;L.frame=(L.frame+1)%frames.length;}}
    L.frame=Math.max(0,Math.min(frames.length-1,L.frame|0));
    const key='hoja_'+L.motion+'_'+L.frame,flip=L.facing==='right';
    if(this.hoja.anims.isPlaying)this.hoja.anims.stop();
    if(this.hoja.texture.key!==key)this.hoja.setTexture(key);
    this.hoja.setFlipX(flip).setAlpha(1).setVisible(true);if(!L.keepCrop)this.hoja.setCrop();
    if(this.__labLight){this.__labLight.x=this.playerBody.x+(L.lampOffset||0);this.__labLight.y=this.playerBody.y;}
    if(this.lampHero&&this.lampHero.visible){const d=this.dayHojaTexture(key);if(d&&this.lampHero.texture.key!==d)this.lampHero.setTexture(d);this.lampHero.setFlipX(flip).setPosition(this.hoja.x,this.hoja.y);}
    if(this.hojaSwimGhost)this.updateHojaSwimGhost();
    this.hojaEyeLayerUpdate?.();
    if(L.ghostHidden&&this.hojaSwimGhost)this.hojaSwimGhost.setVisible(false);
  }
  hojaLayerState(){
    const d=o=>o?{key:o.texture?.key,frame:o.frame?.name,flipX:o.flipX,x:Math.round(o.x*100)/100,y:Math.round(o.y*100)/100,alpha:o.alpha,visible:o.visible,depth:o.depth,cropped:!!o.isCropped,tint:o.tintTopLeft}:null;
    return {theme:STAGE.theme,timeOfDay:STAGE.makerTimeOfDay?.id||null,band:hojaPaletteBand(this.remainingMs,STAGE.theme),lampIntensity:this.lampIntensity||0,
      swim:!!this.hojaSwimActive,body:d(this.hoja),eye:d(this.hojaEye),lamp:d(this.lampHero),ghost:d(this.hojaSwimGhost),
      lab:this.hojaLab?{motion:this.hojaLab.motion,frame:this.hojaLab.frame,facing:this.hojaLab.facing,playing:this.hojaLab.playing}:null};
  }
  // Visible objects drawn after Hoja whose bounds overlap him (what tints him on screen).
  hojaOverHoja(){
    const h=this.hoja,list=this.children.list,hi=list.indexOf(h),hb=h.getBounds();
    return list.filter((o,i)=>o!==h&&o!==this.hojaEye&&o.visible&&o.alpha>0&&(o.depth>h.depth||(o.depth===h.depth&&i>hi))&&o.getBounds&&Phaser.Geom.Intersects.RectangleToRectangle(hb,o.getBounds()))
      .map(o=>({type:o.type,key:o.texture?.key,depth:o.depth,alpha:Math.round(o.alpha*1000)/1000,blend:o.blendMode,tint:o.tintTopLeft,name:o.name||'',flags:Object.keys(o).filter(k=>k.startsWith('__')).join(',')}));
  }
  // RGBA (base64) of body frame + eye frame from the live (recoloured) canvases.
  hojaLayerComposite(group,i,expr){
    const c=document.createElement('canvas');c.width=64;c.height=64;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.imageSmoothingEnabled=false;
    const body=this.textures.get('hoja_'+group+'_'+i).getSourceImage();ctx.drawImage(body,0,0);
    const layer=window.HOJA_EYE_LAYER;
    let eyeOnly=null;
    if(layer.GROUPS[group]){const tex=this.textures.get(layer.atlasKey(group)),f=tex.get(layer.frameName(i,expr||null));ctx.drawImage(tex.getSourceImage(),f.cutX,f.cutY,64,64,0,0,64,64);
      const e=document.createElement('canvas');e.width=64;e.height=64;const ex=e.getContext('2d',{willReadFrequently:true});ex.drawImage(tex.getSourceImage(),f.cutX,f.cutY,64,64,0,0,64,64);eyeOnly=ex.getImageData(0,0,64,64).data;}
    const px=ctx.getImageData(0,0,64,64).data;
    const b64=a=>{let s='';for(let k=0;k<a.length;k+=8192)s+=String.fromCharCode.apply(null,a.subarray(k,k+8192));return btoa(s);};
    return {rgba:b64(px),eye:eyeOnly?b64(eyeOnly):null};
  }
  // Real WebGL render: sample the frame buffer at every texel centre of Hoja's 64x64 frame.
  hojaRenderSample(){
    // Capture the whole frame, then map with the camera/Hoja state of THAT frame
    // (the snapshot callback runs right after the render it captured).
    const W=this.game.renderer.width,H=this.game.renderer.height;
    return new Promise(resolve=>{
      this.game.renderer.snapshotArea(0,0,W,H,img=>{
        const h=this.hoja,cam=this.cameras.main;
        const p0=cam.getWorldPoint(0,0),p1=cam.getWorldPoint(1000,1000);
        const kx=1000/(p1.x-p0.x),ky=1000/(p1.y-p0.y);
        const left=h.x-h.originX*64*h.scaleX,top=h.y-h.originY*64*h.scaleY;
        const sx=(left-p0.x)*kx,sy=(top-p0.y)*ky,w=Math.ceil(64*kx)+2,hgt=Math.ceil(64*ky)+2,x0=Math.floor(sx),y0=Math.floor(sy);
        const c=document.createElement('canvas');c.width=w;c.height=hgt;const cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,x0,y0,w,hgt,0,0,w,hgt);
        const d=cx.getImageData(0,0,w,hgt).data,out=new Uint8Array(64*64*4);
        for(let v=0;v<64;v++)for(let u=0;u<64;u++){
          const px=Math.floor(sx+(u+.5)*kx)-x0,py=Math.floor(sy+(v+.5)*ky)-y0;
          if(px<0||py<0||px>=w||py>=hgt)continue;
          const s=(py*w+px)*4,o=(v*64+(h.flipX?63-u:u))*4;out[o]=d[s];out[o+1]=d[s+1];out[o+2]=d[s+2];out[o+3]=255;
        }
        let s='';for(let k=0;k<out.length;k+=8192)s+=String.fromCharCode.apply(null,out.subarray(k,k+8192));
        resolve({rgba:btoa(s),scale:[kx,ky],flipX:h.flipX});
      });
    });
  }
`;
