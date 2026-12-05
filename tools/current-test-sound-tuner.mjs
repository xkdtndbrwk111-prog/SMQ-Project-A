// D-2 live sound tuning panel (supervisor decision 2026-12-05).
// TEST and LOCAL RESTRICTED builds only: injected by current-test-probe.mjs,
// never emitted to the release build (regression step 11 greps for it).
// Right side, below the HUD bar (top ~56 px) and the help button (y ~58-86): it used to
// sit at the top right over the HUD remaining-time label (D-2 minor UI item, fixed in
// D-2C). The existing test controls (#hojaTestControls) span the bottom edge.
// Adjusts mixer settings only (HOJA_SOUND.setTuning); sound files are untouched.
//   per sound: volume gain, minimum interval, simultaneous voices, temporary mute
//   per channel: BGM / ambient / game SFX / UI volume
//   reset to defaults, export / import JSON (format HOJA_SOUND_TUNING v1)
// Settings persist in localStorage 'hoja.soundTuning.v1' so Maker Play Test
// restarts and reloads keep them while the supervisor plays.
export const soundTunerHtml = String.raw`
<button id="hojaSoundTunerBtn" type="button" aria-expanded="false" style="position:fixed;right:8px;top:96px;z-index:2147483646;font:12px system-ui;padding:4px 8px;opacity:.85">🔊 사운드 조정</button>
<div id="hojaSoundTuner" role="dialog" aria-label="사운드 실시간 조정 (시험·로컬 빌드 전용)" hidden style="position:fixed;right:8px;top:130px;z-index:2147483646;width:640px;max-height:calc(100vh - 250px);overflow:auto;background:#fff;color:#111;font:12px system-ui;border:1px solid #888;border-radius:6px;padding:8px;box-shadow:0 4px 18px #0006">
  <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin-bottom:6px">
    <b>사운드 실시간 조정</b><span style="color:#666">(시험·로컬 빌드 전용 · 음원 파일 불변 · 믹서 설정만)</span>
  </div>
  <fieldset style="margin:0 0 6px"><legend>채널 음량</legend><div id="hojaTunerChannels" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px"></div></fieldset>
  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">
    <input id="hojaTunerFilter" placeholder="효과음 검색 (id)" style="flex:1;min-width:140px">
    <label><input id="hojaTunerChangedOnly" type="checkbox"> 조정한 항목만</label>
    <button id="hojaTunerReset" type="button">기본 설정 복원</button>
    <button id="hojaTunerExport" type="button">JSON 내보내기</button>
    <button id="hojaTunerImportBtn" type="button">JSON 불러오기</button>
    <input id="hojaTunerFile" type="file" accept="application/json,.json" hidden>
  </div>
  <div id="hojaTunerMsg" role="status" aria-live="polite" style="color:#0a5;min-height:14px"></div>
  <textarea id="hojaTunerJson" rows="4" style="width:100%;box-sizing:border-box;font:11px monospace" placeholder="내보낸 JSON이 여기에 표시됩니다. 붙여넣은 뒤 [JSON 불러오기]로 적용할 수도 있습니다."></textarea>
  <table style="width:100%;border-collapse:collapse;margin-top:6px"><thead><tr style="text-align:left;border-bottom:1px solid #ccc">
    <th>효과음 id</th><th>채널</th><th title="레지스트리 기본 음량 × 배율">음량 배율</th><th title="같은 효과음 재생 최소 간격(ms)">최소 간격</th><th title="같은 효과음 동시 재생 수">동시</th><th>음소거</th><th></th></tr></thead>
    <tbody id="hojaTunerRows"></tbody></table>
</div>
<script>
(function(){
  const KEY='hoja.soundTuning.v1';
  const M=window.HOJA_SOUND;if(!M||!M.setTuning)return;
  const $=id=>document.getElementById(id);
  const panel=$('hojaSoundTuner'),btn=$('hojaSoundTunerBtn');
  // Keys typed in the panel never reach the game.
  for(const t of ['keydown','keyup','keypress'])panel.addEventListener(t,e=>e.stopPropagation());
  const D=M.tuningDefaults();
  const ids=Object.keys(D.sounds).filter(id=>D.sounds[id].src!==null).sort();
  const LABEL={bgm:'BGM',ambient:'환경음',sfx:'게임 효과음',ui:'UI 효과음'};
  let cur=M.getTuning();
  function save(){try{localStorage.setItem(KEY,JSON.stringify(cur));}catch(_){}}
  function apply(t,msg){const r=M.setTuning(t);cur=M.getTuning();save();render();$('hojaTunerMsg').textContent=(msg||'적용됨')+(r.ignored.length?' · 무시한 항목: '+r.ignored.join(', '):'');return r;}
  function setSound(id,k,v){const t=M.getTuning();const e=Object.assign({},t.sounds[id]);if(v===null||v===undefined||v==='')delete e[k];else e[k]=v;if(Object.keys(e).length)t.sounds[id]=e;else delete t.sounds[id];apply(t);}
  function render(){
    $('hojaTunerChannels').innerHTML='';
    for(const ch of Object.keys(LABEL)){
      const v=cur.channels[ch]??1,w=document.createElement('label');
      w.innerHTML='<div>'+LABEL[ch]+' <output>'+v.toFixed(2)+'</output></div>';
      const r=document.createElement('input');r.type='range';r.min=0;r.max=1;r.step=.05;r.value=v;r.dataset.channel=ch;r.style.width='100%';
      r.onchange=()=>{const t=M.getTuning();t.channels[ch]=+r.value;if(+r.value===1)delete t.channels[ch];apply(t);};
      w.appendChild(r);$('hojaTunerChannels').appendChild(w);
    }
    const q=$('hojaTunerFilter').value.trim(),only=$('hojaTunerChangedOnly').checked,body=$('hojaTunerRows');body.innerHTML='';
    for(const id of ids){
      const d=D.sounds[id],e=cur.sounds[id]||{};
      if(q&&!id.includes(q))continue;if(only&&!cur.sounds[id])continue;
      const tr=document.createElement('tr');tr.dataset.id=id;tr.style.borderBottom='1px solid #eee';if(cur.sounds[id])tr.style.background='#fff7d6';
      const td=h=>{const c=document.createElement('td');if(typeof h==='string')c.textContent=h;else c.appendChild(h);tr.appendChild(c);return c;};
      td(id+(d.loop?' (반복)':'')).title=d.src;td(LABEL[d.bus]||d.bus);
      const g=document.createElement('input');g.type='number';g.min=0;g.max=2;g.step=.05;g.value=e.gain??1;g.style.width='56px';g.dataset.k='gain';g.title='기본 음량 '+d.volume;
      g.onchange=()=>setSound(id,'gain',+g.value===1?null:+g.value);td(g);
      const mi=document.createElement('input');mi.type='number';mi.min=0;mi.max=5000;mi.step=10;mi.value=e.minIntervalMs??'';mi.placeholder=String(d.cooldownMs||0);mi.style.width='60px';mi.dataset.k='minIntervalMs';
      mi.onchange=()=>setSound(id,'minIntervalMs',mi.value===''?null:+mi.value);td(mi);
      const mv=document.createElement('input');mv.type='number';mv.min=1;mv.max=16;mv.step=1;mv.value=e.maxVoices??'';mv.placeholder=String(d.maxVoices);mv.style.width='44px';mv.dataset.k='maxVoices';
      mv.onchange=()=>setSound(id,'maxVoices',mv.value===''?null:+mv.value);td(mv);
      const mu=document.createElement('input');mu.type='checkbox';mu.checked=!!e.muted;mu.dataset.k='muted';mu.onchange=()=>setSound(id,'muted',mu.checked?true:null);td(mu);
      const pv=document.createElement('button');pv.type='button';pv.textContent='▶';pv.title='들어보기';pv.onclick=()=>{try{M.play(id);}catch(_){}};td(pv);
      body.appendChild(tr);
    }
  }
  function exportJson(){const t=Object.assign(M.getTuning(),{exportedAt:new Date().toISOString(),build:(window.HOJA_BUILD_INFO&&window.HOJA_BUILD_INFO.version)||null,
      base:Object.fromEntries(Object.keys(M.getTuning().sounds).map(id=>[id,{volume:D.sounds[id].volume,cooldownMs:D.sounds[id].cooldownMs,maxVoices:D.sounds[id].maxVoices}]))});
    const s=JSON.stringify(t,null,1);$('hojaTunerJson').value=s;
    try{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([s],{type:'application/json'}));a.download='hoja-sound-tuning.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}catch(_){}
    $('hojaTunerMsg').textContent='내보냄 (다운로드 및 아래 상자)';return t;}
  function importJson(text){let t;try{t=JSON.parse(text);}catch(e){$('hojaTunerMsg').textContent='JSON 형식 오류: '+e.message;return null;}
    if(!t||t.format!==M.TUNING_FORMAT){$('hojaTunerMsg').textContent='형식이 다릅니다 (format: '+M.TUNING_FORMAT+' 필요)';return null;}
    return apply(t,'불러옴');}
  btn.onclick=()=>{panel.hidden=!panel.hidden;btn.setAttribute('aria-expanded',String(!panel.hidden));if(!panel.hidden)render();};
  $('hojaTunerFilter').oninput=render;$('hojaTunerChangedOnly').onchange=render;
  $('hojaTunerReset').onclick=()=>apply(null,'기본 설정으로 복원');
  $('hojaTunerExport').onclick=exportJson;
  $('hojaTunerImportBtn').onclick=()=>{const v=$('hojaTunerJson').value.trim();if(v)importJson(v);else $('hojaTunerFile').click();};
  $('hojaTunerFile').onchange=async()=>{const f=$('hojaTunerFile').files[0];if(f)importJson(await f.text());$('hojaTunerFile').value='';};
  // Restore the last session's settings.
  try{const s=localStorage.getItem(KEY);if(s){const t=JSON.parse(s);if(t&&t.format===M.TUNING_FORMAT)M.setTuning(t);cur=M.getTuning();}}catch(_){}
  window.HOJA_SOUND_TUNER={open(){panel.hidden=false;render();},close(){panel.hidden=true;},state:()=>M.getTuning(),exportJson,importJson,reset:()=>apply(null,'기본 설정으로 복원'),storageKey:KEY};
})();
</script>`;
