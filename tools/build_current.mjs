#!/usr/bin/env node
// Phase 2B: build from the materialized web/current source. The legacy builder remains available.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { instrumentArcade } from './current-test-probe.mjs';
import { checkModuleOrder } from './check_module_order.mjs';
import { execFileSync } from 'node:child_process';
import { buildHojaAtlas } from './assets/hoja_atlas.mjs';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const source=path.join(root,'web/current');
const test=process.env.HOJA_TEST_PROBE==='1';
// Phase A: restricted third-party packs (industrial) exist only in a separate
// local development output. Never combined with a release build.
const restricted=process.env.HOJA_RESTRICTED_LOCAL==='1';
if(restricted&&!test)throw Error('제한 에셋 로컬 빌드는 시험 빌드(HOJA_TEST_PROBE=1)에서만 만들 수 있습니다.');
const output=path.join(root,restricted?'dist-current-restricted':test?'dist-current-test':'dist-current');
if(process.argv.length!==2)throw Error('출력 경로를 지정할 수 없습니다.');
if(fs.existsSync(output)&&fs.lstatSync(output).isSymbolicLink())throw Error('출력 경로에 심볼릭 링크를 사용할 수 없습니다.');
const hash=v=>crypto.createHash('sha256').update(v).digest('hex');
function paths(dir,prefix=''){
 return fs.readdirSync(dir,{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e=>{
  const rel=path.posix.join(prefix,e.name),p=path.join(dir,e.name);
  if(e.isSymbolicLink())throw Error(`소스에 심볼릭 링크 사용 불가: ${rel}`);
  if(e.isDirectory())return paths(p,rel);
  if(!e.isFile())throw Error(`지원하지 않는 소스: ${rel}`);
  return [rel];
 });
}
const all=paths(source);
// B-9: the 21 hash-locked Hoja layer PNGs are shipped as ONE lossless atlas
// (verified region by region); the individual source files stay in web/current.
const hojaAtlas=buildHojaAtlas(source);
const generatedAssets={'assets/hoja/hoja-layers.png':hojaAtlas.png,'assets/hoja/hoja-layers.json':hojaAtlas.json};
for(const f of hojaAtlas.sources)if(!all.includes(f))throw Error('Hoja atlas source missing: '+f);
const production=all.filter(x=>x!=='BUILD.json'&&!hojaAtlas.sources.includes(x));
const files=Object.fromEntries(production.map(p=>[p,hash(fs.readFileSync(path.join(source,p)))]));
for(const [n,b] of Object.entries(generatedAssets))files[n]=hash(b);
const baseline=JSON.parse(fs.readFileSync(path.join(root,'tools/current-baseline-hashes.json'),'utf8'));
const unchanged=JSON.stringify(Object.entries(files).sort())===JSON.stringify(Object.entries(baseline.files).sort());
let arcade=fs.readFileSync(path.join(source,'arcade.html'),'utf8');
{
 const sourcePages={'arcade.html':arcade};
 for(const page of ['index.html','play.html'])sourcePages[page]=fs.readFileSync(path.join(source,page),'utf8');
 const errors=checkModuleOrder(sourcePages);
 for(const [name,html] of Object.entries(sourcePages)){
  for(const match of html.matchAll(/<script\b[^>]*\bsrc=["'](js\/[^"']+)["']/g)){
   if(!production.includes(match[1]))errors.push(name+': 스크립트 파일이 없습니다: '+match[1]);
  }
 }
 if(errors.length)throw Error('모듈 검사 실패: '+errors.join(' | '));
}

// Phase D-1B: the sound registry must validate; temporary test sounds never
// ship in a release build; canon audio paths must exist in the source.
{
 const vm=await import('node:vm');
 const ctx={window:{}};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(source,'js/audio/sound-registry.js'),'utf8'),ctx);
 const SR=ctx.window.HOJA_SOUND_REGISTRY,problems=[...SR.validate()];
 for(const s of Object.values(SR.sounds)){
  if(s.status==='temp'&&!test)problems.push('임시 시험 사운드는 정식 빌드에 포함할 수 없습니다: '+s.id);
  if(typeof s.src==='string'&&s.src.startsWith('assets/')&&!production.includes(s.src))problems.push('사운드 파일 없음: '+s.id+' -> '+s.src);
 }
 if(problems.length)throw Error('사운드 레지스트리 검사 실패: '+problems.join(' | '));
}
let reviewFiles={};
if(test){
 const {reviewArcade}=await import('./teacher_review/arcade.mjs');
 const reviewPath=path.join(root,'tools/teacher_review');
 reviewFiles['teacher-review.html']=fs.readFileSync(path.join(reviewPath,'index.html'),'utf8');
 reviewFiles['teacher-review.js']=fs.readFileSync(path.join(reviewPath,'client.js'),'utf8');
 reviewFiles['maker-compat.html']=fs.readFileSync(path.join(root,'tools/maker_compat/maker.html'),'utf8');
 reviewFiles['maker-fragment-system.js']=fs.readFileSync(path.join(root,'tools/maker_fragments/fragment-system.js'),'utf8');
 for(const file of ['stage-management.js','stage-diagnostics.js'])reviewFiles[file]=fs.readFileSync(path.join(root,'tools/maker_compat',file),'utf8');
 reviewFiles['maker-measured-jumps.json']=fs.readFileSync(path.join(root,'tools/maker_fragments/measured-jumps.json'),'utf8');
 reviewFiles['fragment-practice.json']=JSON.stringify([0,4,3].map(n=>JSON.parse(fs.readFileSync(path.join(root,`verification/phase4e/fragments/practice-${n}.json`),'utf8'))));
 reviewFiles['maker-compat-boot.js']=fs.readFileSync(path.join(root,'tools/maker_compat/boot.js'),'utf8');
 reviewFiles['hoja-lab.html']=fs.readFileSync(path.join(root,'tools/hoja_lab/index.html'),'utf8');
 // Phase C: monster lab + representative preview monsters (test build only).
 reviewFiles['monster-lab.html']=fs.readFileSync(path.join(root,'tools/monster_lab/index.html'),'utf8');
 reviewFiles['monster-lab/preview-monsters.js']=fs.readFileSync(path.join(root,'tools/monster_lab/preview-monsters.js'),'utf8');
 for(const f of paths(path.join(root,'tools/monster_lab/assets')))reviewFiles['monster-lab/assets/'+f]=fs.readFileSync(path.join(root,'tools/monster_lab/assets',f));
 // Phase D-1B: Sound Lab — plays the real game's embedded samples (test build only).
 reviewFiles['sound-lab.html']=fs.readFileSync(path.join(root,'tools/sound_lab/index.html'),'utf8');
 const gp=fs.readFileSync(path.join(source,'js/parent-gameplay.js'),'utf8');
 const needle="f.src='arcade.html?season='";
 if(gp.split(needle).length!==2)throw Error('review host anchor missing');
 reviewFiles['js/teacher-review-gameplay.js']=gp.replace(needle,"f.src='teacher-review-arcade.html?season='");
 const course=JSON.parse(fs.readFileSync(path.join(root,'verification/phase4d/gimmick-course.json'),'utf8'));
 const windCourse=JSON.parse(fs.readFileSync(path.join(root,'verification/phase4d/wind-course.json'),'utf8'));
 const steppingCourse=JSON.parse(fs.readFileSync(path.join(root,'verification/phase4d/stepping-course.json'),'utf8'));
 const modesCourse=JSON.parse(fs.readFileSync(path.join(root,'verification/phase4d/stepping-modes-course.json'),'utf8'));
 reviewFiles['teacher-review-arcade.html']=reviewArcade(arcade,course,windCourse,steppingCourse,modesCourse);
 arcade=instrumentArcade(arcade);
 if(arcade.split('</body>').length!==2)throw Error('Maker 시험판 삽입 위치 오류');
 const makerReadyAnchor='    this.createInput();';
 if(arcade.split(makerReadyAnchor).length!==2)throw Error('Maker 시험 장면 준비 위치 오류');
 const makerArcade=arcade.replace(makerReadyAnchor,makerReadyAnchor+"\n    if(HOJA_MAKER_MODE)this.events.once('postupdate',()=>requestAnimationFrame(()=>document.getElementById('hojaMakerLoading')?.setAttribute('hidden','')));");
 reviewFiles['maker-compat-arcade.html']=makerArcade.replace('</body>','<style>#hojaTestControls,#hojaTestDialogueControls{display:none!important}#hojaMakerLoading:not([hidden]){position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#132c3d;color:#fff1c9;font:bold 24px sans-serif}</style><div id="hojaMakerLoading" role="status">선택한 맵을 준비하고 있습니다…</div><script src="maker-compat-boot.js"></script></body>');
 for(const [name,data] of Object.entries(reviewFiles))files[name]=hash(data);
}
const restrictedFiles={},restrictedPacks={};
if(restricted){
 const {status,LOCAL_DIR}=await import('./restricted/industrial.mjs');
 const st=status();
 if(!st.installed)throw Error('산업 테마 제한 에셋이 설치되지 않았거나 변경되었습니다: '+st.reason+' (node tools/restricted/industrial.mjs install <HOJA-GAME-ASSETS>)');
 const vm=await import('node:vm');
 const ctx={window:{}};vm.createContext(ctx);
 vm.runInContext(fs.readFileSync(path.join(source,'js/registry/hoja-registry.js'),'utf8'),ctx);
 const REG=ctx.window.HOJA_REGISTRY,sk=REG.themes.industrial.skin,ids=new Set(REG.industrialDecor.map(d=>d.id));
 // E-1: the factory skin now uses asset-registry ids ('factory:*', copied with that pack below);
 // only skins still backed by the third-party pack add files here.
 if(sk.pack==='industrial')for(const set of sk.terrainSets)REG.skinIds(REG.skinFiles(sk,set)).forEach(x=>ids.add(x));
 for(const id of [...ids].sort()){
  const t=REG.textureFor(id),src=path.join(LOCAL_DIR,t.path);
  if(!fs.existsSync(src))throw Error('제한 에셋 파일 없음: '+id+' -> '+t.path);
  restrictedFiles['restricted/industrial/'+t.path]=fs.readFileSync(src);
 }
 // Phase D-1A: HOJA packs described by the asset registry (VFX, C01-C07, factory v0.39).
 // Each is optional here: a missing pack is reported, the build still succeeds.
 const {packStatus,PACK_IDS,LOCAL_ROOT}=await import('./restricted/assets-local.mjs');
 const {loadAssetRegistry}=await import('./registry/asset-packs.mjs');
 // R4: hashes live in the FULL registry (tools only); the shipped runtime registry must list the same ids.
 const assetReg=loadAssetRegistry(fs.readFileSync(path.resolve(source,'../../tools/registry/hoja-assets-full.js'),'utf8'));
 {const rt=loadAssetRegistry(fs.readFileSync(path.join(source,'js/registry/hoja-assets.js'),'utf8'));if(rt.profile!=='runtime'||assetReg.profile!=='full'||rt.ids().join()!==assetReg.ids().join())throw Error('런타임/전체 에셋 레지스트리 불일치: node tools/registry/build_asset_meta.mjs <HOJA-GAME-ASSETS>');}
 for(const pack of PACK_IDS){
  const st=packStatus(pack,assetReg);
  restrictedPacks[pack]=st.installed?{installed:true,files:Object.keys(st.files).length}:{installed:false,reason:st.reason};
  if(!st.installed)continue;
  for(const [rel,h] of Object.entries(st.files)){
   const bytes=fs.readFileSync(path.join(LOCAL_ROOT,pack,rel));
   if(hash(bytes)!==h)throw Error('제한 에셋 파일 해시 불일치: '+pack+'/'+rel);
   restrictedFiles['restricted/'+pack+'/'+rel]=bytes;
  }
 }
 // Phase D-2 (D-2A-2): canonical audio (private registration) as pack 'audio'; optional like the others.
 {const {status:audioStatus,AUDIO_DIR}=await import('./restricted/audio-local.mjs');const st=audioStatus();
  restrictedPacks.audio=st.installed?{installed:true,files:Object.keys(st.files).length}:{installed:false,reason:st.reason};
  if(st.installed)for(const [name,h] of Object.entries(st.files)){const bytes=fs.readFileSync(path.join(AUDIO_DIR,name));if(hash(bytes)!==h)throw Error('제한 오디오 해시 불일치: '+name);restrictedFiles['restricted/audio/'+name]=bytes;}}
 const ALL_PACKS=[...PACK_IDS,'audio'];
 const installedPacks=ALL_PACKS.filter(p=>restrictedPacks[p].installed),missingPacks=ALL_PACKS.filter(p=>!restrictedPacks[p].installed);
 if(missingPacks.length)console.warn('제한 에셋 팩 미설치(해당 요소는 이 빌드에서 사용할 수 없음): '+missingPacks.map(p=>p+' ('+restrictedPacks[p].reason+')').join(', ')+' — node tools/restricted/assets-local.mjs install <HOJA-GAME-ASSETS>');
 const packsJs=installedPacks.map(p=>p+":Object.freeze({installed:true,base:'restricted/"+p+"/'})").join(',');
 const hook='restricted/industrial-local.js';
 reviewFiles[hook]="'use strict';\n// LOCAL DEVELOPMENT ONLY — restricted third-party assets. Never publish.\nwindow.HOJA_RESTRICTED_LOCAL=Object.freeze({industrial:Object.freeze({installed:true,base:'restricted/industrial/'}),packs:Object.freeze({"+packsJs+"}),missingPacks:Object.freeze("+JSON.stringify(missingPacks)+")});\n";
 for(const page of ['maker-compat.html','maker-compat-arcade.html']){
  const tag='<script src="js/registry/hoja-registry.js"></script>';
  if(reviewFiles[page].split(tag).length!==2)throw Error(page+': 레지스트리 태그 위치 오류');
  reviewFiles[page]=reviewFiles[page].replace(tag,'<script src="'+hook+'"></script>'+tag);
 }
 for(const [name,data] of Object.entries(reviewFiles))files[name]=hash(data);
 for(const [name,data] of Object.entries(restrictedFiles))files[name]=hash(data);
}
// Preserve Phase 1 QR compatibility at the frozen baseline. Any source asset change
// produces a new version, including copied scripts and cartridge files.
const version=unchanged&&!test?baseline.gameVersion:hash(JSON.stringify(Object.entries(files).sort())+'\0'+hash(arcade)+'\0'+(test?'test':'production')+(restricted?'\0restricted-student-hook':'')).slice(0,10);
const pages={};
for(const name of ['index.html','play.html']){
 const input=fs.readFileSync(path.join(source,name),'utf8');
 const re=/(<script id="hojaBuildInfo">window\.HOJA_BUILD=Object\.freeze\(\{gameVersion:')[0-9a-f]{10}(',page:'(?:index|play)'\}\);<\/script>)/g;
 const matches=[...input.matchAll(re)];
 if(matches.length!==1)throw Error(`${name}: 빌드 버전 표지가 정확히 하나여야 합니다`);
 pages[name]=input.replace(re,`$1${version}$2`);
}
if((arcade.match(/__HOJA_ARCADE_BUILD_VERSION__/g)||[]).length!==1)throw Error('아케이드 버전 표지가 정확히 하나여야 합니다');
pages['arcade.html']=arcade.replace('__HOJA_ARCADE_BUILD_VERSION__',version);
// 2026-12-09 supervisor decision: the LOCAL restricted build also gives the student pages (play.html and its
// arcade.html frame) the canonical-graphics hook, so a Maker map loaded on the student screen plays with canon.
// Restricted build only: release and test builds never get the hook (leak guard below, registry-guards).
if(restricted){
 const tag='<script src="js/registry/hoja-registry.js"></script>';
 if(pages['arcade.html'].split(tag).length!==2)throw Error('arcade.html: 레지스트리 태그 위치 오류');
 pages['arcade.html']=pages['arcade.html'].replace(tag,'<script src="restricted/industrial-local.js"></script>'+tag);
 const info='<script id="hojaBuildInfo">';
 if(pages['play.html'].split(info).length!==2)throw Error('play.html: 빌드 정보 태그 위치 오류');
 pages['play.html']=pages['play.html'].replace(info,'<script src="restricted/industrial-local.js"></script>'+info);
}
if(test){
 pages['teacher-review-arcade.html']=reviewFiles['teacher-review-arcade.html'].replace('__HOJA_ARCADE_BUILD_VERSION__',version);
 pages['maker-compat-arcade.html']=reviewFiles['maker-compat-arcade.html'].replace('__HOJA_ARCADE_BUILD_VERSION__',version);
 const host='js/parent-gameplay.js';
 if(pages['play.html'].split(host).length!==2)throw Error('review page anchor missing');
 pages['teacher-review-play.html']=pages['play.html'].replace(host,'js/teacher-review-gameplay.js');
 pages['teacher-review.html']=reviewFiles['teacher-review.html'].replace('teacher-review.js',`teacher-review.js?v=${hash(reviewFiles['teacher-review.js']).slice(0,16)}`);
}
// Content-address local scripts so an old HTTP cache cannot supply a different build.
for(const name of Object.keys(pages)){
 pages[name]=pages[name].replace(/(<script\b[^>]*\bsrc=["'])(?:(js|vendor)\/)([^"'?]+)(["'])/g,(tag,start,folder,tail,end)=>{
  const file=folder+'/'+tail;
  if(!files[file])throw Error(name+': 스크립트 파일이 없습니다: '+file);
  return start+file+'?v='+files[file].slice(0,16)+end;
 });
}
const template=JSON.parse(fs.readFileSync(path.join(source,'BUILD.json'),'utf8'));
// Hash the exact bytes served, including every external module and cartridge.
const generated=test?['teacher-review.html','teacher-review.js','teacher-review-arcade.html','teacher-review-play.html','js/teacher-review-gameplay.js','maker-compat.html','maker-compat-arcade.html','maker-compat-boot.js','maker-fragment-system.js','stage-management.js','stage-diagnostics.js','maker-measured-jumps.json','fragment-practice.json','hoja-lab.html','sound-lab.html',...Object.keys(reviewFiles).filter(n=>n.startsWith('monster-lab'))]:[];
if(restricted)generated.push('restricted/industrial-local.js',...Object.keys(restrictedFiles));
const outputFiles=[...production,...Object.keys(generatedAssets),...generated];
const outputBytes=name=>Object.hasOwn(generatedAssets,name)?generatedAssets[name]:Object.hasOwn(pages,name) ? Buffer.from(pages[name]) : Object.hasOwn(restrictedFiles,name)?restrictedFiles[name]:Object.hasOwn(reviewFiles,name)?Buffer.from(reviewFiles[name]):fs.readFileSync(path.join(source,name));
const artifacts = outputFiles.map(name => {
 const bytes = outputBytes(name);
 return [name, {bytes:bytes.length, sha256:hash(bytes)}];
});
// Leak guard: outside the restricted local build, no output may contain a
// restricted pack file (by SHA-256: the 471 industrial files or the ZIPs, and
// since D-1A every vfx/common/factory file that is not public_approved) or the
// local-install hook; no build may reference a retired asset path. The source
// tree is checked the same way.
{
 const {checkNoRestricted}=await import('./restricted/guard.mjs');
 const problems=checkNoRestricted(outputFiles.map(n=>[n,outputBytes(n)]),{allowRestricted:restricted});
 for(const p of production)if(!outputFiles.includes(p))problems.push('source missing from output: '+p);
 if(problems.length)throw Error('제한 에셋 혼입 차단: '+problems.join(' | '));
}
let revision=null,dirty=null;
if(test){try{revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();dirty=!!execFileSync('git',['status','--porcelain','--untracked-files=normal'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{}}
const info = {...template, gameVersion:version, testProbe:test, restrictedLocal:restricted, ...(restricted?{distribution:'LOCAL DEVELOPMENT ONLY - contains restricted third-party assets; do not publish',restrictedPacks}:{}), ...(test?{reviewSourceCommit:revision,reviewSourceDirty:dirty}:{}), builtAt:new Date().toISOString(),
 files:Object.fromEntries(artifacts)};
if(fs.existsSync(output)){
 const existing = paths(output);
 if(!existing.includes('BUILD.json'))throw Error('빌드 정보가 없는 폴더를 보존합니다.');
 const previous = JSON.parse(fs.readFileSync(path.join(output,'BUILD.json'),'utf8'));
 if(previous.testProbe!==test||(previous.restrictedLocal===true)!==restricted)throw Error('다른 종류의 빌드 출력이므로 삭제를 중단합니다.');
 const expected = new Set([...outputFiles,'BUILD.json']);
 for(const name of existing){
  if(expected.has(name))continue;
  const recorded = previous.files?.[name];
  const bytes = fs.readFileSync(path.join(output,name));
  if(!recorded || recorded.bytes!==bytes.length || recorded.sha256!==hash(bytes))
   throw Error('출력 폴더의 예기치 않거나 수정된 파일을 보존합니다: '+name);
 }
}
fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output,{recursive:true});
for(const f of outputFiles){const target=path.join(output,f);fs.mkdirSync(path.dirname(target),{recursive:true});
 if(Object.hasOwn(generatedAssets,f))fs.writeFileSync(target,generatedAssets[f]);else if(Object.hasOwn(pages,f))fs.writeFileSync(target,pages[f]);else if(Object.hasOwn(restrictedFiles,f))fs.writeFileSync(target,restrictedFiles[f]);else if(Object.hasOwn(reviewFiles,f))fs.writeFileSync(target,reviewFiles[f]);else fs.copyFileSync(path.join(source,f),target);
}
fs.writeFileSync(path.join(output,'BUILD.json'),JSON.stringify(info,null,1)+'\n');
console.log(`빌드 완료 → ${path.basename(output)}, 게임 버전 ${version}, 시험 훅 ${test?'포함':'없음'}${restricted?`, 제한 에셋 ${Object.keys(restrictedFiles).length}개 포함 (로컬 개발 전용 · 배포 금지; 팩 ${Object.entries(restrictedPacks).map(([p,s])=>p+(s.installed?' '+s.files:' 미설치')).join(', ')})`:''}`);
