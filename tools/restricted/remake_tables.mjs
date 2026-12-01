#!/usr/bin/env node
// Phase A-2b supplement: remake reference tables (metadata only, no pixels).
//   node tools/restricted/remake_tables.mjs
// Inputs: verification/phaseA/industrial-{inventory,remake-audit}.json and,
// for GIF frame timing, the verified local install (.local-restricted/industrial).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { LOCAL_DIR, status } from './industrial.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = (f) => JSON.parse(fs.readFileSync(path.join(root, 'verification/phaseA', f), 'utf8'));
const inv = V('industrial-inventory.json'), audit = V('industrial-remake-audit.json');
const ctx = { window: {} }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, 'web/current/js/registry/hoja-registry.js'), 'utf8'), ctx);
const REG = ctx.window.HOJA_REGISTRY;
const byName = Object.fromEntries(Object.entries(inv.entries).flatMap(([p, fs_]) => fs_.map((f) => [p + '/' + f.name, f])));

// GIF frame delays (Graphic Control Extension), local install only.
function gifTiming(file) {
  const b = fs.readFileSync(file); const delays = [];
  for (let i = 0; i < b.length - 7; i++) if (b[i] === 0x21 && b[i + 1] === 0xf9 && b[i + 2] === 4) delays.push(b.readUInt16LE(i + 4) * 10);
  return delays;
}
const installed = status().installed;

// ---- Group classification (131) -------------------------------------------
const TYPE = {
  tileset: '타일셋', background: '배경', animated_tile: '애니메이션 타일', hazard_liquid: '액체(채움)', liquid: '액체(표면 프레임)',
  machinery: '기계(장식)', props: '소품(장식)', hazards: '위험물', gadgets: '장치', moving_platform: '이동 발판', climb: '오르기',
  doors: '문', lights: '조명', collectibles: '수집물', enemies: '적', animation_sheet: '애니메이션 시트(개별 프레임 재배열)',
  atlas_of_individual_pngs: '아틀라스(개별 PNG 묶음)', non_runtime: '비런타임(미리보기·확대 아틀라스)', documentation_or_template: '문서·템플릿',
  character_animation: '캐릭터 애니메이션', character_frames: '캐릭터 프레임 분할본'
};
const groups = audit.groups;
const countBy = {};
for (const g of groups) { const t = TYPE[g.kind] || g.kind; (countBy[t] ||= { groups: 0, files: 0 }); countBy[t].groups++; countBy[t].files += g.count; }

// ---- x4 <-> native ----------------------------------------------------------
const x4 = inv.entries.factory.filter((f) => f.name.startsWith('PNG/x4/')).map((f) => {
  const n = byName['factory/' + f.name.replace('PNG/x4/', 'PNG/native/')];
  return { x4: f.name, native: n?.name, nativeSize: n ? `${n.width}×${n.height}` : '-', x4Size: `${f.width}×${f.height}`, exact: !audit.facts.x4Mismatch.includes(f.name) };
});

// ---- Animations -------------------------------------------------------------
const anims = inv.entries.factory.filter((f) => /^animations\/.+_sheet\.png$/.test(f.name)).map((f) => {
  const base = f.name.replace(/_sheet\.png$/, ''), gif = path.join(LOCAL_DIR, 'factory', base + '.gif');
  const frames = f.width / 16, timing = installed && fs.existsSync(gif) ? gifTiming(gif) : [];
  return { name: path.basename(base), sheet: `${f.width}×${f.height}`, frame: '16×16', frames, delaysMs: timing };
});
const atomicAnims = audit.groups.filter((g) => g.key.startsWith('atomic_robot:')).map((g) => {
  const f = byName['atomic/' + g.sheet];
  return { name: g.key.replace('atomic_robot:', 'Robot '), sheet: `${f.width}×${f.height}`, frame: '32×32', frames: g.members.filter((m) => m.includes('_frames/')).length };
});

// ---- Rules / IDs ------------------------------------------------------------
const sk = REG.themes.industrial.skin;
const idRows = [];
for (const set of sk.terrainSets) {
  const f = REG.skinFiles(sk, set);
  idRows.push({ id: `industrial:ground/${set}`, use: `지면 연결 시트 ${set} (신규 제작 단위, GROUND_ATLAS 배열)`, size: `${REG.GROUND_ATLAS.width}×${REG.GROUND_ATLAS.height}`, frames: 1, set, collision: 'solid' });
  for (const [piece, id] of Object.entries(f.platform)) idRows.push({ id, use: `일방 발판 ${set} · ${piece}`, size: '16×16', frames: 1, set });
}
idRows.push({ id: sk.background, use: '배경 타일(반복)', size: '16×16', frames: 1 });
for (const d of REG.industrialDecor) idRows.push({ id: d.id, use: '장식 스탬프', size: `${d.size[0] * 16}×${d.size[1] * 16}`, frames: 1, collision: d.collision });

const minimalIds = [
  `industrial:ground/${sk.defaultTerrainSet}`, ...Object.values(REG.skinFiles(sk, sk.defaultTerrainSet).platform), sk.background,
  'industrial:props/toolbox', 'industrial:machinery/boiler', 'industrial:machinery/generator', 'industrial:machinery/pipe_h', 'industrial:machinery/pipe_v', 'industrial:hazards/warning_sign'
];

const md = [];
const t = (head, rows) => { md.push('| ' + head.join(' | ') + ' |', '|' + head.map(() => '---').join('|') + '|', ...rows.map((r) => '| ' + r.join(' | ') + ' |'), ''); };
md.push('# 공장 에셋 재제작 참고표 (Phase A-2b 보충)', '',
  '자동 생성: `node tools/restricted/remake_tables.mjs`. 메타데이터만 포함(이미지 없음). 원본 ZIP·압축 해제본은 변경하지 않았다.',
  '**확대 복사본 제거나 리터칭으로 라이선스 제한이 해소되지 않는다.** 아래 표는 HOJA 독립 신규 제작 시 맞출 규격이다.', '');
md.push('## 1. 131개 그룹 유형별 분류', '');
t(['유형', '그룹 수', 'PNG 수'], Object.entries(countBy).sort((a, b) => b[1].groups - a[1].groups).map(([k, v]) => [k, v.groups, v.files]));
md.push(`합계: ${groups.length}개 그룹 / ${groups.reduce((a, g) => a + g.count, 0)}개 PNG (x4 확대본 202개는 별도 §2, 그룹에서 제외).`, '');
md.push('### 그룹 전체 목록', '');
t(['그룹 키', '유형', 'PNG', '변형', '프레임'], groups.map((g) => [g.key.replace(/\|/g, '/'), TYPE[g.kind] || g.kind, g.count, (g.variants || []).map((v) => path.basename(String(v))).join(', ') || '-', g.frames || '-']));
md.push('## 2. x4 확대 복사본 ↔ 원본 대응 (202쌍)', '', `검증: ${audit.facts.x4DuplicatesVerified}/202 쌍이 원본의 정확한 4배 최근접 확대(픽셀 비교). 불일치 ${audit.facts.x4Mismatch.length}.`, '');
t(['x4 파일', '원본 파일', '원본 px', 'x4 px', '정확한 4배'], x4.map((r) => [r.x4, r.native, r.nativeSize, r.x4Size, r.exact ? '예' : '아니오']));
md.push('## 3. 원본 픽셀 규격', '');
t(['팩', '격자', '비고'], [
  ['Factory', '16×16 타일 / 개별 PNG 16×16', '반투명 픽셀 0, 최근접 필터 필수. HOJA 격자(TILE=16)와 1:1'],
  ['Atomic [FREE]', '32×32 타일 / 타일셋 192×128(6×4), 1C 96×96(3×3)', 'HOJA 16px 격자와 2:1. 사용 시 32px 셀 = 2×2 타일'],
  ['Atomic 로봇', '32×32 프레임', 'Idle 96×96, Jump 96×96, Walk 96×64 시트']]);
md.push('## 4. 애니메이션: 프레임 수·타이밍', '');
t(['애니메이션', '시트', '프레임 규격', '프레임 수', 'GIF 프레임 지연(ms)'], anims.map((a) => [a.name, a.sheet, a.frame, a.frames, a.delaysMs.join(', ') || (installed ? '-' : '로컬 설치 필요')]));
t(['Atomic 애니메이션', '시트', '프레임 규격', '프레임 수'], atomicAnims.map((a) => [a.name, a.sheet, a.frame, a.frames]));
md.push('## 5. 연결 규칙', '');
t(['요소', '조각', '규칙'], [
  ['지면(재질별)', 'GROUND_ATLAS 21셀(§ AUTOTILE_SPEC.md)', '모든 테마 공통 `HOJA_GROUND_AUTOTILE.pieces()`: 8방향 이웃 → 8×8 사분면 4개 조합. 현 제한 팩은 10조각을 시트로 합성(안쪽 모서리 없음)'],
  ['일방 발판', 'left·mid·right', '첫 행만. 폭 1 = mid'],
  ['컨베이어', 'left·mid·right × 프레임 0·1', '양 끝 left/right, 사이 mid 반복. 2프레임 동기 재생(Phase D)'],
  ['액체', 'surface 프레임 a·b + fill', '맨 윗줄 surface 2프레임 교대, 아래 fill 반복(Phase D)'],
  ['파이프', 'pipe_h·pipe_v·corner tl/tr/bl/br·valve·leak', '4방향 연결 스탬프(장식)'],
  ['가시', 'spikes up/down/left/right', '방향별 단일 타일'],
  ['배경', 'brick_bg 등 16×16', '월드 전체 반복 타일링(게임 tileSprite, Maker 패턴)']]);
md.push('## 6. 최소 구성 vs 전체 구성', '');
t(['구성', '내용', '그래픽 수(16×16)'], [
  ['최소(공장 맵 성립)', '지면 연결 시트 1장(21셀) + 일방 발판 3 + 배경 1 + 장식 6', '시트 1 + 16×16 10장'],
  ['표준(현 레지스트리)', `지면 시트 5재질 + 발판 5×3 + 배경 1 + 장식 ${REG.industrialDecor.length}`, `시트 5 + 16×16 ${15 + 1 + REG.industrialDecor.length}장`],
  ['전체(Phase D 기믹 포함)', '표준 + 컨베이어 6 + 액체 3×3 + 위험물(레이저·크러셔·가시 4방향 등) + 이동 발판 4', `${idRows.length}+약 30`]]);
md.push('### 최소 구성 ID 목록', '', minimalIds.map((x) => '- `' + x + '`').join('\n'), '');
md.push('## 7. 재제작 우선순위', '');
t(['순위', '대상', '이유'], [
  ['1', '지면 연결 시트 1재질(21셀), 일방 발판 3, 배경 1', '맵 화면의 대부분을 차지. 최소 구성 성립'],
  ['2', '장식 6종', '공장 분위기 전달, 충돌 없음'],
  ['3', '컨베이어 6프레임', 'Phase D 첫 신규 기믹 후보'],
  ['4', '추가 재질 4종(각 시트 1 + 발판 3)', '맵 다양성'],
  ['5', '위험물·액체', '기존 HOJA 기믹(톱날·불꽃·물) 재사용 가능성 먼저 검토'],
  ['제외', '적 10종, Atomic 로봇', 'HOJA 적은 승인된 HOJA 캐릭터만 사용']]);
md.push('## 8. 교체 시 유지해야 할 에셋 ID와 규격', '',
  '아래 ID·크기·프레임·충돌은 레지스트리가 정본이며 저장 JSON이 참조한다. 신규 그래픽은 같은 ID에 같은 규격으로 공급하고 `packs.industrial.textureSource`만 바꾼다.', '');
t(['에셋 ID', '용도', '크기(px)', '프레임', '충돌'], idRows.map((r) => ['`' + r.id + '`', r.use, r.size, r.frames, r.collision || (r.use.startsWith('일방') ? 'oneway' : r.use.startsWith('지형') ? 'solid' : 'pass')]));
fs.writeFileSync(path.join(root, 'verification/phaseA/INDUSTRIAL_REMAKE_TABLES.md'), md.join('\n') + '\n');
console.log(JSON.stringify({ groups: groups.length, x4: x4.length, anims: anims.length, ids: idRows.length, minimal: minimalIds.length, gifTiming: installed }));
