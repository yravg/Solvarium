import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url=new URL('/demo',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  await page.goto(url.href);
  await page.waitForSelector('#root > *');
  await page.evaluate(()=>document.querySelector('#root')?.remove());
  await page.evaluate(async()=>{await import('/scripts/status-tip-fixture.tsx')});
  const tip=page.getByTestId('wq-tipbubble'),amount=page.locator('#amount');
  const measure=async()=>page.evaluate(()=>{
    const chip=document.querySelector('.pa-chip')!.getBoundingClientRect();
    const button=document.querySelector('.pa-chip button')!.getBoundingClientRect();
    const project=document.querySelector('#project')!.getBoundingClientRect();
    if(document.documentElement.dataset.phone==="1")return !chip.width && !button.width && !project.width;
    return button.width>0 && chip.left<=button.left && chip.right>=button.right && project.left>=chip.right;
  });
  for(const width of [2040,1440,820,440]){
    await page.setViewportSize({width,height:960});
    await amount.hover();await tip.waitFor({timeout:2200});
    assert.ok(await measure());
    await page.evaluate(async()=>{const mod=await import('/scripts/parent-layout-fixture.tsx');mod.show('parent','Synthetic')});
    await page.getByTestId('parent-prompt').waitFor();
    await tip.waitFor({state:'hidden',timeout:1500});
    assert.ok(await measure());
    await page.evaluate(async()=>{const mod=await import('/scripts/parent-layout-fixture.tsx');mod.show('closed','Synthetic')});
    await page.getByTestId('parent-prompt').waitFor({state:'hidden'});
    await page.mouse.move(10,400);
    console.log(width,'status clear, tooltip removed on modal');
  }
  await amount.hover();await amount.evaluate(e=>e.remove());await page.waitForTimeout(650);
  assert.equal(await tip.count(),0);
}finally{await browser.close()}
