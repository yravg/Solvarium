import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = new URL('/demo#tab=reports',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  const root=page.getByTestId('rpt-live-preview-root');
  await root.waitFor({timeout:6000});
  await root.evaluate(el=>{
    for(const key of ['paper-A4','orient-landscape','orient-portrait']){
      el.querySelector<HTMLButtonElement>('[data-testid=rpt-live-preview-'+key+']')!.click();
    }
  });
  await page.locator('[data-testid=rpt-live-preview-root][data-orientation=portrait][data-paper=A4]').waitFor({timeout:4000});
  assert.match(await root.getAttribute('data-page-css') || '',/size: A4 portrait/);
  assert.deepEqual(errors,[]);
  console.log('A4 portrait preview and batched paper changes passed');
} finally {await browser.close()}
