import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../../web/current/arcade.html',import.meta.url),'utf8');
const match=html.match(/^  updateFps\(time,delta\)\{\n[\s\S]*?^  }/m);
assert.ok(match,'production FPS update method');

// Phase D-1 (supervisor K2): the former automatic switch into the inert
// RENDER_SCALE_CAP path is replaced by the common Adaptive Quality controller.
// updateFps must hand every frame to HOJA_FRAME_MONITOR with an exclusion
// reason, and must never change the render scale / quality mode by itself.
function simulate(sceneState={},{hidden=false,delta=40}={}){
 const calls=[],frames=[];
 const context=vm.createContext({FPS_VISIBLE:true,QUALITY_MANUAL:false,RS:2,HOJA_MAKER_IMPORTING:false,
  document:{hidden},window:{HOJA_FRAME_MONITOR:{frame:(d,t,r)=>frames.push([d,t,r])}},
  changeQualityMode:(...args)=>calls.push(args)});
 const scene=vm.runInContext('({fpsSamples:[],fpsShownAt:0,hojaQualityGraceUntil:0,\n'+match[0]+'})',context);
 Object.assign(scene,sceneState);
 for(let i=0;i<8;i++)scene.updateFps(5000+i*500,delta);
 return {calls,frames,samples:scene.fpsSamples.length};
}
test('every frame goes to the common frame monitor; no automatic render-scale change',()=>{
 const r=simulate();
 assert.deepEqual(r.calls,[]);
 assert.equal(r.frames.length,8);
 assert.ok(r.frames.every(([d,,reason])=>d===40&&reason===null));
 assert.equal(r.samples,8);
});
test('frames that must not judge performance carry an exclusion reason',()=>{
 assert.equal(simulate({quizActive:true}).frames[0][2],'quiz');
 assert.equal(simulate({manualPaused:true}).frames[0][2],'pause');
 assert.equal(simulate({transitioning:true}).frames[0][2],'transition');
 assert.equal(simulate({},{hidden:true}).frames[0][2],'hidden');
 assert.equal(simulate({hojaQualityGraceUntil:1e9}).frames[0][2],'loading');
});
