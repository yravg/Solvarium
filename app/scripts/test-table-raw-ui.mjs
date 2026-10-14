// UI smoke of the editable raw views (T-01, fin-tbl) through the dev harness, on SYNTHETIC carried tables: the switch "Raw views" (read-only is the default), the documented
// columns line, a documented table (types) edited with validation, Apply as one undo step, the choice saved with the project (ext.F09.rawEdit), an undocumented table that only
// the "all" setting opens, a model table and a result that stay read-only with the reason, the Archive documentation, the keyboard, and the viewer role.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33147), UI_URL=http://localhost:33147 node scripts/test-table-raw-ui.mjs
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
await app(() => window.__wsApp.wsSetExt('F13j', { v: 1, dropped: false, whole: { types: [{ Code: 'T1', Name: 'Earthwork', Width: 12 }, { Code: 'T2', Width: 7 }], weeks: [{ Code: 'W1', Name: 'Standard' }], monteCarlo: [{ ObjCode: 'A1', DurPlanD: '10' }] } }, 'test carry'));
await app(() => window.__wsApp.wsSetExt('F13', { tables: { interruptions: { fields: ['Code', 'Name', 'Hours'], rows: [['I1', 'Rain', '8'], ['I2', 'Strike', '4.75']] } } }, 'test tsv'));
const types = () => app(() => window.__wsApp.project.ext.F13j.whole.types);

console.log('default: read-only');
await goView('act', 'types');
ok(await pg.inputValue(q('f09-rawedit')) === 'ro' && /Recommended: editable \(documented tables\)/.test(await T(q('f09-rawedit-help'))), 'the switch reads read-only and names the recommended value');
ok(/read-only \(raw\)/.test(await T(q('f09-state-chip'))) && /Documented columns \(Spider Appendix C\): Type, TypeName/.test(await T(q('f09-raw-doc'))), 'the chip says read-only; the documented columns are listed');
ok((await T(cell('1', 'c.Name'))) === 'Earthwork', 'the carried rows show');
await pg.dblclick(cell('1', 'c.Name'), { force: true });
ok(/Read-only view\. This table is carried from the import/.test(await T(q('f09-cellerr'))) && !(await pg.$(q('f09-editor'))), 'a cell refuses typing and says why');
ok(await app(() => !(window.__wsApp.project.ext.F09)), 'nothing is written to the project until the switch is used');

console.log('documented tables editable');
await pg.selectOption(q('f09-rawedit'), 'doc'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F09.rawEdit) === 'doc', 'the choice is saved with the project (ext.F09.rawEdit)');
ok(/editable \(raw\)/.test(await T(q('f09-state-chip'))) && /Editable view/.test(await T(q('f09-raw-note'))) && !(await pg.$(q('f09-apply-why'))), 'chip and note say editable; the "Apply is off" line is gone');
await pg.dblclick(cell('1', 'c.Name'), { force: true });
await pg.fill(q('f09-editor'), 'Cut and fill'); await pg.keyboard.press('Enter');
ok(/Edits pending: 1/.test(await T(q('f09-pending'))) && (await T(cell('1', 'c.Name'))) === 'Cut and fill', 'a typed cell is one pending edit');
ok(await pg.isDisabled(q('f09-rawedit')) && /Apply or revert/.test(await T(q('f09-rawedit-help'))), 'the switch waits while edits are pending');
await pg.dblclick(cell('1', 'c.Width'), { force: true });
await pg.fill(q('f09-editor'), 'wide'); await pg.keyboard.press('Enter');
ok(/Width is a number/.test(await T(q('f09-cellerr'))), 'text in a numeric column is refused with the reason in the cell');
await pg.keyboard.press('Escape'); await pg.dblclick(cell('2', 'c.Code'), { force: true });
await pg.fill(q('f09-editor'), 'T1'); await pg.keyboard.press('Enter');
ok(/Code T1 already exists/.test(await T(q('f09-cellerr'))), 'a duplicate code is refused');
ok((await types())[0].Name === 'Earthwork', 'nothing reaches the project before Apply');
await pg.click(q('f09-apply')); await pg.waitForTimeout(500);
const t1 = await types();
ok(t1[0].Name === 'Cut and fill' && t1[0].Width === 12 && t1[1].Code === 'T2', 'Apply writes the cell into the carry and nothing else');
await app(() => window.__wsApp.undo()); await pg.waitForTimeout(400);
ok((await types())[0].Name === 'Earthwork', 'one undo step takes the edit back');
ok(await app(() => window.__wsApp.project.ext.F09.rawEdit) === 'doc', 'the switch survives the undo of a cell (it was its own step)');

console.log('undocumented, model and result tables');
await goView('act', 'interruptions');
ok(/read-only \(raw\)/.test(await T(q('f09-state-chip'))) && /not documented/.test(await T(q('f09-raw-why'))) && /No documented columns for this table \(ASSUMED\)/.test(await T(q('f09-raw-doc'))), 'documented only: an undocumented table says why it stays read-only');
await pg.selectOption(q('f09-rawedit'), 'all'); await pg.waitForTimeout(300);
await pg.dblclick(cell('2', 'c.Hours'), { force: true });
await pg.fill(q('f09-editor'), '5.5'); await pg.keyboard.press('Enter');
await pg.click(q('f09-apply')); await pg.waitForTimeout(500);
ok(await app(() => window.__wsApp.project.ext.F13.tables.interruptions.rows[1][2]) === '5.5', 'all carried tables: the TSV carry takes the cell');
await goView('cal', 'weeks');
ok(/read into a model/.test(await T(q('f09-raw-why'))) && /read-only \(raw\)/.test(await T(q('f09-state-chip'))), 'a table read into a model stays read-only and names the model');
await pg.dblclick(cell('1', 'c.Name'), { force: true });
ok(!(await pg.$(q('f09-editor'))), 'no editor opens on it');
await goView('risk', 'monteCarlo');
ok(/results of Spider's own run/.test(await T(q('f09-raw-why'))), 'Spider results stay read-only');

console.log('Archive documentation');
await goView('admin', 'archive');
ok(/Columns of the F34 performance archive/.test(await T(q('f09-raw-doc'))) && /id, start, finish, fromVer, toVer, rows/.test(await T(q('f09-raw-doc'))) && !(await pg.$(q('f09-rawedit'))), 'Archive lists its F34 columns and has no edit switch');

console.log('keyboard and viewer');
await goView('act', 'types');
await pg.focus(q('f09-rawedit'));
ok(await pg.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-testid') === 'f09-rawedit') && !!(await pg.getAttribute(q('f09-rawedit'), 'aria-describedby')), 'the switch takes focus and is described by its helper text');
await pg.selectOption(q('f09-rawedit'), 'ro'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F09) === undefined, 'back to read-only removes the key from the project');
await pg.selectOption(q('f09-rawedit'), 'doc'); await pg.waitForTimeout(300);
await app(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
ok(await pg.isDisabled(q('f09-rawedit')) && await pg.isDisabled(q('f09-apply')) && /Viewer role: read-only/.test(await T(q('f09-apply-ro'))), 'a viewer cannot change the switch; Apply is disabled with its reason');
await pg.dblclick(cell('1', 'c.Name'), { force: true });
ok(/Viewer role/.test(await T(q('f09-cellerr'))) && !(await pg.$(q('f09-editor'))), 'and every cell says so');
await app(() => window.__wsApp.setState({ role: undefined }));

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-raw-ui: all checks passed');
process.exit(fails ? 1 : 0);
