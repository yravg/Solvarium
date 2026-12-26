import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { existsSync,readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { strFromU8, strToU8, zipSync } from 'fflate';
import { projectToXER } from '../src/io/xer.js';
import { safeUnzip } from '../src/io/safeZip.js';
import { makeCalendar,solveCPM } from '../src/engine/engine.js';
import { projectToGanttWorkbook } from '../src/io/xlsxGantt.js';
import { rebuildPack } from '../src/io/scenarioDelivery/pack.js';
const origin='https://offline.invalid',root=resolve('dist'),proof=process.env.WHATIF_PROOF;
const browser=await chromium.launch({args:['--disable-background-networking']});
const horizon=240,cal='week',day0='2028-02-25';
const activities=[{id:'START',name:'Start',dur:0,cal,req:{},preds:[]}];
const resources=['Crane barge','Supply barge','Diving crew','Vessel survey'].map((name,k)=>({id:'VES'+k,name,cap:1,rate:0}));
for(const [k,res] of resources.entries()){
  let last='START';
  for(const [i,name] of ['Mobilisation','Transit','Access clearance','Offshore installation','Final inspection','Return to port'].entries()){
    const id='T'+k+'-'+i;activities.push({id,name,wbs:res.name,dur:[5,8,2,13,3,5][i],cal,preds:[{id:last,type:'FS',lag:i===0?k*12:i===3?4:0}],req:{[res.id]:1}});last=id;
  }
}
const project={horizon,defaultCal:cal,calendars:{week:makeCalendar(cal,'Continuous',[1,1,1,1,1,1,1],4,horizon)},activities,resources};
const source=Buffer.from(projectToGanttWorkbook(project,solveCPM(project),{day0}));
const file=(name,buffer)=>({name,mimeType:'application/octet-stream',buffer});
const errors=[],outside=[];
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block',reducedMotion:'reduce',timezoneId:'Asia/Jakarta'});
  const p=await ctx.newPage();p.setDefaultTimeout(16000);p.on('pageerror',e=>errors.push(e.message));
  const shot=async name=>{if(proof)await p.screenshot({path:resolve(proof,'pack-'+name+'.png')});};
  let offline=false;
  await ctx.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url());
    if(offline || u.origin!==origin || req.method()!=='GET' || u.pathname.startsWith('/api/')){outside.push(u.pathname);return r.abort();}
    const path=resolve(root,'.'+(u.pathname==='/'?'/index.html':u.pathname));
    return path.startsWith(root+'/') && existsSync(path)?r.fulfill({path}):r.fulfill({status:404,body:''});
  });
  const wi=k=>p.getByTestId('wi-'+k),sd=k=>p.getByTestId('sd-'+k);
  const save=async button=>{const [dl]=await Promise.all([p.waitForEvent('download'),button.click()]);return readFileSync(await dl.path());};
  await p.goto(origin+'/?whatif=1');
  const xer=(suffix,day)=>{
    const plan={...project,name:suffix,startDate:day,activities:activities.map(a=>({...a,name:a.name+' '+suffix}))};
    return strToU8(projectToXER(plan,solveCPM(plan),{start:day}));
  };
  const bundle=Buffer.from(zipSync({'Broken.xer':strToU8('not an XER'),'Reference/Plan.xer':xer('Reference','2028-02-25'),'Option/Plan.XER':xer('Option','2029-02-25')}));
  for(const picker of [wi('file'),sd('input')]){
    await picker.setInputFiles(file('Alternatives.zip',bundle));
    await wi('xer-schedule').waitFor();
    assert.deepEqual(await wi('xer-schedule').locator('option').allTextContents(),['Broken.xer','Reference/Plan.xer','Option/Plan.XER']);
    await wi('row-T0-0').getByText('Mobilisation Reference',{exact:true}).waitFor();
    await wi('lab').getByText(/2028-02-25/).waitFor();
    await wi('xer-schedule').selectOption('Option/Plan.XER');
    await wi('row-T0-0').getByText('Mobilisation Option',{exact:true}).waitFor();
    await wi('lab').getByText(/2029-02-25/).waitFor();
    assert.doesNotMatch(await wi('row-T0-0').innerText(),/Reference/);
    await shot('xer-schedules');
    await p.setViewportSize({width:390,height:844});
    assert.ok(await wi('xer-schedule').evaluate(v=>v.getBoundingClientRect().right<=innerWidth));
    await p.setViewportSize({width:1440,height:900});
    await wi('xer-schedule').selectOption('Broken.xer');
    await p.getByRole('alert').filter({hasText:/^Broken\.xer: (?!Broken\.xer:)/}).waitFor();
    assert.equal(await wi('xer-schedule').inputValue(),'Option/Plan.XER');
  }
  await wi('file').setInputFiles(file('Marine rehearsal.xlsx',source));
  await wi('layout').waitFor();await wi('edit').click();await wi('row-VESSEL-SURVEY-01').click();await wi('watch').click();
  await wi('mode-logic').click();await wi('release').fill('2028-03-24');await wi('apply').click();
  assert.equal(await wi('delta').innerText(),'−8 d');await p.getByLabel('Case name',{exact:true}).fill('Survey mobilisation 港');
  await wi('pin').click();await wi('present').click();await wi('ack').check();await wi('present').click();await sd('verified').waitFor();
  assert.match(await sd('slide').textContent(),/Survey mobilisation 港/);await shot('preview');
  const originalText=await sd('slide').textContent();
  await p.getByLabel('Remember on this browser').check();
  for(const id of ['classic','minimal','midnight','original','modern']){
    const button=sd('theme-'+id);await button.focus();await p.keyboard.press('Enter');await p.locator('.sd-dialog aside[aria-busy="false"]').waitFor();
    assert.ok(await button.evaluate(b=>b===document.activeElement&&getComputedStyle(b).outlineStyle!=='none'));
    assert.equal(await sd('theme-'+id).getAttribute('aria-pressed'),'true');assert.equal(await sd('slide').textContent(),originalText);
    assert.equal(await p.evaluate(()=>localStorage.getItem('solv.presentation.template.v1')),id);await shot(id);
  }
  const bytes=await save(sd('pack')),parts=safeUnzip(bytes);
  for(const [key,path] of [['html','review.html'],['pdf','review.pdf'],['txt','brief.txt'],['report','schedule.html'],['tokens','design-tokens.json']])assert.ok((await save(sd(key))).equals(Buffer.from(parts[path])),path);
  const saved=JSON.parse(strFromU8(parts['case.json']));assert.equal(saved.template,'modern');assert.ok(Object.keys(saved.glyphs).length>0);
  assert.ok(Buffer.from(saved.input.lab.workbook,'base64').equals(source));
  assert.ok(bytes.equals(Buffer.from((await rebuildPack(bytes)).bytes)),'browser to node');
  const pages=await p.locator('.sd-nav option').count();assert.ok(pages>=7);
  await p.setViewportSize({width:390,height:844});await shot('mobile');assert.ok(await sd('dialog').evaluate(v=>v.scrollWidth<=v.clientWidth+1));
  await sd('close').click();await p.reload();
  for(const [key,b] of [['copy.zip',bytes],['case.json',Buffer.from(parts['case.json'])]]){
    await sd('input').setInputFiles(file(key,b));await sd('verified').waitFor();assert.match(await sd('verified').innerText(),/identical/);
    assert.ok(bytes.equals(await save(sd('pack'))),key);if(key.endsWith('zip'))await sd('close').click();
  }
  await sd('resume').click();await wi('layout').waitFor();assert.equal(await wi('delta').innerText(),'−8 d');
  saved.input.title='Changed';await sd('input').setInputFiles(file('case.json',Buffer.from(JSON.stringify(saved))));await sd('dialog').getByRole('alert').waitFor();assert.equal(await sd('pack').count(),0);
  await p.goto('about:blank');offline=true;await p.setContent(strFromU8(parts['review.html']));
  for(const [width,height] of [[1600,952],[1280,720],[390,844],[768,1024],[844,390]]){
    await p.setViewportSize({width,height});
    for(let j=0;j<pages;j++){
      await p.selectOption('#pick',String(j));const state=await p.evaluate(()=>{
        const a=document.querySelector('article.active'),nav=document.querySelector('nav'),stage=document.querySelector('main');
        const bad=[...a.querySelectorAll('svg text')].filter(t=>{const b=t.getBBox();return b.x<0 || b.x+b.width>1439 || b.y+b.height>809;});
        return [nav.scrollWidth<=innerWidth+1,stage.scrollWidth<=innerWidth+1,!!a.offsetHeight,bad.map(b=>b.textContent)];
      });assert.deepEqual(state,[true,true,true,[]],`${width} slide ${j+1}: ${JSON.stringify(state)}`);
      if(j===2)await shot('offline-'+width);
    }
  }
  await p.setViewportSize({width:1600,height:952});await p.locator('#back').focus();await p.keyboard.press('Home');await p.keyboard.press('ArrowRight');
  assert.equal(await p.locator('#pick').inputValue(),'1');await p.keyboard.press('e');await p.fill('#copy','Local speaker notes <sample>');
  const annotated=await save(p.locator('#save'));await p.goto('about:blank');await p.setContent(annotated.toString());await p.selectOption('#pick','1');await p.click('#notes');
  assert.equal(await p.locator('#read').innerText(),'Local speaker notes <sample>');await p.click('#dismiss');assert.match((await save(p.locator('#brief'))).toString(),/Local speaker notes <sample>/);
  const printed=await p.pdf({preferCSSPageSize:true,printBackground:true});assert.equal((printed.toString('latin1').match(/\/Type\s*\/Page\b/g)||[]).length,pages);
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);console.log('PASS: '+pages+' slides at five sizes, separate ZIP schedules, print, edited notes, workbook source, browser/Node replay, tamper refusal, resume and no external traffic');
}finally{await browser.close();}
