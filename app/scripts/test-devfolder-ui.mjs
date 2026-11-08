// UI test for the Development shelf on Projects home (C2): the scenarios are listed, Run now shows the stage table, Save run survives a reload,
// and Update cycle on a project with two versions shows a narrative. Usage: node scripts/test-devfolder-ui.mjs (dev server on UI_URL, default :33033)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOT = process.env.SHOT_DIR || '.';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' && !/same key|Failed to load resource/.test(m.text())) errors.push(m.text()); });
await page.route('**/api/**', r => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' })); // local mode: nothing here needs the server
await page.goto(BASE);
await page.waitForSelector('.gtop');
const home = async () => { await openTab(page, 'Projects'); await page.click('[data-testid="home-shelf-development"]'); };

console.log('shelf lists the scenarios');
await home();
ok(await page.getAttribute('[data-testid="home-shelf-development"]', 'aria-selected') === 'true', 'Development is a shelf tab, selected on click');
for (const id of ['reuse-total', 'reuse-topside', 'two-platforms', 'road-cycle']) ok(await page.locator(`[data-testid="dev-row-${id}"]`).count() === 1, 'row ' + id);
ok((await page.textContent('[data-testid="dev-row-road-cycle"]')).includes('update cycle'), 'the road row names the update cycle');
ok((await page.textContent('[data-testid="dev-row-reuse-total"]')).includes('not run yet'), 'a scenario never run says so');

console.log('Run now on reuse-total');
await page.click('[data-testid="dev-row-reuse-total"]');
ok(await page.isDisabled('[data-testid="dev-save"]'), 'Save run waits for a run');
await page.click('[data-testid="dev-run"]');
await page.waitForSelector('[data-testid="dev-stage-build"]', { timeout: 60000 });
ok(await page.getAttribute('[data-testid="dev-stage-build"] td[data-result]', 'data-result') === 'pass', 'build stage passes');
const stages = await page.locator('[data-testid="dev-stages"] tr[data-testid^="dev-stage-"]').count();
ok(stages === 5, 'five stages in the table (' + stages + ')');
ok(await page.locator('details.dv-turns:has-text("Turns of event")').count() === 1 && (await page.textContent('details.dv-turns:has-text("Turns of event")')).includes('Delay #V10'), 'turns list the planner sentence');
ok(/Score: \d+\/100/.test(await page.textContent('[data-testid="dev-score"]')), 'the score shows');
await page.screenshot({ path: SHOT + '/devfolder-run.png' });

console.log('Save run, reload');
await page.click('[data-testid="dev-save"]');
await page.waitForSelector('[data-testid="dev-msg"]');
ok((await page.textContent('[data-testid="dev-msg"]')).includes('DEV-TOTAL'), 'saved on the scenario project');
ok((await page.textContent('[data-testid="dev-row-reuse-total"]')).includes('last run'), 'the row shows the saved run at once');
await page.reload();
await page.waitForSelector('.gtop');
await home();
ok(await page.locator('[data-testid^="dev-row-run:"]').count() === 1, 'the saved run is a row after reload');
ok((await page.textContent('[data-testid="dev-row-reuse-total"]')).includes('last run'), 'the scenario row shows its last run');
await page.click('[data-testid^="dev-row-run:"]');
ok(await page.locator('[data-testid="dev-stage-build"]').count() === 1, 'the saved run shows its stage table');

console.log('Update cycle on a project with two versions');
await page.click('[data-testid="home-shelf-mine"]');
await page.click('[data-testid="project-card-DEV-TOTAL"]');
ok(await page.isDisabled('[data-testid="uc-run"]'), 'one version: Run update waits');
await page.click('[data-testid="detail-save-version"]');
await page.waitForFunction(() => document.querySelectorAll('[data-testid="detail-versions"] li').length === 2);
ok(await page.isVisible('[data-testid="uc-due"]'), 'next due date shows');
await page.selectOption('[data-testid="uc-cadence"]', 'weekly');
await page.click('[data-testid="uc-run"]');
await page.waitForSelector('[data-testid="uc-narrative"] li', { timeout: 60000 });
ok((await page.locator('[data-testid="uc-narrative"] li').count()) >= 1 && /Forecast finish/.test(await page.textContent('[data-testid="uc-narrative"]')), 'the update narrative has a finish line');
ok(/Saved to the monthly record/.test(await page.textContent('[data-testid="uc-result"]')), 'the update is saved as a monthly period');
await page.screenshot({ path: SHOT + '/devfolder-update.png' });

console.log('Road cycle');
await openTab(page, 'Projects'); await page.click('[data-testid="home-shelf-development"]');
await page.click('[data-testid="dev-row-road-cycle"]');
await page.click('[data-testid="dev-run"]');
await page.waitForSelector('[data-testid="dev-periods"]', { timeout: 60000 });
ok(await page.locator('[data-testid="dev-periods"] tbody tr').count() === 4, 'four periods in the cycle');
ok(await page.locator('[data-testid="dev-narrative"] li').count() > 4, 'the narrative lists the period lines');
await page.screenshot({ path: SHOT + '/devfolder-road.png' });

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
