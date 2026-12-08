'use strict';
// Phase D-1 (supervisor K3): Maker project compatibility contract, shared by
// the game and the Maker so both judge a project the same way.
//
// Rules
//  - New gimmicks are NEW object types (or new gimmick kinds); existing types,
//    fields and defaults never change meaning.
//  - A project that uses no new essential feature stays schemaVersion 6101, so
//    every already-deployed client keeps playing it.
//  - A project that uses a new feature the stage cannot be played without is
//    stamped with that feature in `requiredFeatures` and with the feature's
//    schema (> 6101). Deployed 6101-only clients then refuse it with their
//    existing "not a V0.61 project" notice instead of silently dropping the
//    gimmick and producing an unplayable map; newer clients name the missing
//    feature precisely.
//  - Unknown object types that are NOT required are kept by the Maker
//    (round trip) and skipped by the game, with a counted warning.
// Plain script (no modules): also runs under node:vm for tests.
(function(root){
  const FORMAT='HOJA_MAKER_PROJECT';
  const BASE_SCHEMA=6101;
  // Object types the 6101 engine understands (game + Maker, Phase C).
  const OBJECT_TYPES=Object.freeze(['asset','brick','crumble','enemy','gimmick','maker_checkpoint','maker_goal','maker_start','moving','pipe','rising','saw','sinking','spring','trigger','water']);
  const GIMMICK_KINDS=Object.freeze(['saw','pendulum','fan','flame','spike_head','stepping_blocks']);
  // Feature forms: {objectType} (new object type), {gimmickKind} (new gimmick
  // kind) or {match(o)} (a new meaning of an existing object's field).
  const SPIKE_ASSET='Free/Traps/Spikes/Idle.png';
  // C06-2 v0.4 (approved 2026-12-02): fixed spikes may face up/down/left/right.
  // Direction = the way the points face (up=floor, down=ceiling, right=left
  // wall, left=right wall). The existing 16x8 hazard (bottom half of the 16x16
  // tile) turns with the image in 90-degree steps. No field = 'up' (existing maps).
  const SPIKE_DIRECTIONS=Object.freeze(['up','down','left','right']);
  const SPIKE_GEOMETRY=Object.freeze({
    up:Object.freeze({angle:0,hazard:Object.freeze([0,8,16,8])}),
    down:Object.freeze({angle:180,hazard:Object.freeze([0,0,16,8])}),
    right:Object.freeze({angle:90,hazard:Object.freeze([0,0,8,16])}),
    left:Object.freeze({angle:-90,hazard:Object.freeze([8,0,8,16])})
  });
  const isSpike=(o)=>!!o&&o.type==='asset'&&o.assetPath===SPIKE_ASSET;
  /** 'up'|'down'|'left'|'right' for a spike object, null for anything else or an invalid value. */
  function spikeDirection(o){if(!isSpike(o))return null;const d=o.spikeDirection===undefined?'up':o.spikeDirection;return SPIKE_DIRECTIONS.includes(d)?d:null;}
  // Features added after 6101 (D-2+). essential=false marks decoration that an
  // older engine may skip; essential features raise schemaVersion.
  // B3 (supervisor 2026-12-08): a light is a property of an existing decoration
  // object; a fake wall is the terrain flag `secret`. Light limits and defaults
  // are shared by the game and the Maker.
  const LIGHT=Object.freeze({radius:Object.freeze({min:32,max:480,default:175}),intensity:Object.freeze({min:0,max:1,default:1}),color:'#ffd689',maxPerMap:64});
  /** Normalised light {radius,color,intensity} of a Maker object, or null (no light). Throws on an invalid light. */
  function lightOf(o){
    if(!o||o.light===undefined)return null;
    const l=o.light;
    if(o.type!=='asset')throw Error(`광원은 장식 객체에만 둘 수 있습니다: ${o.id||o.type}`);
    if(!l||typeof l!=='object'||Array.isArray(l))throw Error(`광원 형식 오류: ${o.id}`);
    const radius=l.radius===undefined?LIGHT.radius.default:l.radius;
    const intensity=l.intensity===undefined?LIGHT.intensity.default:l.intensity;
    const color=l.color===undefined?LIGHT.color:l.color;
    if(!Number.isInteger(radius)||radius<LIGHT.radius.min||radius>LIGHT.radius.max)throw Error(`광원 반지름 오류 (${LIGHT.radius.min}–${LIGHT.radius.max}px 정수): ${o.id}`);
    if(typeof intensity!=='number'||!Number.isFinite(intensity)||intensity<LIGHT.intensity.min||intensity>LIGHT.intensity.max)throw Error(`광원 세기 오류 (0–1): ${o.id}`);
    if(typeof color!=='string'||!/^#[0-9a-fA-F]{6}$/.test(color))throw Error(`광원 색 오류 (#rrggbb): ${o.id}`);
    return {radius,intensity,color:color.toLowerCase()};
  }
  const FEATURES=Object.freeze({
    'decor:light':Object.freeze({since:6105,essential:true,label:'장식 광원',match:o=>o?.light!==undefined}),
    // Street lamps are placed by hand (supervisor 2026-12-08): no automatic lamp placement in Maker maps.
    'env:street_lamp':Object.freeze({since:6105,essential:true,label:'가로등',objectType:'maker_lamp'}),
    'terrain:secret':Object.freeze({since:6105,essential:true,label:'가짜 벽',terrain:true,match:t=>t?.secret===true}),
    'terrain:recovery_tile':Object.freeze({since:6104,essential:true,label:'정본 지형 타일',match:o=>o?.type==='asset'&&typeof o.assetPath==='string'&&o.assetPath.startsWith('recovery:t01/terrain/')}),
    'pickup:coin':Object.freeze({since:6103,essential:true,label:'코인 수집',objectType:'coin'}),
    'pickup:fruit':Object.freeze({since:6103,essential:true,label:'과일 수집',objectType:'fruit'}),
    'spring:strength':Object.freeze({since:6103,essential:true,label:'스프링 강도',match:o=>o?.type==='spring'&&o.springStrength!==undefined&&o.springStrength!=='normal'}),
    'prop:spike_direction':Object.freeze({since:6102,essential:true,label:'가시 방향(천장·벽 설치)',
      match:(o)=>isSpike(o)&&o.spikeDirection!==undefined&&o.spikeDirection!=='up'})
  });

  function maxSchema(features){
    let s=BASE_SCHEMA;for(const f of Object.values(features))if(f.since>s)s=f.since;return s;
  }
  function objectsOf(p){const out=[];for(const m of (p&&Array.isArray(p.maps)?p.maps:[]))for(const o of (Array.isArray(m&&m.objects)?m.objects:[]))out.push([m,o]);return out;}
  function terrainOf(p){const out=[];for(const m of (p&&Array.isArray(p.maps)?p.maps:[]))for(const t of (Array.isArray(m&&m.terrain)?m.terrain:[]))out.push([m,t]);return out;}
  // A feature marked `terrain` is judged on terrain pieces; every other feature on objects.
  function featureMatches(f,o){
    if(!o)return false;
    if(f.objectType&&o.type===f.objectType)return true;
    if(f.gimmickKind&&o.type==='gimmick'&&o.gimmick&&o.gimmick.kind===f.gimmickKind)return true;
    if(typeof f.match==='function'&&f.match(o))return true;
    return false;
  }
  /** Feature ids (from the table) a project uses. */
  function featuresUsed(p,features=FEATURES){
    const used=new Set();
    for(const [,o] of objectsOf(p))for(const [id,f] of Object.entries(features))if(!f.terrain&&featureMatches(f,o))used.add(id);
    for(const [,t] of terrainOf(p))for(const [id,f] of Object.entries(features))if(f.terrain&&typeof f.match==='function'&&f.match(t))used.add(id);
    return [...used].sort();
  }
  /**
   * Set schemaVersion/requiredFeatures from what the project actually uses.
   * Mutates and returns `p`. Projects without new essential features get 6101
   * and no requiredFeatures field (byte-compatible with Phase C saves).
   */
  function stamp(p,features=FEATURES){
    const req=featuresUsed(p,features).filter((id)=>features[id].essential);
    let s=BASE_SCHEMA;for(const id of req)s=Math.max(s,features[id].since);
    p.schemaVersion=s;
    if(req.length)p.requiredFeatures=req;else delete p.requiredFeatures;
    return p;
  }
  /**
   * Judge a project for THIS engine. Returns {ok, errors[], warnings[], unknownTypes{type:n}}.
   * `features`/`objectTypes`/`gimmickKinds` default to this build's tables;
   * tests pass other tables to act as an older or newer client.
   */
  function check(p,opts={}){
    const features=opts.features||FEATURES;
    const objectTypes=opts.objectTypes||[...OBJECT_TYPES,...Object.values(features).map((f)=>f.objectType).filter(Boolean)];
    const gimmickKinds=opts.gimmickKinds||[...GIMMICK_KINDS,...Object.values(features).map((f)=>f.gimmickKind).filter(Boolean)];
    const schemaMax=opts.schemaMax||maxSchema(features);
    const errors=[],warnings=[],unknownTypes={},unknownKinds={};
    if(!p||p.format!==FORMAT){errors.push('HOJA Maker 프로젝트가 아닙니다.');return {ok:false,errors,warnings,unknownTypes};}
    const sv=p.schemaVersion;
    if(!Number.isInteger(sv)||sv<BASE_SCHEMA)errors.push('Maker V0.61 JSON 규격이 아닙니다.');
    else if(sv>schemaMax)errors.push(`이 맵은 더 새로운 HOJA 버전(규격 ${sv})에서 만들어졌습니다. 게임/Maker를 최신 버전으로 업데이트해 주세요.`);
    const req=p.requiredFeatures;
    if(req!==undefined&&(!Array.isArray(req)||!req.every((x)=>typeof x==='string')))errors.push('requiredFeatures 형식 오류');
    const missing=Array.isArray(req)?req.filter((id)=>typeof id==='string'&&!features[id]):[];
    if(missing.length)errors.push(`이 맵에 꼭 필요한 기능을 이 버전이 지원하지 않습니다: ${missing.join(', ')}. 최신 버전에서 실행해 주세요.`);
    for(const [,o] of objectsOf(p)){
      if(!o||typeof o.type!=='string')continue;
      if(!objectTypes.includes(o.type))unknownTypes[o.type]=(unknownTypes[o.type]||0)+1;
      else if(o.type==='spring'&&o.springStrength!==undefined&&!['weak','normal','strong'].includes(o.springStrength))errors.push(`스프링 강도 오류: ${String(o.springStrength)}`);
      else if(isSpike(o)&&o.spikeDirection!==undefined&&!SPIKE_DIRECTIONS.includes(o.spikeDirection))errors.push(`가시 방향 값 오류: ${String(o.spikeDirection)}`);
      else if(o.type==='gimmick'&&o.gimmick&&typeof o.gimmick.kind==='string'&&!gimmickKinds.includes(o.gimmick.kind))unknownKinds[o.gimmick.kind]=(unknownKinds[o.gimmick.kind]||0)+1;
      if(o.light!==undefined&&features['decor:light']){try{lightOf(o);}catch(e){errors.push(e.message);}}
    }
    if(features['decor:light'])for(const m of (Array.isArray(p.maps)?p.maps:[])){const n=(Array.isArray(m&&m.objects)?m.objects:[]).filter((o)=>o&&o.light!==undefined).length;if(n>LIGHT.maxPerMap)errors.push(`${m.name||m.id}: 광원은 맵당 ${LIGHT.maxPerMap}개까지입니다 (${n}개)`);}
    if(features['terrain:secret'])for(const [m,t] of terrainOf(p)){if(t&&t.secret!==undefined&&t.secret!==true&&t.secret!==false)errors.push(`가짜 벽 값 오류: ${t.id}`);else if(t&&t.secret===true&&t.kind!=='ground')errors.push(`${m.name||m.id}: 가짜 벽은 땅 지형만 됩니다: ${t.id}`);}
    for(const [t,n] of Object.entries(unknownTypes))warnings.push(`알 수 없는 오브젝트 '${t}' ${n}개는 이 버전에서 표시되지 않습니다(데이터는 보존).`);
    for(const [k,n] of Object.entries(unknownKinds))errors.push(`지원하지 않는 기믹 종류 '${k}' ${n}개가 있습니다. 최신 버전에서 실행해 주세요.`);
    return {ok:!errors.length,errors,warnings,unknownTypes};
  }
  root.HOJA_COMPAT=Object.freeze({FORMAT,BASE_SCHEMA,SCHEMA_MAX:maxSchema(FEATURES),OBJECT_TYPES,GIMMICK_KINDS,FEATURES,SPIKE_ASSET,SPIKE_DIRECTIONS,SPIKE_GEOMETRY,LIGHT,lightOf,spikeDirection,featuresUsed,stamp,check});
})(typeof window!=='undefined'?window:globalThis);
