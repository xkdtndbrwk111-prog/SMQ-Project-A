import fs from 'node:fs';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {splitHojaEyeFrame,eyePixels,composeSymbols,paletteAndLamp} from './hoja-eye-layers.mjs';
const intro=fs.readFileSync('web/current/js/intro-shared.js','utf8');
const arcade=fs.readFileSync('web/current/arcade.html','utf8');
function read(s){
  const project=JSON.parse(s.match(/const PROJECT\s*=\s*(\{.*?\});/s)[1]);
  const patterns=JSON.parse(s.match(/const HOJA_EYE_PATTERNS\s*=\s*(\{.*?\});/s)[1]);
  return {project,patterns};
}
const a=read(arcade),b=read(intro);
const groups=['IDLE','WALK','RUN','JUMP','SIT','break'];
const g=Object.fromEntries(a.project.groups.map(x=>[x.id,x.name]));
const sourceFrames=a.project.frames.filter(f=>groups.includes(g[f.groupId]));
assert.equal(sourceFrames.length,27);assert.equal(Object.keys(a.patterns).length,9);
assert.deepEqual(a.patterns,b.patterns);
const introByID=new Map(b.project.frames.map(f=>[f.id,f]));
for(const f of sourceFrames)assert.deepEqual(f.gridRows,introByID.get(f.id).gridRows);
const palette=Object.fromEntries(Object.entries(a.project.palette).map(([key,v])=>[key,v.color?v.color.slice(1).match(/../g).map(x=>parseInt(x,16)):null]));
// Read exactly the existing game palette functions; do not load the game or unrelated script.
const skies=arcade.match(/const HOJA_SEASON_SKIES\s*=\s*\{[\s\S]*?\};/)[0];
const lerp=arcade.match(/function hojaLerp\(a,b,t\)\{[^}]*\}/)[0];
const phase=arcade.slice(arcade.indexOf('function hojaPhaseColor('),arcade.indexOf('function hojaSkyRGB('));
const hue=arcade.slice(arcade.indexOf('function hojaHuePalette('),arcade.indexOf('const HOJA_PALETTE_RGB_LUT='));
const shade=vm.runInNewContext(skies+'\n'+lerp+'\n'+phase+'\n'+hue+'\nhojaHuePalette');
const expressions=[null,...Object.keys(a.patterns)];
const flip=(r,x,y)=>(y?[...r].reverse():r).map(row=>x?[...row].reverse().join(''):row);
let compositions=0,flips=0,colorChecks=0,lightingCases=0;
for(const f of sourceFrames){
  const layer=splitHojaEyeFrame(f,a.patterns);
  for(const exp of expressions){
    const reference=f.gridRows.map(row=>Array.from(row));
    // Independent reference: existing game's original eye erase, then pattern.
    if(exp&&layer.anchor){
      for(let y=0;y<45;y++)for(let x=8;x<32;x++)if('EOK'.includes(reference[y][x]))reference[y][x]='.';
      for(const [dx,dy,k] of a.patterns[exp]){
        const x=layer.anchor[0]+dx,y=layer.anchor[1]+dy;if(x>=0&&x<64&&y>=0&&y<64)reference[y][x]=k;
      }
    }
    const expected=reference.map(r=>r.join(''));
    assert.deepEqual(composeSymbols(layer,exp),expected);
    compositions++;
    for(const [fx,fy] of [[true,false],[false,true],[true,true]]){
      assert.deepEqual(composeSymbols(layer,exp,fx,fy),flip(expected,fx,fy));flips++;
    }
    assert(eyePixels(layer,exp).every(([, ,k])=>['E','O','K','R'].includes(k)));
    // Symbol composition equality implies equality under a common per-color transform;
    // verify actual source color mapping for every palette entry, theme, band, lamp step.
    for(const theme of ['grassland','autumn','tropics','winter','cave'])
      for(let band=0;band<=16;band++)
        for(const step of [0,64,128,192,255]){
          for(const key of new Set(expected.join(''))){
            const rgb=palette[key];if(!rgb)continue;
            const shaded=band?shade(...rgb,band,'foreground',theme):rgb;
            const want=Array.from(shaded,(v,i)=>Math.round(v+(rgb[i]-v)*step/255));
            const got=paletteAndLamp(rgb,shade,band,theme,step);
            assert.deepEqual(Array.from(got),want);
            colorChecks++;
          }
          lightingCases++;
        }
  }
}
assert.equal(compositions,270);assert.equal(flips,810);assert.equal(lightingCases,114750);
console.log(JSON.stringify({sourceFrames:sourceFrames.length,expressions:expressions.length,compositions,flips,lightingCases,colorChecks,eyeLayerBodyColorPixels:0,status:'PASS',scope:'source-level rendering math; not a Phaser browser integration'},null,2));
