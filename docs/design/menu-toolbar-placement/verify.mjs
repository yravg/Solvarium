import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import {pathToFileURL} from 'node:url';
const [playwright, aside, out] = process.argv.slice(2);
assert(out, 'Usage: node verify.mjs PLAYWRIGHT_INDEX ASIDE_EXECUTABLE PNG_OUTPUT_DIR');
const { chromium } = await import(pathToFileURL(resolve(playwright)));
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: aside, headless: true });
try {
await Promise.all(['placement','coexistence'].map(async name=>{
 const page=await browser.newPage({viewport:{width:2040,height:1200}});
 const errors=[],remote=[]; page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/^https?:/.test(r.url()))remote.push(r.url());});
 await page.goto(new URL(name + '.html', import.meta.url).href);
 await page.evaluate(()=>document.fonts.ready);
 await page.locator('#frame .baseline').evaluate(i=>i.decode());

 for(const [w,h] of [[2040,1000],[1440,900],[390,844]]){
  await page.getByRole('button',{name:w+' × '+h}).click();
  for(const ui of ['Old UI','New UI']){
   await page.getByRole('button',{name:ui,exact:true}).click();
   await page.getByRole('button',{name:'Before',exact:true}).click();
   const frame=page.locator('#frame');
   assert.deepEqual(await frame.evaluate(e=>[e.offsetWidth,e.offsetHeight]),[w,h]);
   assert.equal(await frame.locator('.baseline').evaluate(async i=>{await i.decode();return i.naturalWidth;}),w);
   await page.getByRole('button',{name:name==='placement'?'Compact tools + ribbon':'Split toolbar',exact:true}).click();
   if(ui==='Old UI') {assert.equal(await frame.locator('.preview-nav').count(),0);continue;}
   if(w>390){
    assert.equal(await frame.locator('[data-select]').count(),10);
    for(const id of ['file','edit','view','project','schedule','resources','analysis','reports','tools','help']){
      await frame.locator('[data-select='+id+']').click();
      assert.equal(await frame.locator('[data-active-menu]').getAttribute('data-active-menu'),id);
      assert.equal(await frame.locator(':scope > .oe-drop').count(),0);
      await frame.locator('[data-menu='+id+']').click();
      assert.equal(await frame.locator(':scope > .oe-drop').count(),1);
      assert.ok(await frame.locator(':scope > .oe-drop [role=menuitem]').count());
      await page.keyboard.press('Escape');
      assert.equal(await frame.locator(':scope > .oe-drop').count(),0);
    }
    await frame.locator('[data-select=schedule]').click();
    assert.match(await frame.locator('.oe-tbar').innerText(),/Calculate.*Track/is);
    if(name==='placement'){
      const groups = frame.locator('.icon-group');
      assert.equal(await groups.count(), 2);
      const icons = groups.locator('button');
      assert.equal(await icons.count(), 6);
      assert.ok((await groups.first().boundingBox()).x < 16);
      for (const icon of await icons.all()) {
        assert.equal((await icon.locator('svg').boundingBox()).width, 12);
        await icon.hover();
        assert.ok(await frame.locator('.tool-tooltip').innerText());
        await icon.click();
        assert.match(await frame.getByRole('status').innerText(), /Command preview/);
      }
      const ribbon = frame.locator('.restored-ribbon');
      assert.equal((await ribbon.boundingBox()).height, 130);
      await ribbon.getByRole('button', { name: 'Report', exact: true }).click();
      assert.equal(await ribbon.getByRole('button', { name: 'Report', exact: true }).getAttribute('aria-pressed'), 'true');
      assert.equal(await ribbon.getByRole('button', { name: 'Schedule', exact: true }).getAttribute('aria-pressed'), 'false');
      await ribbon.locator('img').evaluate(img => img.decode());
      await page.evaluate(() => document.activeElement.blur());
      await frame.screenshot({ path: out + '/placement-report-' + w + '.png' });
      await ribbon.getByRole('button', { name: 'Schedule', exact: true }).click();
      assert.equal(await frame.locator('[data-active-menu]').getAttribute('data-active-menu'), 'schedule');
      await page.keyboard.press('Escape');
    }else{
      await frame.getByRole('button',{name:'Use existing SDPM toolbar'}).click();
      assert.equal(await frame.locator('.preview-nav').count(),0);
      await page.getByRole('button',{name:'Split toolbar',exact:true}).click();
      assert.equal(await frame.getByRole('menu',{name:'Schedule menu',exact:true}).count(),1);
    }
   }else{
    await frame.getByRole('button',{name:'☰ Menu'}).click();
    await frame.locator('summary').filter({hasText:/^Schedule$/}).click();
    assert.ok(await frame.getByRole('menu',{name:'Schedule menu',exact:true}).isVisible());
    await page.keyboard.press('Escape');
   }
   if (w > 390) {
     await frame.locator('[data-menu="schedule"]').click();
     if (!(await frame.locator(':scope > .oe-drop').count())) await frame.locator('[data-menu="schedule"]').click();
     await frame.getByRole('menuitem', { name: /Progress, Control & Field Screens/ }).click();
     assert.ok(await frame.locator('.oe-drop-sub [role="menuitem"]').count());
     await page.keyboard.press('Escape');
     if (name === 'coexistence') await frame.locator('[data-menu="schedule"]').click();
   }
   await page.evaluate(()=>document.activeElement.blur()); await frame.screenshot({path:out+'/'+name+'-'+w+'.png'});
   await page.getByRole('button',{name:'Classic Layout',exact:true}).click();
   assert.equal(await frame.locator('.preview-nav').count(),0);
  }
 }
 assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
 await page.close();console.log(name,'passed 3 viewports, Old/New/Before, menus and mode comparison, offline');
}));
} finally {
  await browser.close();
}
