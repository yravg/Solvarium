import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const url = new URL('/demo#tab=data', process.env.UI_URL);
assert.ok(['localhost', '127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  const byId = (id: string) => page.getByTestId(id);
  const welcome = byId('planner-welcome');
  const dismiss = byId('planner-welcome-dismiss');
  const toolbar = byId('hdr-group-home');
  const project = () => page.evaluate(() => {
    const app = (window as any).__wsApp;
    return [app.projActive()?.project.code, app.project.activities.map((row: { id: string }) => row.id)];
  });
  let existing: Awaited<ReturnType<typeof project>>;
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  for (const fresh of [true, false]) {
    const gate = Promise.withResolvers<void>();
    const requested = Promise.withResolvers<void>();
    await page.route(/\/workspace\/WindowHost\.jsx(?:\?|$)/, async route => {
      requested.resolve();
      await gate.promise;
      await route.continue();
    }, { times: 1 });
    try {
      if (fresh) await page.goto(url.href, { waitUntil: 'domcontentloaded' });
      else await page.reload({ waitUntil: 'domcontentloaded' });
      await toolbar.waitFor();
      await Promise.race([requested.promise, page.waitForTimeout(3000).then(() => { throw Error('WindowHost was not requested'); })]);
      assert.equal(await welcome.isVisible(), fresh, 'Welcome must be decided before the first workspace chunk arrives');
      if (fresh) {
        assert.ok(await dismiss.evaluate(el => document.activeElement === el));
        await toolbar.focus();
        assert.ok(await dismiss.evaluate(el => document.activeElement === el));
        await page.keyboard.press('Enter');
        await welcome.waitFor({ state: 'detached' });
      }
    } finally {
      gate.resolve();
    }
    await byId('ws-sb-settings').waitFor();
    assert.equal(await welcome.count(), 0);
    await toolbar.click();
    assert.equal(await welcome.count(), 0);
    if (fresh) {
      await page.evaluate(async () => {
        const app = (window as any).__wsApp;
        const row = await app.projApi.createProject({ from_template: 'demo-riv' });
        await app.projLoad();
        if (!await app.projOpen(row)) throw Error('Demo project failed to open');
      });
      existing = await project();
      assert.ok(existing[0] && existing[1].length);
    } else {
      assert.deepEqual(await project(), existing!);
    }
  }
  assert.deepEqual(errors, []);
  console.log('PASS delayed workspace, initial focus, keyboard dismissal and returning project');
} finally {
  await browser.close();
}
