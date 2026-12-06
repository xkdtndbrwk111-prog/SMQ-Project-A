import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../phase2/harness/node_modules/playwright/index.mjs';

const root=path.resolve(process.env.HOJA_REVIEW_ROOT||'dist-current-restricted');
test('recovery static decorations load in Play Test; unavailable and unsafe IDs fail clearly',async()=>{
 const server=createServer(async(req,res)=>{try{const file=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://x').pathname));if(!file.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.png':'image/png','.ogg':'audio/ogg'})[path.extname(file)]||'text/html');res.end(await readFile(file))}catch{res.writeHead(404).end()}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
  const p=await browser.newPage({viewport:{width:1440,height:900}});p.on('dialog',d=>d.accept());
  await p.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);
  const specs=await p.evaluate(()=>{const ids=['rock-small','rock-pile','stalagmite-small','stalagmite-cluster','stalactite-small','stalactite-cluster','crystal-small','crystal-cluster','cave-mushrooms'].map(x=>'recovery:t04-cave/'+x);const m=map();m.theme='cave';m.width=96;m.height=32;m.spawn={x:6,y:27};m.terrain=[{id:'floor',x:0,y:27,w:96,h:5,kind:'ground'}];m.objects=ids.map((id,i)=>{const size=HOJA_ASSETS.variant(id).size;return {id:'decor'+i,type:'asset',assetPath:id,x:10+i*4,y:20,w:size[0]/16,h:size[1]/16,collision:'pass'}});m.events=[];project.maps=[m];refresh();return {objects:structuredClone(m.objects),project:structuredClone(project)}});
  if(process.env.HOJA_SCREEN_DIR)await p.screenshot({path:path.join(process.env.HOJA_SCREEN_DIR,'동굴_Maker.png')});
  const [game]=await Promise.all([p.waitForEvent('popup'),p.locator('#play').click()]);
  await game.waitForFunction(()=>{try{return window.HOJA_TEST_PROBE?.makerAssetImages()?.filter(o=>o.path.startsWith('recovery:')).length===9}catch{return false}},null,{timeout:30000});
  const actual=await game.evaluate(()=>HOJA_TEST_PROBE.makerAssetImages().filter(o=>o.path.startsWith('recovery:')));
  assert.deepEqual(actual.map(o=>o.path),specs.objects.map(o=>o.assetPath));assert.ok(actual.every(o=>o.match&&o.same));
  if(process.env.HOJA_SCREEN_DIR)await game.screenshot({path:path.join(process.env.HOJA_SCREEN_DIR,'동굴_PlayTest.png')});
  const validation=await game.evaluate(async source=>{const check=async(id,collision)=>{const c=structuredClone(source);c.maps[0].objects[0].assetPath=id;c.maps[0].objects[0].collision=collision;try{await HOJA_V061_IMPORT(c);return 'accepted'}catch(e){return e.message}};return [await check('recovery:t04-cave/unknown','pass'),await check('recovery:t01/terrain/cave','pass'),await check('recovery:t04-cave/crystal-small','solid')]},specs.project);
  assert.match(validation[0],/등록되지 않은/);assert.match(validation[1],/정본 지형 타일 범위 오류/);assert.match(validation[2],/충돌 없이/);
  const missing=await game.evaluate(async source=>{const old=window.HOJA_ASSETS;window.HOJA_ASSETS={...old,url:()=>null};try{await HOJA_V061_IMPORT(source);return 'accepted'}catch(e){return e.message}finally{window.HOJA_ASSETS=old}},specs.project);
  assert.match(missing,/복구 에셋 팩을 사용할 수 없습니다/);
  console.log('PASS recovery logical IDs, source image identity and invalid IDs');
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
});
