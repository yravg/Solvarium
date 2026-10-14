// UI smoke of the T-01 board (F09 view catalogue pane) through the dev harness, on SYNTHETIC carried tables: the grouped pane with counts and dots, the Teams view (one row per
// activity, only the team name edits, Apply), a raw view (read-only chip, note, reason in the cell, Apply off), the empty and no-engine-data cards, 10,000 Monte Carlo rows
// windowed, the edition lock on Archive, the viewer role (all views open, Apply hidden), and the old views reachable through their groups.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-table-views-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION|ERR_NAME_NOT_RESOLVED/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const q = (id) => '[data-testid="' + id + '"]';
const cell = (id, col) => q('f09-cell-' + id + '-' + col);
const openGroup = async (g) => { if ((await pg.getAttribute(q('f09-cat-' + g), 'aria-expanded')) !== 'true') await pg.click(q('f09-cat-' + g)); };
const goView = async (g, v) => { await openGroup(g); await pg.click(q('f09-view-' + v)); await pg.waitForTimeout(150); };
const load = async () => {
  await pg.goto(BASE + '/ws-harness.html?f=F09');
  await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 90000 });
  await app(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
  await pg.goto(BASE + '/ws-harness.html?f=F09');
  await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 90000 });
  if (await app(() => window.__wsApp.project.key !== 'construction')) {
    await app(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
    await pg.waitForTimeout(400);
  }
};
await load();
const [A, B] = await app(() => window.__wsApp.project.activities.slice(0, 2).map(a => a.id));
const nActs = await app(() => window.__wsApp.project.activities.length);
await app(([a, b]) => window.__wsApp.wsSetExt('F51', { v: 1, teams: { [a]: { T1: { name: 'Team 1', lag: 0, type: 'drl' } }, [b]: { T1: { name: 'Team 1', lag: 0 } } } }, 'test teams'), [A, B]);
await app(() => window.__wsApp.wsSetExt('F13', { tables: { interruptions: { fields: ['Code', 'Name', 'Hours'], rows: [['I1', 'Rain', '8'], ['I2', 'Strike', '4.75']] } } }, 'test carry'));

console.log('catalogue pane');
ok(await pg.isVisible(q('f09-cat')) && (await pg.$$('[data-testid^="f09-cat-"]')).length === 7, 'the pane lists seven groups');
ok(await pg.getAttribute(q('f09-cat-act'), 'aria-expanded') === 'true' && await pg.getAttribute(q('f09-cat-res'), 'aria-expanded') === 'false', 'the group of the open view is open, the others are closed');
ok(/Activities & links 7$/.test(await T(q('f09-cat-act'))), 'a group shows its view count');
ok(/activities · \d+/.test(await T(q('f09-view-activities'))) && /links · \d+/.test(await T(q('f09-view-links'))) && await pg.getAttribute(q('f09-view-activities'), 'aria-current') === 'page', 'a view shows its Spider table and row count; the open one is current');
ok(await pg.getAttribute(q('f09-view-teams'), 'data-state') === 'model' && await pg.getAttribute(q('f09-view-interruptions'), 'data-state') === 'raw', 'the dot state comes from the import map');
ok(/read-only, carried/.test(await T(q('f09-legend'))) && /no engine data/.test(await T(q('f09-legend'))) && /editable model/.test(await T(q('f09-legend'))), 'the legend names the three states');
ok(/NEW/.test(await T(q('f09-view-teams'))) && !/NEW/.test(await T(q('f09-view-activities'))), 'NEW marks views added here, not the original ones');
ok(await pg.isVisible(q('f09-chooser-open')) && await pg.isVisible(q('f09-fill')) && await pg.isVisible(q('f09-wbs')), 'Select fields, Fill and WBS are still in the toolbar');
await pg.click(q('f09-cat-act'));
ok(await pg.getAttribute(q('f09-cat-act'), 'aria-expanded') === 'false' && !(await pg.$(q('f09-view-teams'))), 'a group folds');
await pg.click(q('f09-cat-act'));

console.log('original views');
await goView('res', 'resources');
ok(/Resources/.test(await T(q('f09-vhead'))) && !(await pg.$(q('f09-state-chip'))), 'Resources opens through its group, no read-only chip');
await goView('cost', 'materials');
ok(await pg.isVisible(q('f09-scroll')), 'Materials opens through Costs & materials');

console.log('Teams');
await goView('act', 'teams');
ok(/Teams NEW one row per activity, Spider table "teams"/.test(await T(q('f09-vhead'))), 'header: name, NEW, note');
ok((await T(cell(A, 'team'))) === 'Team 1' && (await T(cell(A, 'id'))) === A, 'one row per activity with the team name');
await pg.dblclick(cell(A, 'dur'));
ok(/Dur \(d\) is computed\. Change Volume or Productivity instead\./.test(await T(q('f09-cellerr'))), 'the Dur cell says it is computed and what to change');
await pg.dblclick(cell(A, 'volume'));
ok(/Teams edits only the team name/.test(await T(q('f09-cellerr'))), 'another cell says why it is read-only');
ok(/Activity\s*Name\s*Team\s*Type\s*Volume\s*Dur \(d\)\s*Days\s*ASAP start/i.test((await T('[data-testid="f09-grid"] thead')).replace(/[▾▲▼]/g, ' ')) && !(await pg.$(q('f09-h-finish'))) && !(await pg.$(q('f09-band'))), 'the Teams columns are the mock ones, no group band');
ok(new RegExp('^Teams · 17 rows|^Teams · ' + nActs + ' rows').test(await T(q('f09-sb-view'))) && /frozen: Activity/.test(await T(q('f09-sb-frozen'))) && /Project: \S/.test(await T(q('f09-sb-project'))), 'the status bar names the view, the frozen column and the project');
ok((await T(cell(A, 'type'))) === 'drl' && (await T(cell(B, 'type'))) === '', 'TYPE shows the Spider team type code (drl), blank when none');
await pg.dblclick(cell(A, 'team'));
await pg.fill(q('f09-editor'), 'Night shift'); await pg.keyboard.press('Enter');
ok(/Edits pending: 1/.test(await T(q('f09-pending'))) && (await T(cell(A, 'team'))) === 'Night shift', 'a team rename is one pending edit');
await pg.click(q('f09-apply')); await pg.waitForTimeout(400);
ok(await app((a) => window.__wsApp.project.ext.F51.teams[a].T1.name, A) === 'Night shift', 'Apply writes the name to the project');
await pg.dblclick(cell(nActs > 3 ? (await app(() => window.__wsApp.project.activities[3].id)) : B, 'team'));
await pg.fill(q('f09-editor'), 'X'); await pg.keyboard.press('Enter');
ok(/no team/.test(await T(q('f09-cellerr'))), 'an activity without a team: the refusal names the reason');

console.log('raw view');
await goView('act', 'interruptions');
ok(/Work interruptions\s+NEW\s+read-only \(raw\)/.test(await T(q('f09-vhead'))) && /Spider table "interruptions"/.test(await T(q('f09-vhead'))), 'header with the read-only (raw) chip');
ok(/Read-only view\. Rows are carried for lossless re-export; the engine does not compute them\./.test(await T(q('f09-raw-note'))) && /Disabled: no editable model\./.test(await T(q('f09-apply-why'))) && await pg.isDisabled(q('f09-apply-off')), 'the reason is text, not only a tooltip');
ok((await T(cell('1', 'c.Name'))) === 'Rain' && (await T(cell('2', 'c.Hours'))) === '4.75', 'the carried rows show as read');
ok(await pg.isDisabled(q('f09-apply')), 'Apply is disabled');
await pg.dblclick(cell('1', 'c.Name'));
ok(/Read-only view\. This table is carried from the import/.test(await T(q('f09-cellerr'))) && !(await pg.$(q('f09-editor'))), 'a cell refuses typing and says why');
await pg.keyboard.press('Escape'); await pg.click(cell('2', 'c.Hours'), { force: true });
ok(/Σ/.test(await T(q('f09-stats'))) || /4\.75/.test(await T(q('f09-status'))), 'a number column still gets selection statistics');

console.log('empty and no engine data');
await goView('act', 'markers');
ok(/Markers has no rows in this project/.test(await T(q('f09-empty'))) && /Nothing to edit here/.test(await T(q('f09-empty'))), 'no carried rows: the empty card');
await goView('admin', 'archive');
ok(/Archive has no engine data/.test(await T(q('f09-empty'))) && /no engine data/.test(await T(q('f09-state-chip'))), 'Archive: no engine data card and chip');

console.log('10,000 Monte Carlo rows');
await app(() => window.__wsApp.wsSetExt('F13j', { v: 1, dropped: false, whole: { monteCarlo: Array.from({ length: 10000 }, (_, i) => ({ ObjCode: 'A' + (i % 40), StructCode: 'S' + (i % 7), DurPlanD: String(10 + (i % 13)) })) } }, 'test mc'));
await openGroup('risk');
const loadingText = await pg.evaluate(async () => { let seen = 'none'; const obs = new MutationObserver(() => { const l = document.querySelector('[data-testid="f09-loading"]'); if (l && seen === 'none') seen = l.textContent; }); obs.observe(document.body, { subtree: true, childList: true });
  document.querySelector('[data-testid="f09-view-monteCarlo"]').click(); await new Promise(r => setTimeout(r, 600)); obs.disconnect(); return seen; }); // the card is up for a frame before the rows are built
ok(/Loading Monte Carlo data rows 1 – 200 of 10,000/.test(loadingText), 'a 10,000-row view shows the Loading card with its first window: ' + loadingText);
await pg.waitForSelector(q('f09-grid'), { timeout: 15000 });
ok(!(await pg.$(q('f09-loading'))), 'the Loading card goes when the rows are built');
ok(/10000/.test(await T(q('f09-view-monteCarlo'))), 'the pane counts 10000 rows');
ok((await pg.$$('tr[data-testid^="f09-row-"]')).length < 120 || (await pg.$$('.c01-gt tbody tr')).length < 120, 'only the rows near the viewport are in the DOM');
ok(/10000 rows|of 10000|10000/.test(await T(q('f09-status'))), 'the status bar gives the total');

console.log('edition lock (ASSUMED: Free and Lite have no Archive)');
await app(() => localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'lite', cap: 40, progressEntry: false })));
await load();
await openGroup('admin');
ok(/Archive\s+Available in Pro edition/.test(await T(q('f09-view-archive'))) && await pg.getAttribute(q('f09-view-archive'), 'aria-disabled') === 'true', 'Archive shows the lock and the reason');
await pg.click(q('f09-view-archive'), { force: true });
ok(/available in the Pro edition/.test(await T(q('f09-msg'))) && await pg.getAttribute(q('f09-view-archive'), 'aria-current') === null, 'a click names the edition and does not open the view');
await app(() => localStorage.removeItem('airl.edition.v1'));

console.log('viewer role');
await load();
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
await goView('act', 'teams');
ok(await pg.isVisible(q('f09-scroll')) && await pg.isDisabled(q('f09-apply')), 'every view still opens; Apply is disabled');
await pg.dblclick(cell(A, 'team'));
ok(/Viewer role/.test(await T(q('f09-cellerr'))) && !(await pg.$(q('f09-editor'))), 'every cell is read-only and says so');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-views-ui: all checks passed');
process.exit(fails ? 1 : 0);
