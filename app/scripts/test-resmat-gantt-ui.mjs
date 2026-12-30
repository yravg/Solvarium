// Browser smoke of the expandable Resource Gantt and Material Gantt (w7 resmat) on the Spider demo "1km road #5" (catalog SP-ROAD-5, a built-in
// demo, nothing copied from a client). Dev server on UI_URL. Usage: node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 33100 &
//   UI_URL=http://127.0.0.1:33100 PLAYWRIGHT_BROWSERS_PATH=... node scripts/test-resmat-gantt-ui.mjs
import { chromium } from 'playwright';
import { prepareRowSelection } from './prepare-row-selection.ts';
import { openTab } from './nav-lib.mjs';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33100';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const tid = (id) => '[data-testid="' + id + '"]';
const browser = await chromium.launch();
const errors = [];
const ctx = await browser.newContext({ viewport: { width: 1700, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
pg.on('pageerror', e => errors.push(e.message));
const n = (sel) => pg.locator(sel).count();
const settle = () => pg.waitForTimeout(400);

console.log('open Spider Demo: 1km road #5');
await pg.goto(new URL("/demo", BASE).href); await pg.waitForSelector('.gtop', { timeout: 60000 });
await pg.getByTestId('planner-welcome-dismiss').click();
await openTab(pg, 'Projects');
await pg.click(tid('catalog-card-SP-ROAD-5'));
await pg.click('button:text-is("Just open")');
await pg.waitForTimeout(2500);
if (await n(tid('login-scrim'))) { await pg.click(tid('login-submit')); await pg.waitForTimeout(1200); } // the demo has users: sign in as its Admin
await openTab(pg, 'Gantt');
await pg.waitForSelector(tid('gantt-modes'), { timeout: 20000 });

// ------------------------------------------------------------------ RX-U1 Resource Gantt
console.log('RX-U1 Resource Gantt: resource > activities');
await pg.click(tid('gantt-mode-res')); await pg.waitForSelector(tid('rx-switch'), { timeout: 10000 });
const sw = pg.locator(tid('rx-switch'));
ok(await sw.getAttribute('role') === 'switch' && await sw.getAttribute('aria-checked') === 'true', 'the switch "Show activities under resources / materials" is a switch and is ON by default');
const parents = await n(tid('rx-parent'));
ok(parents > 0 && await n(tid('rx-toggle')) === parents, 'every resource with assignments is a parent row with an expander (' + parents + ')');
await pg.click(tid('rx-collapse-all')); await settle();
ok(await n(tid('gantt-res-child')) === 0 && await pg.locator(tid('rx-toggle')).first().getAttribute('aria-expanded') === 'false', 'Collapse all: no child rows, expanders say aria-expanded=false');
await pg.locator(tid('rx-toggle')).first().click(); await settle();
const kids1 = await n(tid('gantt-res-child'));
ok(kids1 > 0 && await pg.locator(tid('rx-toggle')).first().getAttribute('aria-expanded') === 'true', 'the expander opens one resource: ' + kids1 + ' activity rows under it');
await pg.click(tid('rx-expand-all')); await settle();
const kidsAll = await n(tid('gantt-res-child'));
ok(kidsAll > kids1, 'Expand all shows every assignment (' + kidsAll + ' child rows)');
const child = pg.locator(tid('gantt-res-child')).first();
ok((await child.locator(tid('rx-seg')).count()) > 0, 'a child row has its own bar');
ok(/^[\w.-]+ · /.test(await child.innerText()), 'a child row names the activity (id · name)');
const bg = await child.locator('> div').first().evaluate(e => getComputedStyle(e).backgroundColor);
ok(bg && bg !== 'rgba(0, 0, 0, 0)', 'a child row has the light tint (' + bg + ')');

console.log('RX-U2 keyboard');
await pg.click(tid('rx-collapse-all')); await settle();
const p1 = pg.locator(tid('rx-parent')).first();
await p1.focus();
await pg.keyboard.press('ArrowRight'); await settle();
ok(await p1.getAttribute('aria-expanded') === 'true' && await n(tid('gantt-res-child')) > 0, 'Right opens a closed parent');
await pg.keyboard.press('ArrowRight'); await settle();
ok(await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'gantt-res-child', 'Right on an open parent steps into its first child');
await pg.keyboard.press('ArrowLeft'); await settle();
ok(await pg.evaluate(() => document.activeElement.getAttribute('data-testid')) === 'rx-parent', 'Left on a child goes back to its parent');
await pg.keyboard.press('ArrowLeft'); await settle();
ok(await p1.getAttribute('aria-expanded') === 'false' && await n(tid('gantt-res-child')) === 0, 'Left closes an open parent');
await pg.keyboard.press('+'); await settle();
ok(await p1.getAttribute('aria-expanded') === 'true', '+ opens');
await pg.keyboard.press('-'); await settle();
ok(await p1.getAttribute('aria-expanded') === 'false', '- closes');

console.log('RX-U3 click selects, double-click shows the activity');
await pg.click(tid('rx-expand-all')); await settle();
const c0 = pg.locator(tid('gantt-res-child')).first();
const actId = (await c0.innerText()).split(' · ')[0].trim();
await prepareRowSelection(c0);
await c0.click(); await settle();
ok(await c0.getAttribute('aria-selected') === 'true', 'a click on a child row selects it');
await c0.dblclick(); await pg.waitForTimeout(900);
ok(await pg.locator(tid('gantt-mode-act')).evaluate(e => e.classList.contains('on')), 'double-click shows the activity in the Activity Gantt');
ok(await n(tid('gt-row-' + actId)) > 0, 'the activity row ' + actId + ' is there');

console.log('RX-U4 expansion survives a view switch; switch OFF = the old rows');
await pg.click(tid('gantt-mode-res')); await pg.waitForSelector(tid('rx-switch')); await settle();
ok(await n(tid('gantt-res-child')) === kidsAll, 'the expansion state is kept when the view changes and comes back');
await sw.click(); await settle();
ok(await sw.getAttribute('aria-checked') === 'false' && await n(tid('rx-toggle')) === 0 && await n(tid('gantt-res-child')) === 0 && await n(tid('rx-expand-all')) === 0, 'switch OFF: no expanders, no child rows, no Expand all (today\'s rows)');
ok(await n(tid('gantt-res-row')) > 0, 'the resource rows are still there');
await sw.click(); await settle();
ok(await sw.getAttribute('aria-checked') === 'true' && await n(tid('gantt-res-child')) === kidsAll, 'switch ON again: the children are back');

// ------------------------------------------------------------------ RX-U5 Material Gantt
console.log('RX-U5 Material Gantt: material > activities');
const matChip = pg.locator(tid('gantt-mode-mat'));
if (await matChip.isDisabled()) ok(false, 'the demo has materials');
else {
  await matChip.click(); await pg.waitForSelector(tid('gantt-mat-root'), { timeout: 10000 });
  ok(/^Materials mode · \d+ of \d+ activities use material$/.test(await pg.locator(tid('gantt-mat-pill')).innerText()), 'the Materials pill is kept');
  ok(await n(tid('gantt-mat-root')) === 1 && await n(tid('gantt-mat-mat')) > 0, 'a root row and one parent row per material');
  const heads = (await pg.locator('[data-testid^=gt-head-]').allInnerTexts()).join(' ');
  const body = await pg.locator(tid('gantt-mat-root')).first().evaluate(e => e.closest('[data-testid="rx-tree"]').parentElement.innerText);
  ok(/Consumption/.test(heads + body) && /Material cost/.test(heads + body) && /Supply/.test(heads + body) && /Total/.test(heads + body), 'the Spider column groups are there (Consumption, Material cost, Supply, Total)');
  await pg.click(tid('rx-collapse-all')); await settle();
  ok(await n(tid('gantt-mat-act')) === 0, 'Collapse all: only root and materials');
  await pg.click(tid('rx-expand-all')); await settle();
  const acts = pg.locator(tid('gantt-mat-act'));
  ok(await acts.count() > 0, 'Expand all: ' + await acts.count() + ' activity rows under the materials');
  ok((await acts.first().locator(tid('rx-seg')).count()) > 0, 'an activity row has its own bar');
  // consumption [Remaining] (first number column): the activity rows add up to their material
  const cells = (loc) => loc.evaluate(e => [...e.querySelectorAll('[data-gt-table] > span')].map(s => s.textContent.trim()));
  const num = (s) => parseFloat(String(s).replace(/,/g, '')) || 0;
  const mat0 = pg.locator(tid('gantt-mat-mat')).first();
  // only the first material's children: the rows after it up to the next material row
  const pc = await cells(mat0), kids = await mat0.evaluate(m => { const out = []; for (let e = m.nextElementSibling; e && e.dataset.testid !== 'gantt-mat-mat'; e = e.nextElementSibling) if (e.dataset.testid === 'gantt-mat-act') out.push([...e.querySelectorAll('[data-gt-table] > span')].map(s => s.textContent.trim())); return out; });
  const sum = (i) => kids.reduce((t, k) => t + num(k[i]), 0);
  ok(Math.abs(sum(3) - num(pc[3])) < 0.01 + 1e-6 * num(pc[3]), 'the activity rows add up to the material: consumption [Remaining] ' + sum(3) + ' = ' + num(pc[3]));
  await prepareRowSelection(acts.first());
  await acts.first().click(); await settle();
  ok(await acts.first().getAttribute('aria-selected') === 'true', 'a click on an activity row selects it');
  await acts.first().dblclick(); await pg.waitForTimeout(900);
  ok(await pg.locator(tid('gantt-mode-act')).evaluate(e => e.classList.contains('on')), 'double-click shows it in the Activity Gantt');
  await pg.click(tid('gantt-mode-mat')); await pg.waitForSelector(tid('rx-switch')); await settle();
  await pg.locator(tid('rx-switch')).click(); await settle();
  ok(await n(tid('gantt-mat-root')) === 0 && /Materials mode/.test(await pg.locator(tid('gantt-mat-pill')).innerText()) && /F68/.test(await pg.locator(tid('gantt-mat-note')).innerText()), 'switch OFF: the old activity-first Materials mode (pill and note)');
}

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? '\nresmat-gantt-ui: ' + fails + ' FAILED' : '\nresmat-gantt-ui: all passed');
process.exit(fails ? 1 : 0);
