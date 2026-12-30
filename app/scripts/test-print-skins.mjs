import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pdfToText} from '../src/io/pdfText.ts';
const url=new URL(process.env.UI_URL);assert.ok(['127.0.0.1','localhost'].includes(url.hostname));
const browser=await chromium.launch(),pg=await browser.newPage({viewport:{width:1600,height:1000}}),errors=[];
pg.setDefaultTimeout(14000);pg.on('pageerror',e=>{errors.push(e.message);console.log(e.message);});
const t=id=>pg.getByTestId(id),dialog=t('print-studio');
const loaded=async()=>{
  await dialog.waitFor();await dialog.getByRole('status').filter({hasText:'Preparing'}).waitFor({state:'detached'});
  const fail=dialog.getByRole('alert');if(await fail.count())throw Error(await fail.first().innerText());
  await t('studio-frame').contentFrame().locator('.pl-page.active').waitFor({state:'attached'});
};
try{
  await pg.route('**/api/**',r=>r.abort());await pg.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
  await pg.goto(new URL('/demo',url).href);await pg.waitForFunction(()=>window.__wsApp?.projApi);
  assert.ok(await pg.evaluate(async () => (await import('/src/engine/ioWasmBridge.ts')).preloadIoWasm()));
  const before=await pg.evaluate(async()=>{const a=window.__wsApp,row=await a.projApi.createProject({from_template:'demo-fpso'});await a.projLoad();await a.projOpen(row,row.cutoffs[2].id);a.simpleSet(true);return JSON.stringify(a.project.activities);});
  await pg.evaluate(()=>window.__wsApp.setState(s=>({gantt:{...s.gantt,ganttTheme:'sand',p6Skin:'modern'}})));
  await t('desk-tab-gantt').click();await t('studio-gantt').click();await loaded();
  const frame=t('studio-frame').contentFrame();
  const check=async(theme,skin)=>{
    const plot=frame.locator(`.pl-page.active .print-lab-plot[data-theme="${theme}"][data-skin="${skin}"]`);
    await plot.waitFor();
    const fills=await plot.evaluate(el=>['table-header','axis-header','paper'].map(k=>getComputedStyle(el.querySelector(`[data-kind="${k}"]`)).fill));
    assert.equal(fills[0],fills[1]);assert.notEqual(fills[0],fills[2]);
    assert.equal(await frame.locator('[data-activity]').count(),JSON.parse(before).length);
  };
  await check('sand','modern');
  for(const skin of ['classic','modern']){
    await t('studio-skin-'+skin).click();
    for(const theme of ['p6-default','print-hc','sand','ocean','dark-slate']){
      await t('studio-theme-'+theme).click();await loaded();await check(theme,skin);
      const print=await browser.newPage();await print.emulateMedia({media:'print'});
      await print.setContent('<!doctype html>'+await t('studio-frame').evaluate(f=>f.contentDocument.documentElement.outerHTML));
      const pdf=await print.pdf({preferCSSPageSize:true,printBackground:true});
      const {pages,text}=await pdfToText(new Uint8Array(pdf));assert.equal(pages,await print.locator('.pl-page').count());assert.ok(text.includes('FPSO'));await print.close();
      console.log('PASS',theme,skin,pages);
    }
  }
  await t('studio-match-view').click();await check('sand','modern');
  assert.equal(await pg.evaluate(()=>JSON.stringify(window.__wsApp.project.activities)),before);assert.deepEqual(errors,[]);
}finally{await browser.close();}
