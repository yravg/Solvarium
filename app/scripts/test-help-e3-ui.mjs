// UI smoke for help wave E3 on the Riverside (1km road #5 demo) project through the dev harness: overtime objects in the F57 window, books in Data Transfer (F103).
// Usage: UI_URL=http://127.0.0.1:33203 node scripts/test-help-e3-ui.mjs   (dev server up)
import { chromium } from 'playwright';
const BASE = process.env.UI_URL || 'http://127.0.0.1:33203';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1560, height: 940 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT_AUTHORITY_INVALID|Failed to load resource/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
const text = async (sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const openWin = async (fid) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness="' + fid + '"]', { timeout: 20000 });
  await pg.waitForFunction(() => window.__wsApi && window.__wsApp && window.__wsApp.state.ready, null, { timeout: 20000 });
  await pg.waitForTimeout(500);
};

console.log('F57 overtime objects');
await openWin('F57');
await pg.click('[data-testid="f57-tab-overtime"]');
ok(await pg.isVisible('[data-testid="f57-obj"]'), 'the overtime objects card shows');
ok(!/not yet used/.test(await text('[data-testid="f57-obj"]')), 'no stored-only label: the objects price the cost');
await pg.click('[data-testid="f57-obj-add"]');
await pg.selectOption('[data-testid="f57-obj-calendar"]', 'all7'); await pg.fill('[data-testid="f57-obj-code"]', 'WKND'); await pg.fill('[data-testid="f57-obj-name"]', 'Weekend');
await pg.fill('[data-testid="f57-obj-comps"]', 'RES=50'); await pg.fill('[data-testid="f57-obj-resources"]', 'LAB, CRP');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(400);
ok(await pg.isVisible('[data-testid="f57-obj-row-WKND"]'), 'the object is listed');
ok((await pg.evaluate(() => JSON.stringify(window.__wsApp.project.ext.F57.otObjects.map(o => [o.code, o.comps, o.resources])))) === '[["WKND",{"RES":50},["LAB","CRP"]]]', 'it is stored on the project');
await pg.click('[data-testid="f57-obj-add"]');
await pg.selectOption('[data-testid="f57-obj-calendar"]', 'wd5'); await pg.fill('[data-testid="f57-obj-code"]', 'NITE'); await pg.fill('[data-testid="f57-obj-name"]', 'Night');
await pg.fill('[data-testid="f57-obj-comps"]', 'NOPE=5');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(300);
ok(/No such cost component/.test(await text('[data-testid="f57-msg"]')), 'an unknown cost component is refused with a visible error');
await pg.fill('[data-testid="f57-obj-comps"]', 'RES=30'); await pg.fill('[data-testid="f57-obj-resources"]', 'LAB');
await pg.click('[data-testid="f57-obj-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.otObjects.map(o => o.code + ':' + o.resources.join('+')).join(' '))) === 'WKND:CRP NITE:LAB', 'LAB moved to the later object');
await pg.click('[data-testid="f57-obj-sel-WKND"]'); await pg.click('[data-testid="f57-obj-sel-NITE"]');
await pg.fill('[data-testid="f57-obj-gc"]', 'RES'); await pg.fill('[data-testid="f57-obj-gp"]', '75');
await pg.click('[data-testid="f57-obj-group-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => window.__wsApp.project.ext.F57.otObjects.map(o => o.comps.RES).join())) === '75,75', 'group edit sets 75 % on both');
await pg.click('[data-testid="f57-obj-del-NITE"]'); await pg.waitForTimeout(300);
ok(!(await pg.isVisible('[data-testid="f57-obj-row-NITE"]')), 'delete removes the object');
await pg.evaluate(() => window.__wsApp.undo()); await pg.waitForTimeout(300);
ok(await pg.isVisible('[data-testid="f57-obj-row-NITE"]'), 'Undo brings it back');

console.log('F57 periods: Use in calculations and Notes');
await openWin('F57');
await pg.click('[data-testid="f57-p-add"]');
await pg.fill('[data-testid="f57-p-start-0"]', '2024-09-02'); await pg.fill('[data-testid="f57-p-finish-0"]', '2024-09-13'); await pg.fill('[data-testid="f57-p-qty-0"]', '5');
await pg.fill('[data-testid="f57-p-note-0"]', 'holiday'); await pg.uncheck('[data-testid="f57-p-use-0"]');
await pg.click('[data-testid="f57-p-apply"]'); await pg.waitForTimeout(400);
ok((await pg.evaluate(() => { const q = window.__wsApp.project.ext.F57.avail[window.__wsApi.project().resources[0].id][0]; return q.use === false && q.note === 'holiday'; })), 'Use = off and the note are stored on the period');

console.log('F70: add columns from another document (503)');
await openWin('F70');
await pg.click('[data-testid="f70-tab-doc"]'); await pg.click('[data-testid="f70-doc-new"]'); await pg.waitForSelector('[data-testid="f70-doc-table"]');
const base = await pg.evaluate(() => { const api = window.__wsApi, e = api.ext('F70'), d = e.docs[0]; api.setExt('F70', { ...e, docs: [d, { ...d, code: 'OTH' }] }, 'test'); return d.fields.map(f => f.code); });
await pg.selectOption('[data-testid="f70-cmp-sel"]', 'OTH');
ok(await pg.isVisible('[data-testid="f70-addcols"]'), 'the column chooser shows once another document is picked');
const [c1, c2] = base.filter(c => c !== 'ID').slice(0, 2);
await pg.check('[data-testid="f70-addcol-' + c1 + '"]'); await pg.check('[data-testid="f70-addcol-' + c2 + '"]');
await pg.click('[data-testid="f70-addcol-down-' + c1 + '"]');
ok((await text('[data-testid="f70-addcol-order-0"]')).startsWith(c2), 'down moves the first column below the second');
await pg.click('[data-testid="f70-addcol-go"]'); await pg.waitForTimeout(300);
const after = await pg.evaluate(() => window.__wsApi.ext('F70').docs[0].fields.map(f => f.code));
ok(after.join() === base.concat([c2 + '_2', c1 + '_2']).join(), 'columns added in the chosen order under new codes: ' + after.slice(base.length).join());

await pg.evaluate(async () => { const NB = await import('/src/workspace/logic/normBooks.js'), api = window.__wsApi; api.prefs('F48').set('books', [NB.bookFromProject(api.project(), 'resources', { code: 'RES-BK' })]); });
await pg.click('[data-testid="f70-tab-ref"]'); await pg.click('[data-testid="f70-tab-doc"]');
await pg.selectOption('[data-testid="f70-selobj-book"]', 'RES-BK');
await pg.click('[data-testid="f70-selobj-all"]'); await pg.click('[data-testid="f70-selobj-go"]'); await pg.waitForTimeout(300);
const nRes = await pg.evaluate(() => window.__wsApi.project().resources.length);
const rowsNow = await pg.evaluate(() => { const d = window.__wsApi.ext('F70').docs[0]; return [d.rows.length, d.rows.filter(r => r.NAME && window.__wsApi.project().resources.some(x => x.name === r.NAME)).length]; });
ok(rowsNow[0] >= nRes, 'objects of the book are inserted as rows of the document (' + rowsNow[0] + ' rows)');

console.log('F11: one resource on a group of activities (268)');
await openWin('F11');
const grp = await pg.evaluate(() => { const o = [...document.querySelectorAll('[data-testid="f11-add-act"] option, select[data-testid="f11-add-act"] option')].find(x => x.value.startsWith('wbs:')); return o ? o.value : null; });
ok(!!grp, 'the activity list offers a WBS group');
await pg.selectOption('[data-testid="f11-add-act"]', grp); await pg.selectOption('[data-testid="f11-add-res"]', 'MEP'); await pg.click('[data-testid="f11-add-go"]'); await pg.waitForSelector('[data-testid="f11-msg"]', { timeout: 5000 });
ok(/Assigned to \d+ activities/.test(await text('[data-testid="f11-msg"]')), 'the group assignment reports: ' + (await text('[data-testid="f11-msg"]')));

console.log('F48 + F103: new books move into the project');
const sel = (id) => '[data-testid="' + id + '"]';
await pg.goto(BASE);
await pg.waitForSelector('.gtop', { timeout: 60000 });
await pg.evaluate(async () => { const m = await import('/src/projects/demo.js'); return !!(await m.openDemoProject(window.__wsApp)); });
if (await pg.locator(sel('login-gate')).count()) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
await pg.waitForTimeout(5000);
const newBook = async (code, kind) => {
  await pg.evaluate(() => window.__wsApp.wsOpen('F48', { tab: 'books' }));
  await pg.waitForSelector(sel('f48-newbook'), { timeout: 20000 });
  await pg.fill(sel('f48-newbook-code') + ' input, input' + sel('f48-newbook-code'), code);
  await pg.selectOption(sel('f48-newbook-kind') + ' select, select' + sel('f48-newbook-kind'), kind);
  await pg.click(sel('f48-newbook'));
  await pg.waitForSelector(sel('f48-typed-rows'), { timeout: 10000 });
};
await newBook('PH-BOOK', 'phases');
ok((await pg.locator('[data-testid^="f48-typed-row-"]').count()) === 5, 'the phases book has the five WBS phases of the demo');
await pg.fill('input' + sel('f48-cell-0-NAME'), 'Site set-up');
await pg.click(sel('f48-typed-transfer'));
await pg.waitForSelector(sel('f103'), { timeout: 20000 });
ok((await pg.inputValue(sel('f103-table'))) === 'phases', 'the target table is phases');
ok(/1 updated, 0 added, 4 unchanged, 0 skipped, 0 errors/.test((await pg.innerText(sel('f103-counts'))).replace(/\s+/g, ' ')), 'preview: 1 phase renamed');
await pg.click(sel('f103-apply')); await pg.waitForSelector(sel('f103-done'), { timeout: 10000 });
ok(await pg.evaluate(() => window.__wsApp.project.activities.some(a => String(a.wbs).startsWith('Site set-up'))), 'the activities of the phase follow the new name');
await pg.click(sel('f103-undo')); await pg.waitForTimeout(300);
ok(await pg.evaluate(() => !window.__wsApp.project.activities.some(a => String(a.wbs).startsWith('Site set-up'))), 'Undo takes it back');
await newBook('RP-BOOK', 'resperiods');
await pg.click(sel('f48-typed-add'));
for (const [c, v] of [['RES', 'grd'], ['START', '2024-09-02'], ['FINISH', '2024-09-13'], ['QTY', '5']]) await pg.fill('input' + sel('f48-cell-0-' + c), v);
await pg.click(sel('f48-typed-transfer'));
await pg.waitForSelector(sel('f103'), { timeout: 20000 });
await pg.waitForFunction(() => document.querySelector('[data-testid="f103-table"]')?.value === 'resperiods', null, { timeout: 10000 });
const cnt = (await pg.innerText(sel('f103-counts'))).replace(/\s+/g, ' ');
ok(/0 updated, 1 added/.test(cnt), 'preview: one period added: ' + cnt);
await pg.click(sel('f103-apply')); await pg.waitForSelector(sel('f103-done'), { timeout: 10000 });
ok(await pg.evaluate(() => { const a = window.__wsApp.project.ext.F57.avail.grd; return a && a.length === 1 && a[0].qty === 5; }), 'grd has the period of 5');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
await browser.close();
if (fails) { console.log(fails + ' failed'); process.exit(1); }
console.log('help-e3-ui: all passed');
