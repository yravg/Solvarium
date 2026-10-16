// UI smoke of Data transfer (F103) with F70 documents and F48 typed books on the 1km road #5 demo. Dev server up: UI_URL=http://127.0.0.1:<port>.
// A typed resources book is made from the project in F48, one capacity edited, one row added; "Transfer to the project" opens F103 on it; the preview counts 1 updated + 1 added;
// Transfer commits one step, Undo takes it back. F70 shows its "Data transfer" button on a document and opens F103 on that document.
// Usage: node node_modules/vite/bin/vite.js --port 33101 --host 127.0.0.1 & UI_URL=http://127.0.0.1:33101 node scripts/test-data-transfer-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok  ' : '  FAIL ') + m); if (!c) fails++; };
const sel = (id) => '[data-testid="' + id + '"]';

const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 } });
await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* blocked storage */ } });
const pg = await ctx.newPage();
const errors = [];
pg.on('pageerror', e => errors.push(e.message));
const has = async (id) => (await pg.locator(sel(id)).count()) > 0;
const text = async (id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const res = () => pg.evaluate(() => (window.__wsApp.project.resources || []).map(r => r.id + ':' + r.cap));

await pg.goto(BASE);
await pg.waitForSelector('.gtop', { timeout: 60000 });
console.log('open the 1km road #5 demo');
const opened = await pg.evaluate(async () => { const m = await import('/src/projects/demo.js'); return !!(await m.openDemoProject(window.__wsApp)); });
ok(opened, 'the demo project opened');
if (await has('login-gate')) await pg.locator(sel('login-cancel')).evaluate(el => el.click());
await pg.waitForTimeout(5000); // the demo load settles the workspace; a window opened before it is closed again
const before = await res();
ok(before.length > 0, 'the demo has resources: ' + before.slice(0, 4).join(' '));
const first = before[0].split(':');

console.log('F48: a typed resources book from the project');
await pg.evaluate(() => window.__wsApp.wsOpen('F48', { tab: 'books' }));
await pg.waitForSelector(sel('f48-newbook'), { timeout: 20000 });
await pg.fill(sel('f48-newbook-code') + ' input, input' + sel('f48-newbook-code'), 'RES-BOOK');
await pg.selectOption(sel('f48-newbook-kind') + ' select, select' + sel('f48-newbook-kind'), 'resources');
await pg.click(sel('f48-newbook'));
await pg.waitForSelector(sel('f48-typed-rows'), { timeout: 10000 });
const rows0 = await pg.locator('[data-testid^="f48-typed-row-"]').count();
ok(rows0 === before.length, 'the book has one row per project resource: ' + rows0);
await pg.fill('input' + sel('f48-cell-0-CAP'), '99');
await pg.click(sel('f48-typed-add'));
await pg.fill('input' + sel('f48-cell-' + rows0 + '-CODE'), 'ZZNEW');
await pg.fill('input' + sel('f48-cell-' + rows0 + '-NAME'), 'Smoke resource');
await pg.fill('input' + sel('f48-cell-' + rows0 + '-CAP'), '3');

console.log('F103: preview, transfer, undo');
await pg.click(sel('f48-typed-transfer'));
await pg.waitForSelector(sel('f103'), { timeout: 20000 });
ok((await pg.inputValue(sel('f103-table'))) === 'resources', 'the target table is resources (the kind of the book)');
ok((await pg.inputValue(sel('f103-source'))) === 'book:RES-BOOK', 'the source is the book');
ok(/1 updated, 1 added, \d+ unchanged, 0 skipped, 0 errors/.test(await text('f103-counts')), 'preview counts: ' + await text('f103-counts'));
ok((await pg.getAttribute(sel('f103-row-' + (rows0 + 1)), 'data-action')) === 'add', 'the new row is an Add');
await pg.screenshot({ path: process.env.SHOTS ? process.env.SHOTS + '/f103.png' : 'shots/f103.png' }).catch(() => {});
await pg.click(sel('f103-apply'));
await pg.waitForSelector(sel('f103-done'), { timeout: 10000 });
const after = await res();
ok(after.includes('ZZNEW:3') && after.includes(first[0] + ':99'), 'the project has ZZNEW and the new capacity of ' + first[0]);
await pg.click(sel('f103-undo'));
await pg.waitForFunction(() => !(window.__wsApp.project.resources || []).some(r => r.id === 'ZZNEW'), null, { timeout: 10000 });
ok(JSON.stringify(await res()) === JSON.stringify(before), 'Undo restores the resources');

console.log('linking fields');
await pg.click(sel('f103-link-reset'));
ok(await has('f103-link-0'), 'linking fields reset to the table key');

console.log('F70: the Data transfer button on a document');
await pg.evaluate(() => window.__wsApp.wsOpen('F70', { tab: 'doc' }));
await pg.waitForSelector(sel('f70-doc-new'), { timeout: 20000 });
await pg.click(sel('f70-doc-new'));
await pg.waitForSelector(sel('f70-doc-transfer'), { timeout: 10000 });
await pg.click(sel('f70-doc-transfer'));
await pg.waitForFunction(() => /^doc:/.test((document.querySelector('[data-testid="f103-source"]') || {}).value || ''), null, { timeout: 20000 });
ok(true, 'F103 opened on the document as its source');
ok((await pg.inputValue(sel('f103-table'))) !== '', 'a target table is chosen');

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors[0] : ''));
await browser.close();
console.log(fails ? fails + ' FAILED' : 'data-transfer-ui: all passed');
process.exit(fails ? 1 : 0);
