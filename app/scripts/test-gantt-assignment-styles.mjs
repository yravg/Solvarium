import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';

const base = new URL('/demo', process.env.UI_URL || 'http://127.0.0.1:33033');
assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(base.hostname));
const executablePath = process.env.ASIDE_EXECUTABLE;
assert.ok(executablePath?.endsWith('/Aside.app/Contents/MacOS/Aside'));
const browser = await chromium.launch({ executablePath });
try {
  const page = await browser.newPage({ viewport: { width: 2040, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const id = name => page.getByTestId(name);
  const rows = id('gantt-asg-row');
  const toggle = id('gantt-asg-show');
  const style = id('gantt-asg-style');
  const expand = id('insp-f-expand-asg');
  const readRows = () => rows.evaluateAll(els => els.map(e => [e.dataset.parent, e.dataset.res, e.innerText]));

  await page.goto(base.href);
  await id('planner-welcome-dismiss').click();
  await id('hdr-group-plan').waitFor();
  await openTab(page, 'Gantt');
  await style.waitFor();
  assert.equal(await style.inputValue(), 'detailed');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');

  for (const choice of ['compact', 'detailed']) {
    if (await expand.isVisible()) await id('fs-f-open').click();
    await style.selectOption(choice);
    await toggle.click();
    await rows.first().waitFor();
    const fromToolbar = await readRows();
    assert.match(fromToolbar[0][2], choice === 'compact' ? /CREW · Crew · 1 u/ : /CREW · Crew/);
    assert.equal(await rows.first().getAttribute('data-kind'), choice === 'compact' ? null : 'res');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');

    await toggle.click();
    await rows.first().waitFor({ state: 'detached' });
    if (!await expand.isVisible()) await id('fs-f-open').click();
    await expand.click();
    await rows.first().waitFor();
    assert.deepEqual(await readRows(), fromToolbar);
    assert.equal(await style.inputValue(), choice);

    const parent = id('gt-asg-' + fromToolbar[0][0]);
    await parent.click();
    await rows.first().waitFor({ state: 'detached' });
    assert.equal(await parent.getAttribute('aria-expanded'), 'false');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    console.log('PASS', choice, 'matching toolbar and Inspector rows, individual collapse');
  }
  await toggle.click();
  await rows.first().waitFor();
  await style.selectOption('compact');
  await page.getByText('CREW · Crew · 1 u', { exact: true }).first().waitFor();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
