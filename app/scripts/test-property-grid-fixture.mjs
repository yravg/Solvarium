import assert from 'node:assert/strict';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const base = new URL(process.env.UI_URL || 'http://127.0.0.1:4193');
assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(base.hostname));
const aside = process.env.ASIDE_EXECUTABLE || join(homedir(), 'Applications/Aside.app/Contents/MacOS/Aside');
assert.match(aside, /\/Aside\.app\/Contents\/MacOS\/Aside$/);
const browser = await chromium.launch({ executablePath: aside, args: ['--disable-component-extensions-with-background-pages'] });
const durations = 'input[data-testid^="dur-"]';

try {
  for (const seeded of [false, true, true]) {
    const context = await browser.newContext({ locale: 'en-GB' });
    try {
      if (seeded) {
        await context.addInitScript(() => localStorage.setItem('airl.demo.project.v1', 'riverside'));
      }
      const page = await context.newPage();
      const errors = [];
      const accountRequests = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('request', (request) => {
        const url = new URL(request.url());
        if (url.origin === base.origin && url.pathname.startsWith('/api/')) accountRequests.push(url.pathname);
      });
      await page.goto(new URL(seeded ? '/demo?demo#tab=data' : '/demo#tab=data', base).href, { waitUntil: 'commit' });
      if (seeded) {
        await page.waitForURL((url) => new URLSearchParams(url.hash.slice(1)).get('p') === 'DEMO-RIV');
      }
      await page.getByTestId('data-toolbar').waitFor();
      const count = seeded ? 30 : 3;
      await page.waitForFunction(({ selector, count }) => document.querySelectorAll(selector).length === count,
        { selector: durations, count });
      const route = new URLSearchParams(new URL(page.url()).hash.slice(1));
      assert.equal(route.get('tab'), 'data');
      assert.equal(route.get('p'), seeded ? 'DEMO-RIV' : null);
      const add = page.getByRole('button', { name: '+ Add activity', exact: true });
      await add.waitFor();
      assert.ok(await add.isEnabled());
      assert.equal(await page.evaluate(() => document.documentElement.dataset.store), 'local');
      assert.deepEqual(accountRequests, []);
      assert.deepEqual(errors, []);
      console.log((seeded ? 'Riverside fixture' : 'Unsaved starter') + ' rendered ' + count + ' editable rows');
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
