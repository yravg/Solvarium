import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {demoLogin} from './lib/demo-login.mjs';
import {makeCalendar,solveCPM} from '../src/engine/engine.js';
import {projectToGanttWorkbook} from '../src/io/xlsxGantt.js';
const base=process.env.REVIEW_FIXTURE;
assert.match(base||'',/^http:\/\/127\.0\.0\.1:\d+$/);
const {cookie}=await demoLogin(base),[name,value]=cookie.split('=');
const browser=await chromium.launch();
try{
  const ctx=await browser.newContext({viewport:{width:1440,height:1000}});await ctx.addCookies([{name,value,url:base}]);
  const p=await ctx.newPage(),guest=await browser.newPage({viewport:{width:390,height:844}}),wi=k=>p.getByTestId('wi-'+k);
  p.setDefaultTimeout(15000);guest.setDefaultTimeout(8000);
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
  await p.goto(base+'/?whatif=1');await wi('file').setInputFiles({name:'Survey.xlsx',mimeType:'application/octet-stream',buffer:source});
  await wi('layout').waitFor();await wi('edit').click();await wi('row-VESSEL-SURVEY-01').click();await wi('watch').click();await wi('mode-logic').click();await wi('release').fill('2028-03-24');await wi('apply').click();await p.getByLabel('Case name',{exact:true}).fill('Earlier survey');await wi('pin').click();await wi('present').click();await wi('ack').check();await wi('present').click();
  const links=p.locator('.sd-links'),button=n=>links.getByRole('button',{name:n,exact:true}).first();await links.locator('summary').click();
  const create=async()=>{const sent=p.waitForRequest(r=>r.method()==='POST'&&r.url().endsWith('/review-links'));await button('Create link').click();const data=(await sent).postDataJSON();assert.deepEqual(Object.keys(data).sort(),['domain','pages','title']);assert.ok(data.pages.every(x=>Object.keys(x).sort().join()==='items,title'));return links.locator('input[readonly]').inputValue();};
  assert.equal(await links.locator('select').inputValue(),'company');assert.equal(await links.getByLabel('Company domain').inputValue(),'');assert.ok(await button('Create link').isDisabled());
  await links.getByLabel('Company domain').fill('@Example.test');await button('Remember domain on this browser').click();await links.getByText(/domain saved/).waitFor();const restricted=await create();await guest.goto(restricted);await guest.getByText('Verify your work email').waitFor();assert.equal(await guest.locator('svg').count(),0);
  await links.locator('select').selectOption('anyone');const url=await create();await guest.goto(url);await guest.locator('svg text').first().waitFor();await guest.getByText('Next').click();assert.match(await guest.locator('output').innerText(),/^2 /);
  assert.ok(await guest.evaluate(()=>document.body.scrollWidth<=innerWidth));await guest.setViewportSize({width:1440,height:900});
  if(process.env.REVIEW_PROOF)await guest.screenshot({path:process.env.REVIEW_PROOF+'/viewer.png'});
  await button('Revoke').click();await button('Confirm revoke').click();await links.locator('section div').nth(1).waitFor({state:'detached'});await guest.reload();await guest.getByText('Presentation unavailable').waitFor();
  await button('Revoke').click();await button('Confirm revoke').click();await links.locator('section').waitFor({state:'detached'});
  await links.locator('summary').click();
  await p.route('**/api/auth/config',route=>route.fulfill({json:{mail:false,google:false}}));
  await links.locator('summary').click();await links.locator('select').waitFor();
  assert.equal(await links.locator('select').inputValue(),'company');assert.equal(await links.getByLabel('Company domain').inputValue(),'example.test');await links.getByText(/verification is off/).waitFor();
  assert.ok(await button('Create link').isDisabled());assert.equal(await links.locator('select').inputValue(),'company');
  console.log('PASS: isolated creator, slide-only payload, company gate, public read, navigation, mobile, revoke');
}finally{await browser.close();}
