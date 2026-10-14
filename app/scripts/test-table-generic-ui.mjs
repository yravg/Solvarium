// UI smoke of the generic F09 table (W-52 / W-14) through the dev harness: Then-by sort, change values and replace bars, propagate down on the
// resources view, and the object tables (materials) with their edits committed to project.ext.
// Usage: dev server up (npx vite --port 33111), UI_URL=http://localhost:33111 node scripts/test-table-generic-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 920 } });
await ctx.addInitScript(() => localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })));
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
const T = (sel) => pg.innerText(sel).then(s => s.replace(/\s+/g, ' ').trim());
const app = (fn, arg) => pg.evaluate(fn, arg);
const cell = (id, col) => '[data-testid="f09-cell-' + id + '-' + col + '"]';
const rowIds = () => pg.$$eval('[data-testid^="f09-row-"]', els => els.map(e => e.dataset.testid.replace('f09-row-', '')));
const menu = async (col, item) => { await pg.click('[data-testid="f09-h-' + col + '"] .h'); await pg.click('[data-testid="f09-menu"] button:has-text("' + item + '")'); };

await pg.goto(BASE + '/ws-harness.html?f=F09');
await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 30000 });
await app(() => { for (const k of Object.keys(localStorage)) if (k.startsWith('airl.ws.F09')) localStorage.removeItem(k); });
await pg.goto(BASE + '/ws-harness.html?f=F09');
await pg.waitForSelector('[data-ws-harness="F09"] .c01', { timeout: 30000 });
if (await app(() => window.__wsApp.project.key !== 'construction')) {
  await app(() => window.__wsApp.initDataset('construction', false));
  await pg.waitForFunction(() => window.__wsApp.project.key === 'construction');
  await pg.waitForTimeout(400);
}

console.log('multi-column sort');
await pg.click('[data-testid="f09-wbs"]'); // flat rows
await menu('dur', 'Sort descending');
await menu('id', 'Then by, descending');
const order = await rowIds();
ok(order.slice(0, 5).join() === 'A14,A28,A18,A15,A7', 'duration desc, then ID desc: ' + order.slice(0, 5).join());
ok(/▼1/.test(await T('[data-testid="f09-h-dur"]')) && /▼2/.test(await T('[data-testid="f09-h-id"]')), 'the headers show the sort rank');
ok(/Sorted by Dur, ID/.test(await T('[data-testid="f09-status"]')), 'the status bar lists both keys');
await pg.click('[data-testid="f09-sort-clear"]');

console.log('change values and replace');
await menu('dur', 'Change values');
ok(await pg.isVisible('[data-testid="f09-find"]'), 'Change values opens the bar');
await pg.fill('[data-testid="f09-find-from"]', '6'); await pg.fill('[data-testid="f09-find-to"]', '7');
ok(/9 cell/.test(await T('[data-testid="f09-find-count"]')), 'preview: 9 cells of 6 days');
await pg.click('[data-testid="f09-find-go"]');
ok(await T(cell('A3', 'dur')) === '7' && await T(cell('A5', 'dur')) === '7' && /Edits pending: 1/.test(await T('[data-testid="f09-pending"]')), 'the 9 cells change in the draft, one pending edit');
await pg.click('[data-testid="f09-revert"]');
ok(await T(cell('A3', 'dur')) === '6', 'Revert drops them');
await pg.click('[data-testid="f09-find-close"]');

console.log('resources: propagate downward');
await goView('resources');
await pg.click(cell('LAB', 'rate'));
await pg.click(cell('PIL', 'rate'), { modifiers: ['Shift'] });
await pg.click('[data-testid="f09-fill"]');
await pg.click('.c01-menu button:has-text("Propagate downward")');
ok(await T(cell('EXC', 'rate')) === '£220' && await T(cell('PIL', 'rate')) === '£220' && await T(cell('CRP', 'rate')) === '£260', 'LAB rate 220 goes down to EXC and PIL, CRP untouched');
await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.resources.find(r => r.id === 'PIL').rate) === 220, 'applied as one commit');
await app(() => window.__wsApp.undo());

console.log('object tables: materials');
await app(() => window.__wsApp.wsSetExt('F59', { v: 1, seq: 2, sets: [], centres: [], prices: {}, entries: [], deliveries: [], actuals: [], budgets: {}, constrained: false, applied: [],
  materials: [{ id: 'M1', code: 'CEM', name: 'Cement', unit: 'bag', type: 'consumable', price: 5, opening: 0, flag: '' }, { id: 'M2', code: 'SND', name: 'Sand', unit: 'm3', type: 'consumable', price: 12, opening: 0, flag: '' }] }, 'test materials'));
await goView('materials');
await pg.waitForSelector(cell('M2', 'price'));
ok(await T(cell('M1', 'name')) === 'Cement' && /^[^0-9]?12$/.test(await T(cell('M2', 'price'))), 'the materials of F59 are rows of the table');
await pg.dblclick(cell('M2', 'price')); await pg.fill('[data-testid="f09-editor"]', 'abc'); await pg.keyboard.press('Enter');
ok(/must be a number/.test(await T('[data-testid="f09-cellerr"]')), 'a bad price is refused with the reason in the cell');
await pg.keyboard.press('Escape');
await pg.dblclick(cell('M2', 'price')); await pg.fill('[data-testid="f09-editor"]', '13.5'); await pg.keyboard.press('Enter');
await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F59.materials[1].price) === 13.5, 'the price is committed to project.ext.F59');
await pg.click(cell('M1', 'name'));
await pg.click('button:has-text("Search / replace")'); // the toolbar button; Ctrl+F is owned by the shell's Quick Find
await pg.fill('[data-testid="f09-find-from"]', 'cement'); await pg.fill('[data-testid="f09-find-to"]', 'Binder');
await pg.click('[data-testid="f09-find-go"]');
ok(await T(cell('M1', 'name')) === 'Binder', 'Search / replace on a non-activity table replaces in the column');
await pg.click('[data-testid="f09-find-close"]');
await goView('costComponents');
ok(await pg.isVisible(cell('FX', 'name')), 'cost components view lists the default components');
await goView('costCentres');
ok(/of 0/.test(await T('[data-testid="f09-status"]')), 'cost centres view: empty without centres, no crash');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-generic-ui: all checks passed');
process.exit(fails ? 1 : 0);
