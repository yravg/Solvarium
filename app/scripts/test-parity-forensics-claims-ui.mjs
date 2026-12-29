import assert from 'node:assert/strict';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {readFile,mkdtemp,rm} from 'node:fs/promises';
import {chromium} from 'playwright';
import {seed} from './test-parity-forensics-claims.mjs';

const browser=await chromium.launch({executablePath:process.env.HOME+'/Applications/Aside.app/Contents/MacOS/Aside'});
try {
for(const [width,height] of [[1440,900],[390,844]]){
  const p=await browser.newPage({acceptDownloads:true,viewport:{width,height}});
  p.setDefaultTimeout(6000);
  const downloadPath=await mkdtemp(join(tmpdir(),'aside-claims-'));
  await (await p.context().newCDPSession(p)).send('Page.setDownloadBehavior',{behavior:'allow',downloadPath});
  const errors=[];
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
  const id=k=>p.getByTestId(k);
  const click=k=>id(k).click();
  const layout=async k=>{
    const issues=await id(k).evaluate(root=>{
      const problems=[];
      if(document.documentElement.scrollWidth>innerWidth || root.scrollWidth>root.clientWidth+1) problems.push([root.clientWidth,root.scrollWidth]);
      const controls=[...root.querySelectorAll('button,input:not([type=date]),select')].filter(x=>x.offsetWidth>2 && x.offsetHeight>2);
      for(const [i,a] of controls.entries()) for(const b of controls.slice(i+1)){
        const x=a.getBoundingClientRect(),y=b.getBoundingClientRect();
        if(Math.min(x.right,y.right)-Math.max(x.left,y.left)>2 && Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2) problems.push([a.outerHTML.slice(0,90),b.outerHTML.slice(0,90)]);
      }
      return problems;
    });
    console.log(width,k,issues.slice(0,4));
    assert.deepEqual(issues,[]);
    assert.doesNotMatch(await id(k).innerText(),/NaN|undefined/);
  };
  try{
    await p.addInitScript(data=>{if(!localStorage.getItem('airl.projects.v1')) for(const [k,v] of Object.entries(data)) localStorage.setItem(k,v)},await seed());
    await p.goto((process.env.SOLV_URL||'http://localhost:4376')+'/demo#tab=tia&p=CLM&v=Update%202',{waitUntil:'networkidle',timeout:30000});
    if(await id('planner-welcome').isVisible()) await click('planner-role-p6');
    if(await id('planner-checklist-min').isVisible()) await click('planner-checklist-min');
    const tie=id('tia-ties-to-1').locator('xpath=ancestor::div[contains(@class,"r")][1]').locator('select');
    for(const [type,delta] of [['SS','+2 cd'],['FF','0 cd'],['FS','+5 cd']]){
      await tie.selectOption(type);
      await click('fx-tia-insert');
      assert.equal(await id('fx-tia-cd-M').innerText(),delta);
    }
    await layout('fx-tia');
    await click('fx-tia-discard');
    assert.equal(await id('fx-tia-cd-M').count(),0);
    await click('fx-tia-insert');
    await click('fx-tia-apply');
    await id('fx-tia-undo').waitFor();
    await p.locator('option').filter({hasText:'D0 Delay 0'}).first().waitFor({state:'attached'});
    await p.keyboard.press('F9');
    assert.match(await id('f10-status').innerText(),/OK · 0 warnings/);
    assert.match(await id('f10-run').innerText(),/CPM/);
    await id('ws-win-F10').locator('.ws-title').dblclick();
    assert.match(await id('f10-dg').innerText(),/Calculated finish\s+04-Aug-24/);
    assert.match(await id('f10-dg').innerText(),/Activity M\s+0d\s+02-Aug-24/);
    await click('f10-dg-close');
    await click('fx-tia-undo');
    await p.locator('option').filter({hasText:'D0 Delay 0'}).first().waitFor({state:'detached'});
    await click(width<860?'fx-nav-windows':'sub-windows');
    await id('fx-attr-totals').waitFor();
    console.log(await id('fx-attr-totals').innerText(),await id('fx-drag-row-B').innerText());
    assert.match(await id('fx-drag-row-B').innerText(),/16d\s+13d\s+\+3d\s+USD1,500/);
    assert.deepEqual((await id('fx-attr-totals').innerText()).match(/[0-9]+/g),['3','3','3','0','2','1','3','0']);
    await layout('fx-windows');
    await click(width<860?'fx-nav-tia':'sub-tia');
    const download=async fmt=>{
      const [file]=await Promise.all([p.waitForEvent('download'),click('fx-tia-claims-'+fmt)]);
      assert.equal(await file.failure(),null);
      assert.equal(file.suggestedFilename(),'claims-pack.'+fmt);
      return readFile(join(downloadPath,file.suggestedFilename()),'utf8');
    };
    const pack=JSON.parse(await download('json'));
    console.log(pack.summary);
    const {before,after,finishDeltaWd}=pack.tia.rows[0];
    assert.deepEqual([before,after,finishDeltaWd],['2024-07-30','2024-08-04',5]);
    assert.equal(pack.summary.concurrentDelayWd,2);
    assert.equal(pack.summary.totalObservedDelayWd,3);
    assert.equal(pack.tia.rows[0].milestones.find(x=>x.id==='M').days,5);
    const html=await download('html');
    assert.match(html,/Activity B/);
    assert.doesNotMatch(html,/NaN|undefined|href=/);
    const [popup]=await Promise.all([p.waitForEvent('popup'),click('fx-tia-claims-pdf')]);
    await popup.locator('table').first().waitFor();
    const print=await browser.newPage();
    await print.setContent(await popup.content());
    assert.match(await print.locator('body').innerText(),/Activity B/);
    const pdf=await print.pdf({preferCSSPageSize:true});
    assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
    assert.ok(pdf.length>5000);
    console.log('PDF bytes',pdf.length);
    await print.close();
    await popup.close();
    await click(width<860?'fx-nav-eot':'sub-eot');
    const [record]=await Promise.all([p.waitForEvent('download'),click('fx-claims-json')]);
    assert.equal(await record.failure(),null);
    const eot=JSON.parse(await readFile(join(downloadPath,'eot-claims-pack.json'),'utf8'));
    assert.deepEqual(eot.summary,pack.summary);
    assert.equal(eot.tia.rows[0].milestones.find(x=>x.id==='M').days,5);
    await layout('fx-eot');
    await p.evaluate(()=>{location.hash='tab=solvaforensic&r=112'});
    await id('f112-rows').waitFor();
    assert.match(await id('f112-rows').innerText(),/Activity B/);
    assert.match(await id('f112-completion').innerText(),/2024-07-27 → 2024-07-30/);
    await layout('f112');
    assert.deepEqual(errors,[]);
    console.log(width,height,'PASS');
  }catch(e){console.log(errors,await p.evaluate(()=>document.querySelector('.fx')?.innerText.slice(-550)));throw e}
  finally{await p.close();await rm(downloadPath,{recursive:true,force:true})}
}
}finally{await browser.close()}
