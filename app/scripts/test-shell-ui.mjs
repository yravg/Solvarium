// UI smoke for the app shell: landing, switcher, Lab menu, KPI strip, next step + undo, predecessor check.
// Usage: node scripts/test-shell-ui.mjs   (dev server on :33033, or UI_URL=...)
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { chromium } from 'playwright';

import { openTab } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const lab = (pg, name) => openTab(pg, name);
const tab = (pg, name) => openTab(pg, '' + name + '');
const num = async (pg, key) => Number((await pg.innerText('[data-testid="kpi-' + key + '"] .v')).replace(/[^\d]/g, ''));

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await seedReturningPlanner(page);
await page.goto(BASE);
await page.waitForSelector('.gtop');

// 1. landing: Home is the first screen (HOM-003); Projects is one click away
await page.waitForSelector('[data-testid="home-menubar"]');
ok(await page.evaluate(() => window.__wsApp.state.tab) === 'home', 'first visit lands on Home');
await openTab(page, 'Projects');
await page.waitForSelector('text=My projects');
ok(true, 'Projects opens from the ribbon');
ok(!(await page.isVisible('text=Show the problem')), 'tour does not auto-start');

// 2. switcher
await page.evaluate(async () => {
  const app = window.__wsApp;
  await app.projApi.createProject({ from_template: 'demo-j30' });
  await app.projLoad();
});
const openDemo = async (code, { discard = false } = {}) => {
  const menu = page.getByTestId('switch-menu');
  if (!await menu.isVisible()) await page.getByTestId('switcher').click();
  await menu.getByTestId('switch-row-' + code).getByRole('menuitem').click();
  if (discard) await page.getByTestId('ws-unsaved-discard').click();
  await page.getByTestId('switcher-name').filter({ hasText: code }).waitFor();
};
await page.getByTestId('switcher').click();
ok(await page.getByTestId('switch-group-demo').isVisible(), 'switcher lists the demo group');
await openDemo('DEMO-J30');
ok(await page.getByTestId('switcher-name').innerText() === 'DEMO-J30', 'picking j30 changes the visible project label');
await openDemo('DEMO-RIV');

// 3. Lab screens sit in the ribbon groups (Simulate under Schedule), no separate Lab menu in the grouped header
await lab(page, 'Simulate');
ok(await page.evaluate(() => window.__wsApp.state.tab) === 'sim' && !(await page.isVisible('[data-testid="lab-toggle"]')), 'Simulate opens from the Schedule group; the grouped header has no Lab button');

// 4. KPI strip visibility
await tab(page, 'Projects');
ok(!(await page.isVisible('[data-testid="kpi-dur"]')), 'KPI strip absent on Projects');
await lab(page, 'Validation');
ok(!(await page.isVisible('[data-testid="kpi-dur"]')), 'KPI strip absent on Validation');
await tab(page, 'Gantt');
ok(await page.isVisible('[data-testid="kpi-dur"]'), 'KPI strip present on Gantt');

// 5. next step → Level now → toast → Undo
const cpmDur = await num(page, 'dur');
ok((await page.innerText('[data-testid="level-airl"]')).includes('Level now'), 'Riverside at CPM offers Level now');
await page.click('[data-testid="level-airl"]'); await page.click('[data-testid="hdr-menu-level-now"]'); // the button opens the options; the first row runs Level
await page.waitForSelector('[data-testid="toast"]');
ok(/Leveled · \d+ → \d+/.test(await page.innerText('[data-testid="toast"]')), 'toast names the change: ' + (await page.innerText('[data-testid="toast"] span')));
await page.waitForFunction(() => /Leveled/.test(document.querySelector('[data-testid="stages"] .on')?.innerText || ''), null, { timeout: 5000 }).catch(() => {}); ok(/Leveled/.test(await page.innerText('[data-testid="stages"] .on')), 'stage reads Leveled');
await page.click('[data-testid="toast-undo"]');
await page.waitForFunction(() => !document.querySelector('[data-testid="stages"] .on'));
ok(await num(page, 'dur') === cpmDur, 'Undo returns to CPM and ' + cpmDur + ' wd');

// undo while a search runs: the loop must stop and the CPM plan come back
await page.click('[data-testid="optimize"]'); await page.click('[data-testid="hdr-menu-optimize-run"]'); // the button opens the options; the first row runs the search
await page.waitForTimeout(400);
await page.click('[data-testid="more-toggle"]');
await page.click('[data-testid="more-undo"]');
await page.waitForTimeout(600);
ok(!/SEARCHING/.test(await page.innerText('[data-testid="hdr-status"]')) && await num(page, 'dur') === cpmDur, 'Undo during a running search stops it and restores CPM');

// dataset switch drops the snapshot
await page.click('[data-testid="level-airl"]'); await page.click('[data-testid="hdr-menu-level-now"]');
await openDemo('DEMO-J30', { discard: true });
await page.click('[data-testid="more-toggle"]');
ok(await page.isDisabled('[data-testid="more-undo"]'), 'switching dataset drops the undo snapshot');
await page.keyboard.press('Escape');
await openDemo('DEMO-RIV');

// 6. bad predecessor cell
await tab(page, 'Data');
const cell = page.locator('[data-testid="pred-A3"]');
await cell.fill('A99');
await cell.blur();
await page.waitForSelector('[data-testid="pred-A3"][data-bad="1"]');
ok(/unknown predecessor A99/.test(await cell.getAttribute('title')), 'bad predecessor cell is flagged: ' + (await cell.getAttribute('title')));

// restored project lands on Dashboard
await openDemo('DEMO-J30');
await tab(page, 'Dashboard');
await page.waitForSelector('[data-testid="dashboard"]');
await page.reload();
await page.waitForSelector('[data-testid="version-picker"]');
await page.waitForSelector('[data-testid="dashboard"]');
ok(true, 'reload with a saved project version lands on Dashboard');

// analysis screens: no floating button over the panels; the strip pill opens the drawer
await tab(page, 'Reports');
await page.waitForSelector('[data-testid="analysis-strip"] [data-testid="agent-fab"]');
ok(!(await page.locator('.fab').count()), 'no floating agent button on an analysis screen');
await page.click('[data-testid="analysis-strip"] [data-testid="agent-fab"]');
ok(await page.isVisible('[data-testid="agent-drawer"]'), 'strip Agent pill opens the drawer on Reports');
await page.click('[data-testid="agent-drawer"] .drawer-x');
ok(!(await page.isVisible('[data-testid="agent-drawer"]')), 'drawer closes');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
if (fails && process.env.SHOT_DIR) await page.screenshot({ path: process.env.SHOT_DIR + '/shell-ui-failed.png' }); // CI uploads SHOT_DIR on failure
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
