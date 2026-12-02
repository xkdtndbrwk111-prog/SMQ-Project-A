// Phase C: common monster AI / combat / activation / death in the REAL game (dist-current-test),
// driven through monster-lab.html. Each test starts from a cleared lab.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { chromium } from '../phase2/harness/node_modules/playwright/index.mjs';

const repo = path.resolve(fileURLToPath(new URL('../../', import.meta.url)));
const shots = path.join(repo, 'verification/phaseC/screenshots'); fs.mkdirSync(shots, { recursive: true });
const results = {};
let server, browser, page;
const ev = (fn, arg) => page.evaluate(fn, arg);
const P = (expr) => page.evaluate(`(async()=>{const P=document.getElementById('game').contentWindow.HOJA_TEST_PROBE;const w=ms=>new Promise(r=>setTimeout(r,ms));const M=i=>P.monsterLabState().monsters[i];${expr}})()`);

test.before(async () => {
  const root = path.join(repo, 'dist-current-test');
  server = createServer(async (req, res) => { try { const f = path.resolve(root, '.' + decodeURIComponent(new URL(req.url, 'http://x').pathname)); if (!f.startsWith(root + path.sep)) throw Error(); res.setHeader('Content-Type', ({ '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.ogg': 'audio/ogg' })[path.extname(f)] || 'text/html'); res.end(await readFile(f)); } catch { res.writeHead(404).end(); } });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-precise-memory-info'] });
  page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
  page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}/monster-lab.html`);
  await page.waitForFunction(() => window.MONSTER_LAB_READY === true, null, { timeout: 120000 });
});
test.after(async () => {
  fs.writeFileSync(path.join(repo, 'verification/phaseC/lab-results.json'), JSON.stringify(results, null, 1) + '\n');
  await browser?.close(); server?.closeAllConnections(); await new Promise((r) => server.close(r));
});
const fresh = () => P(`P.monsterLabClear();P.monsterLabPause(false);P.monsterLabMoveHoja(60);await w(200);return true;`);

test('C-2 movement: A turns at a pit, B falls off, C leaps up a wall, hover descends but avoids water, swim stays in pool', async () => {
  await fresh();
  // Each scenario runs with Hoja nearby (monsters far from Hoja are correctly put to sleep by C-4).
  const r = await P(`
    const watch=async(ms,fn)=>{for(let t=0;t<ms;t+=100){await w(100);fn(P.monsterLabState().monsters);}};
    // A (Spikey) and B (Rolling Nero) walking right toward the pit edge at x=576; Hoja behind them
    P.monsterLabMoveHoja(330);const a=P.monsterLabSpawn('SPIKEY_BUB',500,240,{facing:'right'}),b=P.monsterLabSpawn('ROLLING_NERO',500,240,{facing:'right'});
    let maxAx=0;await watch(3500,s=>{maxAx=Math.max(maxAx,s[a].x);});
    const A={maxX:maxAx,alive:M(a).alive,grounded:M(a).grounded,dir:M(a).dir},Bfalls=M(b).fallCount;
    P.monsterLabClear();
    // C (Big Red, aggressive) on the low step; Hoja on the higher ground beyond a 48px wall at x=1440
    P.monsterLabMoveHoja(1560);const c=P.monsterLabSpawn('BIG_RED',1360,288,{facing:'right'});
    let cMin=1e9,cMaxX=0;await watch(5000,s=>{if(s[c].grounded)cMin=Math.min(cMin,s[c].bottom);cMaxX=Math.max(cMaxX,s[c].x);});
    const C={leaps:M(c).leaps,minGroundedBottom:cMin,maxX:cMaxX};
    P.monsterLabClear();
    // hover over the 48px step down at x=1120 (Hoja at 1250)
    P.monsterLabMoveHoja(1250);const h=P.monsterLabSpawn('DAIKON',1070,232,{facing:'right'});
    let gaps=[],hb=0;await watch(4000,s=>{if(s[h].hoverGap!==null)gaps.push(s[h].hoverGap);hb=Math.max(hb,s[h].bottom);});
    const H={x:M(h).x,maxBottom:hb,gaps:[Math.min(...gaps),Math.max(...gaps)]};
    P.monsterLabClear();
    // hover toward the swim pool edge at x=1824, swimmer inside (Hoja at 1700)
    P.monsterLabMoveHoja(1700);const h2=P.monsterLabSpawn('DAIKON',1760,232,{facing:'right'}),d=P.monsterLabSpawn('DIVER',1960,330,{facing:'right'});
    let h2max=0,dx=[],dy=[];await watch(6000,s=>{h2max=Math.max(h2max,s[h2].x);dx.push(s[d].x);dy.push(s[d].y);});
    return {A,Bfalls,C,H,H2:{maxX:h2max},D:{minX:Math.min(...dx),maxX:Math.max(...dx),minY:Math.min(...dy),maxY:Math.max(...dy)}};`);
  results.movement = r;
  assert.ok(r.A.maxX < 576 && r.A.alive && r.A.dir === -1, 'A turns before the pit edge: ' + JSON.stringify(r.A));
  assert.ok(r.Bfalls >= 1, 'B walked off the pit edge and fell (then re-placed, not killed)');
  assert.ok(r.C.leaps >= 1 && r.C.minGroundedBottom <= 241 && r.C.maxX > 1450, 'C leapt onto the higher ground: ' + JSON.stringify(r.C));
  assert.ok(r.H.x > 1130 && r.H.maxBottom >= 280, 'hover moved down the step: ' + JSON.stringify(r.H));
  assert.ok(r.H.gaps[1] <= 60, 'hover never free-falls far above ground: ' + r.H.gaps);
  assert.ok(r.H2.maxX < 1824, 'hover never enters the swim pool: ' + r.H2.maxX);
  assert.ok(r.D.minX >= 1824 && r.D.maxX <= 2080 && r.D.minY >= 240, 'swimmer stays in the pool: ' + JSON.stringify(r.D));
});

test('C-3 combat in game: HP, weight knockback, invulnerability, immunity vs guard, micro knockback ledge clamp', async () => {
  await fresh();
  const r = await P(`
    P.monsterLabMoveHoja(60);P.monsterLabPause(false);
    const kb=async(type,x)=>{const i=P.monsterLabSpawn(type,x,240,{facing:'left'});await w(500);P.monsterLabSet(i,{aiHold:true});
      const t=P.monsterLabState().monsters[i];const x0=t.x;const res=P.monsterLabHit(i,'melee',{side:'left'});await w(700);return {res,dx:P.monsterLabState().monsters[i].kbTravel,i};};
    const heavy=await kb('GRIZZLY',300),light=await kb('WISPY_FIRE',420);
    const t=P.monsterLabSpawn('GRIZZLY',200,240);await w(300);P.monsterLabHit(t,'melee');const inv=P.monsterLabHit(t,'melee');
    await w(600);
    // Wispy: HP2 -> 1 enters WEAK; fire immune
    const wispState=M(light.i).state,fire=P.monsterLabHit(light.i,'fire');
    // Blocky guard: normal blocked, strong pierces
    const g=P.monsterLabSpawn('BLOCKY_BUB',480,240);P.monsterLabSet(g,{aiHold:true});await w(300);P.monsterLabSet(g,{state:'GUARD',labLockState:true});
    const gx0=M(g).x,blocked=P.monsterLabHit(g,'melee');await w(200);const gx1=M(g).x;const pierced=P.monsterLabHit(g,'heavy');
    // Spikey at the pit edge facing it: blocked hit from the left must not push it into the pit
    const sp=P.monsterLabSpawn('SPIKEY_BUB',561,240);P.monsterLabSet(sp,{aiHold:true});await w(400);
    let edge=[];for(let k=0;k<6;k++){edge.push(P.monsterLabHit(sp,'stomp',{side:'left'}).outcome);await w(30);}
    await w(300);const spS=M(sp);
    // Big Red HP3 heavy: damage 2 skips to HP1
    const br=P.monsterLabSpawn('BIG_RED',260,240);P.monsterLabSet(br,{aiHold:true});await w(300);const two=P.monsterLabHit(br,'heavy',{damage:2});
    return {heavy,light,inv:inv.outcome,wispState,fire:fire.outcome,blocked:blocked.outcome,blockedDx:gx1-gx0,pierced:pierced.outcome,edge,spikey:{alive:spS.alive,x:spS.x,grounded:spS.grounded,clamped:spS.microClamped},two:{o:two.outcome,hp:M(br).hp}};`);
  results.combat = r;
  assert.equal(r.heavy.res.outcome, 'damaged'); assert.equal(r.light.res.outcome, 'damaged');
  assert.ok(r.heavy.dx > 4 && r.light.dx > r.heavy.dx * 2, 'light knockback ≈3× heavy: ' + r.heavy.dx + ' / ' + r.light.dx);
  assert.equal(r.inv, 'invulnerable');
  assert.equal(r.wispState, 'WEAK'); assert.equal(r.fire, 'immune');
  assert.equal(r.blocked, 'blocked'); assert.ok(r.blockedDx > 0 && r.blockedDx <= 1.5, 'micro knockback ~1px: ' + r.blockedDx);
  assert.equal(r.pierced, 'killed');
  assert.ok(r.edge.every((o) => o === 'immune'));
  assert.ok(r.spikey.alive && r.spikey.grounded && r.spikey.x < 576, 'micro knockback never pushes off the ledge: ' + JSON.stringify(r.spikey));
  assert.deepEqual(r.two, { o: 'damaged', hp: 1 });
});

test('C-3/C-5 real Hoja stomps: immune bounce, HP2 survives with bounce, squished / monitor / hurt deaths, single reward', async () => {
  await fresh();
  const drop = async (type, x, extra = '') => P(`
    P.monsterLabClear();const i=P.monsterLabSpawn('${type}',${x},240,{facing:'left'});await w(400);P.monsterLabSet(i,{state:P.monsterLabState().monsters[i].state,labLockState:true});${extra}
    const m=M(i);const sc0=P.monsterLabState().score,d0=P.monsterLabState().hoja.blockedDeaths;
    // drop Hoja straight onto it
    const S=document.getElementById('game').contentWindow;P.monsterLabMoveHoja(m.x,m.bottom-110);
    let t=null,hp1=null;for(let k=0;k<60;k++){await w(20);const mm=M(i);if(mm.lastHit){t=mm.lastHit;hp1=mm.hp;break;}}
    await w(150);P.monsterLabMoveHoja(Math.max(60,m.x-300));await w(600);const after=M(i),st=P.monsterLabState();
    return {hit:t&&t.outcome,attack:t&&t.attack,hp:hp1,alive:after.alive,deathKind:after.deathKind,hojaDying:st.hoja.blockedDeaths>d0,scoreGain:st.score-sc0,visible:after.visible};`);
  const r = {
    spikey: await drop('SPIKEY_BUB', 300),
    grizzly: await drop('GRIZZLY', 600),
    jumpy: await drop('JUMPY', 900),
    robot: await drop('CIRCUIT', 1700),
    martian: await drop('MARTIAN', 2200)
  };
  results.stomp = r;
  assert.equal(r.spikey.hit, 'immune'); assert.equal(r.spikey.alive, true); assert.equal(r.spikey.hojaDying, false, 'Hoja bounces off');
  assert.equal(r.grizzly.hit, 'damaged'); assert.equal(r.grizzly.hp, 1); assert.equal(r.grizzly.alive, true); assert.equal(r.grizzly.hojaDying, false);
  assert.equal(r.jumpy.hit, 'killed'); assert.equal(r.jumpy.deathKind, 'squished'); assert.equal(r.jumpy.scoreGain >= 1, true);
  assert.equal(r.robot.deathKind, 'monitor');
  assert.equal(r.martian.deathKind, 'hurt', 'non-listed types use Hurt, not a flattened pose');
});

test('C-5 death is final: no attacks / collision, single reward, no respawn on return', async () => {
  await fresh();
  const r = await P(`
    const i=P.monsterLabSpawn('ROACH',500,240);await w(300);
    const sc0=P.monsterLabState().score;
    const a=P.monsterLabHit(i,'heavy');const b=P.monsterLabHit(i,'heavy');const c=P.monsterLabHit(i,'shockwave');
    await w(400);const sc1=P.monsterLabState().score;
    // walk Hoja far away and back (streaming)
    P.monsterLabMoveHoja(2450);await w(1500);P.monsterLabMoveHoja(400);await w(1500);
    const m=M(i);
    return {a:a.outcome,b:b.outcome,c:c.outcome,gain:sc1-sc0,alive:m.alive,killed:m.killed,despawned:m.despawned,body:m.vx===0&&m.vy===0,visible:m.visible,kills:P.monsterLabState().kills.includes('lab'+(i+1))||P.monsterLabState().kills.length};`);
  results.deathFinal = r;
  assert.equal(r.a, 'killed'); assert.equal(r.b, 'ignored'); assert.equal(r.c, 'ignored');
  assert.equal(r.gain, 1, 'reward exactly once');
  assert.equal(r.alive, false); assert.equal(r.killed, true); assert.equal(r.despawned, false, 'never re-placed');
});

test('C-4 activation: far monsters stop with state preserved and resume on approach', async () => {
  await fresh();
  const r = await P(`
    const i=P.monsterLabSpawn('GRIZZLY',300,240);await w(400);P.monsterLabHit(i,'melee');await w(700);
    const before=M(i);
    P.monsterLabMoveHoja(2450);let slept=null;for(let k=0;k<40;k++){await w(100);if(M(i).dormant){slept=M(i);break;}}
    const stepAtSleep=slept&&slept.step;await w(1500);const still=M(i);
    P.monsterLabMoveHoja(120);let woke=null;for(let k=0;k<40;k++){await w(100);if(!M(i).dormant){woke=M(i);break;}}
    return {before:{hp:before.hp,x:before.x,state:before.state},slept:slept&&{hp:slept.hp,x:slept.x,visible:slept.visible},frozen:still.step===stepAtSleep&&Math.abs(still.x-slept.x)<0.01,
      sleepPos:slept&&slept.sleepPos,wakePos:woke&&woke.wakePos,woke:woke&&{hp:woke.hp,x:woke.x,alive:woke.alive,despawned:woke.despawned},stats:P.monsterLabState().stats};`);
  results.activation = r;
  assert.ok(r.slept, 'went dormant when far'); assert.equal(r.slept.visible, false);
  assert.ok(r.frozen, 'AI / physics / animation stopped while dormant');
  assert.ok(r.woke, 'resumed on approach'); assert.equal(r.woke.hp, 1, 'HP preserved (not reset to spawn)'); assert.equal(r.woke.despawned, false);
  assert.deepEqual(r.wakePos, r.sleepPos, 'position preserved exactly');
});

test('C-4 mass placement: 200 monsters, dormancy keeps active count bounded, no errors, no leak across clears', async () => {
  await fresh();
  const r = await P(`
    const run=async()=>{const ids=P.monsterLabCatalog().filter(m=>m.runtimeReady&&!['DIVER','OWL','HERMIE'].includes(m.runtime||m.id)).map(m=>m.runtime||m.id);
      const xs=[[40,560],[660,1100],[1460,1810],[2100,2540]];
      for(let k=0;k<200;k++){const seg=k%4,[a,b]=xs[seg];P.monsterLabSpawn(ids[k%ids.length],a+((k*37)%(b-a)),240);}
      P.monsterLabMoveHoja(300);await w(2500);let f=[];for(let k=0;k<10;k++){await w(200);f.push(P.monsterLabState().fps);}
      const st=P.monsterLabState().stats;return {fps:f.reduce((a,b)=>a+b)/f.length,st};};
    const heap=()=>performance.memory?null:null;
    const g=document.getElementById('game').contentWindow;
    const r1=await run();const h1=g.performance.memory?.usedJSHeapSize;P.monsterLabClear();await w(300);
    const r2=await run();P.monsterLabClear();await w(300);const r3=await run();const h3=g.performance.memory?.usedJSHeapSize;P.monsterLabClear();
    const children=g.HOJA_TEST_PROBE.monsterLabState().monsters.length;
    return {r1,r2,r3,heapMB:[h1/1048576,h3/1048576],leftover:children};`);
  results.mass = r;
  assert.ok(r.r1.st.dormant > 50, 'most far monsters are dormant: ' + JSON.stringify(r.r1.st));
  assert.ok(r.r1.st.active < 120);
  assert.equal(r.leftover, 0);
  assert.ok(r.heapMB[1] - r.heapMB[0] < 8, 'heap stable across repeated mass placement: ' + r.heapMB);
  await page.screenshot({ path: path.join(shots, 'lab-mass.png') });
  assert.deepEqual(page.errors, []);
});

test('review screenshot: monsters on screen, hit result and log', async () => {
  await fresh();
  await P(`P.monsterLabMoveHoja(200);await w(300);
    const g=P.monsterLabSpawn('GRIZZLY',330,240,{facing:'left'}),b=P.monsterLabSpawn('BLOCKY_BUB',420,240),s=P.monsterLabSpawn('SPIKEY_BUB',470,240),j=P.monsterLabSpawn('JUMPY',260,240),wf=P.monsterLabSpawn('WISPY_FIRE',520,240);
    await w(400);P.monsterLabSet(g,{aiHold:true});P.monsterLabHit(s,'stomp');P.monsterLabHit(wf,'fire');P.monsterLabHit(g,'melee');return true;`);
  await page.evaluate(() => { const tr = document.querySelector('#mons tr[data-i="0"]'); tr && tr.click(); });
  await page.waitForTimeout(150);
  await page.screenshot({ path: path.join(shots, 'lab-hit.png') });
});

test('existing rule kept: side contact with a live monster still kills Hoja (protection off)', async () => {
  await fresh();
  const r = await P(`
    P.monsterLabSafe(false);P.monsterLabMoveHoja(300);await w(300);
    const i=P.monsterLabSpawn('SPIKEY_BUB',350,240,{facing:'left'});
    let dying=false;for(let k=0;k<40&&!dying;k++){await w(50);dying=P.monsterLabState().hoja.dying;}
    return {dying};`);
  results.sideContact = r;
  assert.equal(r.dying, true);
});
