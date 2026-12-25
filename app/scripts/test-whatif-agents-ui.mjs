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
  if(!existsSync(resolve(root,'gridcraft/gridcraft.build.json')))throw new Error('Build the pinned GridCraft editor before this suite.');
  page.setDefaultTimeout(30000);
  const point=async letter=>{
    const pane=get('agent-'+letter), cursor=pane.getByTestId('wi-cursor');
    await cursor.waitFor();
    const f=await (await get('agent-frame-'+letter).elementHandle()).contentFrame();
    const selected=await f.evaluate(async()=>{const a=window.gridcraft,d=await a.docInspect();return [d.activeCell,d.sheets[d.activeSheet].name,d.title];});
    assert.equal(await cursor.getAttribute('data-cell'),selected[0]);assert.equal(await cursor.getAttribute('data-sheet'),selected[1]);
    const pos=await cursor.boundingBox(),rect=await get('agent-frame-'+letter).boundingBox();
    assert(pos.x>rect.x && pos.y>rect.y && pos.x<rect.x+rect.width && pos.y<rect.y+rect.height);
    return selected;
  };
  try {
    await get('edit').click();await get('row-VESSEL-SURVEY-01').click();await get('send-agent').click();
    await get('add-agent').click();assert.equal(await page.locator('.wa-panel').count(),3);
    for(const w of [390,850,1050,1280,1920,1440]){
      await page.setViewportSize({width:w,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && Array.from(document.querySelectorAll('.wa-panel')).every(el=>el.scrollWidth<=el.clientWidth+1)));
    }
    await page.getByRole('button',{name:'Remove agent C'}).click();
    await get('field-A').selectOption('release:0');await get('value-A').fill('2028-03-24');
    await get('field-B').selectOption('release:0');await get('value-B').fill('2028-03-24');await get('agents-run').click();
    assert.match(await page.getByRole('alert').innerText(),/different/);await get('value-B').fill('2028-03-28');
    await get('agents-run').click();await get('agents-pause').click();await get('agents-stop').click();
    assert.equal(await page.locator('.wa-screen iframe').count(),0);await get('agents-run').click();
    await page.locator('.wa-cursor').nth(1).waitFor();await get('agents-pause').click();await page.waitForTimeout(420);
    const pair=await Promise.all(['A','B'].map(point));assert.notEqual(pair[0][2],pair[1][2]);
    const log=await page.locator('.wa-log').allTextContents();await proof('agents-paused');await page.waitForTimeout(850);
    assert.deepEqual(await page.locator('.wa-log').allTextContents(),log);await get('agents-pause').click();
    await page.locator('.wa-cursor[data-cell="B3"]').first().waitFor();await page.waitForTimeout(300);await proof('agents-inputs');
    await get('agents-keep').waitFor({timeout:55000});await page.waitForTimeout(360);
    const out=await Promise.all(['A','B'].map(point));assert.equal(out[0][1],'REV');assert.equal(out[1][1],'REV');assert.notEqual(out[0][0],out[1][0]);
    assert.match(await get('result-A').innerText(),/-8 d/);assert.match(await get('result-B').innerText(),/-4 d/);
    assert.match(await get('agent-A').textContent(),/24 bars verified/);await proof('agents-results');await get('agents-keep').click();
    assert.match(await get('cases').innerText(),/Agent A/);assert.match(await get('cases').innerText(),/Agent B/);
    assert.equal(await get('changed').innerText(),'0');await get('edit').click();await get('agents').click();await get('agents-run').click();
    await get('agents-stop').waitFor();await get('edit').click();assert.equal(await page.locator('.wa-screen iframe').count(),0);
    assert.equal(await get('changed').innerText(),'0');assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);
    await page.setViewportSize({width:1770,height:1050});await get('agents').click();await get('add-agent').click();
    const jobs=[['A','CRANE-BARGE-04','11'],['B','DIVING-CREW-02','6'],['C','VESSEL-SURVEY-04','9']];
    for(const [letter,id,value] of jobs){await get('job-'+letter).selectOption(id);await get('value-'+letter).fill(value);}
    await get('agents-run').click();await get('agents-keep').waitFor({timeout:55000});await page.waitForTimeout(300);
    const selections=await Promise.all(jobs.map(([letter])=>point(letter)));
    assert.equal(new Set(selections.map(s=>s[0])).size,3);assert.equal(new Set(selections.map(s=>s[2])).size,3);
    await proof('agents-three');await get('result-C').getByRole('button').click();await get('sheet-canvas').waitFor();
    assert.equal(await get('delta').innerText(),'−4 d');await get('undo').click();assert.equal(await get('changed').innerText(),'0');
    assert.deepEqual(errors,[]);assert.deepEqual(outside,[]);console.log('PASS three independent panes and reversible preview',selections);
    console.log('PASS: 2 GridCraft agents; actual cell selections',pair,out,'-8/-4 d verified, pause/resume, cancel, keep, no baseline changes, six widths, no external requests');
  } catch(e){console.log((await get('lab').innerText()).slice(-1500),errors,outside);await proof('agents-failure');throw e;}
}finally{await browser.close()}
