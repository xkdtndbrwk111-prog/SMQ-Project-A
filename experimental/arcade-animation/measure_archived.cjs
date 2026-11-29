// Isolated browser measurement of an uncompressed historical arcade HTML.
const {chromium}=require(process.env.HOJA_PLAYWRIGHT || 'playwright');
const fs=require('fs');
const fps=Number(process.argv[3]), html=fs.readFileSync(process.argv[2]), phaser=fs.readFileSync(process.env.HOJA_PHASER);
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.HOJA_CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--enable-unsafe-swiftshader']});
const page=await browser.newPage({viewport:{width:1280,height:800}}),errors=[]; page.on('pageerror',e=>errors.push(String(e)));

await page.route('**/*',async r=>{let u=r.request().url(); if(u==='http://127.0.0.1:8794/archive.html')return r.fulfill({body:html,contentType:'text/html; charset=utf-8'});if(u.endsWith('phaser.min.js'))return r.fulfill({body:phaser,contentType:'application/javascript'});return r.abort()});
await page.goto('http://127.0.0.1:8794/archive.html',{waitUntil:'domcontentloaded'});await page.waitForFunction('window.HOJA_GAMEPLAY && window.HOJA_B_LIVE && window.HOJA_TT_ARCADE_BRIDGE_SOURCE');
await page.evaluate(fps=>{window.HOJA_TT_ARCADE_BRIDGE_SOURCE+=`\nwindow.requestAnimationFrame=cb=>setTimeout(()=>cb(performance.now()),${1000/fps});window.cancelAnimationFrame=id=>clearTimeout(id);\n`;const questions=Array.from({length:25},(_,i)=>({familyId:String(i),question:'test '+i,type:'OX',answer:'O'}));window.HOJA_B_LIVE.setSources([{sheetName:'local_test',data:{questionSchemaVersion:2,sourceSheetVersion:1,questions}}]);window.HOJA_GAMEPLAY.launch('arcade','spring')},fps);
await page.waitForFunction("document.getElementById('hqArcadeFrame')?.contentWindow?.HOJA_PHASER_APP?.scene()?.enemies?.length",null,{timeout:90000});await page.waitForTimeout(2200);
await page.evaluate(()=>{const w=document.getElementById('hqArcadeFrame').contentWindow,sc=w.HOJA_PHASER_APP.scene(),p=w.__p={events:[],t:performance.now(),f:sc.game.loop.frame};for(const [i,e] of sc.enemies.entries()){const orig=e.sprite.setTexture;let prev='';e.sprite.setTexture=function(k,f){let tag=k+':'+f;if(tag!==prev){p.events.push({i,type:e.type,state:e.state,key:k,frame:f,t:performance.now()-p.t,step:e.step});prev=tag}return orig.apply(this,arguments)}}});
await page.waitForTimeout(8000);const d=await page.evaluate(()=>{const w=document.getElementById('hqArcadeFrame').contentWindow;return {events:w.__p.events,duration:performance.now()-w.__p.t,frameCount:w.HOJA_PHASER_APP.scene().game.loop.frame-w.__p.f}});console.log(JSON.stringify({fpsRequested:fps,actualFps:d.frameCount/(d.duration/1000),...d,errors}));await browser.close();process.exit(0)
})().catch(e=>{console.error(e);process.exit(1)});
