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
  assert.equal(await dialog.locator('[data-testid^="template-"]').count(),60);
  const check=async(key,name,count,minCharts)=>{
    await t('studio-pack-'+key).click();await loaded();
    const ids=await save('FPSO-'+name);
    assert.equal(ids.length,count);assert.ok(ids.every(k=>k.startsWith(key+'-')));
    const audit=await t('studio-frame').evaluate(el=>{
      const d=el.contentDocument;d.documentElement.classList.remove('ready');
      const plots=[...d.querySelectorAll('.pl-visual svg')];
      const bad=plots.filter(svg=>[...svg.querySelectorAll('text')].some(t=>{const b=t.getBBox();return b.x<-.5||b.x+b.width>svg.viewBox.baseVal.width+.5}));
      const invalid=/\b(?:NaN|undefined|Infinity)\b|\[object Object\]/.test(d.body.innerText);
      const data=[...d.querySelectorAll('.pl-page')].map(p=>p.dataset.template);
      d.documentElement.classList.add('ready');return {invalid,bad:bad.length,plots:plots.length,data};
    });
    console.log('Audit',key,audit.plots,audit.bad,audit.invalid);
    assert.equal(audit.invalid,false);assert.equal(audit.bad,0);assert.ok(audit.plots>=minCharts);
    await t('studio-sheet').selectOption('1');await shot(key);
  };
  await check('fuse','Fuse-Quality',5,0);
  await check('risk','Quantitative-Risk',5,2);
  await check('visual','Dashboard-V2',6,5);
  await check('trend','Update-Trends',3,3);
  await t('studio-specialists').click();await loaded();assert.equal(await frame.locator('[data-template=contents] tbody tr').count(),25);
  assert.equal(await frame.locator('[data-template=trend-finish] tbody tr').count(),3);
  await btn('Page setup').click();await t('studio-paper').selectOption('A4');await loaded();
  for(const orientation of ['landscape','portrait']){
    await t('studio-orientation').selectOption(orientation);await loaded();
    const n=await t('studio-sheet').locator('option').count();
    assert.ok(n>=25);console.log('PASS A4',orientation,n);
    const bad=await t('studio-frame').evaluate(frame=>{
      const d=frame.contentDocument;d.documentElement.classList.remove('ready');
      const errors=[...d.querySelectorAll('.pl-visual svg')].filter(svg=>[...svg.querySelectorAll('text')].some(t=>{const b=t.getBBox();return b.x<-.5||b.x+b.width>svg.viewBox.baseVal.width+.5}));
      d.documentElement.classList.add('ready');return errors.map(svg=>svg.getAttribute('aria-label'));
    });assert.deepEqual(bad,[]);
  }
  await t('studio-close').click();await t('desk-tab-canvas').click();await t('canvas-print').click();await t('open-scenario-studio').click();await loaded();
  await t('studio-scenario').selectOption('0');await loaded();await check('planlab','PlanLab-Decisions',6,4);
  assert.ok(await frame.locator('[data-template=planlab-rank] tbody tr').count()>=2);
  await pg.setViewportSize({width:390,height:844});await btn('Preview').click();await shot('specialist-mobile');assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));
  assert.equal(await pg.evaluate(()=>JSON.stringify(window.__wsApp.project.activities)),before);assert.deepEqual(errors,[]);
  console.log('PASS 25 specialist reports, charts, saved versions, canvas and unmodified schedule');
}catch(e){await shot('specialist-failed');throw e;}finally{await browser.close();}
