#!/usr/bin/env node
// Builds the graphics production support ZIP (no restricted assets).
//   node tools/autotile/build_kit.mjs <output-dir>
// Steps: regenerate spec/templates, render SVG templates to PNG (headless
// Chrome via the test harness), copy CC0 examples + tool sources at their
// repository-relative paths, self-test the tool inside the kit, run the
// restricted-bytes guard over every file, then zip.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encodePng } from '../assets/png.mjs';
import { checkNoRestricted } from '../restricted/guard.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const outDir = path.resolve(process.argv[2] || path.join(root, '../deliverables'));
const name = 'HOJA_Ground_Atlas_Kit_20261201';
const kit = path.join(outDir, name);
fs.rmSync(kit, { recursive: true, force: true });
const put = (rel, src) => { const d = path.join(kit, rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.copyFileSync(src, d); };
const write = (rel, data) => { const d = path.join(kit, rel); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, data); };

execFileSync(process.execPath, [path.join(root, 'tools/autotile/atlas.mjs'), 'spec'], { stdio: 'inherit' });

// 1. Specs and tables
for (const f of ['docs/AUTOTILE_SPEC.md', 'docs/PIPE_OVERLAY_SPEC.md', 'docs/autotile/ATLAS_TABLES.md', 'docs/autotile/atlas-spec.json',
  'docs/autotile/atlas-template.svg', 'docs/autotile/atlas-guide-272x112.png', 'docs/autotile/example-grassland-cc0-preview.png',
  'docs/autotile/pipe-template.svg', 'docs/autotile/pipe-guide-64x64.png', 'docs/autotile/pipe-transparent-64x64.png']) put(f, path.join(root, f));
write('docs/autotile/atlas-transparent-272x112.png', encodePng(272, 112, Buffer.alloc(272 * 112 * 4)));

// 2. Render SVG templates to PNG (coordinate templates)
const { chromium } = await import(path.join(root, 'verification/phase2/harness/node_modules/playwright/index.mjs'));
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true });
for (const [svg, png] of [['atlas-template.svg', 'atlas-template-coords-4x.png'], ['pipe-template.svg', 'pipe-template-coords-10x.png']]) {
  const src = fs.readFileSync(path.join(root, 'docs/autotile', svg), 'utf8');
  const [, w, h] = /width="(\d+)" height="(\d+)"/.exec(src);
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  await page.setContent(`<html><body style="margin:0">${src}</body></html>`);
  await page.screenshot({ path: path.join(kit, 'docs/autotile', png), omitBackground: false });
  await page.close();
}
await browser.close();

// 3. CC0 example atlases (GrafxKid Seasonal Tilesets) + licence text
for (const s of ['grassland', 'autumn', 'tropics', 'winter']) put(`examples/cc0-grafxkid/${s}.png`, path.join(root, `web/current/assets/ground/${s}.png`));
const lic = path.join(root, '../HOJA-GAME-ASSETS/licenses/grafxkid/Seasonal Tilesets.txt');
write('examples/cc0-grafxkid/LICENSE.txt', (fs.existsSync(lic) ? fs.readFileSync(lic, 'utf8') : 'GrafxKid publicly released pixel art: CC0 1.0 Universal.\n') +
  '\nSource: GrafxKid "Seasonal Tilesets" (Terrain 16x16). Byte-identical to HOJA-GAME-ASSETS graphics/tilesets/*/Terrain (16 x 16).png.\n');

// 4. Tool sources at repository-relative paths (atlas.mjs resolves them from the kit root)
for (const f of ['tools/autotile/atlas.mjs', 'tools/autotile/pipe-mask.mjs', 'tools/assets/png.mjs', 'web/current/js/world/ground-autotile.js', 'web/current/js/registry/hoja-registry.js']) put(f, path.join(root, f));

// 5. README
write('README.md', `# HOJA 그래픽 제작 지원 키트 (지면 아틀라스·배관) — 2026-12-01

제한(제3자) 에셋은 들어 있지 않다. 예제 아틀라스는 CC0(GrafxKid)이다.

## 구성
- \`docs/AUTOTILE_SPEC.md\` — 지면 자동 연결 규격 전체(좌표, 필수 21셀, 사분면 규칙, 바깥/안쪽 모서리, 흙 변형 규칙, 교체 방법 §4, 재질 4종)
- \`docs/autotile/ATLAS_TABLES.md\` — 21셀 행·열·픽셀 좌표·용도, 256조합→사분면 대응(64행 축약)
- \`docs/autotile/atlas-spec.json\` — 119셀 좌표와 256조합 원값(기계 판독용)
- 지면 템플릿: \`atlas-template-coords-4x.png\`(좌표·셀 번호 표시, 4배), \`atlas-template.svg\`(같은 내용 벡터), \`atlas-guide-272x112.png\`(1배 가이드 레이어), \`atlas-transparent-272x112.png\`(1배 투명 빈 캔버스)
- 배관(검토안): \`docs/PIPE_OVERLAY_SPEC.md\`, \`pipe-template-coords-10x.png\`, \`pipe-template.svg\`, \`pipe-guide-64x64.png\`, \`pipe-transparent-64x64.png\`
- \`examples/cc0-grafxkid/\` — 라이선스 확인된 CC0 예제 아틀라스 4장 + LICENSE
- \`tools/\`, \`web/\` — 검증 도구와 실행에 필요한 파일(게임과 같은 연결 알고리즘 원본)

## 제작 순서
1. \`atlas-transparent-272x112.png\`(또는 가이드 레이어를 아래에 깐 상태)에 1배 크기로 그린다. 템플릿의 색칠된 사분면만 엔진이 읽는다.
2. 검증(Node.js 18 이상, 추가 설치 없음):
   \`\`\`
   node tools/autotile/atlas.mjs check my_ground_steel.png my_ground_steel_preview.png
   \`\`\`
   \`ok: true\`와 미리보기(계단·절벽·안쪽 모서리·1칸 띠·단독 블록·64가지 이웃 조합)를 확인한다. 예제로 연습: \`node tools/autotile/atlas.mjs check examples/cc0-grafxkid/grassland.png preview.png\`
3. 배관 시트(64×64)는 \`node tools/autotile/atlas.mjs check-pipe my_pipe.png my_pipe_preview.png\`.

## 신규 그래픽 교체 방법
\`docs/AUTOTILE_SPEC.md\` §4 요약: 재질별 272×112 시트 제작 → 검증 도구 통과 → 에셋 정본 저장소 등록·승인 → 레지스트리에 새 텍스처 소스와 \`groundAtlasId: 'industrial:ground/{set}'\` 지정 → 빌드·통합 시험. 게임·Maker 코드와 저장된 맵(JSON)은 바뀌지 않는다. 재질 ID: \`steel\`(기본 청회색 철제), \`hazard\`(안전 경고선), \`rust\`(녹슨 철제), \`girder\`(철골 구조).
`);

// 6. Self-test inside the kit, then leak guard over every file
execFileSync(process.execPath, [path.join(kit, 'tools/autotile/atlas.mjs'), 'check', path.join(kit, 'examples/cc0-grafxkid/grassland.png'), path.join(outDir, '_selftest.png')], { stdio: 'ignore' });
execFileSync(process.execPath, [path.join(kit, 'tools/autotile/atlas.mjs'), 'check-pipe', path.join(kit, 'docs/autotile/pipe-guide-64x64.png')], { stdio: 'ignore' });
fs.rmSync(path.join(outDir, '_selftest.png'), { force: true });
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = walk(kit);
const problems = checkNoRestricted(files.map((f) => [path.relative(kit, f), fs.readFileSync(f)]));
if (problems.length) throw Error('restricted content in kit: ' + problems.join(' | '));
const zip = path.join(outDir, name + '.zip');
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-q', '-r', '-X', zip, name], { cwd: outDir });
console.log(JSON.stringify({ zip, files: files.length, bytes: fs.statSync(zip).size, guard: 'PASS', selfTest: 'PASS' }));
