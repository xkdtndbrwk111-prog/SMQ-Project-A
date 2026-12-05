'use strict';
// Test-tool library: map payloads retain the existing V0.61 data contract.
(function(root){
 const FORMAT='HOJA_MAKER_FRAGMENT',VERSION=1,T=16;
 const clone=value=>JSON.parse(JSON.stringify(value));
 const fail=message=>{throw Error(message)};
 const idOk=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,48}$/.test(value);
 function validate(f){
  if(!f||f.format!==FORMAT||f.schemaVersion!==VERSION)fail('지원하지 않는 조각 형식 또는 버전');
  if(!idOk(f.id))fail('조각 ID는 영문·숫자·밑줄·하이픈 1~48자여야 합니다');
  if(typeof f.name!=='string'||!f.name.trim())fail(f.id+': 이름이 없습니다');
  if(f.description!==undefined&&typeof f.description!=='string')fail(f.id+': 설명 오류');if(f.difficulty!==undefined&&!['easy','medium','hard'].includes(f.difficulty))fail(f.id+': 난이도 오류');if(f.dependencies!==undefined&&(!Array.isArray(f.dependencies)||f.dependencies.some(v=>typeof v!=='string')||new Set(f.dependencies).size!==f.dependencies.length))fail(f.id+': 의존성 목록 오류');
  const m=f.map;if(!m||!idOk(m.id)||!Number.isInteger(m.width)||m.width<4||m.width>512||!Number.isInteger(m.height)||m.height<24||m.height>256)fail(f.id+': 맵 ID 또는 크기 오류');
  if(!['grassland','autumn','tropics','winter','cave'].includes(m.theme))fail(f.id+': 지원하지 않는 테마');
  if(!Array.isArray(m.terrain)||!Array.isArray(m.objects)||!Array.isArray(m.events))fail(f.id+': terrain, objects, events 배열이 필요합니다');
  const ids=new Set();for(const o of [...m.terrain,...m.objects]){
   if(!idOk(o.id)||ids.has(o.id))fail(f.id+': ID가 없거나 중복됩니다: '+o.id);ids.add(o.id);
   if(![o.x,o.y,o.w,o.h].every(Number.isInteger)||o.x<0||o.y<0||o.w<1||o.h<1||o.x+o.w>m.width||o.y+o.h>m.height)fail(f.id+': 범위 밖 요소 '+o.id);
   if(o.patrol?.waypoints){if(!Array.isArray(o.patrol.waypoints)||o.patrol.waypoints.length<2)fail(f.id+': 순찰 경로 오류 '+o.id);for(const p of o.patrol.waypoints)if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||p.x<0||p.y<0||p.x+o.w>m.width||p.y+o.h>m.height)fail(f.id+': 순찰 경로가 조각 밖입니다 '+o.id)}
   if(o.type==='gimmick'){if(!root.HOJA_GIMMICK_MODEL)fail('기믹 모델을 먼저 불러오세요');try{root.HOJA_GIMMICK_MODEL.normalize({...o.gimmick,x:o.x*T,y:o.y*T,w:o.w*T,h:o.h*T})}catch(e){fail(f.id+': '+o.id+' '+e.message)}}
   if(o.type==='pipe'){const n=(o.pipeLength??4)-4,d=o.orientation||'up';if(!Number.isInteger(n)||n<0||n>124||!['up','down','left','right'].includes(d)||(d==='up'&&o.y+o.h+n>m.height)||(d==='down'&&o.y-n<0)||(d==='left'&&o.x+o.w+n>m.width)||(d==='right'&&o.x-n<0))fail(f.id+': 토관 몸통 범위 오류 '+o.id)}
  }
  for(const e of m.events){if(!e||!idOk(e.id)||ids.has(e.id))fail(f.id+': 이벤트 ID 누락 또는 중복');ids.add(e.id);if(e.x!==undefined&&(!Number.isFinite(e.x)||e.x<0||e.x>=m.width))fail(f.id+': 이벤트 좌표 오류 '+e.id);if(e.y!==undefined&&(!Number.isFinite(e.y)||e.y<0||e.y>=m.height))fail(f.id+': 이벤트 높이 오류 '+e.id)}
  for(const o of [...m.terrain,...m.objects,...m.events])for(const key of ['eventId','triggerId','objectId'])if(o[key]&&!ids.has(o[key]))fail(f.id+': '+key+' 참조 누락 '+o[key]);
  const con=f.connectors;if(!con||!con.entry||!con.exit)fail(f.id+': 진입점과 출구가 필요합니다');
  for(const [side,c] of Object.entries({entry:con.entry,exit:con.exit})){if(c.kind!=='ground'||!Number.isInteger(c.y)||c.y<0||c.y>=m.height)fail(f.id+': '+side+' 연결점 오류');const edge=side==='entry'?0:m.width-1;if(!m.terrain.some(t=>t.kind==='ground'&&t.x<=edge&&t.x+t.w>edge&&t.y===c.y))fail(f.id+': '+side+'에 지정 높이의 지면이 없습니다')}
  return true;
 }
 function bounds(o){const n=o.type==='pipe'?Math.max(0,(o.pipeLength??4)-4):0,d=o.orientation||'up';return {left:o.x-(d==='right'?n:0),right:o.x+o.w+(d==='left'?n:0),top:o.y-(d==='down'?n:0),bottom:o.y+o.h+(d==='up'?n:0)}}
 // Transform only the reviewed subset. Unknown fields can encode coordinates or
 // directional behavior; refusing them is safer than silently changing meaning.
 const itemKeys=new Set(['id','type','kind','x','y','w','h','collision','opacity','secret','hojaGroundStyle','speed','patrol','orientation','targetMapId','targetPortalId','pipeMode','enemyType','aiMode','active','animationFps','dialogue','assetPath','standable','platformSkin','visualAnchor','springStrength']);
 const mapKeys=new Set(['id','name','theme','width','height','spawn','terrain','objects','events','hojaGroundStyle','timeOfDay','industrialTerrainSet','parallaxAnchorY']);
 const allowedTypes=new Set(['moving','sinking','rising','brick','crumble','spring','coin','fruit']);
 function exactKeys(value,allowed,where){for(const key of Object.keys(value))if(!allowed.has(key))fail(`${where}: 변환 규칙을 확인하지 못한 필드 ${key}`)}
 function assertTransformable(f){
  validate(f);const m=f.map;exactKeys(m,mapKeys,f.id+' 맵');
  exactKeys(f.connectors,new Set(['entry','exit']),f.id+' 연결점');for(const c of [f.connectors.entry,f.connectors.exit])exactKeys(c,new Set(['kind','y']),f.id+' 연결점');
  if(m.events.length)fail(f.id+': 이벤트 변환 규칙 확인 필요');
  if(m.spawn)exactKeys(m.spawn,new Set(['x','y']),f.id+' 시작점');
  for(const o of [...m.terrain,...m.objects]){
   exactKeys(o,itemKeys,o.id);if(m.terrain.includes(o)&&!['ground','platform'].includes(o.kind))fail(o.id+': 지형 변환 규칙 확인 필요');if(m.objects.includes(o)&&!allowedTypes.has(o.type))fail(o.id+': '+o.type+' 변환 규칙 확인 필요');
   if(o.targetMapId||o.targetPortalId)fail(o.id+': 포털 연결 변환 규칙 확인 필요');
   if(o.visualAnchor){exactKeys(o.visualAnchor,new Set(['x','y','w','h']),o.id+' 시각 기준점');if(![o.visualAnchor.x,o.visualAnchor.y,o.visualAnchor.w,o.visualAnchor.h].every(Number.isFinite)||o.visualAnchor.w<=0||o.visualAnchor.h<=0)fail(o.id+': 시각 기준점 오류')}
   if(o.patrol){exactKeys(o.patrol,new Set(['mode','waypoints','speed']),o.id+' 경로');if(!Array.isArray(o.patrol.waypoints))fail(o.id+': 경로 오류');for(const p of o.patrol.waypoints)exactKeys(p,new Set(['x','y']),o.id+' 경유점')}
  }
 }
 function mirror(fragment){
  assertTransformable(fragment);const f=clone(fragment),m=f.map,W=m.width;
  for(const o of [...m.terrain,...m.objects]){o.x=W-o.x-o.w;if(o.visualAnchor)o.visualAnchor.x=W-o.visualAnchor.x-o.visualAnchor.w;if(o.patrol?.waypoints)for(const p of o.patrol.waypoints)p.x=W-p.x-o.w}
  if(m.spawn)m.spawn.x=W-m.spawn.x;
  [f.connectors.entry,f.connectors.exit]=[f.connectors.exit,f.connectors.entry];
  if(m.spawn&&(!Number.isFinite(m.spawn.x)||m.spawn.x<0||m.spawn.x>=W))fail(f.id+': 반전된 시작점이 범위 밖입니다');validate(f);return f;
 }
 function alignFragments(fragments){
  if(!Array.isArray(fragments)||!fragments.length)fail('조각을 하나 이상 지정하세요');
  const out=fragments.map(clone),adjustments=[];
  for(let i=0;i<out.length;i++){
   const f=out[i];validate(f);const dy=i?out[i-1].connectors.exit.y-f.connectors.entry.y:0;adjustments.push(dy);if(!dy)continue;
   assertTransformable(f);const m=f.map;
   for(const o of [...m.terrain,...m.objects]){o.y+=dy;if(o.visualAnchor)o.visualAnchor.y+=dy;if(o.patrol?.waypoints)for(const p of o.patrol.waypoints)p.y+=dy}
   if(m.spawn)m.spawn.y+=dy;if(Number.isFinite(m.parallaxAnchorY))m.parallaxAnchorY+=dy;f.connectors.entry.y+=dy;f.connectors.exit.y+=dy;
   m.height=Math.max(24,m.height+dy);if(m.height>256)fail(f.id+': 보정 후 맵 높이가 256칸을 넘습니다');
   if(m.spawn&&(!Number.isFinite(m.spawn.y)||m.spawn.y<0||m.spawn.y>m.height))fail(f.id+': 보정된 시작점이 범위 밖입니다');validate(f);
  }
  return {fragments:out,adjustments};
 }
 function extractRegion(project,mapId,region,options={}){
  if(!project||project.format!=='HOJA_MAKER_PROJECT'||(!Number.isInteger(project.schemaVersion)||project.schemaVersion<6101||project.schemaVersion>(root.HOJA_COMPAT?.SCHEMA_MAX||6103))||!Array.isArray(project.maps))fail('V0.61 프로젝트가 필요합니다');
  const m=project.maps.find(x=>x.id===mapId);if(!m)fail('선택한 맵을 찾을 수 없습니다');
  const x=region?.x,w=region?.w;if(!Number.isInteger(x)||!Number.isInteger(w)||w<4||x<0||x+w>m.width)fail('선택 구간은 맵 안의 4칸 이상이어야 합니다');
  const id=options.id||'fragment_'+String(m.id).replace(/[^A-Za-z0-9_-]/g,'_').slice(0,28)+'_'+x+'_'+w;
  const name=options.name||region.name||m.name||id,localMapId=options.mapId||String(m.id).replace(/[^A-Za-z0-9_-]/g,'_').slice(0,28)+'_'+x+'_'+w;
  const terrain=[];for(const original of m.terrain){const a=Math.max(x,original.x),b=Math.min(x+w,original.x+original.w);if(a>=b)continue;const t=clone(original);t.x=a-x;t.w=b-a;if(t.visualAnchor&&Number.isFinite(t.visualAnchor.x))t.visualAnchor.x-=x;terrain.push(t)}
  const objects=[];for(const original of m.objects){const box=bounds(original);if(box.right<=x||box.left>=x+w)continue;if(box.left<x||box.right>x+w)fail('요소 '+original.id+'이 선택 구간 경계에 걸쳐 있습니다');const o=clone(original);o.x-=x;if(o.visualAnchor&&Number.isFinite(o.visualAnchor.x))o.visualAnchor.x-=x;if(o.patrol?.waypoints)for(const p of o.patrol.waypoints)p.x-=x;objects.push(o)}
  const events=[];for(const original of m.events||[]){if(!Number.isFinite(original.x)){if((m.events||[]).length&&w!==m.width)fail('좌표가 없는 이벤트 '+original.id+'은 부분 구간에 안전하게 배정할 수 없습니다');events.push(clone(original));continue}if(original.x<x||original.x>=x+w)continue;const e=clone(original);e.x-=x;events.push(e)}
  const ids=new Set([...terrain,...objects,...events].map(o=>o.id));for(const o of [...terrain,...objects,...events]){for(const key of ['eventId','triggerId','objectId'])if(o[key]&&!ids.has(o[key]))fail(o.id+': '+key+'가 선택 구간 밖을 참조합니다');if(o.targetMapId||o.targetPortalId){if(o.targetMapId!==m.id||!objects.some(target=>target.id===o.targetPortalId))fail('연결 지점 '+o.id+'이 다른 조각에 있습니다');o.targetMapId=localMapId}}
  const ground=edge=>terrain.filter(t=>t.kind==='ground'&&t.x<=edge&&t.x+t.w>edge).sort((a,b)=>Math.abs(a.y-m.spawn.y)-Math.abs(b.y-m.spawn.y))[0],left=ground(0),right=ground(w-1);if(!left||!right)fail('선택 구간 양쪽 끝에 연결할 지면이 필요합니다');
  const spawn=m.spawn.x>=x&&m.spawn.x<x+w?{...clone(m.spawn),x:m.spawn.x-x}:{x:Math.max(1,Math.min(w-2,2)),y:left.y};
  const visual=Object.fromEntries(['hojaGroundStyle','timeOfDay','industrialTerrainSet','parallaxAnchorY'].filter(key=>m[key]!==undefined).map(key=>[key,clone(m[key])]));
  const f={format:FORMAT,schemaVersion:VERSION,id,name,description:options.description||'Maker에서 선택 구간 저장',source:{mapId:m.id,x,width:w},connectors:{entry:{kind:'ground',y:left.y},exit:{kind:'ground',y:right.y}},map:{id:localMapId,name,theme:m.theme,...visual,width:w,height:m.height,spawn,terrain,objects,events}};
  validate(f);return f;
 }
 function compile(fragments,options={}){
  if(!Array.isArray(fragments)||!fragments.length)fail('조각을 하나 이상 지정하세요');for(const f of fragments)validate(f);
  const theme=fragments[0].map.theme;if(fragments.some(f=>f.map.theme!==theme))fail('서로 다른 테마의 조각은 한 맵에 연결할 수 없습니다');
  for(let i=1;i<fragments.length;i++)if(fragments[i-1].connectors.exit.y!==fragments[i].connectors.entry.y)fail(`${i}→${i+1} 연결 불가: 지면 높이가 다릅니다`);
  const usedWidth=fragments.reduce((n,f)=>n+f.map.width,0),width=Math.max(32,usedWidth),height=Math.max(24,...fragments.map(f=>f.map.height));if(width>512||height>256)fail('조합된 맵 크기는 32~512 × 24~256이어야 합니다');
  const id='fragment-stage',entries=[],byMap=new Map();let offset=0;for(let i=0;i<fragments.length;i++){const f=fragments[i],ids=new Map([...f.map.terrain,...f.map.objects,...f.map.events].map(o=>[o.id,`f${i+1}_${o.id}`]));const e={f,offset,ids};entries.push(e);if(!byMap.has(f.map.id))byMap.set(f.map.id,[]);byMap.get(f.map.id).push(e);offset+=f.map.width}
  const terrain=[],objects=[],events=[],warnings=[],baseGroundStyle=fragments[0].map.hojaGroundStyle||'legacy';for(const e of entries){for(const original of [...e.f.map.terrain,...e.f.map.objects]){
   const o=clone(original);o.id=e.ids.get(o.id);if(e.f.map.terrain.includes(original)&&o.kind==='ground'&&!o.hojaGroundStyle&&(e.f.map.hojaGroundStyle||'legacy')!==baseGroundStyle)o.hojaGroundStyle=e.f.map.hojaGroundStyle||'legacy';if(o.type==='gimmick'){const c=root.HOJA_GIMMICK_MODEL.normalize({...o.gimmick,x:o.x*T,y:o.y*T,w:o.w*T,h:o.h*T}),W=e.f.map.width*T,H=e.f.map.height*T;let outside=false;if(c.kind==='saw'){const start=(c.axis==='x'?c.x+c.w/2:c.y+c.h/2)-c.radius,end=(c.axis==='x'?c.x+c.w/2:c.y+c.h/2)+c.distance+c.radius;outside=start<0||end>(c.axis==='x'?W:H)}else if(c.kind==='pendulum'){const reach=Math.sin(c.amplitude*Math.PI/180)*c.length+c.radius;outside=c.x+c.w/2-reach<0||c.x+c.w/2+reach>W||c.y+c.length+c.radius>H}else if(c.kind==='flame'){outside=c.y-(c.length-1)*c.h*6/32<0}else if(c.kind==='stepping_blocks'){const points=c.path||Array.from({length:c.count+c.steps},(_,i)=>[(c.direction==='left'?-1:1)*i,0]);outside=points.some(p=>c.x+p[0]*32<0||c.x+p[0]*32+32>W||c.y+p[1]*32<0||c.y+p[1]*32+32>H)}if(outside)warnings.push(`${e.f.id}: ${o.id} 기믹 이동·효과 범위가 조각 경계를 넘습니다`)}o.x+=e.offset;if(o.visualAnchor&&Number.isFinite(o.visualAnchor.x))o.visualAnchor.x+=e.offset;for(const key of ['eventId','triggerId','objectId'])if(o[key])o[key]=e.ids.get(o[key]);if(o.patrol?.waypoints)for(const p of o.patrol.waypoints)p.x+=e.offset;
   if(o.targetMapId||o.targetPortalId){if(o.type==='pipe'&&o.pipeMode==='solid')fail(e.f.id+': solid 토관에 링크가 있습니다. 원본을 명시적으로 수정하세요');const candidates=byMap.get(o.targetMapId)||[],target=o.targetMapId===e.f.map.id?e:candidates.length===1?candidates[0]:null;if(!target||!target.ids.has(o.targetPortalId))fail(e.f.id+': 대상 참조를 찾을 수 없습니다: '+o.id);const targetObj=target.f.map.objects.find(x=>x.id===o.targetPortalId);if(!targetObj||!['pipe','maker_start','maker_goal'].includes(targetObj.type))fail(e.f.id+': 연결 대상은 문·토관·집이어야 합니다');o.targetMapId=id;o.targetPortalId=target.ids.get(o.targetPortalId)}
   (e.f.map.terrain.includes(original)?terrain:objects).push(o);
  }for(const event of e.f.map.events){const copy=clone(event);copy.id=e.ids.get(event.id);for(const key of ['eventId','triggerId','objectId'])if(copy[key])copy[key]=e.ids.get(copy[key]);if(Number.isFinite(copy.x))copy.x+=e.offset;events.push(copy)}}
  if(terrain.length>4000||objects.length>1200)fail('조합된 요소 수가 게임의 허용 한도를 초과합니다');
  const first=fragments[0].map,spawn=clone(first.spawn||{x:2,y:fragments[0].connectors.entry.y});if(!Number.isFinite(spawn.x)||!Number.isFinite(spawn.y)||spawn.x<0||spawn.x>=first.width||spawn.y<0||spawn.y>height)fail('시작 위치 오류');
  const visual=Object.fromEntries(['hojaGroundStyle','timeOfDay','industrialTerrainSet','parallaxAnchorY'].filter(key=>first[key]!==undefined).map(key=>[key,clone(first[key])]));
  const result={format:'HOJA_MAKER_PROJECT',schemaVersion:6101,title:options.title||'조각 연결 시험',maps:[{id,name:options.name||'조각 연결 맵',theme,...visual,width,height,spawn,terrain,objects,events,hojaFragmentRegions:entries.map((e,index)=>({index,fragmentId:e.f.id,name:e.f.name,x:e.offset,w:e.f.map.width}))}],fragmentSources:{schemaVersion:1,seed:options.seed??0,warnings,fragments:clone(fragments)}};
  if(root.HOJA_COMPAT)root.HOJA_COMPAT.stamp(result);else{const req=[];for(const o of objects){if(o.type==='coin')req.push('pickup:coin');if(o.type==='fruit')req.push('pickup:fruit');if(o.type==='spring'&&o.springStrength&&o.springStrength!=='normal')req.push('spring:strength');if(o.type==='asset'&&o.assetPath==='Free/Traps/Spikes/Idle.png'&&o.spikeDirection&&o.spikeDirection!=='up')req.push('prop:spike_direction')}if(req.length){result.schemaVersion=req.some(x=>x!=='prop:spike_direction')?6103:6102;result.requiredFeatures=[...new Set(req)].sort()}}return result;
 }
 root.HOJA_FRAGMENT_SYSTEM=Object.freeze({FORMAT,VERSION,validate,compile,extractRegion,mirror,alignFragments});
})(globalThis);
