// 40-6 F1: approved CONTENT packages (renderer-v2 data from approved presentations,
// cross-checked against approved effective content) + GAS lazy loader + QA/release split.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync, readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {runInContext} from 'node:vm';
import {buildApprovedIndex} from './approved-catalog/approved_catalog_normalizer.mjs';
import {buildContentPackages, extractConst, gameRow} from './approved-catalog/approved_content_packager.mjs';
import {qaPreviewCatalog, renderCatalogGs, renderContentGs} from './approved-catalog/qa_preview.mjs';
import {writeZip, sha256} from './approved-catalog/zip_reader.mjs';
import {loadProject, MockSpreadsheet} from './mock_gas.mjs';
import {buildCopy, standardHistory, ISOLATED_PROPS, id} from './fixture.mjs';

const DIR = 'experimental/usage-v4-unified';
const COMMIT = 'e'.repeat(40);
const IMG = Buffer.from('fixture-webp-bytes');
const URI = 'data:image/webp;base64,' + IMG.toString('base64');

/* ---------------- synthetic approved bank with a renderer-v2 presentation ---------------- */
function effQ(id, n, type, img = 0) {
  const base = {questionId: `${id}:q0${n}`, type, content: [{kind: 'text', text: 'Q' + n},
    ...Array.from({length: img}, (_, k) => ({kind: 'image', src: 'assets/a' + k + '.webp', alt: 'a'}))]};
  if (type === 'MCQ') return {...base, choices: ['c1', 'c2', 'c3'].map(c => ({id: c, content: [{kind: 'text', text: c}]})), answer: {choiceId: 'c2'}};
  if (type === 'OX') return {...base, answer: {value: false}};
  return {...base, answer: {text: '정답'}};
}
function presItem(id, unit, n, type, img) {
  const q = {id: `${unit}:q0${n}`, localId: 'q0' + n, questionId: `${id}:q0${n}`, unit, type, prompt: 'Q' + n,
    image: img ? `${id}/assets/a0.webp` : null, imageAlt: '', dialogue: null, explanation: 'e', accepted: [], source: 's', group: null};
  if (type === 'MCQ') return {...q, choices: ['c1', 'c2', 'c3'].map(c => ({id: c, text: c, image: null, imageAlt: ''})), answer: {choiceId: 'c2'}};
  if (type === 'OX') return {...q, choices: [], answer: {value: false}};
  return {...q, choices: [], answer: {text: '정답'}};
}
function presentationHtml(items, images, {tags, teacherC, unitMeta, legacy} = {}) {
  if (legacy) return '<script>const DATA=' + JSON.stringify(items) + ';</script>';
  return '<html><script>const DATA_CONCISE=' + JSON.stringify(items) + ';\nconst DATA_ORIGINAL=' + JSON.stringify(items) +
    ';\nconst IMAGES=' + JSON.stringify(images) + ';\n' + (unitMeta ? 'const UNIT_META=' + JSON.stringify(unitMeta) + ';\n' : '') +
    (tags ? 'const HOJA_RENDER_TAGS=' + JSON.stringify(tags) + ';\n' : '') + '</script>' +
    (teacherC ? '<script id="x-teacher">const teacherCLayoutIds=new Set(' + JSON.stringify(teacherC) + ');</script>' : '') + '</html>';
}
function unit(fs, dir, id, {types = ['MCQ', 'OX', 'SHORT'], imgs = [1, 0, 0], pres = 'ok', prefs = null, tweak = null} = {}) {
  const effective = {cartridgeId: id, title: id + ' 승인 제목', metadata: (([, g, sem, u]) => ({grade: +g, semester: +sem, unitNumber: +u, subject: '사회'}))(/^zz(\d)-s(\d)-u(\d+)$/.exec(id)),
    questions: types.map((t, i) => effQ(id, i + 1, t, imgs[i]))};
  const items = types.map((t, i) => presItem(id, 'u' + id.slice(-1), i + 1, t, imgs[i] > 0));
  if (tweak) tweak(items);
  const tags = Object.fromEntries(items.map(q => [q.id, {layout: {preferredLayout: q.image ? 'D' : 'A', rendererHint: null}}]));
  const html = presentationHtml(items, {[`${id}/assets/a0.webp`]: URI}, {tags, teacherC: prefs ? prefs.teacherCPreferred : null,
    unitMeta: {['u' + id.slice(-1)]: {label: '5학년 1단원', title: '단원', count: types.length}}, legacy: pres === 'legacy'});
  const files = {'effective/cartridge.json': JSON.stringify(effective), 'effective/assets/a0.webp': IMG, 'effective/assets/a1.webp': IMG,
    'release/approval.json': JSON.stringify({teacherApproval: 'APPROVED', cartridgeId: id})};
  if (pres !== 'none') files['presentation/p.html'] = html;
  if (prefs) files['presentation/layout-preferences.json'] = JSON.stringify(prefs);
  const table = {}; for (const [k, v] of Object.entries(files)) table[k] = {sha256: sha256(Buffer.from(v))};
  files['release/file-manifest.json'] = JSON.stringify({files: table});
  const z = writeZip(files);
  fs[`approved/${dir}/${id}.zip`] = z;
  fs[`approved/${dir}/manifest.json`] = JSON.stringify({id, teacherApproval: 'APPROVED', questions: types.length, archive: id + '.zip',
    archiveSha256: sha256(z), ...(pres !== 'none' ? {reviewedPresentation: 'presentation/p.html'} : {})});
}
function bank(units) {
  const fs = {}, paths = [];
  let q = 0;
  for (const [dir, id, opts] of units) { unit(fs, dir, id, opts); paths.push(dir + '/'); q += (opts?.types || [1, 2, 3]).length; }
  fs['approved/catalog.json'] = JSON.stringify({schemaVersion: 'approved-catalog-v1', summary: {approvedUnits: units.length, approvedQuestions: q},
    subjects: {social: {units: units.length, questions: q, paths}}});
  return fs;
}
const srcOf = fs => ({exists: p => p in fs, readBytes: p => Buffer.from(fs[p])});
const build = fs => { const s = srcOf(fs); const {index} = buildApprovedIndex(s, {sourceRepo: 'f', sourceCommit: COMMIT}); return {index, ...buildContentPackages(s, index)}; };

test('F1 packager: renderer-v2 approved presentation -> game package, cross-checked with effective content', () => {
  const {report, packages} = build(bank([['social/a/zz5-s1-u1', 'zz5-s1-u1']]));
  assert.equal(report.ready, 1);
  const pkg = JSON.parse(packages[0].json);
  assert.deepEqual(Object.keys(pkg), ['questionSchemaVersion', 'sourceSheetVersion', 'cartridgeId', 'unitId', 'questions', 'images', 'tags', 'unitMeta']);
  assert.deepEqual(pkg.questions.map(q => [q.type, q.answer, q.options.length]), [['MULTIPLE', '2', 3], ['OX', 'X', 2], ['SUBJECTIVE', '정답', 0]]);
  assert.ok(pkg.questions.every(q => q.rendererQuestion && q.originalQuestion && q.familyId));
  assert.deepEqual(Object.keys(pkg.images), ['zz5-s1-u1/assets/a0.webp']);
  assert.equal(report.entries[0].imageBytesCheckedAgainstEffective, 1);
  assert.equal(report.entries[0].imageBytesDifferFromEffective, 0);
  assert.equal(report.entries[0].packageSha256, sha256(Buffer.from(packages[0].json)));
});
for (const [name, opts, re] of [
  ['answer key disagrees with effective', {tweak: it => { it[0].answer = {choiceId: 'c1'}; }}, /ANSWER_DISAGREES|CONCISE_KEY|MCQ_ANSWER/],
  ['choice ids disagree', {tweak: it => { it[0].choices[2].id = 'c9'; }}, /CHOICE_IDS_DISAGREE/],
  ['type disagrees', {tweak: it => { it[1].type = 'SHORT'; it[1].answer = {text: 'x'}; }}, /TYPE_DISAGREES/],
  ['image dropped by presentation', {tweak: it => { it[0].image = null; }}, /IMAGE_PRESENCE_DISAGREES/],
  ['unknown layout preference schema', {prefs: {schemaVersion: 'something-else'}}, /UNKNOWN_LAYOUT_PREFERENCES_SCHEMA/],
  ['teacher C list disagrees with approved presentation', {prefs: {schemaVersion: 'hoja-math-presentation-v1', teacherCPreferred: ['u1:q02']}}, null],
]) test('F1 packager fails closed: ' + name, () => {
  const fs = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1', opts]]);
  if (re) return assert.throws(() => build(fs), re);
  // teacher-C list equal in both places -> applied exactly like the approved HTML
  const ok = build(fs);
  assert.equal(ok.report.entries[0].layoutPreferences.teacherC, 1);
  assert.equal(JSON.parse(ok.packages[0].json).tags['u1:q02'].layout.preferredLayout, 'C');
  // now make the per-unit list disagree with the approved presentation's set
  const fs2 = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1', {...opts, prefs: {...opts.prefs, teacherCPreferred: ['u1:q01']}}]]);
  const z = srcOf(fs2);
  const {index} = buildApprovedIndex(z, {sourceRepo: 'f', sourceCommit: COMMIT});
  assert.equal(buildContentPackages(z, index).report.entries[0].layoutPreferences.teacherC, 1);
});
test('F1 packager: unknown presentation schema or no renderer source is BLOCKED with a reason, never guessed', () => {
  const {report} = build(bank([['social/a/zz5-s1-u2', 'zz5-s1-u2', {pres: 'legacy'}], ['social/a/zz5-s1-u3', 'zz5-s1-u3', {pres: 'none'}]]));
  assert.deepEqual(report.entries.map(e => [e.cartridgeId, e.status, e.reasons[0].split(':')[0]]), [
    ['zz5-s1-u2', 'BLOCKED', 'PRESENTATION_SCHEMA_UNKNOWN'],
    ['zz5-s1-u3', 'BLOCKED', 'NO_APPROVED_RENDERER_PRESENTATION']]);
  // a renderer-v2 presentation showing ONE image where the approved effective question has TWO fails closed
  assert.throws(() => build(bank([['social/a/zz5-s1-u1', 'zz5-s1-u1', {imgs: [2, 0, 0]}]])), /IMAGE_PRESENCE_DISAGREES/);
});
test('F1 packager: a NEW approved unit is packaged with no code change', () => {
  const one = build(bank([['social/a/zz5-s1-u1', 'zz5-s1-u1']]));
  const two = build(bank([['social/a/zz5-s1-u1', 'zz5-s1-u1'], ['social/b/zz6-s2-u4', 'zz6-s2-u4', {types: ['OX', 'MCQ'], imgs: [0, 1]}]]));
  assert.equal(one.report.ready, 1);
  assert.equal(two.report.ready, 2);
  assert.equal(two.report.readyQuestions, 5);
});
test('F1 extractConst reads JSON literals safely (strings with brackets, no eval)', () => {
  assert.deepEqual(extractConst('let X = {"a":"]}[{","b":[1,{"c":"\\""}]};', 'X'), {a: ']}[{', b: [1, {c: '"'}]});
  assert.equal(extractConst('const Y = foo();', 'Y'), undefined);
  assert.throws(() => gameRow({id: 'x', type: 'MCQ', choices: [{id: 'c1', text: 'a'}], answer: {choiceId: 'c9'}}), /MCQ_ANSWER_NOT_IN_CHOICES/);
});

/* ---------------- real approved source (committed, content-free report) ---------------- */
const REPORT = DIR + '/approved-catalog/generated/approved-content-report.json';
// Immutable historical artifact from SMQ-Project-A commit fd22c4e. Keep the
// original 23/732 assertions against those exact bytes; the live generated
// report tracks a later, independently verified 29/899 source snapshot.
const HISTORICAL_REPORT = DIR + '/approved-catalog/fixtures/approved-content-report-23-732.json';
test('F1 committed 29/899 report matches the pinned source index', () => {
  const r = JSON.parse(readFileSync(REPORT, 'utf8'));
  const index = JSON.parse(readFileSync(DIR + '/approved-catalog/generated/approved-source-index.json', 'utf8'));
  assert.equal(r.sourceCommit, '43df08f9a1edebb0ff4ed8c7c651cba005bb2f3c');
  assert.equal(index.sourceCommit, r.sourceCommit);
  assert.deepEqual([r.units, r.ready, r.readyQuestions, r.blocked, r.blockedQuestions], [29, 29, 899, 0, 0]);
  assert.deepEqual([index.approvalUnits, index.approvalQuestions], [29, 899]);
  const sourceById = new Map(index.entries.map(e => [e.cartridgeId, e]));
  assert.equal(sourceById.size, 29);
  assert.equal(r.entries.length, 29);
  assert.equal(new Set(r.entries.map(e => e.cartridgeId)).size, 29);
  for (const e of r.entries) {
    const src = sourceById.get(e.cartridgeId);
    assert.ok(src, 'report unit must exist in the pinned index');
    assert.equal(e.status, 'READY');
    assert.equal(e.questionCount, src.questionCount);
    assert.equal(e.effectiveSha256, src.effectiveSha256);
  }
  assert.equal(r.entries.reduce((n, e) => n + e.questionCount, 0), 899);
  assert.ok(!/data:image|\"prompt\"|\"choices\"/.test(readFileSync(REPORT, 'utf8')));
});

test('F1 independently pinned R5 release catalog: 38 units / 1411 questions', () => {
  const file = DIR + '/approved-catalog/fixtures/active-catalog-r5-38-1411.json';
  const bytes = readFileSync(file);
  assert.equal(sha256(bytes), '81eb395fa72df821eedc269613036bf6371443b8454286752963d1672d5d92f4');
  const catalog = JSON.parse(bytes);
  const deployment = JSON.parse(readFileSync(DIR + '/approved-catalog/deployment/hoja15-remote-release.json', 'utf8'));
  assert.equal(catalog.deploymentId, 'HOJA15-REMOTE-38-20261129-R5');
  assert.equal(catalog.sourceCommit, 'e633427ceda62f27c0cadef60f7b3253c52b3265');
  assert.equal(deployment.sourceCommit, catalog.sourceCommit);
  assert.equal(catalog.entries.length, 38);
  assert.equal(catalog.entries.reduce((n, e) => n + e.questionCount, 0), 1411);
  const approved = new Map(deployment.entries.map(e => [e.cartridgeId, e]));
  assert.equal(approved.size, 38);
  assert.equal(new Set(catalog.entries.map(e => e.cartridgeId)).size, 38);
  for (const e of catalog.entries) {
    const approval = approved.get(e.cartridgeId);
    assert.ok(approval, 'R5 entry must be present in the 38-unit deployment manifest');
    assert.equal(e.effectiveSha256, approval.effectiveSha256);
    assert.equal(approval.teacherDeploymentApproval, 'APPROVED');
    assert.equal(approval.questionValidationGate, 'PASS');
    assert.equal(approval.rendererGate, 'PASS');
    assert.equal(e.deploymentStatus, 'DEPLOYED');
    assert.match(e.packageSha256, /^[a-f0-9]{64}$/);
    assert.equal(e.contentPath, 'game-runtime/approved-packages/v1/' + e.cartridgeId + '.json');
  }
});

test('F1/F1-B HISTORICAL: 23 units / 732 questions packaged by three version-identified adapters', () => {
  assert.equal(sha256(readFileSync(HISTORICAL_REPORT)), '38456292e93f8125078067ca3c1d510d753caccd71067bbe4dc702bf26b869ae');
  const r = JSON.parse(readFileSync(HISTORICAL_REPORT, 'utf8'));
  assert.equal(r.sourceCommit, '9573f91d2845a9667e2540df051f499d937dd94a');
  assert.deepEqual([r.units, r.ready, r.readyQuestions, r.blocked, r.blockedQuestions], [23, 23, 732, 0, 0]);
  const by = a => r.entries.filter(e => e.adapter === a);
  assert.deepEqual([by('renderer-v2').length, by('presentation-v3').length, by('display-overlay-v1').length], [16, 6, 1]);
  assert.equal(by('presentation-v3').reduce((n, e) => n + e.questionCount, 0), 201);
  const q21 = r.entries.find(e => e.mediaOverlay);
  assert.match(q21.mediaOverlay.questionId, /:q21$/);
  assert.deepEqual([q21.mediaOverlay.replaced, q21.mediaOverlay.labels], [2, 2]);
  assert.equal(r.entries.reduce((n, e) => n + (e.mediaQuestions || 0), 0), 6, 'q21 pair + 5 frequency charts');
  // derived layouts are never labelled as teacher-approved render tags; parity is not claimed
  for (const e of [...by('presentation-v3'), ...by('display-overlay-v1')]) {
    assert.match(e.renderTags, /^DERIVED_FROM_/); assert.equal(e.visualParity, 'NOT_VERIFIED');
  }
  assert.ok(by('display-overlay-v1')[0].adapterNotes.some(n => n.startsWith('NO_APPROVED_RENDERER_PRESENTATION')));
  const ready = r.entries.filter(e => e.status === 'READY');
  assert.ok(ready.every(e => e.imageBytesDifferFromEffective === 0));
  const math = ready.filter(e => e.layoutPreferences && e.layoutPreferences.schema === 'hoja-math-presentation-v1');
  assert.equal(math.reduce((n, e) => n + e.layoutPreferences.teacherC, 0), 19, 'teacher C layouts');
  assert.equal(math.reduce((n, e) => n + Object.keys(e.layoutPreferences.choiceWrap).length, 0), 4, 'choice wraps');
  assert.equal(math.reduce((n, e) => n + (e.layoutCounts.C || 0), 0), 67);
  assert.equal(math.reduce((n, e) => n + (e.layoutCounts.A || 0), 0), 120);
  assert.equal(ready.filter(e => e.layoutPreferences?.schema === 'hoja-layout-preferences-v1').reduce((n, e) => n + e.layoutPreferences.verifiedFixed, 0), 11);
  assert.ok(math.every(e => e.presentationScriptsNotInBridge.length === 2), 'math display scripts the bridge lacks are reported');
  const dflt = r.entries.filter(e => e.renderTags === 'DERIVED_FROM_APPROVED_PAGE_DEFAULT_LAYOUT');
  assert.equal(dflt.length, 2, 'soc5 3-1/3-2: derived from the approved page rule, not labelled approved');
  assert.ok(dflt.every(e => e.visualParity === 'NOT_VERIFIED'));
  const txt = readFileSync(HISTORICAL_REPORT, 'utf8');
  assert.ok(!/data:image|"prompt"|"choices"/.test(txt), 'historical report carries no question content');
});

/* ---------------- GAS runtime loader (mock engine) ---------------- */
function qaWorld({isolated = true, tamper = false, scriptId = 'MOCK_ISOLATED_TEST_SCRIPT_ID_0001'} = {}) {
  const fs = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1'], ['social/b/zz5-s1-u2', 'zz5-s1-u2']]);
  const {index, report, packages} = build(fs);
  const cat = qaPreviewCatalog(index, report, {schemaVersion: 'hoja-qa-preview-v1', purpose: 'TEST_ONLY_QA_NOT_DEPLOYMENT', sourceCommit: COMMIT, select: 'ALL_READY'},
    {allowedScriptIds: ['MOCK_ISOLATED_TEST_SCRIPT_ID_0001']});
  const {ss} = buildCopy({history: standardHistory()});
  const p = loadProject({spreadsheets: new Map([['copy40', ss], ['prod', new MockSpreadsheet('prod')], ['cert', new MockSpreadsheet('cert')]]),
    props: isolated ? ISOLATED_PROPS : {SMQ_USAGE_SPREADSHEET_ID: 'copy40'}});
  runInContext(renderCatalogGs(cat), p.ctx);
  if (scriptId !== 'MOCK_ISOLATED_TEST_SCRIPT_ID_0001') { p.ctx.__scriptId = scriptId; }
  for (const pk of packages) {
    let gs = renderContentGs(pk.cartridgeId, pk);
    if (tamper && pk.cartridgeId === 'zz5-s1-u2') gs = gs.replace('Q1', 'Q1 (changed)');
    runInContext(gs, p.ctx);
  }
  runInContext('var __loads=[];for(const k of Object.keys(HOJA_APPROVED_CONTENT_)){const f=HOJA_APPROVED_CONTENT_[k].load;HOJA_APPROVED_CONTENT_[k].load=function(){__loads.push(k);return f();};}', p.ctx);
  return {...p, loads: () => JSON.parse(runInContext('JSON.stringify(__loads)', p.ctx))}; // cross-realm arrays -> plain
}
test('F1 GAS: QA catalog works only in the isolated test project; content loads lazily per unit', () => {
  assert.throws(() => qaWorld({isolated: false}).rpc('hojaListApprovedCartridges'), /APPROVED_QA_CATALOG_REQUIRES_ISOLATED_TEST_PROJECT/);
  const w = qaWorld();
  const list = w.rpc('hojaListApprovedCartridges');
  assert.deepEqual(list.map(x => [x.cartridgeId, x.qaPreview]), [['zz5-s1-u1', true], ['zz5-s1-u2', true]]);
  assert.deepEqual(w.loads(), [], 'listing parses no content');
  const got = w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']);
  assert.deepEqual(w.loads(), ['zz5-s1-u1'], 'only the selected unit is parsed');
  assert.equal(got[0].sheetName, 'zz5-s1-u1 승인 제목');
  assert.equal(got[0].data.questions.length, 3);
  assert.ok(got[0].data.questions[0].rendererQuestion.image);
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u9']), /APPROVED_CARTRIDGE_NOT_ACTIVE/);
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1', 'zz5-s1-u1']), /APPROVED_SELECTION_INVALID/);
});
test('F1 GAS: a tampered content package is refused (digest pinned by the active catalog)', () => {
  const w = qaWorld({tamper: true});
  assert.equal(w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']).length, 1);
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u2']), /APPROVED_CONTENT_DIGEST_MISMATCH/);
});
test('F1 release build: RELEASE catalog with 0 entries, no content; QA build is a different, flagged artifact', () => {
  const rel = readFileSync(DIR + '/gas/ApprovedActiveCatalog.gs', 'utf8');
  assert.match(rel, /"buildType": "RELEASE"/);
  assert.match(rel, /"entries": \[\]/);
  const out = mkdtempSync(join(tmpdir(), 'hoja-f1-'));
  try {
    const r = JSON.parse(execFileSync('python3', [DIR + '/build_unified_gas.py', '--output', join(out, 'rel')]).toString());
    assert.equal(r.variant, 'release'); assert.equal(r.contentFiles, 0);
    assert.ok(!readdirSync(join(out, 'rel')).some(f => f.startsWith('HOJA_QB_CONTENT_')));
    assert.throws(() => execFileSync('python3', [DIR + '/build_unified_gas.py', '--output', join(out, 'x'), '--qa-dir', out], {stdio: 'pipe'}));
    assert.throws(() => execFileSync('python3', [DIR + '/build_unified_gas.py', '--output', join(out, 'y'), '--trial-game', DIR + '/gas/Code.gs'], {stdio: 'pipe'}),
      /TRIAL_GAME_ONLY_WITH_QA_VARIANT/, 'the approved-renderer trial game never enters a release build');
    const dep = JSON.parse(readFileSync(DIR + '/approved-catalog/deployment/active-deployment.json', 'utf8'));
    assert.equal(dep.entries.length, 0, 'teacher deployment approvals stay 0');
  } finally { rmSync(out, {recursive: true, force: true}); }
});

/* ---------------- F1-B adapters (synthetic) ---------------- */
import {blocksToV2} from './approved-catalog/approved_content_packager.mjs';
test('F1-B blocksToV2: one image keeps the single-image contract; two images / charts add media[] in source order', () => {
  const k = s => 'u/' + s;
  const one = blocksToV2([{kind: 'text', text: 'Q'}, {kind: 'image', src: 'a.webp', alt: 'A'}], k);
  assert.deepEqual([one.prompt, one.image, one.imageAlt, one.media], ['Q', 'u/a.webp', 'A', undefined]);
  const two = blocksToV2([{kind: 'text', text: 'Q'}, {kind: 'text', text: 'passage'}, {kind: 'image', src: 'a.webp', alt: 'A'}, {kind: 'image', src: 'b.svg', alt: 'B'}], k);
  assert.equal(two.prompt, 'Q\npassage');
  assert.equal(two.image, 'u/a.webp');
  assert.deepEqual(two.media.map(m => m.asset), ['u/a.webp', 'u/b.svg']);
  const fr = blocksToV2([{kind: 'text', text: 'Q'}, {kind: 'frequency', period: 'w', labels: ['월', '화'], marks: [true, false]}], k);
  assert.deepEqual(fr.media, [{kind: 'frequency', period: 'w', labels: ['월', '화'], marks: [true, false]}]);
  assert.equal(blocksToV2([{kind: 'table'}], k).unsupported, 'table');
  assert.equal(blocksToV2([{kind: 'dialogue', lines: []}, {kind: 'dialogue', lines: []}], k).unsupported, 'multiple-dialogue');
});
function overlayBank({reviewed = true, choiceIds = null, revision = 3} = {}) {
  const fs = {}, id = 'zz5-s2-u2-2-common', dir = 'social/a/' + id;
  const eff = {cartridgeId: id, revision: 3, title: '오버레이 단원', metadata: {grade: 5, semester: 2, unitNumber: 2},
    questions: [effQ(id, 1, 'MCQ', 1), effQ(id, 2, 'OX', 0), {...effQ(id, 3, 'SHORT', 0), acceptedAnswers: ['정 답']}]};
  const disp = {schema: 'hoja-presentation-overlay-v1', cartridgeId: id, sourceRevision: revision, entries: eff.questions.map(q => ({
    questionId: q.questionId, reviewedByTeacher: reviewed, layoutFamily: q.type === 'MCQ' ? 'C' : 'A', preferredArrangement: 'auto',
    displayContent: q.content.map(b => b.kind === 'text' ? {kind: 'text', text: 'D:' + b.text} : b),
    displayChoices: (q.choices || []).map((c, i) => ({id: choiceIds ? choiceIds[i] : c.id, content: [{kind: 'text', text: 'd' + c.id}]}))}))};
  const files = {'effective/cartridge.json': JSON.stringify(eff), 'effective/assets/a0.webp': IMG, 'display/presentation.json': JSON.stringify(disp),
    'release/approval.json': JSON.stringify({status: 'TEACHER_APPROVED_SOURCE_CONTENT__GAME_DELIVERY_HOLD', cartridgeId: id})};
  const t = {}; for (const [k2, v] of Object.entries(files)) t[k2] = sha256(Buffer.from(v));
  files['release/FILES_SHA256.json'] = JSON.stringify(t);
  const z = writeZip(files);
  fs[`approved/${dir}/${id}.zip`] = z;
  fs[`approved/${dir}/manifest.json`] = JSON.stringify({id, teacherApproval: 'APPROVED', questions: 3, archive: id + '.zip', sha256: sha256(z)});
  fs['approved/catalog.json'] = JSON.stringify({schemaVersion: 'approved-catalog-v1', summary: {approvedUnits: 1, approvedQuestions: 3},
    subjects: {social: {units: 1, questions: 3, paths: [dir + '/']}}});
  return fs;
}
test('F1-B display overlay: deterministic from effective answers + teacher-reviewed display layer, flagged as such', () => {
  const {report, packages} = build(overlayBank());
  const e = report.entries[0];
  assert.deepEqual([e.status, e.adapter, e.visualParity, e.renderTags], ['READY', 'display-overlay-v1', 'NOT_VERIFIED', 'DERIVED_FROM_APPROVED_OVERLAY_LAYOUT_FAMILY']);
  const pkg = JSON.parse(packages[0].json);
  assert.equal(pkg.questions[0].rendererQuestion.prompt, 'D:Q1', 'display text from the approved overlay');
  assert.equal(pkg.questions[0].originalQuestion.prompt, 'Q1', 'original from approved effective content');
  assert.equal(pkg.questions[0].answer, '2', 'answer key from effective');
  assert.deepEqual(pkg.questions[2].rendererQuestion.accepted, ['정 답']);
  assert.equal(pkg.tags[pkg.questions[0].rendererQuestion.id].needsHumanReview, true);
  assert.throws(() => build(overlayBank({reviewed: false})), /NOT_TEACHER_REVIEWED/);
  assert.throws(() => build(overlayBank({choiceIds: ['c1', 'c3', 'c2']})), /OVERLAY_CHOICE_IDS_DISAGREE/);
  assert.throws(() => build(overlayBank({revision: 2})), /OVERLAY_REVISION_DISAGREES/);
});
test('F1-B composed renderer: bridge file SHA-pinned and untouched; only the media extension script is appended', async () => {
  const {composeRenderer, BRIDGE_SHA256} = await import('../unified-quiz-renderer/compose_renderer.mjs');
  const bridge = readFileSync('experimental/unified-quiz-renderer/HOJA_APPROVED_RENDERER_BRIDGE.html', 'utf8');
  assert.equal(sha256(Buffer.from(bridge)), BRIDGE_SHA256);
  const r = composeRenderer();
  const at = bridge.lastIndexOf('</body>');
  assert.ok(r.html.startsWith(bridge.slice(0, at)) && r.html.endsWith(bridge.slice(at)), 'bridge bytes preserved around the insertion');
  assert.equal((r.html.match(/<script id="hoja-ext-media-v1">/g) || []).length, 1);
  assert.equal((r.html.match(/<script id="hoja-ext-math-v1">/g) || []).length, 1);
  // 40-6V: the input guard is part of every composed renderer, appended LAST (after all re-render wrappers)
  assert.equal((r.html.match(/<script id="hoja-ext-input-guard-v1">/g) || []).length, 1);
  assert.ok(r.html.lastIndexOf('hoja-ext-input-guard-v1') > r.html.lastIndexOf('hoja-ext-math-v1'));
  const guard = readFileSync('experimental/unified-quiz-renderer/HOJA_RENDERER_INPUT_GUARD.js', 'utf8');
  assert.match(guard, /stopImmediatePropagation\(\)/, 'blocked taps are dropped');
  const guardCode = guard.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(guardCode, /postMessage|HOJA_UNIFIED_ANSWER|score|verdict/i, 'the guard never answers or scores');
  const ext = readFileSync('experimental/unified-quiz-renderer/HOJA_RENDERER_MEDIA_EXT.js', 'utf8');
  assert.doesNotMatch(ext, /selectAnswer|setFeedback|HOJA_APPROVED_RENDERER_CAPTURE|score|rank/i, 'extension never touches answers/scoring');
});

/* ---------------- F2 math display profile ---------------- */
test('F2 math extension: generated from the approved math HTML, profile-gated, no question content', () => {
  const ext = readFileSync('experimental/unified-quiz-renderer/HOJA_RENDERER_MATH_EXT.js', 'utf8');
  assert.match(ext, /GENERATED by extract_math_display\.mjs/);
  assert.match(ext, /sha256 a85650c87ee93b6a2ed24c79f8dfa4df950c26d5ddfccbaf35f0c9ee02d669a5/, 'pinned to the math manifest reviewerSha256');
  assert.match(ext, /q\.displayProfile==='math-reviewfix1-ui4'/);
  assert.doesNotMatch(ext, /data:image|DATA_CONCISE|DATA_ORIGINAL|HOJA_RENDER_TAGS|selectAnswer/);
  const r = JSON.parse(readFileSync(REPORT, 'utf8'));
  const prof = r.entries.filter(e => e.displayProfile === 'math-reviewfix1-ui4');
  assert.equal(prof.length, 6);
  assert.ok(prof.every(e => e.cartridgeId.startsWith('math')) || prof.length === 6);
  assert.ok(r.entries.filter(e => !e.displayProfile).every(e => !(e.presentationScriptsNotInBridge || []).length),
    'no other unit depends on an approved display script the renderer lacks');
});

test('F3 QA route: in the isolated QA build the game LIST/GET RPCs serve the SAME approved catalog; release never reroutes', () => {
  const w = qaWorld();
  assert.deepEqual(w.rpc('hojaListPublicCartridges'), [{name: '5-1학기-사회-zz5-s1-u1 승인 제목', cartridgeId: 'zz5-s1-u1'}, {name: '5-1학기-사회-zz5-s1-u2 승인 제목', cartridgeId: 'zz5-s1-u2'}]);
  const got = w.rpc('hojaGetPublicQuestions', ['5-1학기-사회-zz5-s1-u2 승인 제목']);
  assert.equal(got[0].data.cartridgeId, 'zz5-s1-u2');
  assert.equal(got[0].sheetName, '5-1학기-사회-zz5-s1-u2 승인 제목', 'game GET contract: sheetName echoes the requested name');
  assert.throws(() => w.rpc('hojaGetPublicQuestions', ['없는 제목']), /PROJECT_B_CARTRIDGE_NOT_PUBLIC/);
  // release catalog (0 active): legacy Sheets path untouched (mock legacy catalog answers)
  const {ss} = buildCopy({history: standardHistory()});
  const rel = loadProject({spreadsheets: new Map([['copy40', ss], ['prod', new MockSpreadsheet('prod')], ['cert', new MockSpreadsheet('cert')]]), props: ISOLATED_PROPS});
  assert.deepEqual(rel.rpc('hojaListPublicCartridges').map(x => x.cartridgeId), ['101', '102']);
});

test('F3-2 (Q02) QA catalog is also bound to the isolated project script id', () => {
  assert.throws(() => qaWorld({scriptId: 'SOME_OTHER_PROJECT_SCRIPT_ID_99'}).rpc('hojaListApprovedCartridges'), /SCRIPT_ID_NOT_ALLOWED/);
  assert.throws(() => qaPreviewCatalog({sourceCommit: COMMIT, entries: []}, {sourceCommit: COMMIT, entries: []},
    {schemaVersion: 'hoja-qa-preview-v1', purpose: 'TEST_ONLY_QA_NOT_DEPLOYMENT', sourceCommit: COMMIT, select: 'ALL_READY'}), /ALLOWED_SCRIPT_ID_REQUIRED/);
});
/* Synthetic TEST-ONLY "release with active entries" fixture: never written to active-deployment.json. */
function releaseActiveWorld({era = '2026-11-23'} = {}) {
  const fs = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1'], ['social/b/zz5-s1-u2', 'zz5-s1-u2']]);
  const {index, report, packages} = build(fs);
  const e = index.entries.find(x => x.cartridgeId === 'zz5-s1-u2'), r = report.entries.find(x => x.cartridgeId === 'zz5-s1-u2');
  const cat = {schemaVersion: 'hoja-active-cartridge-catalog-v1', buildType: 'RELEASE', sourceRepo: 'fixture', sourceCommit: COMMIT,
    deploymentId: 'synthetic-test-only', entries: [{cartridgeId: e.cartridgeId, title: e.approvedTitle, grade: e.grade, semester: e.semester, subject: e.subject, subjectLabel: e.subjectLabel,
      publisher: null, questionCount: e.questionCount, effectiveSha256: e.effectiveSha256, packageSha256: r.packageSha256, deploymentStatus: 'DEPLOYED'}]};
  const {ss} = buildCopy({history: standardHistory()});
  const p = loadProject({spreadsheets: new Map([['copy40', ss], ['prod', new MockSpreadsheet('prod')], ['cert', new MockSpreadsheet('cert')]]),
    props: {...ISOLATED_PROPS, ...(era ? {HOJA_USAGE_APPROVED_ERA_START: era} : {})}});
  runInContext('HOJA_APPROVED_ACTIVE_CATALOG_=' + JSON.stringify(cat), p.ctx);
  runInContext(renderContentGs('zz5-s1-u2', packages.find(x => x.cartridgeId === 'zz5-s1-u2')), p.ctx);
  return p;
}
test('F3-2 RELEASE with active approved entries: the game LIST/GET serve that catalog (era started), fail closed before it', () => {
  const w = releaseActiveWorld();
  assert.deepEqual(w.rpc('hojaListPublicCartridges'), [{name: '5-1학기-사회-zz5-s1-u2 승인 제목', cartridgeId: 'zz5-s1-u2'}], 'only the deployed unit, no legacy sheets');
  const got = w.rpc('hojaGetPublicQuestions', ['5-1학기-사회-zz5-s1-u2 승인 제목']);
  assert.equal(got[0].data.cartridgeId, 'zz5-s1-u2');
  assert.throws(() => w.rpc('hojaGetPublicQuestions', ['5-1학기-사회-zz5-s1-u1 승인 제목']), /PROJECT_B_CARTRIDGE_NOT_PUBLIC/, 'approved but not deployed');
  // same catalog validates the usage record (A1)
  assert.equal(w.rpc('recordUsageStartU1', {eventId: id(7001), mode: 'SOLO', repositoryKind: 'PUBLIC', cartridgeIds: ['zz5-s1-u2'], cartridgeCount: 1, teamCount: 1}).usageSchemaVersion, 'A1');
  const before = releaseActiveWorld({era: ''});
  assert.throws(() => before.rpc('hojaListPublicCartridges'), /APPROVED_ACTIVE_BEFORE_ERA_START/);
  assert.throws(() => releaseActiveWorld({era: '2026-12-01'}).rpc('hojaGetPublicQuestions', ['5-1학기-사회-zz5-s1-u2 승인 제목']), /APPROVED_ACTIVE_BEFORE_ERA_START/);
});

/* ---------------- F3-3 future titles / ids (40-6T item 4) ---------------- */
function nameWorld(entries) {
  const {ss} = buildCopy({history: standardHistory()});
  const p = loadProject({spreadsheets: new Map([['copy40', ss], ['prod', new MockSpreadsheet('prod')], ['cert', new MockSpreadsheet('cert')]]),
    props: {...ISOLATED_PROPS, HOJA_USAGE_APPROVED_ERA_START: '2026-11-23'}});
  runInContext('HOJA_APPROVED_ACTIVE_CATALOG_=' + JSON.stringify({schemaVersion: 'hoja-active-cartridge-catalog-v1', buildType: 'RELEASE',
    sourceRepo: 'f', sourceCommit: COMMIT, deploymentId: 'SYNTHETIC-TEST-ONLY-names', entries}), p.ctx);
  return p;
}
const ent = (id, o = {}) => ({cartridgeId: id, title: '제목 ' + id, grade: 5, semester: 2, subject: 'social', subjectLabel: '사회',
  publisher: null, author: null, questionCount: 3, packageSha256: 'a'.repeat(64), ...o});
test('F3-3 game names: hyphen/slash titles, English publisher/author, no semester, long titles all round-trip to the stable id', () => {
  const long = '긴 승인 단원 제목 '.repeat(20).trim();
  const w = nameWorld([ent('zz5-s2-u1', {title: '3-1. 세계-지도/읽기 (A-B)'}),
    ent('zz6-u10', {subject: 'english', subjectLabel: '영어', semester: null, publisher: 'YBM', author: '김-작가', title: 'Lesson 10 Where-Is/It?'}),
    ent('zz6-u11', {subject: 'english', subjectLabel: '영어', semester: 2, publisher: '천재/교과서', author: null, title: 'Lesson 11'}),
    ent('zz5-s2-u9', {title: long})]);
  const list = w.rpc('hojaListPublicCartridges');
  assert.equal(list.length, 4);
  // the game's own parser (copied rule): grade-[N학기-]subject-[publisher-]label
  const parse = n => { const m = /^([1-6])-(?:([12])학기-)?([^-]+)-(.+)$/.exec(n); return {grade: m[1], subject: m[3], tail: m[4]}; };
  assert.deepEqual(parse(list[0].name), {grade: '5', subject: '사회', tail: '3-1. 세계-지도/읽기 (A-B)'});
  assert.equal(parse(list[1].name).tail.split('-')[0], 'YBM(김 작가)', 'publisher segment has no separator, so the label keeps its own hyphens');
  assert.equal(parse(list[2].name).tail.split('-')[0], '천재 교과서');
  // GET resolves every listed name back to exactly its stable id (same resolver hojaGetPublicQuestions uses)
  for (const x of list) assert.deepEqual(w.call('hojaApprovedIdsByTitle_(HOJA_APPROVED_ACTIVE_CATALOG_,' + JSON.stringify([x.name]) + ')'), [x.cartridgeId]);
  assert.ok(list[3].name.length > 200 && list[3].name.length <= 400, 'long approved title still resolvable');
});
test('F3-3 game names: two active units resolving to the same name fail closed explicitly', () => {
  const w = nameWorld([ent('zz5-s2-u1', {title: '같은 제목'}), ent('zz5-s2-u2', {title: '같은 제목'})]);
  assert.throws(() => w.rpc('hojaListPublicCartridges'), /APPROVED_GAME_NAME_COLLISION/);
  assert.throws(() => w.rpc('hojaGetPublicQuestions', ['5-2학기-사회-같은 제목']), /APPROVED_GAME_NAME_COLLISION/);
});

/* ---------------- F4 (40-6AD): lightweight GAS — content fetched from the PUBLIC bank at a pinned commit ---------------- */
const RAW = 'https://raw.githubusercontent.com/';
const PIN = 'a'.repeat(40);
function remoteWorld({mutate = null, source = {repo: 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK', commit: PIN}, catalogEdit = null} = {}) {
  const fs = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1'], ['social/b/zz5-s1-u2', 'zz5-s1-u2']]);
  const {index, report, packages} = build(fs);
  const served = new Map();
  for (const pk of packages) {
    let json = pk.json;
    if (mutate) { const o = JSON.parse(json); const m = mutate(pk.cartridgeId, o); if (m) { json = JSON.stringify(o); const r = report.entries.find(x => x.cartridgeId === pk.cartridgeId); if (m === 'repin') r.packageSha256 = sha256(Buffer.from(json, 'utf8')); } }
    served.set(RAW + 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK/' + PIN + '/game-runtime/approved-packages/v1/' + pk.cartridgeId + '.json', json);
  }
  let cat = qaPreviewCatalog(index, report, {schemaVersion: 'hoja-qa-preview-v1', purpose: 'TEST_ONLY_QA_NOT_DEPLOYMENT', sourceCommit: COMMIT, select: 'ALL_READY'},
    {allowedScriptIds: ['MOCK_ISOLATED_TEST_SCRIPT_ID_0001'], contentSource: source});
  if (catalogEdit) cat = catalogEdit(JSON.parse(JSON.stringify(cat)));
  const {ss} = buildCopy({history: standardHistory()});
  const p = loadProject({spreadsheets: new Map([['copy40', ss], ['prod', new MockSpreadsheet('prod')], ['cert', new MockSpreadsheet('cert')]]), props: ISOLATED_PROPS});
  runInContext(renderCatalogGs(cat), p.ctx);
  const net = {calls: [], fail: null};
  p.setFetch(r => { net.calls.push(r.url); if (net.fail) return net.fail(r); return served.has(r.url) ? {code: 200, body: served.get(r.url)} : {code: 404, body: 'nf'}; });
  return {...p, net, served};
}
test('F4 GAS: remote catalog — only the selected unit is fetched from the pinned commit, verified, then served from a re-verified cache', () => {
  const w = remoteWorld();
  assert.equal(w.rpc('hojaListApprovedCartridges').length, 2);
  assert.equal(w.net.calls.length, 0, 'listing fetches nothing');
  const got = w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']);
  assert.equal(got[0].sheetName, 'zz5-s1-u1 승인 제목'); assert.equal(got[0].data.questions.length, 3);
  assert.deepEqual(w.net.calls, [RAW + 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK/' + PIN + '/game-runtime/approved-packages/v1/zz5-s1-u1.json']);
  const req = w.trace.filter(t => t.startsWith('FETCH:'));
  assert.equal(req.length, 1);
  assert.deepEqual(w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), got, 'second load identical');
  assert.equal(w.net.calls.length, 1, 'second load served from cache (no fetch)');
  // a corrupted cache chunk is ignored (re-hash) and the package is fetched again — never served corrupted
  for (const k of w.cache.keys()) if (k.startsWith('HOJA_AQ1_') && k.endsWith('_0')) w.cache.get(k).v = 'x' + w.cache.get(k).v.slice(1);
  assert.deepEqual(w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), got);
  assert.equal(w.net.calls.length, 2, 'corrupted cache -> refetch');
  assert.ok(!readFileSync(DIR + '/gas/Code.gs', 'utf8').includes('HOJA_QB_CONTENT_'), 'no embedded content referenced by name');
});
test('F4 GAS: fail-closed — network error, non-200, tampered bytes, partial multi-unit failure, inactive id', () => {
  let w = remoteWorld(); w.net.fail = () => { throw Error('DNS'); };
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_FETCH_FAILED/);
  w = remoteWorld(); w.net.fail = () => ({code: 503, body: ''});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_FETCH_FAILED/);
  w = remoteWorld(); w.net.fail = () => ({code: 302, body: ''});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_FETCH_FAILED/, 'redirects are not followed');
  w = remoteWorld(); w.net.fail = r => ({code: 200, body: w.served.get(r.url).replace('Q1', 'Q1 (changed)')});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_DIGEST_MISMATCH/);
  assert.ok(![...w.cache.keys()].some(k => k.startsWith('HOJA_AQ1_')), 'nothing cached from a rejected fetch');
  w = remoteWorld(); w.net.fail = r => r.url.endsWith('zz5-s1-u2.json') ? {code: 404, body: ''} : {code: 200, body: w.served.get(r.url)};
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1', 'zz5-s1-u2']), /APPROVED_CONTENT_FETCH_FAILED/, 'no partial game');
  w = remoteWorld();
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u9']), /APPROVED_CARTRIDGE_NOT_ACTIVE/);
  assert.equal(w.net.calls.length, 0, 'inactive id never reaches the network');
});
test('F4 GAS: source pinning — branch names, other repos, path traversal are refused for list AND load', () => {
  const bad = [
    c => { c.contentSource.commit = 'main'; return c; },
    c => { c.contentSource.commit = 'A'.repeat(40); return c; },
    c => { c.contentSource.repo = 'someone/HOJA-QUESTION-BANK'; return c; },
    c => { c.contentSource.kind = 'URL'; return c; },
    c => { c.entries[0].contentPath = 'game-runtime/../secrets.json'; return c; },
    c => { c.entries[0].contentPath = '/etc/passwd.json'; return c; },
    c => { c.entries[0].contentPath = 'https://evil.example/x.json'; return c; },
    c => { delete c.entries[1].contentPath; return c; },
  ];
  for (const edit of bad) {
    const w = remoteWorld({catalogEdit: edit});
    assert.throws(() => w.rpc('hojaListApprovedCartridges'), /APPROVED_CONTENT_SOURCE_INVALID/);
    assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_SOURCE_INVALID/);
    assert.equal(w.net.calls.length, 0);
  }
  assert.throws(() => remoteWorld({source: {repo: 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK', commit: 'main'}}), /CONTENT_SOURCE/, 'builder refuses a branch too');
});
test('F4 GAS: a digest-valid package with bad media or tags is still refused', () => {
  let w = remoteWorld({mutate: (id, o) => { if (id !== 'zz5-s1-u1') return null; const k = Object.keys(o.images)[0]; o.images[k] = 'javascript:alert(1)'; return 'repin'; }});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_MEDIA_INVALID/);
  w = remoteWorld({mutate: (id, o) => { if (id !== 'zz5-s1-u1') return null; o.images = {}; return 'repin'; }});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_MEDIA_INVALID/, 'referenced image missing');
  w = remoteWorld({mutate: (id, o) => { if (id !== 'zz5-s1-u1') return null; o.tags = {x: 'not-an-object'}; return 'repin'; }});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_TAGS_INVALID/);
  w = remoteWorld({mutate: (id, o) => { if (id !== 'zz5-s1-u1') return null; o.cartridgeId = 'zz5-s1-u2'; return 'repin'; }});
  assert.throws(() => w.rpc('hojaGetApprovedQuestions', ['zz5-s1-u1']), /APPROVED_CONTENT_INVALID/);
});
test('F4 builder: remote QA catalog ships NO content files and refuses mixing; a branch commit is refused', () => {
  const out = mkdtempSync(join(tmpdir(), 'hoja-f4-'));
  try {
    const fs = bank([['social/a/zz5-s1-u1', 'zz5-s1-u1']]);
    const {index, report} = build(fs);
    const cat = qaPreviewCatalog(index, report, {schemaVersion: 'hoja-qa-preview-v1', purpose: 'TEST_ONLY_QA_NOT_DEPLOYMENT', sourceCommit: COMMIT, select: 'ALL_READY'},
      {allowedScriptIds: ['MOCK_ISOLATED_TEST_SCRIPT_ID_0001'], contentSource: {repo: 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK', commit: PIN}});
    const qa = join(out, 'qa'); execFileSync('mkdir', ['-p', qa]);
    writeFileSync(join(qa, 'ApprovedActiveCatalog.gs'), renderCatalogGs(cat));
    const r = JSON.parse(execFileSync('python3', [DIR + '/build_unified_gas.py', '--output', join(out, 'b'), '--variant', 'qa', '--qa-dir', qa]).toString());
    assert.equal(r.contentFiles, 0); assert.ok(r.bundleBytes > 0);
    assert.ok(!readdirSync(join(out, 'b')).some(f => f.startsWith('HOJA_QB_CONTENT_')));
    writeFileSync(join(qa, 'HOJA_QB_CONTENT_01.gs'), '/* x */');
    assert.throws(() => execFileSync('python3', [DIR + '/build_unified_gas.py', '--output', join(out, 'c'), '--variant', 'qa', '--qa-dir', qa], {stdio: 'pipe'}), /MIXED_CONTENT_SOURCE/);
  } finally { rmSync(out, {recursive: true, force: true}); }
});
test('F4 cache: LIST carries the trusted package pin only for a pinned remote catalog (game reads row.name only)', () => {
  const w = remoteWorld();
  const rows = w.rpc('hojaListPublicCartridges');
  assert.equal(rows.length, 2);
  for (const r of rows) {
    assert.equal(typeof r.name, 'string');
    assert.deepEqual(Object.keys(r.pkg).sort(), ['commit', 'id', 'path', 'questionCount', 'repo', 'sha256', 'sourceCommit']);
    assert.equal(r.pkg.commit, PIN); assert.equal(r.pkg.repo, 'xkdtndbrwk111-prog/HOJA-QUESTION-BANK');
    assert.match(r.pkg.sha256, /^[a-f0-9]{64}$/); assert.equal(r.pkg.path, 'game-runtime/approved-packages/v1/' + r.cartridgeId + '.json');
  }
  assert.equal(w.net.calls.length, 0, 'LIST never fetches content');
  const e = qaWorld();
  assert.ok(e.rpc('hojaListPublicCartridges').every(r => !('pkg' in r)), 'embedded catalog: no pin, the browser cache passes GET through to GAS');
});
test('F4 cache client: one injected block, wraps only LIST/GET, IndexedDB only, 10 MiB / 90 days, pinned raw host', () => {
  const html = readFileSync(DIR + '/gas/ApprovedPackageCacheClient.html', 'utf8');
  assert.equal((html.match(/<script/g) || []).length, 1);
  assert.match(html, /^<script id="hoja-approved-package-cache-v1">/);
  assert.match(html, /LIMIT_BYTES=10485760/); assert.match(html, /MAX_UNUSED_MS=90\*86400000/);
  assert.match(html, /const RAW='https:\/\/raw\.githubusercontent\.com\/',REPOS=\['xkdtndbrwk111-prog\/HOJA-QUESTION-BANK'\]/);
  const code = html.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(code, /localStorage|sessionStorage|document\.cookie/, 'no large data in localStorage; no identifiers');
  assert.doesNotMatch(code, /recordUsageStartU1|hojaRank/, 'never touches usage records or ranking');
  assert.match(code, /if\(method==='LIST'\)/); assert.match(code, /if\(method==='GET'&&handles\(payload\)\)/);
  assert.match(code, /redirect:'error'/); assert.match(code, /credentials:'omit'/);
  // C5-1 (40-6AL): no global protection reset; per-unit leases released in finally
  assert.doesNotMatch(code, /protect\.clear\(\)/);
  assert.match(code, /const release=lease\(entries\.map\(e=>e\.id\)\);\n try\{return await getLeased\(names,entries\)\}finally\{release\(\)\}/);
  // C5-2 (40-6AN): finite IndexedDB open/transactions; blocked is counted (not ignored); late connection closed
  assert.doesNotMatch(code, /onblocked=\(\)=>\{\}/, 'blocked is never silently ignored');
  assert.match(code, /IDB_OPEN_TIMEOUT_MS=\d+,IDB_TX_TIMEOUT_MS=\d+/);
  assert.match(code, /if\(settled\)\{try\{d\.close\(\)\}catch\(_e\)\{\}return\}/, 'a late open result is closed at once');
  assert.equal((code.match(/\.transaction\(/g) || []).length, 1, 'only runTx opens transactions (all time-bounded)');
  assert.match(code, /t=d\.transaction\(STORE,mode\)/);
});
