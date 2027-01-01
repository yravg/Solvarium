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
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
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
  ok(await has(pg, 'f40-sp-dateCustom'), 'Additional page has "Use these date and time settings"');
  ok(await has(pg, 'f40-sp-why-apiPort') && !(await has(pg, 'f40-sp-apiPort')), 'a server option gives its reason and no dead control');
  await pg.getByLabel('Primary').first().check().catch(() => {}); await pg.waitForTimeout(250);
  ok(/browser/i.test(await text(pg, 'f40-sp-why-tempFolder')), 'the temporary folder option says why it does not apply: ' + (await text(pg, 'f40-sp-why-tempFolder')).slice(0, 60));
  await pg.getByLabel('New projects and documents').first().check().catch(() => {}); await pg.waitForTimeout(250);
  ok(await has(pg, 'f40-sp-newDateFmt'), 'New projects page has the date-time format of new columns');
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

console.log('F47 parameters: per-parameter editor, formula parameter, baseline, standard templates');
if (run('PARAMS')) {
  const pg = await page();
  await open(pg, 'F47');
  ok(await has(pg, 'f47-params') && await has(pg, 'f47-pm-none'), 'Parameters section with no parameters yet');
  await click(pg, 'f47-pm-add'); await click(pg, 'f47-pm-add');
  ok(await has(pg, 'f47-pm-1') && await pg.locator(sel('f47-pm-table') + ' tbody tr').count() === 2, 'two parameters add two result rows');
  await fill(pg, 'f47-pm-name-0', 'Plan cost');
  ok(/Plan cost/.test(await text(pg, 'f47-pm-row-0')), 'the parameter name shows in the result');
  await pg.locator(sel('f47-pm-version-1')).selectOption('baseline'); await pg.waitForTimeout(300);
  ok(await has(pg, 'f47-pm-vchip-1'), 'a Baseline parameter shows whether the baseline version is loaded: ' + await text(pg, 'f47-pm-vchip-1'));
  await pg.locator(sel('f47-pm-type-0')).selectOption('total'); await pg.waitForTimeout(250);
  await click(pg, 'f47-pm-add-formula');
  await fill(pg, 'f47-pm-formula-2', 'P1 - P2');
  ok(/ok/.test(await text(pg, 'f47-pm-fchip-2')), 'formula P1 - P2 reads: ' + await text(pg, 'f47-pm-fchip-2'));
  await fill(pg, 'f47-pm-formula-2', 'P1 +');
  ok(!/ok/.test(await text(pg, 'f47-pm-fchip-2')), 'a broken formula shows its error: ' + await text(pg, 'f47-pm-fchip-2'));
  await click(pg, 'f47-pm-del-2');
  ok(!(await has(pg, 'f47-pm-2')), 'Remove deletes the row');
  const vopts = await pg.locator(sel('f47-version') + ' option').allInnerTexts();
  ok(vopts.length === 3 && /Baseline/.test(vopts.join()), 'the report Version has Current, Baseline, Compared');
  await pg.locator(sel('f47-restype')).selectOption('material'); await pg.waitForTimeout(250);
  ok(await has(pg, 'f47-restype'), 'resource type filter is on the report');
  await click(pg, 'f47-ck-summarize');
  await click(pg, 'f47-pm-wizard');
  const first = await pg.locator(sel('f47-pm-wz-list') + ' input').first();
  await first.check(); await click(pg, 'f47-pm-wz-cost'); await click(pg, 'f47-pm-wz-add');
  ok(await has(pg, 'f47-pm-res-2') && await has(pg, 'f47-pm-res-3'), 'the wizard adds one parameter per measure, limited to the picked resource');
  await pg.locator(sel('f47-pm-so-desc')).check(); await click(pg, 'f47-pm-sort-go');
  ok(await has(pg, 'f47-pm-sort') && !(await has(pg, 'f47-pm-sort-msg')), 'Sort parameters runs without a message');
  await pg.close();
}

console.log('Projects and documents window: storages (add, lower, default, hide, restore, delete, move a project)');
if (run('STORAGE')) {
  const pg = await page();
  await pg.goto(new URL('/#tab=projects', BASE).href);
  await pg.waitForSelector(sel('projects-nav-open'), { timeout: 20000 });
  await click(pg, 'projects-nav-open');
  await pg.waitForSelector(sel('projects-navigator'));
  ok(await has(pg, 'storage-tools'), 'the storage toolbar is in the window');
  await click(pg, 'storage-add'); await pg.locator(sel('storage-name')).fill('Roads'); await pg.locator(sel('storage-default')).check();
  await click(pg, 'storage-ok');
  ok(await has(pg, 'storage-s1'), 'a new storage appears in the list');
  await click(pg, 'storage-add'); await pg.locator(sel('storage-name')).fill('Design'); await pg.locator(sel('storage-lower')).check(); await click(pg, 'storage-ok');
  ok(await has(pg, 'storage-s2'), 'a storage one level lower');
  await click(pg, 'storage-s1'); await click(pg, 'storage-hide');
  ok(/default/i.test(await text(pg, 'storage-msg')), 'the default storage cannot be hidden: ' + await text(pg, 'storage-msg'));
  await click(pg, 'storage-s2'); await click(pg, 'storage-hide');
  ok(!(await has(pg, 'storage-s2')), 'Hide removes it from the list');
  await pg.locator(sel('storage-show-hidden')).check(); await pg.waitForTimeout(200);
  ok(await has(pg, 'storage-s2'), 'Show hidden storage lists it again');
  await click(pg, 'storage-s2'); await click(pg, 'storage-restore');
  await pg.locator(sel('storage-show-hidden')).uncheck(); await pg.waitForTimeout(200);
  ok(await has(pg, 'storage-s2'), 'Restore brings it back');
  await pg.reload();
  await click(pg, 'projects-nav-open');
  ok(await has(pg, 'storage-s1') && await has(pg, 'storage-s2'), 'the storages survive a reload');
  await pg.close();
}

console.log('F74 Users list: Global list both ways')
if (run('USERLIST')) {
  const pg = await page();
  await pg.addInitScript(() => { try { localStorage.setItem('airl.userlist.global.v1', JSON.stringify([{ name: 'Dewi', email: 'dewi@x.com', role: 'planner' }])); } catch { /* none */ } });
  await pg.goto(BASE + '/ws-harness.html?f=F74'); await pg.waitForSelector(sel('f74-new'), { timeout: 30000 });
  await click(pg, 'f74-new');
  ok(await has(pg, 'f74-userlist'), 'the Users list section is under the users table');

  await pg.locator(sel('f74-ul-glob-dewi@x.com')).check();
  await click(pg, 'f74-ul-from-global');
  ok(await has(pg, 'f74-user-u2'), 'Add users from Global list adds Dewi to the project list');
  await pg.locator(sel('f74-ul-mine-u1')).check();
  await click(pg, 'f74-ul-to-global');
  ok(await has(pg, 'f74-ul-glob-me'), 'Add selected users to Global list shows Me in the global list');
  await pg.close();
}

console.log('F47 templates: save to and load from a file')
if (run('TPLFILE')) {
  const pg = await page();
  await open(pg, 'F47', '&props=' + encodeURIComponent(JSON.stringify({ tab: 'templates' })));
  ok(await has(pg, 'f47-tpl-save-file') && await has(pg, 'f47-tpl-load-file'), 'Templates tab has Save to file and Load from file');
  await pg.locator(sel('f47-tpl-load-file')).setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('not templates') });
  await pg.waitForTimeout(300);
  ok(/not a file/i.test(await text(pg, 'f47-tpl-file-msg')), 'a wrong file shows an error: ' + await text(pg, 'f47-tpl-file-msg'));
  const file = JSON.stringify({ type: 'schedmate.report-templates', v: 1, templates: [{ kind: 'report', name: 'From file', def: { unit: 'week' } }] });
  await pg.locator(sel('f47-tpl-load-file')).setInputFiles({ name: 'y.json', mimeType: 'application/json', buffer: Buffer.from(file) });
  await pg.waitForTimeout(300);
  ok(/1 new/.test(await text(pg, 'f47-tpl-file-msg')), 'a good file is loaded: ' + await text(pg, 'f47-tpl-file-msg'));
  await pg.close();
  const p2 = await page();
  await open(p2, 'F47', '&props=' + encodeURIComponent(JSON.stringify({ tab: 'vrun' })));
  ok(await has(p2, 'f47-vrun-name') && await has(p2, 'f47-vrun-code') && await has(p2, 'f47-vrun-ver'), 'the variance / EVA run has Report name, code and version');
  await p2.close();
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
  const printDiagrams = pg.getByTestId('hwd-pm-diag-print');
  const visibleOnly = pg.getByLabel('Visible diagrams only', { exact: true });
  const diagramPages = pg.getByTestId('hwd-pm-diag-pages');
  ok(!(await printDiagrams.isChecked()) && await visibleOnly.isVisible() && await visibleOnly.isChecked() &&
    await diagramPages.inputValue() === 'every', 'diagram pages explain the default visible-only scope and repeat on every page when enabled');
  await printDiagrams.check();
  await visibleOnly.uncheck();
  await diagramPages.selectOption('new');
  ok(await printDiagrams.isChecked() && !(await visibleOnly.isChecked()) &&
    await diagramPages.inputValue() === 'new', 'diagram print scope and new-page placement can both change');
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
    const AC = await import('/src/workspace/logic/access.ts'); const api = window.__wsApi; const id = api.project().activities[0].id;
    let org = AC.demoOrg(); const r = AC.setObjectRight(org, { user: 'u2', kind: 'activity', id, level: 'none' }, 'u1'); org = r.org;
    api.setExt('F74', { ...(api.ext('F74') || {}), org }, 'smoke'); localStorage.setItem('airl.ws.F74.by', JSON.stringify('u2')); return id;
  });
  await pg.waitForTimeout(600);
  const n1 = Number((await text(pg, 'f09-rowof')).match(/(\d+)\D*$/)[1]);
  ok(n1 === n0 - 1, 'Hide ' + first + ' for Ben: ' + n0 + ' rows become ' + n1);
  await pg.close();
}

console.log('F74 distribution: practice mailbox send and receive');
if (run('TRANSPORT')) {
  const pg = await page();
  await pg.goto(BASE + '/ws-harness.html?f=F74');
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await click(pg, 'f74-demo'); await pg.waitForSelector(sel('f74-user-u1'));
  const gate = pg.getByTestId('login-gate');
  await gate.getByTestId('login-user').selectOption('u1');
  await gate.getByTestId('login-submit').click();
  await gate.waitFor({ state: 'hidden' });
  await pg.evaluate(() => { const api = window.__wsApi, x = api.ext('F74'); api.setExt('F74', { ...x, org: { ...x.org, users: x.org.users.map(u => (['u1', 'u2', 'u3'].includes(u.id) ? { ...u, addressOut: u.email, addressIn: u.email } : u)) } }, 'test addresses'); });
  await click(pg, 'f74-tab-dist');
  await click(pg, 'f74-trpick-mock');
  ok(/3 files will be put in the practice mailbox/.test(await text(pg, 'f74-dist-count')), 'the count names the practice mailbox: ' + await text(pg, 'f74-dist-count'));
  await click(pg, 'f74-dist-write'); await pg.waitForSelector(sel('f74-dist-res'), { timeout: 15000 });
  ok(await pg.locator(sel('f74-dist-results') + ' li[data-ok="1"]').count() === 3, 'three files written to the mailbox');
  await click(pg, 'f74-dist-step-receive');
  ok(/\(3\)/.test(await text(pg, 'f74-recv-mock')), 'the Inbox button shows 3 waiting files: ' + await text(pg, 'f74-recv-mock'));
  await click(pg, 'f74-recv-mock');
  ok(await pg.locator(sel('f74-recv-table') + ' tbody tr').count() === 3, 'Receive reads the three packages back');
  await pg.close();
}

console.log(errors.length ? 'console errors: ' + errors.join(' | ') : 'no console errors');
await browser.close();
process.exit(fails || errors.length ? 1 : 0);
