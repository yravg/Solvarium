// UI smoke of the T-02 board (F09 Material sets and Users tabs) through the dev harness, on SYNTHETIC materials: the tab pair, the Edit contents popover
// (quantity per unit, remove, add, Done = one draft edit), Revert, Apply into project.ext.F59, the disabled reason, the empty state with Add set.
// Usage: dev server up (node node_modules/vite/bin/vite.js --port 33121), UI_URL=http://localhost:33121 node scripts/test-table-sets-ui.mjs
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
const mat = (id, code, name, price) => ({ id, code, name, unit: 't', type: 'consumable', price, opening: 0, flag: '' });
const F59 = (sets, materials) => ({ v: 1, seq: 9, sets, centres: [], prices: {}, entries: [], deliveries: [], actuals: [], budgets: {}, constrained: false, applied: [], materials });

console.log('empty state: materials but no sets');
await app((x) => window.__wsApp.wsSetExt('F59', x, 'test materials'), F59([], [mat('M1', 'ASP', 'Asphalt', 100), mat('M2', 'BIT', 'Bitumen', 50)]));
await goView('materialSets');
await pg.waitForSelector('[data-testid="f09-sets-tabs"]');
ok(/Material sets/.test(await T('[data-testid="f09-tab-materialSets"]')) && /Users/.test(await T('[data-testid="f09-tab-users"]')) && /NEW/.test(await T('[data-testid="f09-sets-tabs"]')), 'tab pair Material sets / Users with the NEW chip');
ok(/This project has no material sets/.test(await T('[data-testid="f09-sets-empty"]')) && /2 materials and 0 sets/.test(await T('[data-testid="f09-sets-empty"]')), 'empty state names the counts');
ok(await pg.isDisabled('[data-testid="f09-edit-contents"]'), 'Edit contents is disabled with no set selected');
ok(/Disabled: select one set first\./.test(await T('[data-testid="f09-edit-why"]')), 'T-02: the disabled reason shows as text under the button');
ok(/Material sets · 0 rows/.test(await T('[data-testid="f09-viewline"]')), 'T-02: status line names the view and its rows');
await pg.click('[data-testid="f09-add-set"]');
await pg.waitForSelector(cell('S10', 'code'));
ok(await T(cell('S10', 'code')) === 'S10' && /^\D?0\.00$/.test(await T(cell('S10', 'unitCost'))), 'Add set puts a draft row S10 (the model counter is 9), unit cost 0.00');
await pg.click('[data-testid="f09-revert"]');
ok(await pg.isVisible('[data-testid="f09-sets-empty"]'), 'Revert takes the new set away');

console.log('Edit contents popover');
await app((x) => window.__wsApp.wsSetExt('F59', x, 'test sets'), F59([{ id: 'S1', code: 'SURF', name: 'Surface course kit', members: ['M1', 'M2'], qty: { M1: 1, M2: 0.06 } }, { id: 'S2', code: 'BASE', name: 'Base course kit', members: ['M1'] }], [mat('M1', 'ASP', 'Asphalt', 100), mat('M2', 'BIT', 'Bitumen', 50), mat('M3', 'SND', 'Sand', 20)]));
await pg.waitForSelector(cell('S1', 'contents'));
ok(await T(cell('S1', 'contents')) === 'Asphalt 1.00, Bitumen 0.06' && /^\D?103\.00$/.test(await T(cell('S1', 'unitCost'))) && await T(cell('S1', 'count')) === '2', 'columns: contents, items, unit cost 100 + 0.06 x 50 = 103.00');
ok(await T(cell('S2', 'usedBy')) === '0 activities' || (await T(cell('S2', 'usedBy'))) === '', 'used by shows the activity count');
await pg.click(cell('S1', 'code'));
await pg.click('[data-testid="f09-edit-contents"]');
ok(/Contents of SURF/.test(await T('[data-testid="f09-contents"]')), 'the popover is titled with the set code');
await pg.fill('[data-testid="f09-contents-qty-M2"]', '0.1');
await pg.click('[data-testid="f09-contents-del-M1"]');
await pg.selectOption('[data-testid="f09-contents-add"]', 'M3');
await pg.fill('[data-testid="f09-contents-qty-M3"]', '0');
await pg.click('[data-testid="f09-contents-done"]');
ok(/above zero/.test(await T('[data-testid="f09-contents-err"]')), 'a quantity of 0 is refused inside the popover');
await pg.fill('[data-testid="f09-contents-qty-M3"]', '2');
await pg.click('[data-testid="f09-contents-done"]');
ok(!(await pg.isVisible('[data-testid="f09-contents"]')) && /Edits pending: 1/.test(await T('[data-testid="f09-pending"]')), 'Done closes the popover: one pending edit');
ok(await T(cell('S1', 'contents')) === 'Bitumen 0.10, Sand 2.00', 'the row shows the draft contents');
await pg.click('[data-testid="f09-revert"]');
ok(await T(cell('S1', 'contents')) === 'Asphalt 1.00, Bitumen 0.06', 'Revert restores the contents');
await pg.click('[data-testid="f09-edit-contents"]');
await pg.fill('[data-testid="f09-contents-qty-M1"]', '2'); await pg.keyboard.press('Enter');
await pg.click('[data-testid="f09-apply"]'); await pg.waitForTimeout(300);
ok(await app(() => window.__wsApp.project.ext.F59.sets[0].qty.M1) === 2, 'Apply & re-solve writes the quantity to project.ext.F59');

console.log('duplicate code and the Users tab');
await pg.dblclick(cell('S2', 'code')); await pg.fill('[data-testid="f09-editor"]', 'surf'); await pg.keyboard.press('Enter');
ok(/Code surf is already used by another set\./.test(await T('[data-testid="f09-cellerr"]')), 'duplicate code: the mock wording');
await pg.keyboard.press('Escape');
await pg.click('[data-testid="f09-tab-users"]');
ok(/Users/.test(await T('[data-testid="f09-tab-users"]')) && await pg.getAttribute('[data-testid="f09-tab-users"]', 'aria-selected') === 'true', 'the Users tab is selected');
await pg.click('[data-testid="f09-tab-materialSets"]'); await pg.focus('[data-testid="f09-tab-materialSets"]');
await pg.keyboard.press('ArrowRight');
ok(await pg.getAttribute('[data-testid="f09-tab-users"]', 'aria-selected') === 'true' && await pg.getAttribute('[data-testid="f09-tab-users"]', 'tabindex') === '0', 'T-02: ArrowRight moves to the Users tab (roving tabindex)');
ok(/read-only for this role/.test(await T('[data-testid="f09-users-ro"]')), 'T-02: no admin acting: the Users banner says read-only');
await pg.keyboard.press('ArrowLeft');
ok(await pg.getAttribute('[data-testid="f09-tab-materialSets"]', 'aria-selected') === 'true', 'T-02: ArrowLeft moves back');
await pg.click('[data-testid="f09-tab-users"]');
ok(!(await pg.$('[data-testid="f09-edit-contents"]')), 'Edit contents belongs to Material sets only');
console.log('T-02 round 2: access-rights column, banner follows a sign-in');
await app(() => window.__wsApp.wsSetExt('F74', { org: { users: [{ id: 'u1', name: 'Ada Admin', role: 'admin', spiderRight: 'ADM', rightName: 'Administrator' }, { id: 'u2', name: 'Bo', role: 'viewer', spiderRight: 'VIEW' }] } }, 'test org'));
await pg.waitForSelector(cell('u1', 'right'));
ok((await T(cell('u1', 'right'))) === 'ADM' && /Access rights/i.test(await T('[data-testid="f09-grid"]')), 'the Users grid has an Access rights column with the Spider code');
ok(await pg.$('[data-testid="f09-users-ro"]') !== null, 'nobody acting: the read-only banner shows');
await app(async () => { localStorage.setItem('airl.ws.F74.by', JSON.stringify('u1')); const LG = await import('/src/workspace/logic/loginGate.js'); LG.startSession('t', { id: 'u1', name: 'Ada Admin', role: 'admin' }); });
await pg.waitForFunction(() => !document.querySelector('[data-testid="f09-users-ro"]'), null, { timeout: 5000 }).catch(() => {});
ok(!(await pg.$('[data-testid="f09-users-ro"]')), 'signing in as Admin with the window open clears the banner');

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? fails + ' check(s) failed' : 'test-table-sets-ui: all checks passed');
process.exit(fails ? 1 : 0);
