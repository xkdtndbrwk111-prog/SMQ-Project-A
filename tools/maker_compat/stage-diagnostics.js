/* Read-only stage authoring guidance. Existing floor and portal validators remain authoritative. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.HOJA_STAGE_DIAGNOSTICS=api;
})(typeof window!=='undefined'?window:globalThis,function(){
 'use strict';
 function inspect(project,mapId,options={}){
  const warnings=[],info=[];
  const add=(list,code,message)=>list.push({code,message});
  const m=Array.isArray(project?.maps)?project.maps.find(x=>x?.id===mapId):null;
  if(!m){add(warnings,'missing-map','현재 맵을 찾을 수 없습니다.');return {warnings,info};}
  const objects=Array.isArray(m.objects)?m.objects:[],terrain=Array.isArray(m.terrain)?m.terrain:[];
  const validSize=Number.isFinite(m.width)&&Number.isFinite(m.height)&&m.width>0&&m.height>0;
  if(!m.spawn||!Number.isFinite(m.spawn.x)||!Number.isFinite(m.spawn.y))add(warnings,'missing-spawn','시작 위치를 확인할 수 없습니다.');
  else if(validSize&&(m.spawn.x<0||m.spawn.y<0||m.spawn.x>=m.width||m.spawn.y>=m.height))add(warnings,'spawn-outside',`시작 위치 (${m.spawn.x}, ${m.spawn.y})가 맵 밖입니다.`);
  if(!objects.some(o=>o?.type==='maker_goal'))add(info,'no-goal','골인 지점이 없습니다. 일반 스테이지라면 배치를 확인하세요.');
  if(!objects.some(o=>o?.type==='maker_checkpoint'))add(info,'no-checkpoint','체크포인트가 없습니다. 필요한 스테이지인지 확인하세요.');
  const balloonCount=objects.filter(o=>o?.type==='enemy'&&o.enemyType==='BALLOONEY').length;
  add(info,'balloon-count',`배치된 문제 풍선 ${balloonCount}개 · 일반 스테이지 초기 기준 3개는 참고용입니다. 숨은 문제는 포함하지 않습니다.`);
  const seen=new Set(),dupes=new Set();
  for(const o of [...terrain,...objects]){
   if(!o||typeof o!=='object')continue;
   if(typeof o.id!=='string'||!o.id.trim())add(warnings,'missing-object-id','ID가 없는 지형 또는 객체가 있습니다.');
   else if(seen.has(o.id))dupes.add(o.id);else seen.add(o.id);
  }
  for(const id of dupes)add(warnings,'duplicate-object-id',`중복 객체 ID: ${id}`);
  for(const o of objects){
   if(!o||typeof o!=='object')continue;
   if(typeof options.isSupportedObject==='function'&&options.isSupportedObject(o)===false)add(warnings,'unsupported-object',`${o.id||'(ID 없음)'}: 이 버전에서 지원하지 않는 객체 또는 기믹입니다.`);
   if(o.type==='asset'&&typeof o.assetPath==='string'&&typeof options.assetAvailable==='function'&&options.assetAvailable(o.assetPath,o)===false)add(warnings,'unavailable-asset',`${o.id||'(ID 없음)'}: 에셋을 사용할 수 없습니다 (${o.assetPath}).`);
   if(!o.patrol||!Array.isArray(o.patrol.waypoints)||!validSize||o.type==='enemy')continue;
   const w=Number.isFinite(o.w)?o.w:0,h=Number.isFinite(o.h)?o.h:0;
   o.patrol.waypoints.forEach((p,i)=>{
    if(!p||!Number.isFinite(p.x)||!Number.isFinite(p.y))add(warnings,'invalid-waypoint',`${o.id||'(ID 없음)'} 경로 ${i+1}번째 점의 좌표가 잘못되었습니다.`);
    else if(p.x<0||p.y<0||p.x+w>m.width||p.y+h>m.height)add(warnings,'waypoint-outside',`${o.id||'(ID 없음)'} 경로 ${i+1}번째 점 (${p.x}, ${p.y})이 맵 밖입니다.`);
   });
  }
  return {warnings,info};
 }
 return Object.freeze({inspect});
});
