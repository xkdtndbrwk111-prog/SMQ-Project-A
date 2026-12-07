'use strict';
// Maker stage operations. Existing map/portal IDs are never changed in place.
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.HOJA_STAGE_MANAGEMENT=api})(typeof window!=='undefined'?window:globalThis,function(){
 const LIMIT=12,LOCAL_REFS=new Set(['eventId','triggerId','objectId']),PORTALS=new Set(['pipe','maker_start','maker_goal']);
 const clone=x=>JSON.parse(JSON.stringify(x));
 const fail=m=>{throw Error(m)};
 function maps(project){if(!project||!Array.isArray(project.maps)||!project.maps.length||project.maps.length>LIMIT)fail('프로젝트 맵 목록이 올바르지 않습니다.');return project.maps}
 function assertKnownReferences(value,path,recordRoot=false){
  if(!value||typeof value!=='object')return;
  if(Array.isArray(value)){value.forEach((v,i)=>assertKnownReferences(v,path+'['+i+']'));return}
  for(const [key,v] of Object.entries(value)){
   const isId=key==='id'||/(?:Id|Ids|Ref|Refs)$/.test(key)||/(?:_id|_ids|_ref|_refs)$/i.test(key);
   const known=recordRoot&&(key==='id'||LOCAL_REFS.has(key)||key==='targetMapId'||key==='targetPortalId');
   if(isId&&!known&&v!==null&&v!==undefined&&v!=='')fail(`${path}: ${key} 참조 규칙을 확인해야 복제할 수 있습니다.`);
   if(!known&&v&&typeof v==='object')assertKnownReferences(v,path+'.'+key);
  }
 }
 function duplicateMap(project,sourceId,makeId){
  const all=maps(project);if(all.length>=LIMIT)fail('맵은 최대 12개입니다.');
  if(typeof makeId!=='function')fail('새 ID 생성기가 필요합니다.');
  const matches=all.filter(m=>m?.id===sourceId);if(matches.length!==1)fail('복제할 맵 ID가 없거나 중복됩니다.');
  const source=matches[0];if(!Array.isArray(source.terrain)||!Array.isArray(source.objects)||!Array.isArray(source.events))fail('맵 구성 배열을 확인해야 복제할 수 있습니다.');
  const items=[...source.terrain,...source.objects,...source.events],ids=new Set();
  for(const o of items){if(!o||typeof o.id!=='string'||!o.id||ids.has(o.id))fail('요소 ID가 없거나 중복되어 안전하게 복제할 수 없습니다.');ids.add(o.id);assertKnownReferences(o,o.id,true)}
  // Any unknown nested references on the map itself may also encode local IDs.
  for(const [k,v] of Object.entries(source)){if(['id','terrain','objects','events'].includes(k))continue;if(/(?:Id|Ids|Ref|Refs)$/.test(k)||/(?:_id|_ids|_ref|_refs)$/i.test(k))fail(`맵의 ${k} 참조 규칙을 확인해야 복제할 수 있습니다.`);if(v&&typeof v==='object')assertKnownReferences(v,'맵.'+k)}
  const occupied=new Set([...all.map(m=>m.id),...all.flatMap(m=>[...(m.terrain||[]),...(m.objects||[]),...(m.events||[])].map(o=>o?.id).filter(Boolean))]);
  function fresh(kind){for(let i=0;i<100;i++){const id=makeId(kind);if(typeof id==='string'&&id&&id.length<=90&&!occupied.has(id)){occupied.add(id);return id}}fail('중복되지 않는 새 ID를 만들지 못했습니다.')}
  const newMapId=fresh('map'),mapping=new Map(items.map(o=>[o.id,fresh('object')]));
  for(const original of items){
   for(const k of LOCAL_REFS)if(original[k]&&!mapping.has(original[k]))fail(`${original.id}: ${k} 참조 대상을 찾을 수 없습니다.`);
   const dest=original.targetMapId,portal=original.targetPortalId;if(!dest&&!portal)continue;
   if(typeof dest!=='string'||!dest||typeof portal!=='string'||!portal||!PORTALS.has(original.type))fail(`${original.id}: 포털 연결을 확인해야 복제할 수 있습니다.`);
   const targets=all.filter(m=>m.id===dest);const target=targets.length===1?(targets[0].objects||[]).filter(o=>o.id===portal&&PORTALS.has(o.type)):[];
   if(target.length!==1)fail(`${original.id}: 포털 대상이 없거나 모호합니다.`);
  }
  const result=clone(source);result.id=newMapId;result.name=(source.name||source.id)+' 복사';
  for(const o of [...result.terrain,...result.objects,...result.events]){
   o.id=mapping.get(o.id);for(const k of LOCAL_REFS)if(o[k])o[k]=mapping.get(o[k]);
   if(o.targetMapId===sourceId){o.targetMapId=newMapId;o.targetPortalId=mapping.get(o.targetPortalId)}
  }
  return result;
 }
 function moveMap(project,id,delta){const all=maps(project);if(delta!==-1&&delta!==1)fail('순서 변경 방향이 올바르지 않습니다.');const index=all.findIndex(m=>m?.id===id);if(index<0||all.filter(m=>m?.id===id).length!==1)fail('맵 ID가 없거나 중복됩니다.');const next=index+delta;if(next<0||next>=all.length)return false;[all[index],all[next]]=[all[next],all[index]];return true}
 return Object.freeze({LIMIT,duplicateMap,moveMap});
});
