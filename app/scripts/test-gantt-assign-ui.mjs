// UI smoke for the assignment rows under the Activity Gantt rows (owner ask 3 of 14 Oct): + / - on an activity, crew / pool / member / resource
// rows with their own dates and Expenses, Volume / Unit / Expenses columns, the Assignments switch, Expand all / Collapse all, the keys, the state
// saved with the layout. Imports the SYNTHETIC Spider file of scripts/gantt-asg-synth.mjs (hand-computed numbers; see test-gantt-asgtree.mjs) and,
// for the real shape, the authorized original 1km_road_5 demo supplied outside the worktree.
//
// Usage: node scripts/test-gantt-assign-ui.mjs    (npm run dev first, or UI_URL=...)
import { chromium } from 'playwright';
import fs from 'node:fs';
import { asgFile } from './gantt-asg-synth.mjs';
import { seedReturningPlanner } from './lib/returning-planner.ts';
import { openTab } from './nav-lib.mjs';
import { groupOf } from '../src/workspace/logic/headerNav.js';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 2200, height: 1100 } });
await seedReturningPlanner(ctx);
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const text = async (sel) => (await pg.locator(sel).first().innerText()).replace(/\s+/g, ' ').trim();
const rows = (parent) => pg.locator('[data-testid="gantt-asg-row"][data-parent="' + parent + '"]');
const names = async (parent) => (await rows(parent).evaluateAll(els => els.map(e => e.querySelector('[data-ckey="name"]').textContent)));
const kinds = async (parent) => (await rows(parent).evaluateAll(els => els.map(e => e.dataset.kind)));
const cellOf = async (parent, i, k) => (await rows(parent).nth(i).locator('[data-testid="gt-asg-' + k + '"]').innerText()).trim();
const gs = () => pg.evaluate(() => window.__wsApp.gtSettingsNow());
const importFile = async (f) => {
  await openTab(pg, 'Projects');
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(600);
};
const GATE = '[data-testid="login-scrim"] button:has-text("Sign in")';
const signIn = async (wait) => { // a project with its own user list asks for a sign-in (Admin, no passphrase)
  await pg.waitForSelector(GATE, { timeout: wait }).catch(() => {});
  if (await pg.locator(GATE).count()) { await pg.locator(GATE).last().click(); await pg.waitForTimeout(500); }
};
const toGantt = async (rowId) => {
  await pg.click('[data-testid="hdr-group-' + groupOf('gantt') + '"]'); // the sign-in comes up when the group opens
  await signIn(3000);
  if (!(await pg.locator('[data-testid="gt-row-' + rowId + '"]').count())) await pg.click('[data-testid="hdr-item-gantt"]');
  await pg.waitForSelector('[data-testid="gt-row-' + rowId + '"]');
};

await pg.goto(new URL('/', BASE).href);
await pg.getByTestId('ws-host').waitFor();
await pg.getByTestId('home-composer').waitFor();

// ---- 1. the synthetic Spider file
console.log('synthetic Spider file');
await importFile({ name: 'asg-synthetic.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(asgFile())) });
await toGantt('A');
ok((await pg.getAttribute('[data-testid="gantt-asg-show"]', 'aria-pressed')) === 'true', 'the Assignments switch is on by default');
ok(await text('[data-testid="gt-asg-A"]') === '+' && await pg.getAttribute('[data-testid="gt-asg-A"]', 'aria-expanded') === 'false', 'A has a + at the start of its name');
ok(await pg.locator('[data-testid="gt-asg-F"]').count() === 0 && await pg.locator('[data-testid="gt-asg-B"]').count() === 1, 'F (no assignment) has no +, B has one');
ok(await rows('A').count() === 0, 'closed: no assignment row');
ok(await text('[data-testid="gt-row-A"] [data-testid="gt-cell-vol"]') === '100.00' && await text('[data-testid="gt-row-A"] [data-testid="gt-cell-unit"]') === 'm', 'A: Volume 100.00, Unit m');
ok(await text('[data-testid="gt-row-A"] [data-testid="gt-cell-exp"]') === '650.00', 'A: Expenses 650.00 (crew 500 + pool 100 + X 50)');
ok(await text('[data-testid="gt-row-B"] [data-testid="gt-cell-exp"]') === '80.00', 'B: Expenses 80.00 (8 h x 10, no figure in the file)');

console.log('open one activity');
await pg.click('[data-testid="gt-asg-A"]');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 6);
ok(JSON.stringify(await names('A')) === JSON.stringify(['Crew', 'Grader', 'Worker', 'Bulldozer', 'Bull two', 'Extra']), 'rows: crew, its two resources, the pool, the member it picked, X');
ok(JSON.stringify(await kinds('A')) === JSON.stringify(['crew', 'res', 'res', 'pool', 'res', 'res']), 'kinds: crew, res, res, pool, res, res');
ok(await text('[data-testid="gt-asg-A"]') === '−' && await pg.getAttribute('[data-testid="gt-asg-A"]', 'aria-expanded') === 'true', 'A shows a − and aria-expanded');
ok([await cellOf('A', 0, 'exp'), await cellOf('A', 1, 'exp'), await cellOf('A', 2, 'exp'), await cellOf('A', 3, 'exp'), await cellOf('A', 4, 'exp'), await cellOf('A', 5, 'exp')].join() === '500.00,160.00,240.00,100.00,100.00,50.00', 'each row shows its own Expenses');
ok(await cellOf('A', 1, 'sd') === '01/01/24 08:00' && await cellOf('A', 1, 'fd') === '02/01/24 17:00', 'Grader: its own start and finish (Mon 08:00, Tue 17:00)');
ok(await cellOf('A', 2, 'sd') === '01/01/24 09:00' && await cellOf('A', 2, 'fd') === '02/01/24 12:00', 'Worker: another start and finish');
ok(await cellOf('A', 1, 'unit') === 'm', 'the unit of the work is on the rows');
const pad = async (i) => rows('A').nth(i).locator('[data-ckey="name"]').evaluate(e => parseFloat(getComputedStyle(e).paddingInlineStart));
ok(await pad(1) > await pad(0) && await pad(0) > 6, 'members are indented under their crew');
const bg = async (i) => rows('A').nth(i).locator('[role="gridcell"]').first().evaluate(e => e.style.background);
ok(/--warn/.test(await bg(0)) && /--ok/.test(await bg(3)) && /--warn/.test(await bg(5)), 'crew and resource rows take the warn tint, the pool the ok tint (theme tokens)');
ok(await rows('A').nth(1).locator('[role="gridcell"]').nth(1).locator('div[title]').evaluate(e => e.getBoundingClientRect().width) > 4, 'each row has its own usage bar in the chart');
await rows('A').nth(1).click();
ok(await pg.evaluate(() => window.__wsApp.state.selection) === 'A', 'a click on a resource row selects its activity');

console.log('keyboard');
const focused = () => pg.evaluate(() => (document.activeElement && document.activeElement.dataset.rowkey) || '');
await pg.locator('[role="row"][data-rowkey="A"]').focus();
await pg.keyboard.press('ArrowLeft');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 0);
ok(true, 'ArrowLeft on an open activity closes its assignments');
await pg.keyboard.press('ArrowRight');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 6);
ok(await focused() === 'A', 'ArrowRight on a closed activity opens it and keeps the focus');
await pg.keyboard.press('ArrowRight');
ok((await focused()).startsWith('asg_A'), 'ArrowRight on an open activity steps into its first row: ' + await focused());
await pg.keyboard.press('ArrowDown'); await pg.keyboard.press('ArrowLeft');
ok((await focused()).startsWith('asg_A|c:CRW'), 'ArrowLeft on a member goes to its crew: ' + await focused());
await pg.keyboard.press('ArrowLeft');
ok(await focused() === 'A', 'ArrowLeft on the crew goes to the activity');
await pg.keyboard.press('-');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 0);
await pg.keyboard.press('+');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 6);
ok(true, '- closes and + opens the focused activity');

console.log('expand all / collapse all');
await pg.click('[data-testid="gantt-asg-collapse"]');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"]').length === 0);
await pg.click('[data-testid="gantt-asg-expand"]');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"]').length === 7);
ok(await rows('A').count() === 6 && await rows('B').count() === 1, 'Expand all: A 6 rows, B 1 row (G, cost from hours x rate: ' + await cellOf('B', 0, 'exp') + ')');
ok(await cellOf('B', 0, 'exp') === '80.00', 'B: Grader 80.00');
await pg.click('[data-testid="gt-asg-A"]');
await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="A"]').length === 0);
ok(await rows('B').count() === 1, 'with all open, closing A leaves B open');
const saved = await gs();
ok(saved.asgRows === true && saved.asgShut && saved.asgShut.A === true && saved.asgShow === true, 'the state is part of the Gantt settings a layout saves: ' + JSON.stringify({ r: saved.asgRows, s: saved.asgShut }));

console.log('the switch');
await pg.click('[data-testid="gantt-asg-show"]');
await pg.waitForFunction(() => document.querySelector('[data-testid="gantt-asg-show"]').getAttribute('aria-pressed') === 'false');
ok(await pg.locator('[data-testid="gt-row-A"] [data-testid="gt-cell-exp"]').count() === 0 && await pg.locator('[data-testid="gantt-asg-expand"]').count() === 0, 'off: no Expenses column, no Expand all');
ok(await pg.locator('[data-testid="gantt-asg-row"][data-kind]').count() === 0, 'off: the rows are the earlier flat ones (no kind)');
ok((await gs()).asgShow === false, 'off is saved in the settings');
await pg.click('[data-testid="gantt-asg-show"]');
await pg.waitForSelector('[data-testid="gt-row-A"] [data-testid="gt-cell-exp"]');
ok(true, 'on again: the columns are back');

// ---- 2. the 1km_road_5 demo (the real shape of the owner's Spider window)
console.log('1km_road_5 demo');
const demo = process.env.SOLV_GANTT_ASSIGN_SPIDER_FIXTURE;
if (!demo) throw new Error('Set SOLV_GANTT_ASSIGN_SPIDER_FIXTURE to the authorized original Spider 1km_road_5 JSON outside the repo');
{
  await importFile({ name: '1km_road_5.json', mimeType: 'application/json', buffer: fs.readFileSync(demo) });
  await toGantt('drl');
  await pg.click('[data-testid="gantt-asg-collapse"]');
  await pg.click('[data-testid="gt-asg-drl"]');
  await pg.waitForFunction(() => document.querySelectorAll('[data-testid="gantt-asg-row"][data-parent="drl"]').length === 7);
  ok(JSON.stringify(await names('drl')) === JSON.stringify(['Layout Crew', 'Grader', 'Machinist', 'Worker', 'Scraper', 'Bulldozer', 'Bulldoser 1']), 'Drainage Layout: Layout Crew > Grader, Machinist, Worker, Scraper, then the pool Bulldozer > Bulldoser 1');
  ok(JSON.stringify(await kinds('drl')) === JSON.stringify(['crew', 'res', 'res', 'res', 'res', 'pool', 'res']), 'kinds follow the Spider window');
  ok(await text('[data-testid="gt-row-drl"] [data-testid="gt-cell-exp"]') === '89,985.17', 'Drainage Layout Expenses 89,985.17 as in Spider');
  ok(await cellOf('drl', 0, 'exp') === '71,966.16' && await cellOf('drl', 1, 'exp') === '16,541.84' && await cellOf('drl', 4, 'exp') === '22,462.72', 'Layout Crew 71,966.16, Grader 16,541.84, Scraper 22,462.72');
  ok(await cellOf('drl', 1, 'sd') === '02/01/20 08:00' && await cellOf('drl', 1, 'fd') === '08/01/20 18:00', 'Grader: 02/01/20 08:00 to 08/01/20 18:00');
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
