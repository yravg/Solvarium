import assert from 'node:assert/strict';
import {chromium} from 'playwright';

const url = new URL('/demo#tab=reports&mode=simple&sort=name',process.env.UI_URL);
assert.ok(['localhost','127.0.0.1','[::1]'].includes(url.hostname));
const browser=await chromium.launch({executablePath:process.env.CHROME});
try {
  const page=await browser.newPage({viewport:{width:1024,height:768}});
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.getByTestId('scenario-prompt').click();
  const input=page.getByTestId('smw-chat-input');
  const burst='Scenario 2 '.repeat(24);
  await input.pressSequentially(burst);
  assert.ok((await input.innerText()).replaceAll('\u00a0',' ').includes(burst.trim()));
  for(const [key,selector] of [['@','agent-at-picker'],['#','agent-hash-picker']]){
    await input.pressSequentially(' '+key);
    const picker=page.getByTestId(selector);
    await picker.waitFor({timeout:2500});
    await input.press('Escape');
    await picker.waitFor({state:'hidden',timeout:2500});
    await input.press('Backspace');
    await input.pressSequentially(key);
    await picker.waitFor({timeout:2500});
    assert.equal(await picker.locator('[aria-selected=true]').first().getAttribute('data-idx'), '0');
    await input.press('Escape');
  }
  assert.deepEqual(errors,[]);
  console.log('PASS rapid chat input, dismissal and reopening both pickers');
} finally {await browser.close()}
