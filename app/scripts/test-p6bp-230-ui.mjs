// Browser smoke for the Open Layout dialog (P6BP-230). Not in FAST.
// Usage: node scripts/test-p6bp-230-ui.mjs   (UI_URL=http://localhost:<port>, SHOTS=<folder> for screenshots)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33100';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const T = (id) => '[data-testid="' + id + '"]';
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const pg = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
pg.on('pageerror', (e) => errors.push(e.message));
await pg.route('**/api/**', r => r.abort()); // no account server: the app stays in local mode

const openDlg = async () => {
  await pg.click(T('hdr-layouts-open'));
  await pg.click(T('hdr-layout-open-dlg'));
  await pg.waitForSelector(T('ol-dialog'), { timeout: 10000 });
};
const item = (name) => pg.locator(T('ol-list') + ' [role="option"]', { hasText: name }).first();

try {
  await seedReturningPlanner(pg);
  await pg.goto(BASE);
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher'));
  await pg.getByTestId('switch-row-DEMO-RIV').getByRole('menuitem').click();
  await pg.waitForTimeout(500);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await openTab(pg, 'Gantt');

  await openDlg();
  const groupIds = await pg.getByTestId('ol-list').getByRole('group').evaluateAll(groups =>
    groups.map(group => group.getAttribute('aria-labelledby')));
  ok(JSON.stringify(groupIds) === JSON.stringify(['ol-g-solv', 'ol-g-spider', 'ol-g-p6', 'ol-g-user']), 'the four layout groups are listed in order');
  const expectedCounts = { solv: 4, spider: 32, p6: 31, user: 0 };
  for (const [id, count] of Object.entries(expectedCounts)) {
    const group = pg.locator('[aria-labelledby="ol-g-' + id + '"]');
    ok(await group.getByRole('option').count() === count, id + ' exposes ' + count + ' selectable layouts');
  }
  ok(await pg.getByTestId('ol-copy-spider').isVisible(), 'SDPM layouts include the project copy action');
  ok(await pg.locator(T('ol-delete')).isDisabled(), 'Delete is off on a shipped layout');

  for (const name of ['Classic Schedule Layout', 'Earned Value Analysis', 'Gantt Chart']) {
    const file = 'ol-' + name.toLowerCase().replace(/\W+/g, '-') + '.png';
    await item(name).click();
    ok(await item(name).getAttribute('aria-selected') === 'true', name + ' selected');
    if (SHOTS) await pg.screenshot({ path: join(SHOTS, file) });
    await pg.click(T('ol-apply'));
    await pg.waitForTimeout(300);
    const prompt = pg.locator(T('hdr-layout-save-no'));
    if (await prompt.count()) await prompt.click(); // the current layout had changes: drop them
    await pg.waitForTimeout(300);
    ok(await pg.locator(T('ol-dialog')).count() === 1, 'Apply ' + name + ' keeps the dialog open');
    const pill = await pg.locator(T('hdr-layouts-next')).innerText();
    ok(pill === name, 'the layout button names ' + name + ' (got ' + pill + ')');
  }
  if (SHOTS) {
    await pg.click(T('ol-cancel'));
    await pg.waitForTimeout(200);
    await pg.screenshot({ path: join(SHOTS, 'ol-gantt-chart-applied.png') });
    await openDlg();
  }
  await pg.locator(T('ol-list')).focus();
  await pg.keyboard.press('ArrowUp');
  const up = await pg.locator(T('ol-list') + ' [aria-selected="true"]').innerText();
  ok(up === 'Future Period Planning', 'ArrowUp moves the selection (got ' + up + ')');
  await pg.keyboard.press('Enter');
  await pg.waitForTimeout(300);
  const no = pg.locator(T('hdr-layout-save-no'));
  if (await no.count()) await no.click();
  await pg.waitForTimeout(300);
  ok(await pg.locator(T('ol-dialog')).count() === 0, 'Enter opens the layout and closes the dialog');
  await openDlg();
  await pg.keyboard.press('Escape');
  ok(await pg.locator(T('ol-dialog')).count() === 0, 'Esc cancels');
  ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
} catch (e) {
  ok(false, 'threw: ' + e.message);
} finally {
  await browser.close();
}
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
