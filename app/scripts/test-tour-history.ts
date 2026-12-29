import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=new URL('/demo',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  url.hash='tab=settings';
  await page.goto(url.href);
  await page.waitForSelector("#root > *");
  await page.evaluate(()=>document.querySelector("#root")?.remove());
  await page.evaluate(async()=>{
    const {installModalFocus}=await import("/src/util/modalFocus.ts");installModalFocus();
    const {show}=await import('/scripts/parent-layout-fixture.tsx');
    history.replaceState({},"","#tab=settings");
    history.pushState({},'', '#tab=data');
    const draw=()=>show('tour','Sample');
    const settings=document.createElement('div');
    settings.setAttribute('role','dialog');
    settings.setAttribute('aria-modal','true');
    settings.tabIndex=-1;
    window.addEventListener('hashchange',()=>{
      draw();
      if(location.hash.includes('settings')){
        document.body.prepend(settings);
        settings.focus();
      }else settings.remove();
    });
    draw();
  });
  const button=page.locator('.dialog.tour button').nth(1);
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await button.focus();
  const attempts=await page.evaluate(()=>{
    const cell=document.createElement('input');
    cell.value='Example';
    let count=0;
    cell.addEventListener('focusin',()=>{if(++count<10)cell.select()});
    document.body.prepend(cell);
    cell.focus();
    cell.remove();
    return count;
  });
  assert.equal(attempts,0,'A background editor handled a redirected focus event');
  assert.deepEqual(errors,[]);
  assert.ok(await button.evaluate(el=>document.activeElement===el));
  for(let i=0;i<4;i++){
    await page.goBack();
    await page.waitForFunction(()=>location.hash.includes('settings'));
    assert.ok(await button.evaluate(el=>document.activeElement===el),'Back moved focus off selected tour action');
    await page.goForward();
    await page.waitForFunction(()=>location.hash.includes('data'));
    assert.ok(await button.evaluate(el=>document.activeElement===el),'Forward moved focus off selected tour action');
  }
}finally{await browser.close()}
