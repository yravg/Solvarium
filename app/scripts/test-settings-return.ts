import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo#tab=gantt', process.env.UI_URL);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
const gate = Promise.withResolvers<void>();
try {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  let held = false;
  await page.route(/\/quick\/QuickCore\.jsx(?:\?|$)/, async route => {
    held = true;
    await gate.promise;
    await route.continue();
  });
  await page.goto(url.href);
  await page.getByTestId('planner-welcome-dismiss').click();
  await page.getByTestId('gantt-scroll').waitFor();
  assert.ok(held);
  for (const tab of ['settings', 'models']) {
    await page.evaluate(tab => { location.hash = 'tab=' + tab; }, tab);
    await page.getByTestId('settings-window').waitFor();
    await page.getByTestId('settings-back').click();
    await page.getByTestId('settings-page').waitFor({ state: 'detached' });
    assert.equal(new URLSearchParams(new URL(page.url()).hash.slice(1)).get('tab'), 'gantt');
    await page.getByTestId('gantt-scroll').waitFor();
  }
  console.log('PASS Settings and Models return to Gantt before shortcut history loads');
} finally {
  gate.resolve();
  await browser.close();
}
