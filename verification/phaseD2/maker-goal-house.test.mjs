import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from '../phase2/harness/node_modules/playwright/index.mjs';

async function serve(dir){const root=path.resolve(dir);const server=createServer(async(req,res)=>{try{const f=path.resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://x').pathname));if(!f.startsWith(root+path.sep))throw Error();res.setHeader('Content-Type',({'.js':'text/javascript','.json':'application/json','.png':'image/png','.ogg':'audio/ogg'})[path.extname(f)]||'text/html');res.end(await readFile(f))}catch{res.writeHead(404).end()}});await new Promise(r=>server.listen(0,'127.0.0.1',r));return server}

test('Maker and game use the same theme house and preserve node geometry, including automatic flip',async()=>{
 const server=await serve('dist-current-restricted');let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});
  const page=await browser.newPage({viewport:{width:1440,height:1000}});page.on('dialog',d=>d.accept());await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);await page.waitForFunction(()=>typeof makerGoalHouseImage==='function'&&typeof map==='function');
  for(const [theme,flip] of [['grassland',false],['autumn',false],['tropics',false],['winter',false],['cave',false],['grassland',true]]){
   await page.evaluate(({theme,flip})=>{const m=map();m.theme=theme;m.width=80;m.height=32;m.spawn={x:6,y:27};m.terrain=[{id:'floor',x:0,y:27,w:80,h:5,kind:'ground'}];m.objects=[{...mkObj('maker_goal',30,23),id:'goal-original',w:4,h:4}];if(flip)m.terrain.push({id:'obstacle',x:34,y:19,w:4,h:2,kind:'platform'});refresh()}, {theme,flip});
   await page.waitForFunction(()=>{const e=HOJA_THEME_DECOR.themeEntry('goal','common:c07/house/',REG.resolveMapTheme(map().theme).engine);return e&&imageCache.has(e.id)},null,{timeout:10000});
   const before=await page.evaluate(()=>({node:structuredClone(map().objects[0]),editorFlip:makerGoalHouseFlipped(map().objects[0]),src:makerGoalHouseImage().src,asset:HOJA_THEME_DECOR.themeEntry('goal','common:c07/house/',REG.resolveMapTheme(map().theme).engine).id}));
   assert.ok(before.src.includes('/restricted/common/'),theme);
   const [game]=await Promise.all([page.waitForEvent('popup'),page.locator('#play').click()]);
   await game.waitForFunction(id=>{try{return window.HOJA_V061_STATUS?.().makerMode&&window.HOJA_TEST_PROBE?.decorInfo?.().houses.some(h=>h.asset===id)}catch{return false}},before.asset,{timeout:30000});
   const h=await game.evaluate(()=>HOJA_TEST_PROBE.decorInfo().houses[0]);assert.equal(h.asset,before.asset,theme);assert.equal(h.flipX,flip,theme);assert.equal(before.editorFlip,h.flipX,theme);assert.deepEqual([h.w,h.h,h.x,h.y],[224,192,(before.node.x+2)*16,(before.node.y+4)*16],theme);assert.deepEqual(await page.evaluate(()=>map().objects[0]),before.node,theme);await game.close();
  }
 }finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
});

// Supervisor decision 2026-12-08: no fallback to the old house; a missing-art marker instead.
test('Maker shows a missing-art marker (never the legacy house) when the common pack is absent',async()=>{
 const server=await serve('dist-current-test');let browser;
 try{browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--use-gl=angle','--use-angle=swiftshader']});const page=await browser.newPage();await page.goto(`http://127.0.0.1:${server.address().port}/maker-compat.html`);await page.waitForFunction(()=>typeof makerGoalHouseImage==='function'&&typeof map==='function');assert.deepEqual(await page.evaluate(()=>{map().theme='winter';const im=makerGoalHouseImage();return {missing:!!im.__hojaMissingArt,legacy:im===imageCache.get('makerHouse'),size:[im.width,im.height]}}),{missing:true,legacy:false,size:[240,96]})}finally{await browser?.close();server.closeAllConnections();await new Promise(r=>server.close(r))}
});
