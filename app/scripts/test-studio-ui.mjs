import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pdfToText} from '../src/io/pdfText.ts';
const url=new URL(process.env.UI_URL);assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const browser=await chromium.launch(),pg=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
pg.setDefaultTimeout(14000);pg.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
const t=id=>pg.getByTestId(id),dialog=t('print-studio'),btn=name=>dialog.getByRole('button',{name,exact:true});
const shot=async name=>{if(process.env.SHOTS_DIR)await pg.screenshot({path:process.env.SHOTS_DIR+'/studio-'+name+'.png'});};
const loaded=async()=>{
  await dialog.waitFor();await dialog.getByRole('status').filter({hasText:'Preparing'}).waitFor({state:'detached'});
  const fail=dialog.getByRole('alert');if(await fail.count())throw Error(await fail.first().innerText());
  await t('studio-frame').contentFrame().locator('.pl-page.active').waitFor({state:'attached'});
};
async function save(name){
  const {html,n,ids}=await t('studio-frame').evaluate(f=>{const d=f.contentDocument;return {html:d.documentElement.outerHTML,n:d.querySelectorAll('.pl-page:not(.excluded)').length,ids:[...new Set([...d.querySelectorAll('.pl-page')].map(p=>p.dataset.template))]};});
  assert.ok(n>0);console.log(name,n,ids.join(' '));
  if(process.env.PRINT_DIR){
    const print=await browser.newPage();await print.emulateMedia({media:'print'});await print.setContent('<!doctype html>'+html);
    const pdf=await print.pdf({preferCSSPageSize:true,printBackground:true,path:process.env.PRINT_DIR+'/'+name+'.pdf'});
    const {pages,text}=await pdfToText(new Uint8Array(pdf));assert.equal(pages,n);assert.ok(text.includes('FPSO'));await print.close();
  }
  return ids.filter(id=>id!=='contents');
}
try{
  await pg.route('**/api/**',r=>r.abort());await pg.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
  await pg.goto(new URL('/demo',url).href);await pg.waitForFunction(()=>window.__wsApp?.projApi);
  assert.ok(await pg.evaluate(async () => (await import('/src/engine/ioWasmBridge.ts')).preloadIoWasm()));
  const before=await pg.evaluate(async()=>{const a=window.__wsApp,row=await a.projApi.createProject({from_template:'demo-fpso'});await a.projLoad();await a.projOpen(row,row.cutoffs[2].id);a.simpleSet(true);return JSON.stringify(a.project.activities);});
  await t('desk-tab-gantt').click();await t('studio-gantt').click();await loaded();
  const frame=t('studio-frame').contentFrame();
  const layouts=await dialog.locator('[data-testid^=template-]').evaluateAll(els=>els.map(e=>e.dataset.testid.slice(9)).filter(k=>!k.includes('-')));
  assert.ok(layouts.length>=8);
  for(const k of layouts){await t('template-'+k).click();await loaded();const n=await frame.locator('[data-activity]').count();console.log(k,n);assert.ok(n>0);if(k==='combined')assert.equal(n,JSON.parse(before).length);if(k==='register')await save('FPSO-Activity-Register');}
  await t('template-combined').click();await loaded();await btn('Schedule').click();await t('studio-links').check();await t('studio-wide').fill('2');await loaded();assert.equal(await frame.locator('[data-activity]').count(),JSON.parse(before).length*2);
  await t('studio-range').fill('1-2');await pg.waitForFunction(()=>document.querySelector('[data-testid=studio-print]').textContent.endsWith('2'));await t('studio-range').fill('0,3');assert.ok(await t('studio-print').isDisabled());await t('studio-range').fill('');
  await t('studio-wide').fill('1');await loaded();await btn('Title block').click();await t('studio-revision').fill('DEMO');await loaded();await shot('plot');await save('FPSO-Detailed-Gantt');
  await btn('Columns').click();await btn('All fields').click();await loaded();console.log('All fields',await dialog.locator('.ps-column').count());assert.ok(await dialog.locator('.ps-column').count()>=40);await shot('columns');
  const allFields=await dialog.locator('.ps-column span').allTextContents();const headers=await frame.locator('svg text').allTextContents();
  for(const field of allFields)assert.ok(headers.join('').replace(/\s/g,'').includes(field.replace(/\s/g,'')),field);
  await save('FPSO-All-Activity-Fields');
  await btn('Standard').click();await loaded();await btn('Page setup').click();await t('studio-scaling').selectOption('fit');await t('studio-tall').fill('4');await loaded();assert.ok(await t('studio-sheet').locator('option').count()<=4);await t('studio-scaling').selectOption('percent');await t('studio-paper').selectOption('A4');await t('studio-orientation').selectOption('portrait');await loaded();await shot('portrait');
  await dialog.getByLabel('Preset name').fill('A4 review');await btn('Save preset').click();await btn('Reset').click();await loaded();await dialog.getByLabel('Saved presets').selectOption('A4 review');await loaded();await btn('Page setup').click();assert.equal(await t('studio-paper').inputValue(),'A4');await btn('Reset').click();await loaded();
  await btn('All deep analyses').click();await loaded();await shot('deep');assert.ok(await frame.locator('[data-template^=deep-]').count()>=14);
  await btn('All general reports').click();await loaded();await shot('general');assert.ok(await frame.locator('[data-template^=general-]').count()>=13);
  await t('studio-close').click();await t('desk-tab-reports').click();await t('studio-reports').click();await loaded();await shot('executive');await t('studio-close').click();
  await t('desk-tab-canvas').click();await t('canvas-print').click();await t('open-scenario-studio').click();await loaded();
  await t('studio-scenario').selectOption('2');await loaded();await t('template-tracking').click();await loaded();assert.ok(await frame.locator('[data-kind=baseline]').count()>0);await shot('scenario');await save('FPSO-Recovery-vs-Current');
  await btn('All deep analyses').click();await loaded();assert.equal((await save('FPSO-Deep-Analysis')).length,14);
  await t('studio-scenario').selectOption('0');await loaded();await btn('All general reports').click();await loaded();assert.equal((await save('FPSO-General-Reports')).length,13);
  await t('template-general-executive').click();await loaded();await pg.setViewportSize({width:390,height:844});await btn('Preview').click();await shot('mobile');assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  await t('studio-close').click();await t('packet-close').click();assert.equal(await pg.evaluate(()=>JSON.stringify(window.__wsApp.project.activities)),before);await pg.setViewportSize({width:1550,height:950});await pg.goto(new URL('/ws-harness.html?f=F47',url).href);await t('studio-f47').click();await loaded();await shot('classic');
  await btn('Title block').click();await t('studio-header').fill('{project} <test> · {page}/{pages}');await loaded();assert.ok((await frame.locator('.active .pl-head').innerText()).includes('<test>'));await t('studio-close').click();assert.deepEqual(errors,[]);console.log('PASS Print Studio');
}catch(e){await shot('failed');throw e;}finally{await browser.close();}
