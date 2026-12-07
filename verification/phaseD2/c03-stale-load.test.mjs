import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import vm from 'node:vm';
const code=await readFile(new URL('../../web/current/js/moving-platforms.js',import.meta.url),'utf8');
test('C03 delayed image callback cannot replace art after stage restart',()=>{
 let callback,added=0;const keys=new Set(['v061MakerPlatform_brown']);const context={window:{HOJA_ASSETS:{url:()=>'/canonical.png',frameRect:(id,i)=>({x:i*16,y:0,w:16,h:16})},HOJA_THEME_DECOR:{themeEntry:()=>({id:'common:c03/platform/grassland'})}}};vm.runInNewContext(code,context);
 const fakeImage=()=>({setOrigin(){return this},setDepth(){return this},play(){return this},setCrop(){return this},destroy(){}});
 const scene={sys:{isActive:()=>true},add:{rectangle:(x,y)=>({x,y,active:true}),sprite:()=>fakeImage(),image:()=>{added++;return fakeImage()}},physics:{add:{existing:o=>{o.body={setAllowGravity(){},setImmovable(){},friction:{}}},group:()=>({add(){}})}},textures:{exists:k=>keys.has(k),get:()=>({has:()=>false,add(){}})},anims:{exists:()=>true,generateFrameNumbers:()=>[]},load:{once:(event,fn)=>{callback=fn},image(){},isLoading:()=>false,start(){}}};
 const system=context.window.HOJA_CREATE_MOVING_PLATFORMS({TILE:16,HOJA_MAKER_IMAGES:new Map(),hojaV2CaveRow:()=>0,HOJA_V2_SURFACE_START:{grassland:0},HOJA_V2_ATLAS_COLS:22,HOJA_CAVE_AMBIENT_TINT:0});
 system.createMovingPlatforms(scene,{MOVING_PLATFORMS:[{x:0,y:0,w:32,h:8,makerSkin:'brown'}],HOJA_MAKER_MODE:true,STAGE:{theme:'grassland',makerThemeId:'grassland'},THEME:{},HOJA_V2_RENDER:true});
 assert.equal(typeof callback,'function');const old=scene.movingPlatforms;scene.movingPlatforms=[{bodyObj:{active:true,x:16,y:4},cfg:{w:32,h:8},tiles:[{makerArt:true,image:fakeImage()}]}];keys.add('hojaC03Platform:common:c03/platform/grassland');callback();assert.equal(added,0);assert.notEqual(scene.movingPlatforms,old);
});
