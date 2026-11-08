// UI test for the Development shelf on Projects home (C2): the scenarios are listed, Run now shows the stage table, Save run survives a reload,
// and Update cycle on a project with two versions shows a narrative. Usage: node scripts/test-devfolder-ui.mjs (dev server on UI_URL, default :33033)
import { chromium } from 'playwright';
import { openTab } from './nav-lib.mjs';
import { runScenario } from '../src/agent/workflow/scenarioRun.js';
import { OFFSHORE_SCENARIOS } from '../src/agent/samples/offshoreScenarios.js';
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

console.log('shelf seeds one real project per scenario');
await home();
ok(await page.getAttribute('[data-testid="home-shelf-development"]', 'aria-selected') === 'true', 'Development is a shelf tab, selected on click');
await page.waitForFunction(() => document.querySelectorAll('[data-testid="home-dev"] [data-testid^="dev-row-"]').length === 16, null, { timeout: 90000 });
ok(await page.locator('[data-testid="dev-badge"]').count() === 16, '16 rows (3 offshore, 12 packs, the road), each with the Development chip');
for (const id of ['reuse-total', 'reuse-topside', 'two-platforms', 'pack-offshore-oil-gas', 'pack-data-centre', 'road-cycle']) ok(await page.locator(`[data-testid="dev-row-${id}"]`).count() === 1, 'row ' + id);
ok((await page.textContent('[data-testid="dev-row-reuse-total"]')).includes('not run yet'), 'a scenario never run says so');
await page.reload(); await page.waitForSelector('.gtop'); await home();
await page.waitForSelector('[data-testid="dev-row-road-cycle"]');
await page.waitForTimeout(1500);
ok(await page.locator('[data-testid="dev-seeding"]').count() === 0 && await page.locator('[data-testid="dev-seed"]').count() === 0, 'a second visit seeds nothing');
await page.click('[data-testid="home-shelf-mine"]');
ok(await page.locator('[data-testid^="project-card-DEV"]').count() === 0, 'development projects are not in My projects');
ok(await page.locator('[data-testid="dev-badge"]').count() === 0, 'no Development chip on My projects');
await page.click('[data-testid="home-shelf-all"]');
ok(await page.locator('[data-testid^="project-card-DEV"]').count() === 0, 'nor on All');
await page.click('[data-testid="home-shelf-development"]');

console.log('Run now on reuse-total');
await page.click('[data-testid="dev-row-reuse-total"]');
ok(await page.isDisabled('[data-testid="dev-save"]'), 'Save run waits for a run');
ok(!(await page.isDisabled('[data-testid="dev-open"]')), 'Open project is there at once (no open-as-project step)');
ok(await page.locator('[data-testid="uc-run"]').isDisabled(), 'one version: Run update waits');
await page.click('[data-testid="dev-run"]');
await page.waitForSelector('[data-testid="dev-stage-build"]', { timeout: 60000 });
ok(await page.getAttribute('[data-testid="dev-stage-build"] td[data-result]', 'data-result') === 'pass', 'build stage passes');
const shown = await page.locator('[data-testid="dev-stages"] tr[data-testid^="dev-stage-"]').evaluateAll(r => r.map(x => x.dataset.testid.slice(10)));
const want = (await runScenario(OFFSHORE_SCENARIOS.find(x => x.id === 'reuse-total'))).stages.map(x => x.stage); // the runner's own stage list
ok(shown.join() === want.join() && want.includes('explore'), 'the table shows every runner stage, explore included (' + shown.join(' ') + ')');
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
ok((await page.textContent('[data-testid="dev-row-reuse-total"]')).includes('last run'), 'the row shows its last run after reload');
await page.click('[data-testid="dev-row-reuse-total"]');
ok(await page.locator('[data-testid="dev-stage-build"]').count() === 1, 'the panel opens on the saved run, no re-run');

console.log('An industry pack reference runs too');
await page.click('[data-testid="dev-row-pack-data-centre"]');
await page.click('[data-testid="dev-run"]');
await page.waitForSelector('[data-testid="dev-stage-build"]', { timeout: 60000 });
ok(/Score: \d+\/100/.test(await page.textContent('[data-testid="dev-score"]')), 'pack score shows');

console.log('Explore scenarios on the topside reuse');
await page.click('[data-testid="dev-row-reuse-topside"]');
await page.click('[data-testid="ex-find"]');
await page.waitForSelector('[data-testid="ex-scatter"]', { timeout: 90000 });
const days = async (id) => parseInt((await page.textContent(`[data-testid="ex-row-${id}"] td:nth-child(4)`)).trim(), 10);
const hlv = await page.locator('[data-testid^="ex-row-plus-"]:has-text("hlv")').first().getAttribute('data-testid');
ok(!!hlv && (await days(hlv.slice(7))) < (await days('base')), 'second HLV finishes earlier than the base plan (' + (hlv && await days(hlv.slice(7))) + ' < ' + await days('base') + ' days)');
ok(await page.locator('[data-testid^="ex-pt-"]').count() > 40, 'a cloud of solutions per what-if is drawn');
ok(await page.locator('[data-testid="ex-synthetic"]').count() === 1, 'the synthetic cost note shows for a project without rates');
await page.dispatchEvent(`[data-testid="ex-pt-${hlv.slice(7)}-0"]`, 'click'); // points of equal result overlap; the click goes to this one
ok(/against base/.test(await page.textContent('[data-testid="ex-pick"]')), 'a clicked point shows finish, cost and the change against base');
await page.focus(`[data-testid="ex-pt-${hlv.slice(7)}-1"]`); await page.keyboard.press('Enter');
ok(/against base/.test(await page.textContent('[data-testid="ex-pick"]')), 'a point is selectable from the keyboard');
const before = await page.locator('[data-testid^="ex-pt-"]').count();
await page.uncheck(`[data-testid="ex-legend-${hlv.slice(7)}"]`);
ok(await page.locator('[data-testid^="ex-pt-"]').count() < before, 'the legend toggles a scenario off');
await page.fill('[data-testid="ex-text"]', 'Saturate all resources');
await page.click('[data-testid="ex-add"]');
await page.waitForSelector('[data-testid^="ex-row-txt-"]');
ok(await page.locator('[data-testid^="ex-row-txt-"]').count() === 1, '"Describe what\'s different" adds a scenario');
await page.fill('[data-testid="ex-text"]', 'make it faster somehow');
await page.click('[data-testid="ex-add"]');
await page.waitForSelector('[data-testid="ex-err"]');
ok(/Cannot read/.test(await page.textContent('[data-testid="ex-err"]')), 'a sentence that is no scenario is refused with a reason');
await page.screenshot({ path: SHOT + '/devfolder-explore.png' });

console.log('Open project');
await page.click('[data-testid="dev-open"]');
await page.waitForSelector('.gantt-wrap, [data-testid="gantt"], .gt-row, .gtop [aria-selected="true"]:has-text("Gantt")', { timeout: 30000 }).catch(() => {});
ok(await page.locator('[data-testid="dev-panel"]').count() === 0, 'opening leaves the Projects home for the schedule');

console.log('Road cycle');
await openTab(page, 'Projects'); await page.click('[data-testid="home-shelf-development"]');
await page.waitForSelector('[data-testid="dev-row-road-cycle"]');
await page.click('[data-testid="dev-row-road-cycle"]');
await page.click('[data-testid="dev-run"]');
await page.waitForSelector('[data-testid="dev-periods"]', { timeout: 60000 });
ok(await page.locator('[data-testid="dev-periods"] tbody tr').count() === 4, 'four periods in the cycle');
ok(await page.locator('[data-testid="dev-narrative"] li').count() > 4, 'the narrative lists the period lines');
ok(await page.inputValue('[data-testid="uc-cadence"]') === 'weekly', 'the road takes its cadence from the pack (weekly)');
ok(!(await page.isDisabled('[data-testid="uc-run"]')), 'five versions: Run update is ready');
await page.click('[data-testid="uc-run"]');
await page.waitForSelector('[data-testid="uc-narrative"] li', { timeout: 60000 });
ok(/Forecast finish/.test(await page.textContent('[data-testid="uc-narrative"]')), 'the update narrative has a finish line');
ok(/Saved to the monthly record/.test(await page.textContent('[data-testid="uc-result"]')), 'the update is saved as a monthly period');
await page.screenshot({ path: SHOT + '/devfolder-road.png' });

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' FAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
