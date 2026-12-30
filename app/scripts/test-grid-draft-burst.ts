import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = new URL('/demo#tab=data',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  const cell=page.locator('input[data-testid^="dur-"]').first();
  const before=await cell.inputValue();
  await cell.fill('draft');
  await cell.evaluate((el:HTMLInputElement)=>{
    for(let i=0;i<150;i++){
      const data=String(i);
      el.setRangeText(data,0,el.value.length,'end');
      el.dispatchEvent(new InputEvent('input',{bubbles:true,data}));
    }
  });
  await cell.blur();
  assert.equal(await cell.inputValue(),'149');
  await page.getByTestId('data-apply').click();
  await page.waitForFunction(()=>(window as any).__wsApp.project.activities[0].dur===149);
  await page.keyboard.press('Control+z');
  await page.waitForFunction(v=>(window as any).__wsApp.project.activities[0].dur===Number(v),before);
  await page.waitForFunction(v=>document.querySelector<HTMLInputElement>('input[data-testid^="dur-"]')?.value===v,before,{timeout:3000});
  assert.equal(await cell.inputValue(),before);
  await page.getByTestId('hdr-search').click();
  const search=page.getByTestId('wq-palette-input');
  await search.press('ArrowDown');
  await search.pressSequentially('a');
  assert.equal(await search.getAttribute('aria-activedescendant'),'wq-pal-0');
  const burst='Search123'.repeat(15);
  await search.pressSequentially(burst);
  assert.equal(await search.inputValue(),'a'+burst);
  await search.press('Escape');
  await search.waitFor({state:'hidden'});
  assert.deepEqual(errors,[]);
  console.log('PASS 150 draft updates, Apply, Undo and no console errors');
} finally {await browser.close()}
