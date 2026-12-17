// UI smoke for help wave C on the shipped 1km_road_5 demo (not client data): the Resource overloads bar shows on the Gantt and opens the report,
// a Marker from the Marker table draws on the Gantt, the Spider risk tab opens in Monte Carlo and takes a trigger, and a Dashboard page takes an element.
// Usage: node scripts/test-help-wave-c-ui.mjs   (npm run dev first, or UI_URL=http://127.0.0.1:33103)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { openTab } from './nav-lib.mjs';
import { groupOf } from '../src/workspace/logic/headerNav.js';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const demo = 'public/uploads/solvarium-demo/corridor_5.json';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
if (!fs.existsSync(demo)) { console.log('SKIP: ' + demo + ' missing'); process.exit(0); }
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 2200, height: 1100 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
await pg.goto(BASE);
await pg.waitForSelector('.gtop');
await openTab(pg, 'Projects');
await pg.setInputFiles('[data-testid="project-import-input"]', { name: '1km_road_5.json', mimeType: 'application/json', buffer: fs.readFileSync(demo) });
await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
await pg.waitForTimeout(600);
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async () => { await pg.waitForSelector(GATE, { timeout: 3000 }).catch(() => {}); if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(500); } };

console.log('marker');
await pg.evaluate(() => window.__wsApp.wsOpen('F52', { tab: 'mtable' }));
await pg.waitForSelector('[data-testid="f52-mtable"]');
await pg.click('[data-testid="f52-mk-new"]');
await pg.waitForSelector('[data-testid="f52-mk-props"]');
ok(await pg.locator('[data-testid="f52-mkrow-MRK01"]').count() === 1, 'New marker adds MRK01 to the Marker table');
await pg.fill('[data-testid="f52-mk-name"]', 'Kick-off');
ok(await pg.locator('[data-testid="f52-mk-errors"]').count() === 0, 'a new marker has no input error');

console.log('gantt');
await pg.click('[data-testid="hdr-group-' + groupOf('gantt') + '"]'); await signIn();
if (!(await pg.locator('.gt-chart, [data-testid^="gt-row-"]').count())) await pg.click('[data-testid="hdr-item-gantt"]');
await pg.waitForSelector('[data-testid^="gt-row-"]');
await pg.waitForSelector('[data-testid="gantt-marker"]', { timeout: 5000 }).catch(() => {});
ok(await pg.locator('[data-testid="gantt-marker"]').count() >= 1, 'the marker draws on the Gantt');
await pg.evaluate(() => window.__wsApp.gtPaneEdit(true, 'toggle', 'overload'));
await pg.waitForSelector('[data-testid="gantt-diagrams-count"]', { timeout: 5000 }).catch(() => {});
const bars = await pg.locator('[data-testid="gantt-over-bar"]').count();
console.log('  overload bars on the demo: ' + bars);
if (bars) {
  await pg.locator('[data-testid="gantt-over-bar"]').first().click({ button: 'right' });
  await pg.click('[data-testid="gantt-over-report"]');
  await pg.waitForSelector('[data-testid="f14"], [data-testid^="f14-"]', { timeout: 5000 });
  ok(true, 'right-click on a red bar opens the Resource overloads report');
} else ok(await pg.locator('text=No resource is overloaded.').count() >= 1, 'no overload on this demo: the pane says so');

console.log('risk');
await pg.evaluate(() => window.__wsApp.wsOpen('F66', { tab: 'spider' }));
await pg.waitForSelector('[data-testid="f66-spider"]');
await pg.click('[data-testid="f66-sr-trig-add"]');
await pg.waitForSelector('[data-testid="f66-sr-trig-T1"]');
await pg.click('[data-testid="f66-sr-state-add-T1"]');
await pg.waitForSelector('[data-testid="f66-sr-st-T1-S1"]');
await pg.fill('[data-testid="f66-sr-st-prob-T1-S1"]', '40'); await pg.press('[data-testid="f66-sr-st-prob-T1-S1"]', 'Enter'); await pg.waitForSelector('[data-testid="f66-sr-problems"]');
ok(await pg.locator('[data-testid="f66-sr-problems"]').count() === 1, 'states that do not add up to 100 are reported');
ok(await pg.locator('[data-testid="f66-sr-ro-table"]').count() === 1, 'the description table is labelled read-out only');

console.log('2D-Modeling');
await pg.evaluate(() => window.__wsApp.wsOpen('F49', { tab: 'model2d' }));
await pg.waitForSelector('[data-testid="f49-m2"]');
ok(await pg.locator('[data-testid="f49-m2-none"]').count() === 1, 'no fields chosen: the grid asks for two fields');
await pg.selectOption('[data-testid="f49-m2-fx"]', 'WBS'); await pg.selectOption('[data-testid="f49-m2-fy"]', 'Calendar');
await pg.waitForSelector('[data-testid="f49-m2-grid"]');
ok(await pg.locator('[data-testid="f49-m2-grid"] td[data-state]').count() > 0, 'the grid draws cells from two fields');
ok(await pg.locator('[data-testid="f49-m2-grid"] td[data-state="during"]').count() > 0, 'whole project: cells are Performed during period');
await pg.click('[data-testid="f49-tab-formula"]'); await pg.click('[data-testid="f49-fn-substring"]');
ok(/SubString/.test(await pg.textContent('[data-testid="f49-fn-desc"]')), 'the Functions list shows the description of SubString');

console.log('dashboard');
await openTab(pg, 'Dashboard'); await signIn();
await pg.waitForSelector('[data-testid="dash-compose-bar"]');
ok(await pg.locator('[data-testid="dash-overview"]').count() === 1, 'the overview is the default page');
await pg.click('[data-testid="dash-add-page"]');
await pg.waitForSelector('[data-testid="dash-page-empty"]');
await pg.selectOption('[data-testid="dash-add-element"]', 'pie');
await pg.waitForSelector('[data-testid="dash-el-E1"]');
ok(await pg.locator('[data-testid="dash-el-E1"] svg').count() === 1, 'a Pie element was added and draws');
if (await pg.locator('[data-testid="import-panel"]').count()) await pg.click('[data-testid="import-panel"] button[title="Close"]'); // the import summary floats over the top right
await pg.click('[data-testid="dash-more"]'); // canvas D01: zoom, Recalculate and layouts sit under More
await pg.click('[data-testid="dash-zoom-out"]');
ok((await pg.textContent('[data-testid="dash-zoom"]')).trim() === '90%', 'zoom out: 90%');
await pg.fill('[data-testid="dash-layout-name"]', 'Mine'); await pg.click('[data-testid="dash-layout-save"]');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="dash-layout-load"] option').length === 2);
ok(true, 'Save layout adds it to the Load list');
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
