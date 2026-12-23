import { CATALOG } from '../src/projects/store.js';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base=new URL(process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser=await chromium.launch(), errors=[];
try {
 const page=await browser.newPage({viewport:{width:1440,height:900}});
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
 page.setDefaultTimeout(12000);
 await page.route('**/api/**',r=>r.abort());
 await page.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
 await page.goto(new URL('/demo',base).href);
 await page.waitForFunction(()=>window.__wsApp?.projApi);
 const t=id=>page.getByTestId(id);
 const keys=process.env.ALL_DEMOS ? CATALOG.filter(e=>e.shelf==='demos' && e.key!=='sample-software').map(e=>e.key) : ['demo-fpso','demo-spider-5','demo-riv'];
 for (const key of [...keys,'sample-software']) {
 if (process.env.ALL_DEMOS) {await page.evaluate(()=>{localStorage.clear(); sessionStorage.clear();});await page.goto(new URL('/demo',base).href);await page.waitForFunction(()=>window.__wsApp?.projApi);}
 const prior=await page.evaluate(async k=>{
 const a=window.__wsApp,p=await a.projApi.createProject({from_template:k}); await a.projLoad();
 const c=p.cutoffs.find(x=>/^Update 3\b/.test(x.label)) || p.cutoffs[0];
 if (!await a.projOpen(p,c.id)) throw Error('Open failed'); a.simpleSet(true);
 return [a.loadScenarios().length,JSON.stringify(a.project.activities),c.label];},key);
 console.log(key,prior[2]);
 if(await t('smw-chat-expand').isVisible()) await t('smw-chat-expand').click();
 if(key==='sample-software') {
   await page.evaluate(()=>{
     const a=window.__wsApp,orig=a.agentVals.bind(a); let value='rules'; window.testSends=[];
     a.agentVals=(...args)=>{const v=orig(...args); return {...v,agChat:{...v.agChat,apply:'accept',options:[...v.agChat.options,{id:'stub',label:'Test provider',ok:true}],value,onProvider:id=>{value=id;a.forceUpdate();}},onAgentSend:q=>window.testSends.push(q)};}; a.forceUpdate();
   });
   await page.locator('.smw-engine').click();await page.getByText('Test provider',{exact:true}).click();
   await t('smw-chat-input').fill('What is my status?');await t('smw-chat-send').click();
   await page.waitForFunction(()=>window.testSends.length===1);
 }
 await t('smw-chat-input').fill('Compare three scenarios: current plan vs 5 days delay vs 3 days recovery');
 await t('smw-chat-send').click();
 await t('scenario-board').waitFor();
 await t('scenario-board').locator('article').first().waitFor().catch(async e=>{console.error(await t('scenario-board').innerText());throw e;});
 if(key==='sample-software')assert.deepEqual(await page.evaluate(()=>window.testSends),['What is my status?']);
 const count=await t('scenario-card').count();console.log(count,await t('scenario-board').locator(':scope > .sk-scroll tbody tr').count(),(await t('scenario-board').innerText()).slice(0,380));
 assert.ok(count>=2,key); assert.equal(await t('scenario-board').locator('article progress').count(),count);
 if(key==='demo-fpso') {assert.equal(count,3);assert.match(await t('run-trace').innerText(),/Run complete/);
 const impact=t('milestone-impact');const all=await impact.locator('tbody tr').count();assert.ok(all>1);
 await impact.getByRole('checkbox').check();const moved=await impact.locator('tbody tr').count();assert.ok(moved>0&&moved<all);
 assert.ok(await impact.locator('[data-shift=late]').count()>0);assert.ok(await impact.locator('[data-shift=early]').count()>0);assert.equal(await t('scenario-board').locator(':scope > .sk-scroll tbody tr').count(),3);}
 if(process.env.SHOTS_DIR && ['demo-fpso','demo-riv'].includes(key))await page.screenshot({path:process.env.SHOTS_DIR+'/'+key+'.png'});
 const download=page.waitForEvent('download');await t('scenario-board').getByText('Export run JSON').click();
 const evidence=JSON.parse((await (await import('node:fs/promises')).readFile(await (await download).path(),'utf8')));
 assert.equal(evidence.cards.length,count);assert.ok(evidence.cards[0].run);assert.ok(!evidence.cards[0].project);
 await t('scenario-board').getByText('Save as scenario').first().click();
 await t('scenario-board').getByText('Saved to F80').waitFor();
 assert.deepEqual(await page.evaluate(()=>{const a=window.__wsApp;return [a.loadScenarios().length,JSON.stringify(a.project.activities),a.loadScenarios().at(-1).id===a.scenarios.at(-1).id,document.documentElement.scrollWidth<=innerWidth+2];}),[prior[0]+1,prior[1],true,true]);
 await t('scenario-board').getByText('Test +10 / −5 working days').click(); await t('scenario-card').getByText('Delay +10 wd').waitFor();
 await t('scenario-board').getByText('Back to work area').click(); await t('scenario-board').waitFor({state:'detached'});
 }
 await page.evaluate(async()=>{const a=window.__wsApp,p=await a.projApi.createProject({from_template:'demo-fpso'});await a.projLoad();await a.projOpen(p,p.cutoffs[5].id);a.simpleSet(true);});
 await t('scenario-prompt').click();await t('smw-chat-send').click();await t('scenario-board').getByText('Closed',{exact:true}).first().waitFor();
 assert.equal(await t('scenario-board').locator(':scope > .sk-scroll tbody tr').count(),6);
 assert.match(await t('scenario-board').innerText(),/Review closeout/);
 assert.equal(await t('scenario-card').count(),1);
 assert.equal(await t('scenario-board').getByText('Save as scenario').count(),0);
 await t('scenario-board').getByText('Open update').first().click();await t('scenario-board').waitFor({state:'detached'});
 assert.equal(await page.evaluate(()=>window.__wsApp.projActive().cutoff.ver),1);
 assert.deepEqual(errors,[]);
} finally {await browser.close();}
if (process.env.SPRJ_DIR) {
 const fs=await import('node:fs');
 const folder=process.env.SPRJ_DIR, names=fs.readdirSync(folder).filter(n=>/^1km.*\.sprj$/i.test(n));
 const testBrowser=await chromium.launch();
 try {
  const pg=await testBrowser.newPage({viewport:{width:1440,height:900}});
  pg.setDefaultTimeout(8000);
  pg.on('pageerror',e=>errors.push(e.message));
  let checked=0;
  await pg.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==base.origin || u.pathname.startsWith('/api/'))return r.abort();
   if(u.pathname==='/test-input')return r.fulfill({body:fs.readFileSync(folder+'/'+names[checked]),contentType:'application/octet-stream'});
   return r.continue();
  });
  await pg.addInitScript(()=>localStorage.setItem('solv.plannerOnboarding.v1',JSON.stringify({welcomeDismissed:true,checklistOpen:false,checklistMinimized:true})));
  await pg.goto(new URL('/demo',base).href); await pg.waitForFunction(()=>window.__wsApp?.projApi);
  for(const name of names){
   await pg.evaluate(async n=>{
    const a=window.__wsApp;
    const f=new File([await (await fetch('/test-input')).arrayBuffer()],n);
    await a.importFile(f,{trainingDemo:true,toProject:false,asRef:false});
   },name);
   await pg.getByTestId('sprj-login').waitFor();
   assert.ok(await pg.evaluate(()=>{const u=window.__wsApp.state.sprjLogin.access.users;return u.length===1&&!u[0].password&&!u[0].hash;}));
   await pg.getByTestId('sprj-login').locator('tbody tr').click();await pg.getByTestId('sprj-login-ok').click();
   await pg.waitForFunction(n=>window.__wsApp.state.customName===n,name);
   const stats=await pg.evaluate(()=>{const a=window.__wsApp;a.simpleSet(true);a.setState({importPanel:false});return [a.project.ext?.spiderRiskHistory?.trials,a.project.ext?.SPMODES?.modes.length,a.state.importError];});
   assert.ok(stats[0]===10000 && stats[1]>=32,name+' '+JSON.stringify(stats));
   await pg.getByTestId('smw-chat-input').fill('Show success probability trends and Monte Carlo scenarios');
   await pg.getByTestId('smw-chat-send').click();
   const board=pg.getByTestId('scenario-board');await board.getByText('Native success probability trends').waitFor();
   assert.match(await board.innerText(),/10,000 Monte Carlo samples/);
   assert.ok(await board.locator('article progress').count()>=2);
   if(name==='1km_road.005.sprj'){
    assert.match(await board.innerText(),/45\.04%/);
    assert.doesNotMatch(await board.innerText(),/Actual cost: Not recorded/);
    if(process.env.SHOTS_DIR)await pg.screenshot({path:process.env.SHOTS_DIR+'/road-005.png'});
   }
   await board.getByText('Back to work area').click();checked++;console.log('Chat passed',name);
  }
  assert.equal(checked,29);assert.deepEqual(errors,[]);
 }finally{await testBrowser.close();}
}
