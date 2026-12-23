/* Offline deterministic test of the actual choice-order extension, renderer show/filter
 * statements, and actual host/arcade ID mappings. Not a DOM/Playwright or live GAS test.
 * Usage: node test_choice_order.mjs <pinned-runtime-package.json>
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {createApprovedArcadeCatalog,resolveApprovedArcadeChoice} from './HOJA_ARCADE_APPROVED_MAPPING.mjs';
const here=dirname(fileURLToPath(import.meta.url));
const read=p=>readFileSync(join(here,p),'utf8');
const bank=JSON.parse(readFileSync(process.argv[2],'utf8'));
const beforeJSON=JSON.stringify(bank);
const src=bank.questions.map(r=>r.rendererQuestion);
assert.equal(src.length,25);
assert.equal(src.filter(q=>q.type==='MCQ').length,21);
const opt=flag=>{const i=process.argv.indexOf(flag);return i<0?null:process.argv[i+1]};
const bridge=opt('--renderer')?readFileSync(opt('--renderer'),'utf8'):read('HOJA_APPROVED_RENDERER_BRIDGE.html');
const show=bridge.match(/show:function\(input\)\{[\s\S]*?\n\s*\},\n\s*embed:function/)[0].replace(/,\n\s*embed:function$/,'');
const filter=bridge.match(/let visible=q\.choices\.filter\(x=>x\.id!==state\.removed\);/)[0];
const part=opt('--game-source')?readFileSync(opt('--game-source'),'utf8').replace(/\r\n/g,'\n'):read('game-trial/part-22.txt');
const start=part.indexOf('window.HOJA_UNIFIED_TRIAL_CORE=(()=>{');
const end=part.indexOf('\n})();',start)+6;
const host=vm.createContext({window:{}});vm.runInContext(part.slice(start,end),host);
const core=host.window.HOJA_UNIFIED_TRIAL_CORE;
const arcade=createApprovedArcadeCatalog([{sheetName:'Charlotte',data:bank}],core);
const extension=read('HOJA_RENDERER_CHOICE_ORDER.js');
function setup(apply) {
 const ctx=vm.createContext({window:{},DATA_CONCISE:[],DATA_ORIGINAL:[],state:{},drawn:[],Math:Object.create(Math)});
 vm.runInContext(`
 window.HOJA_APPROVED_RENDERER_CAPTURE=true;
 function defaultLayout(q){return q.image?'C':'A'}
 function renderQuestion(){
   const q=DATA_CONCISE.find(x=>x.id===state.question);
   if(q.type==='MCQ'){const wrong=q.choices.filter(c=>c.id!==q.answer.choiceId);
     if(!wrong.some(c=>c.id===state.removed))state.removed=wrong.at(-1).id;
     ${filter} drawn=visible.map(c=>c.id);
   }else drawn=q.type==='OX'?['true','false']:['teacher'];
 }
 window.HOJA_APPROVED_RENDERER=Object.freeze({
   load(p){DATA_CONCISE.splice(0,DATA_CONCISE.length,...p.questions);DATA_ORIGINAL.splice(0,DATA_ORIGINAL.length,...p.questions);return {count:p.questions.length}},
   ${show}
 });
 `,ctx);
 if(apply)vm.runInContext(extension,ctx);
 ctx.window.HOJA_APPROVED_RENDERER.load({questions:structuredClone(src)});
 return ctx;
}
const old=setup(false), fixed=setup(true);
const oldCount=[0,0,0],counts={team:[0,0,0],solo:[0,0,0],arcade:[0,0,0],review:[0,0,0]};
for(const row of bank.questions) {
 const q=row.rendererQuestion;
 if(q.type==='OX'){
   for(const ctx of [old,fixed]){
     ctx.window.HOJA_APPROVED_RENDERER.show({questionId:q.id,mode:'solo'});
     assert.equal(ctx.drawn.join(','),'true,false');
   }
   continue;
 }
 const correct=q.choices.findIndex(c=>c.id===q.answer.choiceId);
 const wrong=q.choices.map((_,i)=>i).filter(i=>i!==correct);
 const selected=[wrong[1],correct,wrong[0]];
 const choices=selected.map(i=>q.choices[i].text);
 const binding=core.bindTeamApprovedQuestion({type:'MC3',choices,answer:1,sourceChoiceIndices:selected,approvedSource:{row,bank,questionId:q.id}});
 const arcadeMapping=resolveApprovedArcadeChoice(arcade,{type:'MC',familyKey:'Charlotte\u0000'+row.familyId,choices,answer:1},core);
 const request={questionId:q.id,mode:'solo',omitChoiceId:binding.omitChoiceId};
 old.window.HOJA_APPROVED_RENDERER.show(request);oldCount[old.drawn.indexOf(q.answer.choiceId)]++;
 for(const label of Object.keys(counts)){
   for(let pos=0;pos<3;pos++){
     const ids=q.choices.filter(c=>c.id!==binding.omitChoiceId).map(c=>c.id);
     const distract=ids.filter(id=>id!==binding.omitChoiceId&&id!==q.answer.choiceId);
     const desired=[...distract];desired.splice(pos,0,q.answer.choiceId);
     const working=ids.slice(),draws=[];
     for(let i=working.length-1;i>0;i--){const j=working.indexOf(desired[i]);assert(j>=0&&j<=i);draws.push((j+.25)/(i+1));[working[i],working[j]]=[working[j],working[i]];}
     fixed.Math.random=()=>{assert(draws.length>0);return draws.shift()};
     fixed.window.HOJA_APPROVED_RENDERER.show({...request,mode:label==='team'?'team':label==='review'?'review':'solo'});
     assert.equal(draws.length,0);
     const actual=[...fixed.drawn];
     assert.equal(actual.length,3);assert.equal(new Set(actual).size,3);assert(!actual.includes(binding.omitChoiceId));
     assert.equal(actual.indexOf(q.answer.choiceId),pos);counts[label][pos]++;
     for(const id of actual){
       const ix=label==='arcade'?arcadeMapping.choiceIdToArcadeIndex[id]:core.teamRendererAnswerIndex(binding,id);
       assert.equal(ix===1,id===q.answer.choiceId);
     }
     // A re-render is stable; the original array and IDs are not mutated.
     vm.runInContext('renderQuestion()',fixed);
     assert.deepEqual([...fixed.drawn],actual);
     assert.equal(JSON.stringify(fixed.DATA_ORIGINAL.find(x=>x.id===q.id)),JSON.stringify(q));
   }
 }
 fixed.window.HOJA_APPROVED_RENDERER_CAPTURE=false;
 fixed.window.HOJA_APPROVED_RENDERER.show(request);
 assert.deepEqual([...fixed.drawn],q.choices.filter(c=>c.id!==binding.omitChoiceId).map(c=>c.id));
 fixed.window.HOJA_APPROVED_RENDERER_CAPTURE=true;
}
// Exhaust all 3 possible omitted distractors and all 6 permutations of the
// remaining 3 objects (including correct), for every Charlotte MCQ.
let exhaustiveCases=0;
for(const q of src.filter(q=>q.type==='MCQ')){
  for(const omitted of q.choices.filter(c=>c.id!==q.answer.choiceId)){
    const visible=q.choices.filter(c=>c.id!==omitted.id).map(c=>c.id);
    const expected=new Set();
    for(let a=0;a<3;a++) for(let b=0;b<2;b++){
      const draws=[(a+.25)/3,(b+.25)/2];
      fixed.Math.random=()=>{assert(draws.length>0);return draws.shift()};
      fixed.window.HOJA_APPROVED_RENDERER.show({questionId:q.id,mode:'solo',omitChoiceId:omitted.id});
      assert.equal(draws.length,0);
      assert.deepEqual([...fixed.drawn].sort(),visible.slice().sort());
      assert(fixed.drawn.includes(q.answer.choiceId));
      expected.add(fixed.drawn.join(','));
      exhaustiveCases++;
    }
    assert.equal(expected.size,6);
  }
}
assert.equal(exhaustiveCases,378);
assert.deepEqual(oldCount,[16,5,0]);
for(const c of Object.values(counts))assert.deepEqual(c,[21,21,21]);
assert.equal(JSON.stringify(bank),beforeJSON);
console.log(JSON.stringify({result:'PASS',originalPositions:oldCount,correctPositions:counts,mcCases:21*3*4,exhaustiveSelected3Cases:exhaustiveCases,gradedOptions:21*3*4*3,oxCases:4*2,sourceUnchanged:true,standaloneOrder:true,stableRedraw:true},null,2));
