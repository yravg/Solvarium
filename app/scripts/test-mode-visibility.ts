import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo#tab=gantt', process.env.UI_URL);
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({executablePath: process.env.CHROME});
try {
  const page = await browser.newPage({viewport:{width:1024,height:768}});
  await page.goto(url.href);
  const id = (name:string) => page.getByTestId(name);
  await id('planner-welcome-dismiss').click({timeout:9000});
  for (const control of ['hdr-focus','hdr-chrome-fold']) {
    await id('hdr-mode').click();
    const popup = id('mode-pop');
    assert.ok(await popup.evaluate(el=>el.contains(document.activeElement)));
    await id(control).evaluate(el=>el.click());
    await id('hdr-mode').waitFor({state:'hidden',timeout:2500});
    assert.equal(await popup.count(),0,control+' left a hidden modal');
    await id('hdr-mode').evaluate(el=>el.click());
    assert.equal(await popup.count(),0);
    await id(control).click();
    await id('hdr-mode').waitFor({state:'visible'});
    assert.equal(await popup.count(),0);
  }
  console.log('Mode closes on focus and header fold, stays closed on return');
} finally { await browser.close(); }
