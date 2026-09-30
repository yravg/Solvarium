// UI smoke for the app shell: landing, switcher, Lab menu, KPI strip, next step + undo, predecessor check.
// Usage: node scripts/test-shell-ui.mjs   (dev server on :33033, or UI_URL=...)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const lab = async (pg, name) => { await pg.click('[data-testid="lab-toggle"]'); await pg.click('[data-testid="lab"] button:text-is("' + name + '")'); };
const tab = (pg, name) => pg.click('.gt-tabs button:text-is("' + name + '")');
const num = async (pg, key) => Number((await pg.innerText('[data-testid="kpi-' + key + '"] .v')).replace(/[^\d]/g, ''));

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.goto(BASE);
await page.waitForSelector('.gtop');

// 1. landing
await page.waitForSelector('text=My projects');
ok(true, 'first visit lands on Projects');
ok(!(await page.isVisible('text=Show the problem')), 'tour does not auto-start');

// 2. switcher
await page.click('[data-testid="switcher"]');
ok(await page.isVisible('[data-testid="switch-menu"] >> text=Demos & benchmarks'), 'switcher lists the demo group');
await page.click('[data-testid="switch-j30"]');
ok((await page.innerText('[data-testid="switcher"]')).startsWith('j30'), 'picking j30 changes the label');
await page.click('[data-testid="switcher"]'); await page.click('[data-testid="switch-construction"]');

// 3. Lab menu
await lab(page, 'Simulate');
ok(/Lab · Simulate/.test(await page.innerText('[data-testid="lab-toggle"]')), 'Lab button shows Simulate');
await page.click('[data-testid="lab-toggle"]');
await page.keyboard.press('Escape');
ok(!(await page.isVisible('[data-testid="lab"]')), 'Esc closes the Lab menu');
await page.click('[data-testid="lab-toggle"]');
await page.mouse.click(700, 700);
ok(!(await page.isVisible('[data-testid="lab"]')), 'outside click closes the Lab menu');

// 4. KPI strip visibility
await tab(page, 'Projects');
ok(!(await page.isVisible('[data-testid="kpi-dur"]')), 'KPI strip absent on Projects');
await lab(page, 'Validation');
ok(!(await page.isVisible('[data-testid="kpi-dur"]')), 'KPI strip absent on Validation');
await tab(page, 'Gantt');
ok(await page.isVisible('[data-testid="kpi-dur"]'), 'KPI strip present on Gantt');

// 5. next step → Level now → toast → Undo
const cpmDur = await num(page, 'dur');
ok((await page.innerText('[data-testid="kpi-over"]')).includes('Level now'), 'Riverside at CPM offers Level now');
await page.click('[data-testid="kpi-over"] [data-testid="kpi-action"]');
await page.waitForSelector('[data-testid="toast"]');
ok(/Leveled · \d+ → \d+/.test(await page.innerText('[data-testid="toast"]')), 'toast names the change: ' + (await page.innerText('[data-testid="toast"] span')));
ok(/Leveled/.test(await page.innerText('[data-testid="stages"] .on')), 'stage reads Leveled');
await page.click('[data-testid="toast-undo"]');
await page.waitForFunction(() => /CPM/.test(document.querySelector('[data-testid="stages"] .on').innerText));
ok(await num(page, 'dur') === cpmDur, 'Undo returns to CPM and ' + cpmDur + ' wd');

// undo while a search runs: the loop must stop and the CPM plan come back
await page.click('.gt-row button:has-text("Optimize")');
await page.waitForTimeout(400);
await page.click('[data-testid="more-toggle"]');
await page.click('[data-testid="more-undo"]');
await page.waitForTimeout(600);
ok(!/SEARCHING/.test(await page.innerText('.kpis')) && await num(page, 'dur') === cpmDur, 'Undo during a running search stops it and restores CPM');

// dataset switch drops the snapshot
await page.click('[data-testid="kpi-over"] [data-testid="kpi-action"]');
await page.click('[data-testid="switcher"]'); await page.click('[data-testid="switch-j30"]');
await page.click('[data-testid="more-toggle"]');
ok(await page.isDisabled('[data-testid="more-undo"]'), 'switching dataset drops the undo snapshot');
await page.keyboard.press('Escape');
await page.click('[data-testid="switcher"]'); await page.click('[data-testid="switch-construction"]');

// 6. bad predecessor cell
await tab(page, 'Data');
const cell = page.locator('[data-testid="pred-A3"]');
await cell.fill('A99');
await cell.blur();
await page.waitForSelector('[data-testid="pred-A3"][data-bad="1"]');
ok(/unknown predecessor A99/.test(await cell.getAttribute('title')), 'bad predecessor cell is flagged: ' + (await cell.getAttribute('title')));

// restored project lands on Dashboard
await tab(page, 'Projects');
await page.click('[data-testid="catalog-card-DEMO-J30"]');
await page.click('button:text-is("Just open")');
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
