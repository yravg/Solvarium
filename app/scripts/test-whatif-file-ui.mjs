import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { resolve } from 'node:path';
import { readFileSync, existsSync } from 'node:fs';
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { projectToGanttWorkbook } from '../src/io/xlsxGantt.js';
import { readSchedule } from '../src/io/readSchedule.js';
import { studySource } from '../src/workspace/logic/whatIfFile.js';
const root=resolve('dist'), hosted='https://offline.invalid';
const browser=await chromium.launch({args:['--disable-background-networking','--enable-unsafe-swiftshader']});
const report=process.env.WHATIF_PROOF;
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  const page=await ctx.newPage(), errors=[], outside=[];
  page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(10000);
  await ctx.route('**/*', r=>{
    const u=new URL(r.request().url());
    if(u.origin!==hosted){outside.push(u.origin);return r.abort();}
    const p=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return p.startsWith(root+'/') && existsSync(p) ? r.fulfill({path:p}) : r.fulfill({status:404,body:''});
  });
  const get=k=>page.getByTestId('wi-'+k);
  const proof=async k=>{if(report)await page.screenshot({path:resolve(report,k+'.png')});};
  await page.goto(hosted+'/?whatif=1');await get('lab').waitFor();
  const horizon=240,cal='week',day0='2028-02-25';
  const activities=[{id:'START',name:'Start',dur:0,cal,req:{},preds:[]}];
  const resources=['Crane barge','Supply barge','Diving crew','Vessel survey'].map((name,k)=>({id:'VES'+k,name,cap:1,rate:0}));
  for (const [k,res] of resources.entries()) {
    let last='START';
    for(const [i,name] of ['Mobilisation','Transit','Access clearance','Offshore installation','Final inspection','Return to port'].entries()){
      const id='T'+k+'-'+i;activities.push({id,name,wbs:res.name,dur:[5,8,2,13,3,5][i],cal,preds:[{id:last,type:'FS',lag:i===0?k*12:i===3?4:0}],req:{[res.id]:1}});last=id;
    }
  }
  const project={horizon,defaultCal:cal,calendars:{week:makeCalendar(cal,'Continuous',[1,1,1,1,1,1,1],4,horizon)},activities,resources};
  const buffer=Buffer.from(projectToGanttWorkbook(project,solveCPM(project),{day0}));
  await get('file').setInputFiles({name:'Marine rehearsal.xlsx',mimeType:'application/octet-stream',buffer});
  await get('layout').waitFor();assert.equal(await get('layout').getAttribute('aria-pressed'),'true');
  await get('original').locator('canvas').first().waitFor();await get('edit').click();
  await get('row-VESSEL-SURVEY-01').click();await get('mode-logic').click();await get('release').fill('2028-03-24');await get('apply').click();
  assert.equal(await get('delta').innerText(),'−8 d');assert.equal(await get('changed').innerText(),'6');
  await get('undo').click();assert.equal(await get('changed').innerText(),'0');await get('redo').click();
  await get('pin').click();await get('compare').click();assert.match(await get('cases').innerText(),/Option 1/);await proof('whatif-compare');
  await get('waits').click();assert.match(await get('idle').innerText(),/4 d/);
  await get('checks').click();assert.match(await get('audit').innerText(),/24 \/ 24/);await get('ack').check();
  await get('edit').click();await get('mode-logic').click();await page.locator('.wi-trials summary').click();await get('test').click();await get('trial-28').waitFor();
  for(const width of [1280,1920,390,1440]){
    await page.setViewportSize({width,height:width===1280?800:900});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert((await get('bar-VESSEL-SURVEY-01').boundingBox()).width>1);
    await proof('whatif-'+width);
  }
  await get('layout').click();await get('original').locator('canvas').first().waitFor();
  assert.match(await get('original').innerText(),/24 bars verified/);
  await get('source').click();assert.equal(await get('source').getAttribute('aria-pressed'),'true');
  await get('result').click();await proof('whatif-template');
  const [formatted]=await Promise.all([page.waitForEvent('download'),get('template-save').click()]);
  const copy=studySource(readSchedule(readFileSync(await formatted.path()),'copy.xlsx'));
  assert.equal(copy.base.index.get('VESSEL-SURVEY-01').start,'2028-03-24');assert.equal(copy.matched,24);
  await get('edit').click();
  const [dl]=await Promise.all([page.waitForEvent('download'),get('native').click()]);
  const opened=studySource(readSchedule(readFileSync(await dl.path()),'case.slv'));
  assert.equal(opened.day0,day0);assert.equal(opened.base.index.get('VESSEL-SURVEY-01').start,'2028-03-24');
  if(existsSync(resolve(root,'gridcraft/gridcraft.build.json'))){
    await get('grid').click();await page.locator('[data-testid="wi-frame"][data-ready="ready"]').waitFor({timeout:35000});
    const frame=page.frameLocator('[data-testid="wi-frame"]');await frame.locator('#gridcraft_canvas').waitFor();await page.waitForTimeout(850);await proof('whatif-gridcraft');
    await get('edit').click();assert.equal(await get('changed').innerText(),'6');
  }
  assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
  console.log('PASS: workbook, release date, CPM, undo/redo, cases, idle gaps, review gate, sweep, four widths, native reimport; GridCraft present:',existsSync(resolve(root,'gridcraft/gridcraft.build.json')));
}finally{await browser.close()}
