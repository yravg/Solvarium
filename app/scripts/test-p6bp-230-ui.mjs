// Browser smoke for the Open Layout dialog (P6BP-230). Not in FAST.
// Usage: node scripts/test-p6bp-230-ui.mjs   (UI_URL=http://localhost:<port>, SHOTS=<folder> for screenshots)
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
  await pg.goto(BASE);
  await pg.waitForSelector(T('ws-status'), { timeout: 30000 });
  await pg.click(T('switcher'));
  await pg.click(T('switch-construction'));
  await pg.waitForTimeout(500);
  const skip = pg.locator('button:text-is("Skip onboarding")');
  if (await skip.count()) await skip.first().click().catch(() => {});
  await openTab(pg, 'Gantt');

  await openDlg();
  const groups = await pg.locator(T('ol-list') + ' .r.g').allInnerTexts();
  ok(groups.length === 4 && /^Solvarium\s*4/.test(groups[0]) && /^Spider Project/.test(groups[1]) && /^Primavera P6\s*31/.test(groups[2]) && /^User - You/.test(groups[3]), 'groups by app: ' + groups.map(g => g.replace(/\s+/g, ' ')).join(' | '));
  ok(await pg.locator(T('ol-spider-none')).count() === 1, 'Spider Project shows its empty line on a non-Spider project');
  ok(await pg.locator(T('ol-list') + ' [role="option"]').count() >= 31 + 4, 'the 31 P6 layouts and the presets are listed');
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
