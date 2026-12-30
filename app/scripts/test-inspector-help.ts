import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo#tab=data&mode=planlab', process.env.UI_URL);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 768 } });
  const byId = (id: string) => page.getByTestId(id);
  const help = byId('help-dialog');
  const opener = byId('insp-help');
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url.href);
  await byId('planner-welcome-dismiss').click();
  await opener.waitFor();
  await page.evaluate(() => (window as any).__wsApp.wsOpen('F10'));
  await byId('ws-win-F10').evaluate(el => (window as any).__wsApp.wsDock(el.dataset.wsGid, 'center'));
  await page.locator('.ws-cover').waitFor();
  for (const maximized of [true, false]) {
    await byId('bp-max').click();
    assert.equal(await page.locator('.ws-main').isHidden(), maximized);
    await opener.click();
    await help.waitFor({ state: 'visible', timeout: 4000 });
    for (const key of ['Tab', 'Shift+Tab']) {
      await page.keyboard.press(key);
      assert.ok(await help.evaluate(el => el.contains(document.activeElement)));
    }
    await page.keyboard.press('Escape');
    await help.waitFor({ state: 'detached' });
    assert.ok(await opener.evaluate(el => el === document.activeElement));
    assert.equal(await page.locator('.ws-main').isHidden(), maximized);
  }
  assert.deepEqual(errors, []);
  console.log('PASS Inspector Help focus, dismissal and restoration with maximized and regular Activity Details');
} finally {
  await browser.close();
}
