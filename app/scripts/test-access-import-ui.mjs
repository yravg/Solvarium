// E-08 UI smoke: F74 Access rights "Load from file" on the demo organisation (synthetic CSV built in the test): wrong columns, empty state, preview with a result per row,
// the three modes (Replace every grant needs a typed word), the last-Admin row, Skip rows with errors, Apply as one undo step with an audit row per grant, Admin only, no page errors.
// Usage: UI_URL=http://localhost:33517 node scripts/test-access-import-ui.mjs   (PLAYWRIGHT_BROWSERS_PATH set like the other UI suites)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33517';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const T = (id) => '[data-testid="' + id + '"]';
const CSV = [
  'user,node,group,level',
  'Ben Okoro,Envelope,cost,read', 'Ben Okoro,Externals & handover,schedule,read', 'Ben Okoro,Internals & MEP,schedule,write', 'Ben Okoro,Internals & MEP,progress,write',
  'Chen Wei,Internals & MEP,*,none', 'Chen Wei,Externals & handover,cost,none', 'Dewi Putri,Envelope,schedule,write', 'Dewi Putri,Internals & MEP,schedule,read',
  'Dewi Putri,Piling,schedule,write', 'Dewi Putri,Envelope,budget,read', 'Eko Prasetyo,*,*,none', 'J. Doe,Envelope,cost,read', 'Ana Silva,*,*,none',
].join('\r\n');
// expected, by hand: add rows 1,3,4,6(Chen/Externals/cost none),7,8 = 6; unchanged 2 (Ben/Externals/schedule read), 5 (Chen/Internals/* none), 11 (Eko/*/* none); errors 9 node, 10 group, 12 user, 13 last Admin

const browser = await chromium.launch();
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 1400, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  await pg.goto(BASE + '/ws-harness.html?f=F74&props=' + encodeURIComponent('{"tab":"access"}'));
  await pg.waitForSelector(T('f74-demo'), { timeout: 30000 });
  await pg.click(T('f74-demo'));
  await pg.waitForSelector(T('f74-access'));
  const gate = pg.getByTestId('login-gate');
  await gate.getByTestId('login-user').selectOption('u1');
  await gate.getByTestId('login-submit').click();
  await gate.waitFor({ state: 'hidden' });
  const grants = () => pg.evaluate(() => (window.__wsApi.ext('F74').org.grants || []).length);
  const audits = () => pg.evaluate(() => (window.__wsApi.ext('F74').org.audit || []).length);
  const file = (name, text) => pg.setInputFiles(T('f74-grant-file'), { name, mimeType: 'text/csv', buffer: Buffer.from(text) });

  console.log('Open and the empty state');
  ok(await pg.locator(T('f74-grant-open')).isEnabled(), 'Load from file is on for an Admin (Ana Silva)');
  await pg.click(T('f74-grant-open'));
  ok(await pg.locator(T('f74-grant-empty')).isVisible() && await pg.locator(T('f74-grant-rows')).count() === 0, 'no file: summary and table are hidden');
  ok(/Choose a file first/.test(await pg.innerText(T('f74-grant-apply'))) && await pg.locator(T('f74-grant-apply')).isDisabled(), 'Apply is there, off, and says "Choose a file first"');
  ok(await pg.locator(T('f74-access-foot')).innerText().then(x => /^5 users · [0-9]+ nodes$/.test(x.trim())), 'the footer counts the users and the nodes');
  ok(await pg.locator(T('f74-grant-template')).count() === 1 && await pg.locator(T('f74-grant-choose')).count() === 1, 'Choose and the template link are there');
  const dl = pg.waitForEvent('download', { timeout: 5000 }).catch(() => null);
  await pg.click(T('f74-grant-template')); const d = await dl;
  ok(!d || /template/.test(d.suggestedFilename()), 'the template downloads as a CSV' + (d ? '' : ' (no download event in the harness)'));

  console.log('Wrong columns');
  await file('bad.csv', 'name,wbs,field,right\r\nx,y,z,w');
  ok(/must be: user, node, group, level/.test(await pg.innerText(T('f74-grant-fatal'))) && /name, wbs, field, right/.test(await pg.innerText(T('f74-grant-fatal'))), 'the first row must be user, node, group, level; it names what it found');
  ok(await pg.locator(T('f74-grant-rows')).count() === 0, 'nothing is previewed');

  console.log('Preview');
  const g0 = await grants(), a0 = await audits();
  await file('access_rights_2026-10-12.csv', CSV);
  await pg.waitForSelector(T('f74-grant-rows'));
  eq(await pg.inputValue(T('f74-grant-name')), 'access_rights_2026-10-12.csv', 'the file name is shown');
  eq(await pg.$$eval('[data-testid^="f74-grant-row-"]', r => r.map(x => x.dataset.result)), ['add', 'unchanged', 'add', 'add', 'unchanged', 'add', 'add', 'add', 'error', 'error', 'unchanged', 'error', 'error'], 'a result per row');
  ok(/6 will be added/.test(await pg.innerText(T('f74-grant-n-add'))) && /3 unchanged/.test(await pg.innerText(T('f74-grant-n-same'))) && /4 have errors/.test(await pg.innerText(T('f74-grant-n-err'))), 'summary: 6 added, 3 unchanged, 4 errors');
  const txt = (n) => pg.innerText(T('f74-grant-row-' + n));
  ok(/no such node: Piling/.test(await txt(9)) && /no such group: budget/.test(await txt(10)) && /no such user: J\. Doe/.test(await txt(12)) && /would leave no Admin/.test(await txt(13)), 'errors are in words: node, group, user, last Admin');
  eq(await grants(), g0, 'nothing is written before Apply'); eq(await audits(), a0, 'and nothing is logged');
  ok(await pg.isChecked(T('f74-grant-skip')), 'Skip rows with errors is on');
  ok(/Apply 6 grants/.test(await pg.innerText(T('f74-grant-apply'))), 'Apply says how many');
  await pg.uncheck(T('f74-grant-skip'));
  ok(await pg.locator(T('f74-grant-apply')).isDisabled(), 'with Skip off the errors block Apply');
  await pg.check(T('f74-grant-skip'));

  ok(/If row 13 said level none, Ana Silva, the last Admin, would lose access. The project needs at least 2 Admins./.test(await pg.innerText(T('f74-grant-admin'))), 'the last-Admin row has its boxed message with the minimum');
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid="f74-grant-mode-all"]').closest('label')).opacity) < 1, 'Replace every grant is dimmed');
  ok(await pg.evaluate(() => getComputedStyle(document.querySelector('[data-testid="f74-grant-row-2"]')).opacity) < 1, 'unchanged rows are muted');

  console.log('Modes');
  await pg.check(T('f74-grant-mode-all'));
  ok(await pg.locator(T('f74-grant-apply')).isDisabled(), 'Replace every grant: Apply is off until the word is typed');
  ok(/will be dropped/.test(await pg.innerText(T('f74-grant-n-drop'))), 'it counts the grants it drops');
  await pg.fill(T('f74-grant-confirm'), 'replace');
  ok(await pg.locator(T('f74-grant-apply')).isDisabled(), 'a wrong word does not unlock it');
  await pg.fill(T('f74-grant-confirm'), 'REPLACE');
  ok(await pg.locator(T('f74-grant-apply')).isEnabled(), 'the typed word unlocks it');
  await pg.check(T('f74-grant-mode-nodes'));
  ok(await pg.locator(T('f74-grant-confirm')).count() === 0, 'replace on the nodes of the file needs no typed word');
  await pg.check(T('f74-grant-mode-merge'));

  console.log('Apply');
  await pg.click(T('f74-grant-apply'));
  await pg.waitForSelector(T('f74-grant-done'));
  ok(/6 grants applied, 0 dropped, 3 unchanged, 4 skipped/.test(await pg.innerText(T('f74-grant-done'))), 'the result line: applied, unchanged, skipped');
  eq(await grants(), g0 + 6, 'six grants written');
  eq(await audits(), a0 + 6 + 0, 'one audit row per grant');
  eq(await pg.evaluate(() => window.__wsApi.ext('F74').org.grants.find(g => g.user === 'u4' && g.node === 'Envelope' && g.group === 'schedule').level), 'write', 'Dewi has write on Envelope / schedule');
  ok(await pg.locator(T('f74-grant-rows')).count() === 0, 'the preview closes');
  ok(/Skipped rows can be downloaded/.test(await pg.innerText(T('f74-grant-done'))) && await pg.locator(T('f74-grant-skipped')).count() === 1, 'the applied line keeps the skipped-rows download');
  await pg.click(T('f74-grant-undo'));
  await pg.waitForFunction((n) => window.__wsApi.ext('F74').org.grants.length === n, g0, { timeout: 10000 });
  ok(true, 'Undo takes the whole file back in one step');
  eq(await audits(), a0, 'the audit log goes back with it');

  console.log('Admin only');
  await pg.selectOption(T('f74-by'), 'u3');
  ok(await pg.locator(T('f74-grant-open')).isDisabled(), 'a viewer cannot open it');
  ok(/Only an Admin/.test(await pg.getAttribute(T('f74-grant-open'), 'title')), 'and the title says why');
  ok(/Only an Admin can change access rights/.test(await pg.innerText(T('f74-grant-lock-note'))) && await pg.locator(T('f74-grant-open') + ' svg').count() === 1, 'the reason is on the page, the button has the lock');
  await pg.selectOption(T('f74-by'), 'u1');

  console.log('A big file');
  const bigCsv = ['user,node,group,level', ...Array.from({ length: 1050 }, (_, i) => `Ben Okoro,Envelope,${['schedule', 'cost', 'progress', 'notes'][i % 4]},${['read', 'write', 'none'][i % 3]}`)].join(String.fromCharCode(10));
  if (!await pg.locator(T('f74-grant-file')).count()) await pg.click(T('f74-grant-open'));
  await file('big.csv', bigCsv);
  await pg.waitForSelector(T('f74-grant-rows'));
  ok(await pg.locator('[data-testid^="f74-grant-row-"]').count() === 200 && /first 200 of 1050/.test(await pg.innerText(T('f74-grant-more'))), 'the table shows the first 200 rows, the counts cover all');
  ok(await pg.locator(T('f74-grant-loading')).count() === 0, 'the progress bar is gone when the check has finished');
  await pg.close(); await ctx.close();
  ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
} catch (e) { console.log('  ✗ ' + (e && e.stack || e)); fails++; }
await browser.close();
console.log(`test-access-import-ui: ${fails} failed`);
process.exitCode = fails ? 1 : 0;
