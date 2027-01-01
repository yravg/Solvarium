// UI smoke of cluster c01 (F01 F09 F20 F24 F26 F49) through the dev harness (ws-harness.html?f=<ID>): the real App under the window and the
// real api. Every section edits, commits, checks the numbers the engine gives, undoes, and (where the data belongs to the project) saves a
// version and reloads. Usage: dev server up (npx vite --port 33111), UI_URL=http://localhost:33111 node scripts/test-ws-c01-ui.mjs [F01,F09,...]
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';

import { openTab, activeTab } from './nav-lib.mjs';
import { createProjectUpdate } from './lib/project-updates.ts';
const BASE = process.env.UI_URL || 'http://localhost:33033';
const ONLY = (process.argv[2] || '').split(',').filter(Boolean);
const want = (id) => !ONLY.length || ONLY.includes(id);
const SHOTS = process.env.C01_SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 }, acceptDownloads: true });
await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
const pg = await ctx.newPage();
const goView = async (v) => { // T-01: a view lives in a group of the catalogue pane; open groups until its button shows
  for (const g of ['act', 'res', 'cal', 'cost', 'str', 'risk', 'admin']) {
    if (await pg.$('[data-testid="f09-view-' + v + '"]')) break;
    const b = await pg.$('[data-testid="f09-cat-' + g + '"]'); if (b && (await b.getAttribute('aria-expanded')) !== 'true') await b.click();
  }
  await pg.click('[data-testid="f09-view-' + v + '"]');
};
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource|ECONNREFUSED|ERR_CONNECTION/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
// opens a window in the harness; demo = make sure the Riverside demo is the open project (a stored project opened earlier comes back on reload)
const open = async (id, props, demo = true) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + id + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness="' + id + '"] .c01', { timeout: 30000 });
  if (demo && await pg.evaluate(() => window.__wsApp.project.key !== 'construction')) {
    await pg.evaluate(() => window.__wsApp.initDataset('construction', false));
    await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
    await pg.waitForTimeout(400);
  }
};
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const val = (sel) => pg.inputValue(sel);
const app = (fn, arg) => pg.evaluate(fn, arg);
const span = () => app(() => window.__wsApp.baseline.makespanWd);
const shot = async (name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const overlay = (on) => app((v) => { const el = document.querySelector('[data-ws-harness]'); if (el) el.style.display = v ? '' : 'none'; }, on);
const saveCurrent = async () => {
  await overlay(false);
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByTestId('version-menu').getByTestId('picker-save-version').click();
  await pg.getByTestId('toast').filter({ hasText: /^Saved .+ · data date/ }).waitFor();
};
const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice to proceed' }), act('A', 16, { Name: 'Bulk excavation' }), act('B', 8, { Name: 'Site clearing' }), act('C', 8, { Name: 'Piling works' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'C')],
});
const importSpider = async () => {
  await overlay(false);
  await openTab(pg, 'Projects');
  await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'synthetic-c01.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spiderFile())) });
  await pg.waitForSelector('[data-testid="calc-chip"], [data-testid="parent-prompt"]');
  if (await pg.isVisible('[data-testid="parent-prompt"]')) { await pg.click('[data-testid="parent-new"]'); await pg.waitForSelector('[data-testid="calc-chip"]'); }
  await pg.waitForTimeout(400);
  const panel = await pg.$('button[title="Close"]'); if (panel) await panel.click();
  await overlay(true);
};

// ------------------------------------------------------------------ F01 activity properties
if (want('F01')) {
  console.log('F01 activity properties');
  await open('F01', { id: 'A4' });
  ok(await val('[data-testid="f01-pick"]') === 'A4' && await val('[data-testid="f01-name"]') === 'Bulk excavation — zone A', 'opens on A4 with its name');
  ok(/Not started/.test(await T('[data-testid="f01-state"]')), 'derived state Not started');
  ok(await pg.isVisible('[data-testid="f01-page-userFields"].off') && /none/.test(await T('[data-testid="f01-page-materials"]')), 'Materials / User fields listed dimmed (no data)');
  await pg.fill('[data-testid="f01-code"]', 'A7');
  ok(/already used by "Piling — zone A"/.test(await T('[data-testid="f01-err-code"]')), 'duplicate code named inline');
  ok(await pg.isDisabled('[data-testid="f01-apply"]') && await pg.isVisible('[data-testid="f01-errors"]'), 'an error blocks Apply');
  await pg.fill('[data-testid="f01-code"]', 'A 4');
  ok(/Space is not allowed/.test(await T('[data-testid="f01-err-code"]')), 'space rejected');
  await pg.fill('[data-testid="f01-code"]', '4.3.1');
  ok(await pg.isVisible('[data-testid="f01-code-ok"]'), 'dotted code 4.3.1 accepted');
  await pg.fill('[data-testid="f01-code"]', 'A4');
  const before = await span();
  await pg.fill('[data-testid="f01-dur"]', '10');
  await shot('f01-dirty');
  await pg.click('[data-testid="f01-apply"]');
  await pg.waitForFunction((b) => window.__wsApp.baseline.makespanWd === b + 2, before, { timeout: 5000 }).catch(() => {});
  ok(await span() === before + 2, 'Apply: A4 8 -> 10 wd moves the finish ' + before + ' -> ' + (await span()) + ' wd');
  ok(await val('[data-testid="f01-dur"]') === '10' && await pg.isDisabled('[data-testid="f01-apply"]'), 'dialog stays open, clean, on the new value');
  await app(() => window.__wsApp.undo());
  await pg.waitForTimeout(400);
  ok(await span() === before && await val('[data-testid="f01-dur"]') === '8', 'undo restores the schedule and the dialog follows');
  // pin: follow the selection, unsaved prompt
  await app(() => window.__wsApi.select(['A4']));
  await pg.fill('[data-testid="f01-priority"]', '500');
  await app(() => window.__wsApi.select(['A5']));
  await pg.waitForSelector('[data-testid="f01-unsaved"]');
  ok(/Priority/.test(await T('[data-testid="f01-unsaved"]')) && /A5/.test(await T('[data-testid="f01-unsaved"]')), 'selection moved with unsaved edits: the prompt names the field and the new activity');
  await shot('f01-unsaved');
  await pg.click('[data-testid="f01-unsaved-apply"]');
  await pg.waitForTimeout(400);
  ok(await val('[data-testid="f01-pick"]') === 'A5' && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A4').priority) === 500, 'Apply & switch: A4 priority 500 stored, dialog on A5');
  await pg.fill('[data-testid="f01-shortName"]', 'EXC-B');
  await app(() => window.__wsApi.select(['A6']));
  await pg.waitForSelector('[data-testid="f01-unsaved"]');
  await pg.click('[data-testid="f01-unsaved-discard"]');
  await pg.waitForTimeout(300);
  ok(await val('[data-testid="f01-pick"]') === 'A6' && !(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A5').shortName)), 'Discard: nothing stored, dialog on A6');
  await pg.click('[data-testid="f01-pin"]');
  await app(() => window.__wsApi.select(['A7']));
  await pg.waitForTimeout(400);
  ok(await val('[data-testid="f01-pick"]') === 'A6', 'pin off: the dialog stays on its activity');
  await pg.click('[data-testid="f01-pin"]');
  // pages
  await pg.selectOption('[data-testid="f01-pick"]', 'A4');
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="f01-page-resources"]');
  ok(await val('[data-testid="f01-req-LAB"]') === '3' && await val('[data-testid="f01-req-EXC"]') === '2', 'Resources page: EXC 2 / LAB 3');
  await pg.click('[data-testid="f01-page-costs"]');
  ok(/£9,600/.test(await T('[data-testid="f01-costs"]')) && /£5,280/.test(await T('[data-testid="f01-costs"]')) && /£14,880/.test(await T('[data-testid="f01-cost-total"]')) && await val('[data-testid="f01-crashCut"]') === '2', 'Cost components: EXC 2 x £600 x 8 = £9,600, LAB 3 x £220 x 8 = £5,280, total £14,880; crash max cut 2');
  await pg.click('[data-testid="f01-page-calculated"]');
  ok(/0 wd/.test(await T('[data-testid="f01-calc-tf"]')), 'Calculated data: A4 total float 0 wd (read-only)');
  await shot('f01-calculated');
  await pg.click('[data-testid="f01-page-links"]');
  await pg.fill('[data-testid="f01-lag-A3"]', '2');
  const b2 = await span();
  await pg.click('[data-testid="f01-ok"]');
  await pg.waitForTimeout(400);
  ok(await span() === b2 + 2 && await app(() => document.body.dataset.wsClosed === '1'), 'OK commits the lag A3 -> A4 +2 (finish +2 wd) and closes');
  await app(() => window.__wsApp.undo());
  // default new activity
  await open('F01', { id: 'A30' });
  await pg.click('[data-testid="f01-new"]');
  await pg.waitForTimeout(400);
  const a31 = await app(() => window.__wsApp.project.activities.find(a => a.id === 'A31'));
  ok(a31 && a31.dur === 5 && a31.cal === 'wd5' && !a31.cstr && await val('[data-testid="f01-pick"]') === 'A31', 'New activity: A31, 5 wd, ASAP, dialog on it');
  // viewer role
  await app(() => window.__wsApp.setState({ role: 'viewer' }));
  await pg.waitForTimeout(400);
  ok(await pg.isDisabled('[data-testid="f01-name"]') && await pg.isDisabled('[data-testid="f01-new"]') && /Viewer role/.test(await T('.c01-foot')), 'viewer role: read-only');
  await app(() => window.__wsApp.setState({ role: undefined }));

  // Spider project: the edit reaches minute CPM, a rename is blocked, and a new update keeps the edit.
  console.log('F01 on a Spider project');
  await importSpider();
  await pg.selectOption('[data-testid="f01-pick"]', 'A');
  await pg.waitForTimeout(300);
  await pg.click('[data-testid="f01-page-calculated"]');
  await pg.waitForSelector('[data-testid="f01-spider"]');
  ok(/02\/01\/24 17:00/.test(await T('[data-testid="f01-spider"]')), 'Spider minute CPM: A finishes 02/01/24 17:00');
  await pg.click('[data-testid="f01-page-data"]');
  await pg.fill('[data-testid="f01-code"]', 'Z9');
  ok(/Spider source keys activities by Code/.test(await T('[data-testid="f01-dialog"]')), 'rename blocked on a Spider project, with the reason');
  await pg.fill('[data-testid="f01-code"]', 'A');
  await pg.fill('[data-testid="f01-dur"]', '3');
  await pg.fill('[data-testid="f01-shortName"]', 'EXC');
  await pg.click('[data-testid="f01-apply"]');
  await pg.waitForTimeout(500);
  await pg.click('[data-testid="f01-page-calculated"]');
  ok(/03\/01\/24 17:00/.test(await T('[data-testid="f01-spider"]')), 'duration 2 -> 3 days carried into the Spider source: A finishes 03/01/24 17:00');
  ok(await app(() => { const a = window.__wsApp.project.spiderSource.activities.find(x => x.Code === 'A'); return a && +a.DurPlan === 24; }), 'Spider source DurPlan = 24 h');
  await overlay(false);
  await createProjectUpdate(pg, 2);
  await pg.reload();
  await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 });
  await pg.waitForTimeout(800);
  await pg.selectOption('[data-testid="f01-pick"]', 'A').catch(() => {});
  await pg.waitForTimeout(300);
  ok(await val('[data-testid="f01-dur"]') === '3' && await val('[data-testid="f01-shortName"]') === 'EXC', 'after New update and reload: duration 3 and short name EXC');
  ok(/3 d · 24 h/.test(await T('[data-testid="f01-teams"]')), 'duration of teams in the Spider calendar hours: 3 d · 24 h');
  await shot('f01-spider');
}

// ------------------------------------------------------------------ F09 table engine
if (want('F09')) {
  console.log('F09 table engine');
  await open('F09');
  await app(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
  await open('F09');
  const cell = (id, col) => '[data-testid="f09-cell-' + id + '-' + col + '"]';
  ok(await pg.isVisible('[data-testid="f09-group-Groundworks & foundations"]') && await T(cell('A4', 'dur')) === '8', 'activities grouped by WBS; A4 Dur 8');
  ok(/£14,880/.test(await T(cell('A4', 'cost'))), 'A4 cost £14,880');
  await pg.dblclick(cell('A13', 'dur'));
  await pg.fill('[data-testid="f09-editor"]', '-2'); await pg.keyboard.press('Enter');
  ok(/Refused: Duration must be a whole number.*Value stays 6/.test(await T('[data-testid="f09-cellerr"]')), 'invalid value refused with the reason in the cell: ' + await T('[data-testid="f09-cellerr"]'));
  await shot('f09-refused');
  await pg.keyboard.press('Escape');
  const before = await span();
  await pg.dblclick(cell('A4', 'dur'));
  await pg.fill('[data-testid="f09-editor"]', '10'); await pg.keyboard.press('Enter');
  ok(/Edits pending: 1/.test(await T('[data-testid="f09-pending"]')) && await span() === before, 'the edit waits in the draft');
  await pg.dblclick(cell('A5', 'name'));
  await pg.fill('[data-testid="f09-editor"]', 'Bulk excavation — Zone B'); await pg.keyboard.press('Enter');
  await pg.click('[data-testid="f09-apply"]');
  await pg.waitForTimeout(300);
  ok(await span() === before + 2 && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A5').name) === 'Bulk excavation — Zone B', 'Apply & re-solve: +2 wd and the name, as one commit');
  await app(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await span() === before && await app(() => window.__wsApp.project.activities.find(a => a.id === 'A5').name) === 'Bulk excavation — zone B', 'one undo step takes both back');
  // selection and statistics
  await pg.click('[data-testid="f09-row-A4"] td.gut'); await pg.click('[data-testid="f09-row-A9"] td.gut', { modifiers: ['Shift'] });
  await pg.click('[data-testid="f09-h-dur"] .h'); await pg.keyboard.press('Escape');
  ok(/6 rows selected/.test(await T('[data-testid="f09-selcount"]')) && /Σ Dur 45 · min 6 · max 9 · avg 7.5/.test(await T('[data-testid="f09-stats"]')), 'selection gutter and statistics: ' + await T('[data-testid="f09-stats"]'));
  await pg.focus('[data-testid="f09"]'); await pg.keyboard.press('Control+Shift+C');
  ok(/Copied the total 45/.test(await T('[data-testid="f09-msg"]')), 'Ctrl+Shift+C copies the total');
  // chooser: columns, modifiers, alternative names; persistence
  await pg.click('[data-testid="f09-chooser-open"]');
  await pg.click('[data-testid="f09-group-btn-assign"]'); await pg.check('[data-testid="f09-pick-req.LAB"]');
  await pg.click('[data-testid="f09-shown-cost"]'); await pg.check('[data-testid="f09-mod-exp-actual"]');
  ok(await pg.isDisabled('[data-testid="f09-mod-exp-profile"]') && await pg.isDisabled('[data-testid="f09-mod-cmp-baseline"]'), 'modifiers this project cannot honour are disabled');
  await shot('f09-chooser');
  await pg.check('[data-testid="f09-altnames"]');
  await pg.click('[data-testid="f09-chooser-close"]');
  ok(/DurPlan/i.test(await T('[data-testid="f09-h-dur"]')) && /CostPlan \(Actual\)/i.test(await T('[data-testid="f09-h-cost|actual"]')) && await T(cell('A4', 'req.LAB')) === '3', 'alternative names, Cost (Actual) and LAB units shown');
  await pg.click(cell('A4', 'name')); await pg.keyboard.press('Control+w');
  const w = await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F09.table.activities')).cols.find(c => c.id === 'name').w);
  ok(w === 184, 'Ctrl+W autofits the column to its longest text (' + w + ' px)');
  await open('F09');
  ok(await pg.isVisible('[data-testid="f09-h-req.LAB"]') && /DurPlan/i.test(await T('[data-testid="f09-h-dur"]')), 'column set survives a reload');
  // keys: Ins, Del, paste from Excel
  await pg.click(cell('A4', 'name')); await pg.keyboard.press('Insert');
  ok(await pg.isVisible('[data-testid="f09-row-A31"]') && await T(cell('A31', 'dur')) === '5', 'Ins: new row A31 (5 wd) after A4');
  await pg.click('[data-testid="f09-row-A31"] td.gut'); await pg.keyboard.press('Delete');
  ok(!(await pg.isVisible('[data-testid="f09-row-A31"]')), 'Del removes the row');
  await pg.click(cell('A4', 'name')); await pg.keyboard.press('Insert');
  await pg.click('[data-testid="f09-row-A31"] td.gut'); await pg.keyboard.press('Control+x');
  ok(!(await pg.isVisible('[data-testid="f09-row-A31"]')) && /Cut A31/.test(await T('[data-testid="f09-msg"]')), 'Ctrl+X cuts the row (SP-17-42)');
  await pg.click(cell('A4', 'name')); await pg.keyboard.press('Control+d');
  ok(await pg.isVisible('[data-testid="f09-row-A31"]') && /copy/.test(await T(cell('A31', 'name'))), 'the cut row pastes back at the same level (Ctrl+D)');
  await pg.click('[data-testid="f09-row-A31"] td.gut'); await pg.keyboard.press('Delete');
  await pg.click(cell('A4', 'name'));
  await pg.evaluate(() => { const dt = new DataTransfer(); dt.setData('text/plain', 'Zone A\t9\nZone B\t8\n'); document.querySelector('[data-testid="f09"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true })); });
  ok(await T(cell('A5', 'name')) === 'Zone B' && await T(cell('A5', 'dur')) === '8' && /Pasted 4 cell/.test(await T('[data-testid="f09-msg"]')), 'paste text from Excel fills name and Dur of A4, A5');
  await pg.click('[data-testid="f09-revert"]');
  ok(await T(cell('A5', 'name')) === 'Bulk excavation — zone B', 'Revert drops the pending edits');
  // header menu: sort inside the WBS parent, initial order
  await pg.click('[data-testid="f09-h-dur"] .h');
  await pg.click('[data-testid="f09-menu"] button:has-text("Sort descending")');
  const order = await pg.$$eval('[data-testid^="f09-row-"]', els => els.map(e => e.dataset.testid.replace('f09-row-', '')));
  ok(order.slice(0, 6).join() === 'A3,A2,A1,A7,A4,A8', 'sort descending inside each phase: ' + order.slice(0, 6).join());
  await pg.click('[data-testid="f09-sort-clear"]');
  await pg.click('[data-testid="f09-h-tf"] .h'); await pg.focus('[data-testid="f09"]'); await pg.keyboard.press('Delete');
  ok(!(await pg.isVisible('[data-testid="f09-h-tf"]')), 'Del on a column hides it');
  await pg.click('[data-testid="f09-h-dur"] .h'); await pg.focus('[data-testid="f09"]'); await pg.keyboard.press('Insert');
  ok(await pg.isVisible('[data-testid="f09-chooser"]'), 'Ins on a column shows the field chooser');
  await pg.click('[data-testid="f09-chooser-close"]');
  // other views
  await goView('links');
  ok(/of 41/.test(await T('[data-testid="f09-status"]')), 'links view: 41 links');
  await goView('resources');
  await pg.dblclick(cell('LAB', 'cap')); await pg.fill('[data-testid="f09-editor"]', '10'); await pg.keyboard.press('Enter');
  await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
  ok(await app(() => window.__wsApp.project.resources.find(r => r.id === 'LAB').cap) === 10, 'resources view: LAB capacity 10 committed');
  await app(() => window.__wsApp.undo());
  await goView('assignments');
  ok(await pg.isVisible('[data-testid="f09-row-A4|EXC"]'), 'assignments view');
  await goView('activities');
  // windowed rows on a larger project
  await app(() => window.__wsApp.initDataset('j120', false)); await pg.waitForTimeout(800);
  const domRows = await pg.$$eval('[data-testid^="f09-row-"]', els => els.length);
  ok(domRows < 80 && /of 122/.test(await T('[data-testid="f09-status"]')), 'windowed: ' + domRows + ' rows in the DOM for 122');
  await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  await pg.dblclick('[data-testid^="f09-cell-"][data-testid$="-dur"] >> nth=0');
  ok(/Viewer role/.test(await T('[data-testid="f09-cellerr"]')), 'viewer: no editing');
  await app(() => window.__wsApp.setState({ role: undefined }));
  await app(() => window.__wsApp.initDataset('construction', false)); await pg.waitForTimeout(500);
}

const busGet = (k) => pg.evaluate(async (key) => (await import('/src/workspace/logic/viewBus.js')).bus.get(key), k);
const stable = () => pg.waitForTimeout(350);

// ------------------------------------------------------------------ F24 filters
if (want('F24')) {
  console.log('F24 filters, saved filters, sort');
  await open('F24');
  await pg.click('[data-testid="f24-add"]'); await pg.click('[data-testid="f24-add"]');
  await pg.selectOption('[data-testid="f24-cond-field-1"]', 'resource'); await pg.selectOption('[data-testid="f24-cond-value-1"]', 'LAB');
  ok(/10 of 30 match/.test(await T('[data-testid="f24-count"]')), 'Float <= 0 AND resource = LAB: 10 of 30 match');
  await pg.click('[data-testid="f24-apply"]'); await stable();
  ok(/Filter · 10 of 30 rows/.test(await T('[data-testid="f24-chip-f"]')) && (await busGet('filter')).ids.length === 10, 'status-bar chip and the active filter for the tables');
  await pg.fill('[data-testid="f24-name"]', 'Critical LAB'); await pg.click('[data-testid="f24-save"]'); await stable();
  ok(await pg.isVisible('[data-testid="f24-saved-Critical LAB"]') && await app(() => window.__wsApp.project.ext.F24.saved[0].name) === 'Critical LAB', 'saved filter on the project (ext.F24)');
  await shot('f24-saved');
  await pg.focus('[data-testid="f24"]'); await pg.keyboard.press('Alt+c'); await stable();
  ok(!(await busGet('filter')) && !(await pg.isVisible('[data-testid="f24-chip-f"]')), 'Alt+C cancels the filters');
  await pg.check('[data-testid="f24-beam"]'); await pg.selectOption('[data-testid="f24-beam-id"]', 'A14');
  ok(/23 of 30 match/.test(await T('[data-testid="f24-count"]')), 'beam of A14: 23 rows');
  await pg.click('[data-testid="f24-apply"]'); await stable();
  ok(await pg.isVisible('[data-testid="f24-chip-beam"]') && /Beam A14 · 23 rows/.test(await T('[data-testid="f24-chip-beam"]')), 'beam chip');
  await pg.uncheck('[data-testid="f24-beam"]');
  const dc = await app(async () => { const { openEndInfo } = await import('/src/agent/dcma.js'); const i = openEndInfo(window.__wsApp.project, window.__wsApp.baseline); return [i.openStarts.length, i.openEnds.length]; });
  const topoText = await pg.$$eval('[data-testid="f24-topology"] option', os => os.map(o => o.textContent).join(' | '));
  ok(topoText.includes('No predecessors · ' + dc[0]) && topoText.includes('No successors · ' + dc[1]), 'topology counts equal the DCMA open ends (' + dc.join(' / ') + ')');
  await pg.click('[data-testid="f24-add-link"]');
  ok(/3 links match/.test(await T('[data-testid="f24"]')), 'link filter Lag ≠ 0: 3 links');
  await pg.click('[data-testid="f24-apply"]'); await stable();
  ok(/Filter on links · 3/.test(await T('[data-testid="f24-chip-links"]')), 'Filter on links chip');
  await pg.focus('[data-testid="f24"]'); await pg.keyboard.press('Alt+c'); await stable();
  await app(() => window.__wsApi.select(['A4']));
  await pg.click('[data-testid="f24-only-sel"]'); await stable();
  ok((await busGet('filter')).ids.join() === 'A4', 'show only selected (Alt+S)');
  await pg.selectOption('[data-testid="f24-sort-field"]', 'dur'); await pg.click('[data-testid="f24-sort-dir"]');
  const so = await busGet('sort.activities');
  ok(so && so.key === 'dur' && so.dir === 'desc', 'sort Dur descending (Alt+O toggles)');
  await pg.click('[data-testid="f24-initial"]');
  ok(!(await busGet('sort.activities')), 'initial order restored');
  await pg.click('[data-testid="f24-saved-Critical LAB"] button:has-text("Apply")'); await stable();
  await pg.click('[data-testid="f24-gantt"]'); await stable();
  ok(await app(() => window.__wsApp.state.tab === 'gantt' && window.__wsApp.state.gantt.focus.ids.length === 10), 'Show in Gantt: the Gantt focuses the 10 rows');
}

// ------------------------------------------------------------------ F20 selector bar and layouts
if (want('F20')) {
  console.log('F20 selector bar and layouts');
  await open('F20');
  await app(() => { for (const k of Object.keys(localStorage)) if (/gantt\.layouts|airl\.ws\.F09|airl\.ws\.F20/.test(k)) localStorage.removeItem(k); });
  await open('F20');
  const opts = await pg.$$eval('[data-testid="f20-structure"] option', os => os.map(o => [o.value, o.disabled, o.textContent]));
  ok(opts.some(o => o[0] === 'rbs' && o[1] && /not part of the day-grid/.test(o[2])) && opts.some(o => o[0] === 'code' && !o[1]), 'structures: RBS disabled with the reason, activity code available');
  await pg.selectOption('[data-testid="f20-structure"]', 'code'); await stable();
  ok(await app(() => window.__wsApp.state.gantt.structure) === 'code' && (await busGet('table.activities')).structure === 'code', 'structure drives the Gantt and the table');
  await pg.click('[data-testid="f20-level-1"]'); await stable();
  ok(await app(() => window.__wsApp.state.gantt.expandLevel) === 1, 'level 1');
  await pg.fill('[data-testid="f20-scale"]', '3'); await stable();
  ok(await app(() => window.__wsApp.state.gantt.zoom) === 'month' && /Month/.test(await T('[data-testid="f20-zoom"]')), 'time scale slider -> Month');
  ok(/Set-up & enabling/.test(await T('[data-testid="f20-phase"]')), 'current phase named');
  await app(() => import('/src/workspace/logic/viewBus.js').then(m => m.bus.set('table.activities', { cols: [{ id: 'id' }, { id: 'name', title: 'Task', w: 200 }, { id: 'dur' }], structure: 'code', altNames: false })));
  await pg.click('[data-testid="f20-layout-menu"]'); await pg.click('[data-testid="f20-save-new"]');
  await pg.getByTestId('app-dialog-input').fill('TAM');
  await pg.getByTestId('app-dialog-confirm').click();
  await pg.getByTestId('f20-row-TAM').waitFor();
  ok(await pg.isVisible('[data-testid="f20-row-TAM"]') && /renamed columns/.test(await T('[data-testid="f20-contents"]')), 'Save as new layout TAM: listed with what it stores');
  await shot('f20-manager');
  await pg.selectOption('[data-testid="f20-structure"]', 'wbs'); await pg.click('[data-testid="f20-level-all"]');
  await app(() => import('/src/workspace/logic/viewBus.js').then(m => m.bus.set('table.activities', null)));
  await open('F20'); await stable();
  await pg.click('[data-testid="f20-row-TAM"]'); await pg.click('[data-testid="f20-load"]'); await stable();
  const tb = await busGet('table.activities');
  ok(await app(() => window.__wsApp.state.gantt.structure) === 'code' && await app(() => window.__wsApp.state.gantt.zoom) === 'month' && tb.cols[1].title === 'Task' && tb.cols.length === 3, 'after reload, loading TAM restores the Gantt and the renamed / hidden columns identically');
  await pg.click('[data-testid="f20-row-rename"]');
  await pg.getByTestId('app-dialog-input').fill('TAM users');
  await pg.getByTestId('app-dialog-confirm').click();
  await pg.getByTestId('f20-row-TAM users').waitFor();
  ok(await pg.isVisible('[data-testid="f20-row-TAM users"]'), 'rename');
  const [dl] = await Promise.all([pg.waitForEvent('download'), (async () => { await pg.click('[data-testid="f20-layout-menu"]'); await pg.click('[data-testid="f20-save-file"]'); })()]);
  const text = await (await import('node:fs/promises')).readFile(await dl.path(), 'utf8');
  ok(JSON.parse(text).settings.tables.activities.cols[1].title === 'Task', 'save to file carries the table columns');
  await pg.setInputFiles('[data-testid="f20-file"]', { name: 'x.layout.json', mimeType: 'application/json', buffer: Buffer.from(text.replace('"TAM users"', '"From file"')) }); await stable();
  ok(await pg.isVisible('[data-testid="f20-row-From file"]'), 'load from file: a layout of your own');
  const admin = await app(() => !!window.__wsApp.gtIsAdmin());
  if (admin) { await pg.click('[data-testid="f20-row-From file"]'); await pg.click('[data-testid="f20-row-publish"]'); await stable(); ok(/project/.test(await T('[data-testid="f20-list"]')), 'admin: publish to project'); }
  else ok(await pg.isDisabled('[data-testid="f20-row-publish"]'), 'publish to project is admin only');
  await pg.click('[data-testid="f20-row-TAM users"]'); await pg.click('[data-testid="f20-delete"]'); await stable();
  ok(!(await pg.isVisible('[data-testid="f20-row-TAM users"]')), 'delete');
  await open('F09');
  ok(await pg.isVisible('[data-testid="f20-bar-compact"]') && await pg.isVisible('[data-testid="f20-layout"]'), 'the selector bar sits on the table too');
}

// ------------------------------------------------------------------ F26 bulk editing
if (want('F26')) {
  console.log('F26 bulk editing');
  await open('F26');
  const before = await span();
  await pg.fill('[data-testid="f26-find"]', 'zone'); await pg.fill('[data-testid="f26-replace"]', 'Zone');
  ok(/4 match/.test(await T('[data-testid="f26-msg"]')) && /Replace all \(4\)/.test(await T('[data-testid="f26-replace-all"]')), 'count before Replace all: 4');
  await pg.click('[data-testid="f26-next"]'); await stable();
  ok(await app(() => window.__wsApi.selection()[0]) === 'A4', 'Find next selects A4');
  await pg.click('[data-testid="f26-replace-all"]'); await stable();
  ok(await app(() => ['A4', 'A5', 'A7', 'A8'].every(id => /Zone/.test(window.__wsApp.project.activities.find(a => a.id === id).name))) && await span() === before, 'Replace all: 4 names, schedule unchanged');
  await app(() => window.__wsApp.undo()); await stable();
  ok(await app(() => ['A4', 'A5', 'A7', 'A8'].every(id => /zone/.test(window.__wsApp.project.activities.find(a => a.id === id).name))), 'one undo step restores all 4');
  await pg.click('[data-testid="f26-tab-group"]');
  await pg.fill('[data-testid="f26-sel"]', 'A4..A13');
  ok(/10 rows/.test(await T('[data-testid="f26-nsel"]')) && (await pg.getAttribute('[data-testid="f26-g-dur"]', 'placeholder')) === 'mixed', 'group properties: 10 rows, Duration mixed');
  await pg.selectOption('[data-testid="f26-g-cal"]', 'all7');
  ok(/10 row/.test(await T('[data-testid="f26-g-apply"]')) && await pg.isVisible('[data-testid="f26-gpreview"]'), 'before / after preview');
  await shot('f26-group');
  await pg.click('[data-testid="f26-g-apply"]'); await stable();
  ok(await app(() => window.__wsApp.project.activities.filter(a => +a.id.slice(1) >= 4 && +a.id.slice(1) <= 13).every(a => a.cal === 'all7')), 'calendar set on the 10 groundworks rows');
  await app(() => window.__wsApp.undo()); await stable();
  await pg.click('[data-testid="f26-tab-fill"]');
  await pg.fill('[data-testid="f26-sel"]', 'A4..A6'); await pg.selectOption('[data-testid="f26-fill-key"]', 'req.LAB'); await pg.fill('[data-testid="f26-fill-val"]', '10');
  await pg.click('[data-testid="f26-distribute"]'); await stable();
  ok(JSON.stringify(await app(() => ['A4', 'A5', 'A6'].map(id => window.__wsApp.project.activities.find(a => a.id === id).req.LAB))) === '[4,3,3]', 'distribute 10 LAB over A4..A6 = 4 / 3 / 3');
  await app(() => window.__wsApp.undo()); await stable();
  await pg.click('[data-testid="f26-tab-clipboard"]');
  await pg.fill('[data-testid="f26-sel"]', 'A4, A6'); await pg.click('[data-testid="f26-copy"]');
  ok(/A6/.test(await T('[data-testid="f26-clip"]')) && /A4SS\+3/.test(await T('[data-testid="f26-clip"]')), 'copied rows keep their internal link');
  await pg.click('[data-testid="f26-paste"]'); await stable();
  ok(await app(() => { const a = window.__wsApp.project.activities.find(x => x.id === 'A32'); return !!a && a.preds.length === 1 && a.preds[0].id === 'A31' && a.preds[0].type === 'SS'; }), 'paste: A31, A32 with A31 -> A32 SS+3');
  await app(() => window.__wsApp.undo()); await stable();
  await pg.fill('[data-testid="f26-sel"]', 'A4..A5'); await pg.fill('[data-testid="f26-tsv"]', 'Zone A\t9\nZone B\t8'); await pg.click('[data-testid="f26-tsv-apply"]'); await stable();
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A5').name) === 'Zone B' && await span() === before + 1, 'paste text from Excel: names and durations (A4 8 -> 9 moves the finish +1)');
  await app(() => window.__wsApp.undo()); await stable();
  await pg.click('[data-testid="f26-tab-rows"]');
  await pg.fill('[data-testid="f26-sel"]', 'A11');
  ok(/Del A11: was A6 -> A11 -> A12, A13; now A6 -> A12, A13/.test(await T('[data-testid="f26-bridge"]')), 'delete preview names the bridged links');
  await pg.click('[data-testid="f26-del"]'); await stable();
  ok(await app(() => window.__wsApp.project.activities.find(a => a.id === 'A12').preds.map(l => l.id).sort().join()) === 'A6,A9', 'Del bridges A6 -> A12');
  await app(() => window.__wsApp.undo()); await stable();
  await pg.fill('[data-testid="f26-sel"]', 'A4'); await pg.click('[data-testid="f26-phase-below"]'); await stable();
  ok(await app(() => window.__wsApp.project.activities.some(a => a.wbs === 'Groundworks & foundations / New phase')), 'new phase one level below');
  await app(() => window.__wsApp.undo()); await stable();
  await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.click('[data-testid="f26-tab-search"]'); await stable();
  ok(await pg.isDisabled('[data-testid="f26-replace-all"]') && /4 match/.test(await T('[data-testid="f26-msg"]')), 'viewer: search works, Replace all disabled');
  await app(() => window.__wsApp.setState({ role: undefined }));
}

// ------------------------------------------------------------------ F49 user fields and formulas
if (want('F49')) {
  console.log('F49 user fields and formulas');
  await open('F49');
  await pg.click('[data-testid="f49-migrate-go"]'); await stable();
  ok(await pg.isVisible('[data-testid="f49-field-Discipline"]') && await app(() => window.__wsApp.project.ext.F49.values.A4.Discipline) === 'Excavation', 'soft codes migrated to the enum field Discipline');
  await pg.click('[data-testid="f49-new"]');
  await pg.fill('[data-testid="f49-def-code"]', 'Rate'); await pg.fill('[data-testid="f49-def-name"]', 'Unit rate'); await pg.click('[data-testid="f49-def-save"]'); await stable();
  await pg.click('[data-testid="f49-new"]');
  await pg.fill('[data-testid="f49-def-code"]', 'Work'); await pg.fill('[data-testid="f49-def-name"]', 'Work'); await pg.check('[data-testid="f49-def-byformula"]');
  await pg.fill('[data-testid="f49-def-formula"]', 'Duration * Rate +');
  ok(/Error at position 18: expected a value/.test(await T('[data-testid="f49-def-error"]')), 'formula error with its position');
  ok(await pg.isDisabled('[data-testid="f49-def-save"]'), 'an invalid formula cannot be saved');
  await pg.fill('[data-testid="f49-def-formula"]', 'Duration * Rate'); await pg.selectOption('[data-testid="f49-def-sum"]', 'sum'); await pg.click('[data-testid="f49-def-save"]'); await stable();
  await pg.click('[data-testid="f49-tab-fill"]');
  await pg.selectOption('[data-testid="f49-fill-field"]', 'Rate'); await pg.fill('[data-testid="f49-fill-formula"]', 'if(Critical, 2, 1)');
  await pg.click('[data-testid="f49-fill-preview"]');
  ok(await pg.isVisible('[data-testid="f49-fill-rows"]') && !(await app(() => (window.__wsApp.project.ext.F49.values.A4 || {}).Rate)), 'batch fill preview writes nothing');
  await pg.click('[data-testid="f49-fill-go"]'); await stable();
  ok(await app(() => window.__wsApp.project.ext.F49.values.A4.Rate) === '2' && await app(() => window.__wsApp.project.ext.F49.values.A5.Rate) === '1', 'batch fill: critical A4 = 2, A5 = 1');
  await pg.click('[data-testid="f49-tab-fields"]');
  const rollTxt = await T('[data-testid="f49-rollup-Work"]');
  ok(/Groundworks & foundations/.test(rollTxt), 'roll-up of Work to the phases: ' + rollTxt.slice(0, 80));
  await pg.click('[data-testid="f49-tab-change"]');
  await pg.selectOption('[data-testid="f49-ch-field"]', 'Discipline'); await pg.selectOption('[data-testid="f49-ch-from"]', 'Excavation'); await pg.fill('[data-testid="f49-ch-to"]', 'Earthworks');
  ok(/2 activities/.test(await T('[data-testid="f49-ch-preview"]')), 'change values preview: A4 A5');
  await pg.click('[data-testid="f49-ch-go"]'); await stable();
  ok(await app(() => window.__wsApp.project.ext.F49.values.A5.Discipline) === 'Earthworks', 'Excavation -> Earthworks everywhere');
  await pg.click('[data-testid="f49-tab-formula"]');
  ok(await T('[data-testid="f49-tam-U1"]') === '300' && await T('[data-testid="f49-tam-U2"]') === '900', 'TAM worked example: 300 and 900');
  await pg.click('[data-testid="f49-tab-matrix"]');
  ok(await pg.getAttribute('[data-testid="f49-mx-10-30"]', 'data-cls') === 'S' && await pg.getAttribute('[data-testid="f49-mx-30-30"]', 'data-cls') === 'C', 'stakeholder matrix: 10 x 30 class S, 30 x 30 class C');
  ok(/U2/.test(await T('[data-testid="f49-mx-30-30"]')) && /U1/.test(await T('[data-testid="f49-mx-10-30"]')), 'stakeholder matrix: worked-example users sit in their cells');
  await shot('f49-matrix');
  await pg.click('[data-testid="f49-tab-formula"]');
  await pg.fill('[data-testid="f49-editor"]', 'Work / 2');
  ok(await pg.isVisible('[data-testid="f49-valid"]') && await T('[data-testid="f49-live-A4"]') === '8', 'live result: A4 Work 16 / 2 = 8');
  await shot('f49-formula');
  await pg.click('[data-testid="f49-tab-fields"]');
  await pg.click('[data-testid="f49-new"]'); await pg.fill('[data-testid="f49-def-code"]', 'X'); await pg.fill('[data-testid="f49-def-name"]', 'x'); await pg.check('[data-testid="f49-def-byformula"]'); await pg.fill('[data-testid="f49-def-formula"]', 'Rate'); await pg.click('[data-testid="f49-def-save"]'); await stable();
  await pg.click('[data-testid="f49-field-Rate"]');
  await pg.check('[data-testid="f49-def-byformula"]'); await pg.fill('[data-testid="f49-def-formula"]', 'X + 1');
  ok(/Cycle: Rate → X → Rate/.test(await T('[data-testid="f49-def-error"]')), 'cycle between fields named with its path');
  await pg.click('[data-testid="f49-tab-standard"]');
  await pg.fill('[data-testid="f49-alt-DurPlan"]', 'Durasi'); await pg.click('[data-testid="f49-short-DurPlan"]'); await stable();
  ok(await app(() => window.__wsApp.project.ext.F49.renames.DurPlan.alt) === 'Durasi', 'standard-field rename stored');
  console.log('F49 persistence on a stored project');
  await importSpider();
  await open('F49', null, false);
  await pg.click('[data-testid="f49-new"]'); await pg.fill('[data-testid="f49-def-code"]', 'Zone'); await pg.fill('[data-testid="f49-def-name"]', 'Zone'); await pg.click('[data-testid="f49-type-text"]'); await pg.click('[data-testid="f49-def-save"]'); await stable();
  await saveCurrent();
  await open('F01', null, false);
  await pg.selectOption('[data-testid="f01-pick"]', 'A'); await stable();
  await pg.click('[data-testid="f01-page-userFields"]');
  await pg.fill('[data-testid="f01-uf-Zone"]', 'North'); await pg.click('[data-testid="f01-apply"]'); await stable();
  ok(await app(() => window.__wsApp.project.ext.F49.values.A.Zone) === 'North', 'F01 page 9 writes the user-field value');
  await saveCurrent();
  await pg.reload(); await pg.waitForSelector('[data-ws-harness="F01"] .c01', { timeout: 30000 }); await stable();
  ok(await app(() => { const e = window.__wsApp.project.ext && window.__wsApp.project.ext.F49; return !!(e && e.fields.some(f => f.code === 'Zone') && e.values.A.Zone === 'North'); }), 'user field and value survive Save version and reload');
}

// ---------------------------------------------------------------- the bars on the real Gantt and Data screens (F20, F24)
if (want('F20') || want('F24')) {
  console.log('Selector bar and Filters / Sort on the real Gantt and Data tab');
  await open('F20');
  await overlay(false);
  await app(() => window.__wsApi.setExt('F24', { saved: [{ name: 'Critical', def: { name: 'Critical', conds: [{ join: 'AND', field: 'tf', op: '≤', value: '0' }] } }] }));
  await app(() => window.__wsApp.setState({ tab: 'gantt' }));
  await pg.waitForSelector('[data-testid="gantt-scroll"]');
  await pg.getByTestId('gantt-view-lens').click();
  const lens = pg.getByTestId('gantt-view-pop');
  ok(await lens.getByTestId('gantt-lens-manage').isVisible()
    && await lens.getByTestId('gantt-lens-st-wbs').isVisible()
    && await lens.getByTestId('gantt-level-all').isVisible(), 'the Gantt view lens offers Layout, Structure and Level');
  await pg.keyboard.press('Escape');
  ok(await pg.isVisible('[data-testid="fs-f-open"]') && await pg.isVisible('[data-testid="fs-s-open"]'), 'Filters and Sort menus on the Gantt toolbar');
  const rowsN = () => pg.$$eval('[data-testid^="gt-bar-"], [data-testid^="gt-ms-"]', e => e.length);
  const all = await rowsN();
  await pg.click('[data-testid="fs-f-open"]'); await pg.waitForSelector('[data-testid="insp-f-card"]');
  ok(await pg.getAttribute('[data-testid="insp-tab-filters"]', 'aria-pressed') === 'true', 'the Gantt Filters button opens the docked Filters pane');
  await pg.click('[data-testid="insp-f-critical"]'); await stable();
  const filtered = await rowsN();
  ok(filtered > 0 && filtered < all && await pg.isVisible('[data-testid="gantt-focus-chip"]'), 'a Filters-pane filter hides rows on the Gantt, the hidden-rows chip shows (' + filtered + ' of ' + all + ')');
  ok(/rows hidden/.test(await T('[data-testid="fs-hidden"]')), 'the menu bar counts the hidden rows');
  await pg.click('[data-testid="insp-f-clear"]'); await stable();
  ok(await rowsN() === all && !(await pg.isVisible('[data-testid="gantt-focus-chip"]')), 'Cancel filters brings every row back');
  await pg.click('[data-testid="fs-s-open"]'); await pg.click('[data-testid="fs-sort-dur-desc"]'); await stable();
  ok(await app(() => window.__wsApp.state.gantt.sortKey === 'dur' && window.__wsApp.state.gantt.sortDir === 'desc'), 'Sort menu sorts the Gantt table');
  await app(() => window.__wsApp.gtSet('sortKey', null));
  await pg.click('[data-testid="insp-open-f24"]'); await pg.waitForSelector('[data-testid="f24"]', { timeout: 15000 });
  ok(true, 'Filter builder opens from the Filters pane');
  await app(() => window.__wsApi.close('F24'));
  await app(() => window.__wsApp.setState({ tab: 'data' }));
  await pg.waitForSelector('[data-testid="f20-bar-compact"]', { timeout: 15000 });
  ok(await pg.isVisible('[data-testid="fs-bar"]'), 'Data tab carries the selector bar and the Filters / Sort menus');
  const dataRows = () => pg.$$eval('[data-testid^="dur-"]', e => e.length);
  await pg.waitForSelector('[data-testid^="dur-"]');
  // one scroll container holds header and rows: at the right end the last header and the last cell share x and sit inside the centre column
  const sc = await pg.evaluate(async () => {
    const w = document.querySelector('[data-testid="data-scroll"]');
    w.scrollTo({ left: w.scrollWidth, behavior: 'instant' });
    await new Promise(resolve => requestAnimationFrame(resolve));
    const head = w.querySelector('thead tr'), row = document.querySelector('[data-testid^="dur-"]').closest('tr');
    const h = head.lastElementChild.getBoundingClientRect(), c = row.lastElementChild.getBoundingClientRect(), ctr = document.querySelector('.ws-center').getBoundingClientRect();
    return { wide: w.scrollWidth > w.clientWidth, hx: Math.round(h.left), cx: Math.round(c.left), inL: h.left >= ctr.left - 1, inR: h.right <= ctr.right + 1, scroll: w.scrollLeft, maxScroll: w.scrollWidth - w.clientWidth, viewportRight: ctr.right, tableRight: h.right };
  });
  ok(sc.wide && Math.abs(sc.hx - sc.cx) <= 1 && sc.inL && sc.inR, 'Data table scrolls inside the centre column; last header and last cell align (' + JSON.stringify(sc) + ')');
  await pg.evaluate(() => { document.querySelector('[data-testid="data-scroll"]').scrollLeft = 0; });
  const dAll = await dataRows();
  await pg.click('[data-testid="fs-f-open"]'); await pg.click('[data-testid="fs-saved"]'); await stable();
  const dF = await dataRows();
  ok(dF > 0 && dF < dAll, 'a saved filter narrows the Data tab rows (' + dF + ' of ' + dAll + ')');
  await pg.click('[data-testid="fs-f-open"]'); await pg.click('[data-testid="fs-cancel"]'); await stable();
  await pg.getByTestId('data-group-select').selectOption('none');
  await pg.click('[data-testid="fs-s-open"]'); await pg.click('[data-testid="fs-sort-dur-desc"]'); await stable();
  const durs = await pg.$$eval('[data-testid^="dur-"]', e => e.map(x => +x.value));
  ok(durs.length > 2 && durs.every((d, i) => i === 0 || durs[i - 1] >= d), 'Sort menu orders the Data tab rows by duration, descending');
}

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-ws-c01-ui: all checks passed');
process.exit(fails ? 1 : 0);
