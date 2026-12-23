#!/usr/bin/env python3
"""Exercise real approved renderer and actual host/scorer mappings with a pinned runtime package.
Requires Python playwright and Chromium; no GAS, no production writes.
Usage: python test_choice_order_browser.py package.json [--renderer html] [--expect-bug]
"""
import argparse, json, os, subprocess, tempfile
from collections import Counter
from pathlib import Path
from playwright.sync_api import sync_playwright

P = Path(__file__).resolve().parent
ap = argparse.ArgumentParser()
ap.add_argument('package', type=Path)
ap.add_argument('--renderer', type=Path)
ap.add_argument('--game-source', type=Path, help='Extract the actual host from an existing Game.html without deploying it')
ap.add_argument('--expect-bug', action='store_true')
args = ap.parse_args()
bank = json.loads(args.package.read_text())
rows = bank['questions']
mc = [r for r in rows if r['type'] == 'MULTIPLE']
assert len(rows) == 25 and len(mc) == 21, 'Expected Charlotte runtime package'
part = (args.game_source or P / 'game-trial/part-22.txt').read_text()
start = part.index('window.HOJA_UNIFIED_TRIAL_CORE=(()=>{')
end = part.index('\n})();', start) + len('\n})();')
core = part[start:end]
mapping = (P / 'HOJA_ARCADE_APPROVED_MAPPING.mjs').read_text().replace('export function ', 'function ')
with tempfile.TemporaryDirectory() as tmp:
    renderer = args.renderer
    if not renderer:
        renderer = Path(tmp) / 'composed.html'
        subprocess.run(['node', str(P / 'compose_renderer.mjs'), str(renderer)], check=True)
    with sync_playwright() as pw:
        chromium = os.environ.get('CHROMIUM_PATH')
        browser = pw.chromium.launch(executable_path=chromium or None, args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        page.set_content('<iframe id="question" style="width:100%;height:760px"></iframe>')
        page.add_script_tag(content=core + '\n' + mapping)
        page.evaluate("""html => new Promise(resolve => {
            const frame=document.getElementById('question');
            frame.onload=resolve; frame.srcdoc=html;
        })""", renderer.read_text())
        page.evaluate("""async bank => {
            window.bank=bank; window.answers=[];
            const frame=document.getElementById('question');
            window.core=window.HOJA_UNIFIED_TRIAL_CORE;
            const source={sheetName:'Charlotte',data:bank};
            window.arcade=createApprovedArcadeCatalog([source],core);
            window.host=core.createApprovedFrameHost({frame,onAnswer:x=>answers.push(x),timeoutMs:15000});
            await host.initialize(); await host.load(arcade.payload);
        }""", bank)
        results = {}
        for label, mode in [('team','team'), ('soloQuiz','solo'), ('arcade','solo'), ('review','review')]:
            counts=Counter()
            for index in range(len(rows)):
                row=rows[index]
                rounds=3 if row['type']=='MULTIPLE' and not args.expect_bug else 1
                positions=set()
                for trial in range(rounds):
                    # Enumerate deterministic RNG choices so each visible correct slot is exercised.
                    result=page.evaluate("""async ({index, mode, label, trial, rounds}) => {
                      const row=bank.questions[index], q=row.rendererQuestion;
                      const frame=document.getElementById('question'), w=frame.contentWindow;
                      let b, hostAnswer, arcadeMap;
                      if(q.type==='MCQ'){
                        const correct=q.choices.findIndex(c=>c.id===q.answer.choiceId);
                        const wrong=q.choices.map((_,i)=>i).filter(i=>i!==correct);
                        // Host display order intentionally differs from canonical order.
                        const selected=[wrong[1],correct,wrong[0]];
                        const choices=selected.map(i=>q.choices[i].text);
                        const source={row,bank,questionId:q.id};
                        hostAnswer=selected.indexOf(correct);
                        b=core.bindTeamApprovedQuestion({type:'MC3',choices,answer:hostAnswer,sourceChoiceIndices:selected,approvedSource:source});
                        if(label==='arcade'){
                          arcadeMap=resolveApprovedArcadeChoice(arcade,{type:'MC',familyKey:'Charlotte\\u0000'+row.familyId,choices,answer:hostAnswer},core);
                          b=arcadeMap.binding;
                        }
                        // Only the selected three choices are shuffled; pick one of six permutations
                        // of visible choices deterministically, then choose RNG values producing it.
                        const ids=q.choices.map(c=>c.id);
                        const visible=ids.filter(id=>id!==b.omitChoiceId);
                        const correctId=q.answer.choiceId;
                        const distract=visible.filter(id=>id!==correctId);
                        const target=[...distract];target.splice(trial%3,0,correctId);
                        const desired=target;
                        const working=visible.slice();const draws=[];
                        for(let i=working.length-1;i>0;i--){
                          const j=working.indexOf(desired[i]); if(j<0||j>i)throw Error('test permutation');
                          draws.push((j+.25)/(i+1));[working[i],working[j]]=[working[j],working[i]];
                        }
                        const oldRandom=w.Math.random;w.Math.random=()=>draws.length?draws.shift():.42;
                        try{await host.show({questionId:q.id,mode,omitChoiceId:b.omitChoiceId});}finally{w.Math.random=oldRandom}
                        const buttons=[...w.document.querySelectorAll('#hqChoices button.hqChoice')];
                        const actual=buttons.map(x=>x.dataset.choice);
                        const textMatches=buttons.every((btn,i)=>{const c=q.choices.find(x=>x.id===actual[i]);return c && (c.image?btn.querySelector('img')?.alt==='그림 선택지 '+(i+1):btn.querySelector('.hqChoiceLabel')?.textContent===c.text)});
                        const numbers=buttons.every((btn,i)=>btn.querySelector('.hqChoiceNumber')?.textContent===(i+1)+'.');
                        if(actual.length!==3||new Set(actual).size!==3||actual.includes(b.omitChoiceId)||!actual.includes(correctId)||!textMatches||!numbers)throw Error('visible mapping '+q.id);
                        const pos=actual.indexOf(correctId);
                        const clicked=trial===1?actual.find(id=>id!==correctId):correctId;
                        const prev=answers.length;buttons[actual.indexOf(clicked)].click();
                        await new Promise(r=>setTimeout(r,20));
                        const d=answers[prev];
                        if(!d||d.questionId!==q.id||d.choiceId!==clicked||answers.length!==prev+1)throw Error('answer event '+q.id);
                        const mapped=label==='arcade'?arcadeMap.choiceIdToArcadeIndex[d.choiceId]:core.teamRendererAnswerIndex(b,d.choiceId);
                        if((mapped===hostAnswer)!==(clicked===correctId))throw Error('score mapping '+q.id);
                        // Duplicate answer blocked by real host.
                        buttons[actual.indexOf(clicked)].click();
                        await new Promise(r=>setTimeout(r,5));
                        if(answers.length!==prev+1)throw Error('duplicate answer');
                        return {pos,expected:trial%3,ids:actual};
                      }
                      b=core.bindTeamApprovedQuestion({type:'OX',choices:['O','X'],answer:q.answer.value?0:1,approvedSource:{row,bank,questionId:q.id}});
                      await host.show({questionId:q.id,mode,omitChoiceId:null});
                      const buttons=[...w.document.querySelectorAll('#hqChoices button.hqChoice')];
                      if(buttons.map(x=>x.dataset.choice).join(',')!=='true,false')throw Error('OX order');
                      const prev=answers.length;buttons[q.answer.value?0:1].click();await new Promise(r=>setTimeout(r,20));
                      if(answers[prev]?.choiceId!==String(q.answer.value))throw Error('OX grading');
                      return {ox:true};
                    }""", {'index':index,'mode':mode,'label':label,'trial':trial,'rounds':rounds})
                    if not result.get('ox'):
                        positions.add(result['pos'])
                        counts[str(result['pos']+1)]+=1
                        if not args.expect_bug:
                            assert result['pos']==result['expected'], (label, index, result)
                if not args.expect_bug and row['type']=='MULTIPLE':
                    assert positions=={0,1,2}, (label,index,positions)
            results[label]=dict(counts)
        # Source/host remains byte-for-byte intact after all the presentation activity.
        assert page.evaluate('bank') == bank
        # A standalone non-capture show keeps the original canonical visible ordering.
        standalone = page.evaluate("""async () => {
          const q=bank.questions[0].rendererQuestion;
          const w=document.getElementById('question').contentWindow;
          w.HOJA_APPROVED_RENDERER_CAPTURE=false;
          const omitted=q.choices.filter(c=>c.id!==q.answer.choiceId).at(-1).id;
          w.HOJA_APPROVED_RENDERER.show({questionId:q.id,mode:'solo',omitChoiceId:omitted});
          return [...w.document.querySelectorAll('#hqChoices button.hqChoice')].map(b=>b.dataset.choice).join(',')===q.choices.filter(c=>c.id!==omitted).map(c=>c.id).join(',');
        }""")
        assert standalone
        if args.expect_bug:
            assert all(v.get('1')==16 and v.get('2')==5 and v.get('3',0)==0 for v in results.values()), results
        print(json.dumps({'result':'BUG_REPRODUCED' if args.expect_bug else 'PASS','modes':results,
                          'sourceUnchanged':True,'standaloneOrder':True,'testScope':'actual renderer iframe + real host and arcade index mapping; no full game or GAS'}, ensure_ascii=False))
        browser.close()
