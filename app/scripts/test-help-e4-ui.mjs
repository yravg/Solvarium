// UI smoke of help wave E4 in the workspace dev harness (dev server, UI_URL): workspace options persistence and Column names, a report with period modes,
// a print template, an access-limited grid, the web projects page. Usage: npx vite --port 33204 & UI_URL=http://127.0.0.1:33204 node scripts/test-help-e4-ui.mjs
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://127.0.0.1:33204';
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const run = (id) => !ONLY || ONLY.includes(id);
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const sel = (id) => '[data-testid="' + id + '"]';
const text = async (pg, id) => (await pg.innerText(sel(id))).replace(/\s+/g, ' ').trim();
const has = async (pg, id) => (await pg.locator(sel(id)).count()) > 0;
const click = async (pg, id) => { await pg.locator(sel(id)).first().click(); await pg.waitForTimeout(250); };
const fill = async (pg, id, v) => { const l = pg.locator(sel(id)).first(); await l.fill(String(v)); await l.press('Enter'); await l.blur().catch(() => {}); await pg.waitForTimeout(250); };
async function open(pg, fid, props) {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props || ''));
  await pg.waitForSelector('[data-ws-harness] .c4, [data-ws-harness] .c7, [data-ws-harness] .c10', { timeout: 30000 });
  await pg.waitForTimeout(400);
}

console.log('F40 workspace options: Spider pages and Column names');
if (run('F40')) {
  const pg = await page();
  await open(pg, 'F40');
  ok(await has(pg, 'f40-spider'), 'the Spider pages section is on the Options tab');
  await fill(pg, 'f40-sp-recentLen', 5);
  await pg.getByLabel('Additional').first().check().catch(() => {});
  await pg.waitForTimeout(250);
  ok(await has(pg, 'f40-sp-weekSun'), 'Additional page shows Week from Sunday');
  await pg.locator(sel('f40-sp-weekSun')).check(); await pg.waitForTimeout(200);
  const stored = await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F40.spider') || 'null'));
  ok(stored && stored.recentLen === 5 && stored.weekSun === true, 'the options persist in airl.ws.F40.spider: ' + JSON.stringify(stored));
  await pg.getByLabel('Column names').first().check().catch(() => {});
  await pg.waitForTimeout(250);
  ok(await has(pg, 'f40-colnames'), 'Column names page opens');
  await fill(pg, 'f40-cn-remaining', '(left)');
  ok(/\(left\)/.test(await text(pg, 'f40-cn-preview')), 'preview uses the new name: ' + await text(pg, 'f40-cn-preview'));
  await pg.reload(); await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  const cn = await pg.evaluate(() => JSON.parse(localStorage.getItem('airl.ws.F40.colNames') || 'null'));
  ok(cn && cn.remaining === '(left)', 'the column name survives a reload: ' + JSON.stringify(cn));
  await pg.close();
}

console.log('F47 report: period mode, shape switches, ask before run');
if (run('F47')) {
  const pg = await page();
  await open(pg, 'F47');
  ok(await has(pg, 'f47-span-box'), 'period mode box is on the Report tab');
  const rows0 = await pg.locator(sel('f47-table') + ' tbody tr').count();
  await pg.locator(sel('f47-span-mode')).selectOption('toDataDate'); await pg.waitForTimeout(300);
  ok(/\d{4}-\d{2}-\d{2} - \d{4}-\d{2}-\d{2}/.test(await text(pg, 'f47-span-chip')), 'the resolved period shows: ' + await text(pg, 'f47-span-chip'));
  await click(pg, 'f47-ck-total');
  ok(!/Total/.test(await pg.locator(sel('f47-table') + ' thead').innerText()), 'Total column off removes its heading');
  await click(pg, 'f47-ck-total'); await click(pg, 'f47-ck-total-only');
  ok(await pg.locator(sel('f47-table') + ' tbody tr').count() === 1 && rows0 > 1, 'Total only leaves the grand line (' + rows0 + ' rows before)');
  await click(pg, 'f47-ck-ask');
  ok(await has(pg, 'f47-ask'), 'ask for version and period holds the report back');
  await click(pg, 'f47-ask-run');
  ok(await has(pg, 'f47-table') && !(await has(pg, 'f47-ask')), 'Run the report shows the table');
  await pg.close();
}

console.log('F12 export: Full values, zero blanks, Spider_Code');
if (run('F12')) {
  const pg = await page();
  await open(pg, 'F12', '&props=' + encodeURIComponent(JSON.stringify({ format: 'csv' })));
  ok(await has(pg, 'f12-full-values') && await has(pg, 'f12-zero-blank'), 'csv shows Full values and Replace blank values with zeros');
  ok(await pg.locator(sel('f12-full-values')).isChecked(), 'Full values is on by default (the export stays as before)');
  await pg.close();
  const p2 = await page();
  await open(p2, 'F12', '&props=' + encodeURIComponent(JSON.stringify({ format: 'msp' })));
  ok(await has(p2, 'f12-msp-spidercode') && !(await p2.locator(sel('f12-msp-spidercode')).isChecked()), 'MS Project shows Spider_Code, off by default');
  await p2.close();
}

console.log('F47 print: right table part chooser');
if (run('PRINT')) {
  const pg = await page();
  await open(pg, 'F47', '&props=' + encodeURIComponent(JSON.stringify({ tab: 'print' })));
  ok(await has(pg, 'hwd-pm-rc-tf') && await has(pg, 'hwd-pm-rc-sd') && await has(pg, 'hwd-pm-rc-fd'), 'the right part offers Total float, Start date, Finish date');
  ok(await has(pg, 'hwd-pm-diag-note'), 'diagram pages say when panels print');
  await click(pg, 'hwd-pm-rc-tf');
  ok(await pg.locator(sel('hwd-pm-rc-tf')).isChecked(), 'ticking Total float keeps it checked');
  await pg.close();
}

console.log('F09 table: an object hidden from the acting user');
if (run('ACCESS')) {
  const pg = await page();
  await pg.goto(BASE + '/ws-harness.html?f=F09');
  await pg.waitForSelector(sel('f09-rowof'), { timeout: 30000 });
  const n0 = Number((await text(pg, 'f09-rowof')).match(/(\d+)\D*$/)[1]);
  const first = await pg.evaluate(async () => {
    const AC = await import('/src/workspace/logic/access.js'); const api = window.__wsApi; const id = api.project().activities[0].id;
    let org = AC.demoOrg(); const r = AC.setObjectRight(org, { user: 'u2', kind: 'activity', id, level: 'none' }, 'u1'); org = r.org;
    api.setExt('F74', { ...(api.ext('F74') || {}), org }, 'smoke'); localStorage.setItem('airl.ws.F74.by', JSON.stringify('u2')); return id;
  });
  await pg.waitForTimeout(600);
  const n1 = Number((await text(pg, 'f09-rowof')).match(/(\d+)\D*$/)[1]);
  ok(n1 === n0 - 1, 'Hide ' + first + ' for Ben: ' + n0 + ' rows become ' + n1);
  await pg.close();
}

console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
