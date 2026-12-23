import {chromium} from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const base=new URL(process.env.UI_URL);assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser=await chromium.launch(),p=await browser.newPage({viewport:{width:1440,height:900}}),errors=[];
p.setDefaultTimeout(8500);p.on('pageerror',e=>errors.push(e.message));
const t=id=>p.getByTestId(id),panel=t('coordination'),button=name=>panel.getByRole('button',{name,exact:true});
const shot=async name=>{if(process.env.SHOTS_DIR)await p.screenshot({path:`${process.env.SHOTS_DIR}/coord-${name}.png`});};
try{
 await p.route('**/api/**',r=>r.abort());await p.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
 await p.goto(new URL('/demo',base).href);await p.waitForFunction(()=>window.__wsApp?.projApi);
 const old=await p.evaluate(async()=>{const a=window.__wsApp,row=await a.projApi.createProject({from_template:'sample-road'});await a.projLoad();await a.projOpen(row,row.cutoffs[0].id);a.simpleSet(true);return JSON.stringify(a.project.activities);});
 if(await t('smw-chat-expand').isVisible())await t('smw-chat-expand').click();
 await t('smw-chat-input').fill('Draw a time-location chart');await t('smw-chat-send').click();
 const bars=panel.locator('.co-lane');await bars.first().waitFor();assert.equal(await bars.count(),67);
 const row=bars.filter({hasText:'M030'});const width=()=>row.locator('i').last().evaluate(e=>e.getBoundingClientRect().width);
 const initial=await width();await row.click();await panel.getByRole('spinbutton').fill('20');await button('Update preview').click();await bars.first().waitFor();assert.ok(await width()>initial);await shot('chart');
 await panel.getByText(/Add submissions/).click();await button('Reset').click();const input=panel.locator('input[type=file]');const file=(name,body)=>({name,mimeType:'text/csv',buffer:Buffer.from('ID,Days,Contractor\n'+body)});
 const u=file('utils.csv','M030,20,Utilities'),c=file('civil.csv','S1E,11,Civil');
 await input.setInputFiles([u,file('bad.csv','M030,19,Other')]);await button('Review updates').click();await panel.getByRole('alert').getByText(/duplicate submission/).or(panel.getByRole('alert').filter({hasText:/duplicate submission/})).first().waitFor();assert.equal(await button('Save separate scenario').count(),0);
 const link={...c,buffer:Buffer.from('ID,Days,Contractor,ActualStart,AddFS\nS1E,11,Civil,,M020')};
 await input.setInputFiles([u,link]);await button('Review updates').click();await panel.getByText(/Add FS from M020/).waitFor();
 assert.ok(await button('Save separate scenario').isDisabled());await panel.getByLabel(/I reviewed/).check();
 const count=await p.evaluate(()=>{const a=window.__wsApp;a.project.activities[0].name+=' stale';return a.loadScenarios().length;});
 await button('Save separate scenario').click();await panel.getByText(/Master changed/).waitFor();
 assert.equal(await p.evaluate(()=>{const a=window.__wsApp;a.project.activities[0].name=a.project.activities[0].name.slice(0,-6);return a.loadScenarios().length;}),count);
 await input.setInputFiles([u,c]);await button('Review updates').click();await panel.getByText(/utils.csv \/ Utilities/).waitFor();await panel.getByText(/civil.csv \/ Civil/).waitFor();assert.equal(await panel.locator('tbody tr').count(),2);await shot('review');
 await button('Test new sequence').click();await button('Stop').click();assert.equal(await button('Save separate scenario').count(),0);
 await button('Test new sequence').click();await panel.getByText('12 → 1',{exact:true}).waitFor();assert.ok(await button('Save separate scenario').isDisabled());assert.ok(await panel.locator('.co-team strong').count()>=5);await shot('resolved');
 await panel.getByLabel(/I reviewed/).check();await panel.locator('.co-options button').last().click();assert.ok(await button('Save separate scenario').isDisabled());assert.match(await panel.locator('.co-stats').innerText(),/12 → 0/);
 await panel.locator('.co-options button').first().click();await panel.locator('.co-log summary').click();await shot('team');await panel.locator('.co-log summary').click();
 const download=p.waitForEvent('download');await button('Download decision record').click();const record=JSON.parse(await fs.readFile(await (await download).path(),'utf8'));assert.equal(record.alternatives.length,2);assert.ok(record.alternatives.every(x=>x.worker));assert.equal(record.alternatives[1].overlaps,0);assert.equal(record.links.length,11);assert.equal(record.changes.length,2);assert.equal(record.ends[1],record.ends[2]);assert.equal(record.project,undefined);
 await panel.getByLabel(/I reviewed/).check();await button('Save separate scenario').click();await button('Saved to F80').waitFor();assert.equal(await p.evaluate(()=>JSON.stringify(window.__wsApp.project.activities)),old);
 assert.equal(await p.evaluate(()=>window.__wsApp.loadScenarios().at(-1).project.activities.find(x=>x.id==='M030').dur),20);
 await button('Time × location').click();for(const width of [1920,1280,390]){await p.setViewportSize({width,height:850});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+2));}
 await p.setViewportSize({width:1440,height:900});await t('desk-tab-workflows').click();await t('desk-flow-coord').click();await bars.first().waitFor();assert.deepEqual(errors,[]);console.log('PASS',record.ends,record.before.length,record.after.length);
}catch(e){console.log(errors,(await panel.innerText({timeout:800}).catch(()=>'' )).slice(0,800));await shot('failed');throw e;}finally{await browser.close();}
