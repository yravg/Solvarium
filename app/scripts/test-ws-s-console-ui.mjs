// UI smoke of the scripts-console boards (S-01..S-06) in the workspace dev harness (dev server on UI_URL). Synthetic data, no client files.
//
// Usage: node node_modules/vite/bin/vite.js --port 33241 & UI_URL=http://localhost:33241 node scripts/test-ws-s-console-ui.mjs   (SHOTS=<dir> saves a screenshot per board)
import { chromium } from 'playwright';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok ' : '  FAIL ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
async function page(perms) {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, ...(perms ? { permissions: ['clipboard-read', 'clipboard-write'] } : {}) });
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] [data-testid]', { timeout: 30000 });
  await pg.waitForTimeout(500);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const has = (pg, sel) => pg.isVisible(sel).catch(() => false);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };

console.log('S-01 command palette (F70 Reference)');
{
  const pg = await page(true);
  await open(pg, 'F70');
  const total = await pg.locator('[data-testid^="f70-cmd-"]').count();
  ok(total === 372 && await pg.locator('[data-testid="f70-cmd-PROJDELETEGROUPS-2"]').count() === 1, 'all 372 registry commands are listed (a name Spider lists twice keeps both rows) (' + total + ')');
  ok(/^Showing 372 of 372 commands/.test(await text(pg, '[data-testid="f70-shown"]')), 'count line: ' + await text(pg, '[data-testid="f70-shown"]'));
  await pg.click('[data-testid="f70-grp-RISK"]');
  ok(await pg.locator('[data-testid^="f70-cmd-"]').count() === 24, 'group Risk and probability lists 24 commands');
  await pg.click('[data-testid="f70-grp-all"]');
  await pg.check('[data-testid="f70-st-unsupported"]', { force: true });
  const opts = await pg.locator('[data-testid="f70-reason"] option').allInnerTexts();
  ok(opts.length === 4 && /No script binding yet \(\d+\)/.test(opts[1]) && /Use another screen \(\d+\)/.test(opts[2]), 'reason filter offers the three reasons with counts: ' + opts.join(' | '));
  await pg.selectOption('[data-testid="f70-reason"]', 'screen');
  const n = await pg.locator('[data-testid^="f70-cmd-"]').count();
  ok(n > 0 && n === +(opts[2].match(/\((\d+)\)/)[1]), 'reason "use another screen" shows exactly its count (' + n + ')');
  await pg.selectOption('[data-testid="f70-reason"]', ''); await pg.check('[data-testid="f70-st-all"]', { force: true });
  await pg.fill('[data-testid="f70-search"]', 'PROJDELETEGROUPS'); await pg.click('[data-testid="f70-cmd-PROJDELETEGROUPS"]');
  ok(/PROJDELETEGROUPS\(/.test(await text(pg, '[data-testid="f70-card-sig"]')) && /needs planner/i.test(await text(pg, '[data-testid="f70-card-role"]')), 'command card shows signature and the role it needs: ' + await text(pg, '[data-testid="f70-card-sig"]') + ' / ' + await text(pg, '[data-testid="f70-card-role"]'));
  ok(/writes the project/i.test(await text(pg, '[data-testid="f70-card-effect"]')), 'command card says it writes the project');
  await pg.fill('[data-testid="f70-search"]', 'PROJFOO');
  ok(await has(pg, '[data-testid="f70-empty"]') && /372 commands were searched/.test(await text(pg, '[data-testid="f70-empty"]')), 'empty search: says what was searched');
  await pg.click('[data-testid="f70-clear"]');
  ok(await pg.locator('[data-testid^="f70-cmd-"]').count() === 372, 'Clear search and filters restores the list');
  await pg.fill('[data-testid="f70-search"]', 'PROJCALCRISKMC');
  await pg.click('[data-testid="f70-copy-csv"]'); await pg.waitForTimeout(200);
  const clip = await pg.evaluate(() => navigator.clipboard.readText());
  ok(/^Command,Parameters,Group,Status,Where \/ why\r?\nPROJCALCRISKMC,/.test(clip), 'Copy list (CSV) puts the shown rows on the clipboard');
  await pg.fill('[data-testid="f70-search"]', ''); await pg.click('[data-testid="f70-cmd-PROJDELETEGROUPS"]');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  ok(await pg.isDisabled('[data-testid="f70-card-insert"]') && await has(pg, '[data-testid="f70-card-locked"]'), 'a viewer reads everything; Insert is off with the reason shown');
  await shot(pg, 'S-01');
  await pg.context().close();
}

console.log('S-02 general report (F99)');
{
  const pg = await page(true);
  await open(pg, 'F99');
  ok(await has(pg, '[data-testid="gr"]') && /General Report/.test(await text(pg, '[data-testid="gr"] .c7-title')), 'the General Report window opens');
  const sc0 = await text(pg, '[data-testid="gr-script"]');
  ok(/^PROJSETSPENDREPRESET \(\); PROJSETSPENDREP \(PERIOD : WEEK, CUMULATIVE : N, DELBLANKROW : Y, DELBLANKCOL : Y\); PROJSETSPENDREPCOMMON \(CostTotal, WorkLoadSum\); PROJMAKESPENDREPWBS \(struct_main\);$/.test(sc0), 'script panel shows the lines a script would use: ' + sc0);
  ok(await has(pg, '[data-testid="gr-unbound"]') && /NOT IN ENGINE/i.test(await text(pg, '[data-testid="gr-unbound"]')), 'report makers without a binding are named, not offered');
  ok(await pg.isDisabled('[data-testid="gr-mats-all"]') && /F59/.test(await text(pg, '[data-testid="gr-mats-why"]')), 'Materials is off with the reason when the project has none');
  await pg.check('[data-testid="gr-period-DAY"]', { force: true });
  ok(/PERIOD : DAY/.test(await text(pg, '[data-testid="gr-script"]')), 'Period control rewrites the script');
  await pg.click('[data-testid="gr-field-DurSum"]'); await pg.click('[data-testid="gr-cum"]');
  const sc1 = await text(pg, '[data-testid="gr-script"]');
  ok(/CUMULATIVE : Y/.test(sc1) && /PROJSETSPENDREPCOMMON \(CostTotal, DurSum, WorkLoadSum\)/.test(sc1), 'Cumulative and a general field reach the script');
  await pg.click('[data-testid="gr-cum"]'); await pg.check('[data-testid="gr-period-WEEK"]', { force: true });
  await pg.click('[data-testid="gr-build"]');
  await pg.waitForSelector('[data-testid="gr-built"]', { timeout: 30000 });
  ok(/Built SPENDREP_struct_main/i.test(await text(pg, '[data-testid="gr-built"]')), 'Build report: ' + await text(pg, '[data-testid="gr-built"]'));
  const rows = await pg.locator('[data-testid="gr-preview"] tbody tr').count();
  ok(rows > 3 && await pg.locator('[data-testid="gr-preview"] thead tr').count() === 2, 'preview: ' + rows + ' rows under a two-level header (period over field)');
  ok(await has(pg, '[data-testid="gr-open-doc"]'), 'open as document and the export buttons appear after a build');
  const dl = pg.waitForEvent('download', { timeout: 8000 }).catch(() => null);
  await pg.click('[data-testid="gr-ex-csv"]'); const d = await dl;
  ok(!d || /SPENDREP_struct_main\.csv$/.test(d.suggestedFilename()), 'CSV export names the document' + (d ? ': ' + d.suggestedFilename() : ' (harness has no download hook)'));
  await pg.click('[data-testid="gr-copy"]'); await pg.waitForTimeout(200);
  ok(/PROJMAKESPENDREPWBS \(struct_main\);/.test(await pg.evaluate(() => navigator.clipboard.readText())), 'Copy as script puts the exact lines on the clipboard');
  await shot(pg, 'S-02');
  // S-02 leftovers: date range, plan / actual, the three newly bound makers, USERFIELDS switch
  ok(await has(pg, '[data-testid="gr-userfields"]') && !(await has(pg, '[data-testid="gr-kept-FROMTO"]')) && !(await has(pg, '[data-testid="gr-kept-ACTUAL"]')), 'User fields is a real switch (disabled with a reason without a number field); range and actual are real controls');
  ok(!(await has(pg, '[data-testid="gr-from"]')), 'the date inputs appear only with Date range on');
  await pg.click('[data-testid="gr-range"]');
  ok(await pg.isDisabled('[data-testid="gr-build"]') && /from date|to date/i.test(await text(pg, '[data-testid="gr-problem"]')), 'Date range with no date: Build is off and the window says why');
  await pg.fill('[data-testid="gr-from"]', '2024-07-17'); await pg.fill('[data-testid="gr-to"]', '2024-07-16');
  ok(await pg.isDisabled('[data-testid="gr-build"]'), 'a range that ends before it starts is refused');
  await pg.fill('[data-testid="gr-to"]', '2024-07-31');
  ok(/FROMTO : Y, DATEFROM : 2024-07-17, DATETO : 2024-07-31, CUMULATIVE : N/.test(await text(pg, '[data-testid="gr-script"]')) && !(await pg.isDisabled('[data-testid="gr-build"]')), 'the range reaches the script and Build is on again');
  await pg.click('[data-testid="gr-range"]');
  await pg.click('[data-testid="gr-actual"]');
  ok(/ACTUAL : N/.test(await text(pg, '[data-testid="gr-script"]')) && !/PLAN : N/.test(await text(pg, '[data-testid="gr-script"]')), 'Actual off reaches the script');
  await pg.click('[data-testid="gr-plan"]');
  ok(await pg.isDisabled('[data-testid="gr-build"]') && /Plan and Actual/.test(await text(pg, '[data-testid="gr-problem"]')), 'Plan and Actual both off: Build is off and the window says why');
  await pg.click('[data-testid="gr-plan"]'); await pg.click('[data-testid="gr-actual"]');
  ok(!/FROMTO|ACTUAL|PLAN :/.test(await text(pg, '[data-testid="gr-script"]')), 'every option back at its default: the script is the old one');
  const kinds = await pg.locator('[data-testid="gr-kind"] > option:not([disabled])').evaluateAll(o => o.map(x => x.value));
  ok(['dept', 'proj', 'mat'].every(k => kinds.includes(k)), 'Departments, Open project and Materials are offered: ' + kinds.join(','));
  await pg.selectOption('[data-testid="gr-kind"]', 'proj');
  ok((await pg.inputValue('[data-testid="gr-codes"]')).length > 0 && /PROJMAKESPENDREPPROJ \(/.test(await text(pg, '[data-testid="gr-script"]')), 'Open project fills in its own code');
  await pg.click('[data-testid="gr-build"]'); await pg.waitForSelector('[data-testid="gr-built"], [data-testid="gr-error"]', { timeout: 30000 });
  ok(await has(pg, '[data-testid="gr-built"]'), 'the project report builds: ' + (await has(pg, '[data-testid="gr-built"]') ? await text(pg, '[data-testid="gr-built"]') : await text(pg, '[data-testid="gr-error"]')));
  await pg.selectOption('[data-testid="gr-kind"]', 'mat'); await pg.fill('[data-testid="gr-codes"]', 'M1');
  ok(await pg.isDisabled('[data-testid="gr-build"]') && /Materials column/.test(await text(pg, '[data-testid="gr-problem"]')), 'Materials report with no material column: Build is off and the window says why');
  await pg.selectOption('[data-testid="gr-kind"]', 'dept');
  ok(await pg.isDisabled('[data-testid="gr-build"]') || (await pg.locator('[data-testid="gr-structure"] option').allTextContents()).every(x => /\(OBS\)/.test(x)), 'Departments follow OBS structures only (or say there is none)');
  await pg.selectOption('[data-testid="gr-kind"]', 'struct');
  // validation: no column chosen
  await pg.click('[data-testid="gr-field-CostTotal"]'); await pg.click('[data-testid="gr-field-WorkLoadSum"]'); await pg.click('[data-testid="gr-field-DurSum"]');
  ok(await pg.isDisabled('[data-testid="gr-build"]') && /Choose at least one column/.test(await text(pg, '[data-testid="gr-problem"]')), 'no column chosen: Build is off and the window says why');
  await pg.click('[data-testid="gr-field-CostTotal"]');
  // engine error shown as is
  await pg.selectOption('[data-testid="gr-kind"]', 'phase'); await pg.fill('[data-testid="gr-codes"]', 'ZZ');
  await pg.click('[data-testid="gr-build"]');
  await pg.waitForSelector('[data-testid="gr-error"]', { timeout: 30000 });
  ok(/Report not built\./.test(await text(pg, '[data-testid="gr-error"]')) && /ZZ/.test(await text(pg, '[data-testid="gr-error"]')), 'engine error is shown as is: ' + await text(pg, '[data-testid="gr-error"]'));
  // board S-02 leftovers: loading with progress and Stop, row kinds, header dates, footnote, script note, locked state with Excel
  await pg.selectOption('[data-testid="gr-kind"]', 'struct');
  const ld = await pg.evaluate(async () => { document.querySelector('[data-testid="gr-build"]').click(); await new Promise(r => setTimeout(r, 0)); const l = document.querySelector('[data-testid="gr-loading"]'); return l ? { prog: !!l.querySelector('progress'), stop: !!document.querySelector('[data-testid="gr-stop"]'), txt: l.textContent, click: (() => { const b = document.querySelector('[data-testid="gr-stop"]'); if (b) b.click(); return !!b; })() } : null; });
  ok(ld && ld.prog && ld.stop && /Building General Report for/.test(ld.txt) && /periods/.test(ld.txt), 'loading: progress bar, Stop and the period count: ' + (ld && ld.txt));
  await pg.waitForTimeout(400);
  ok(!(await has(pg, '[data-testid="gr-loading"]')) && !(await has(pg, '[data-testid="gr-built"]')), 'Stop before the engine starts: nothing is built');
  await pg.click('[data-testid="gr-build"]'); await pg.waitForSelector('[data-testid="gr-built"]', { timeout: 30000 });
  ok(/plan on screen: /i.test(await text(pg, '[data-testid="gr-result"]')), 'result chip reads plan on screen');
  ok(/^\d\d [A-Z]{3} \d\d$/.test((await text(pg, '[data-testid="gr-preview"] thead tr:first-child th:nth-child(2)')).trim()), 'period header reads like 19 JAN 26');
  ok(await has(pg, '[data-testid="gr-preview"] tbody tr.res') && await has(pg, '[data-testid="gr-preview"] tbody tr.node') && /↳/.test(await text(pg, '[data-testid="gr-preview"] tbody tr.res td:nth-child(2)')), 'resource rows are marked with the arrow, node rows are styled apart');
  ok(/_\d\d_\d\d_\d\d_/.test(await text(pg, '[data-testid="gr-foot"]')), 'footnote names the exported column format: ' + await text(pg, '[data-testid="gr-foot"]'));
  ok(/ASSUMED/.test(await text(pg, '[data-testid="gr-script-sec"]')) && /struct_main/.test(await text(pg, '[data-testid="gr-script-note"]')), 'script note names the structure code as ASSUMED');
  // role locked: no saved result yet, then one opened as document
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(500);
  ok(await has(pg, '[data-testid="gr-lock"]') && await pg.isDisabled('[data-testid="gr-build"]'), 'a viewer sees the lock note and cannot build');
  ok(/ASSUMED/.test(await text(pg, '[data-testid="gr-lock"]')), 'the lock note carries the ASSUMED chip');
  { // a fresh window as a viewer: no result was ever built, so Excel is there but off, with the reason
    const pv = await page(true); await open(pv, 'F99'); await pv.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pv.waitForTimeout(500);
    ok(await has(pv, '[data-testid="gr-ex-xlsx"]') && await pv.isDisabled('[data-testid="gr-ex-xlsx"]') && await has(pv, '[data-testid="gr-nosaved"]'), 'locked with no saved result: Excel is there but off, with the reason');
    await pv.context().close();
  }
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(500);
  await pg.click('[data-testid="gr-build"]'); await pg.waitForSelector('[data-testid="gr-built"]', { timeout: 30000 }); await pg.click('[data-testid="gr-open-doc"]'); await pg.waitForTimeout(400);
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(500);
  ok(await pg.isDisabled('[data-testid="gr-build"]') && !(await pg.isDisabled('[data-testid="gr-ex-xlsx"]')), 'locked with a saved result: Build is off, Excel still works');
  await pg.context().close();
}

console.log('S-03 script bindings (F71 Bindings tab)');
{
  const pg = await page(true);
  await open(pg, 'F71', { tab: 'bindings' });
  await pg.evaluate(() => {
    const a = window.__wsApp, id = a.project.activities[0].id;
    a.setState({ role: 'admin' });
    a.wsSetExt('F71', { scripts: [{ id: 'sc-ro', name: 'check_floats', owner: 'ana', text: 'PROJCALCSCHED ();', scope: 'project' }, { id: 'sc-w', name: 'recalc_and_report', owner: 'ana', text: 'SM_SETDUR (' + id + ', 99);', scope: 'project' }, { id: 'sc-bad', name: 'bad_ref', owner: 'ana', text: 'SM_SETDUR (NOPE, 9);', scope: 'project' }] }, 'seed');
  });
  await pg.waitForTimeout(500);
  ok(await has(pg, '[data-testid="f71-bind-empty"]') && /No bindings yet/.test(await text(pg, '[data-testid="f71-bind-empty"]')), 'empty state names what a binding is');
  ok(/Bindings\s+New/i.test(await text(pg, '[data-testid="f71-tab-bindings"]')), 'the tab carries the New chip');
  ok(/^proposal mode: on$/.test(await text(pg, '[data-testid="f71-proposal-on"]')) && /Library, recorder, batch, and now bindings/.test(await text(pg, '[data-testid="f71"] .c11-head')), 'header: proposal mode chip and the bindings subtitle');
  ok(/or open the Library first/.test(await text(pg, '[data-testid="f71-bind-lib"]')) && await has(pg, '[data-testid="f71-bind-add2"]'), 'empty state: Add binding, then "or open the Library first"');
  ok(!await has(pg, '[data-testid="f71-bind-free"]'), 'no Free edition note on the open edition');
  await pg.evaluate(() => { localStorage.setItem('airl.edition.v1', JSON.stringify({ edition: 'free', cap: 40 })); window.__wsApp.setState({ role: 'planner' }); window.__wsApp.setState({ role: 'admin' }); }); await pg.waitForTimeout(400);
  ok(/Free edition \(40 activities\)\. Bindings work; scripts that touch more than 40 activities are refused by the cap as usual\./.test(await text(pg, '[data-testid="f71-bind-free"]')), 'Free edition note names the cap');
  await pg.evaluate(() => localStorage.removeItem('airl.edition.v1')); await pg.evaluate(() => { window.__wsApp.setState({ role: 'planner' }); window.__wsApp.setState({ role: 'admin' }); }); await pg.waitForTimeout(300);
  // loop: a writing script after the plan is calculated
  await pg.click('[data-testid="f71-bind-add"]');
  await pg.selectOption('[data-testid="f71-bind-script"]', 'sc-w');
  ok(/This binding would loop\. recalc_and_report writes the plan, and the trigger is "After plan calculated"\./.test(await text(pg, '[data-testid="f71-bind-err-loop"]')) && await pg.isDisabled('[data-testid="f71-bind-save"]'), 'loop error names script and trigger, Save is off: ' + await text(pg, '[data-testid="f71-bind-err-loop"]'));
  ok(await pg.isDisabled('[data-testid="f71-bind-mode-silent"]') && /Silent only for read-only scripts/.test(await text(pg, '[data-testid="f71-bind-silent-note"]')), 'Run silently is off for a script that writes');
  ok(await pg.isChecked('[data-testid="f71-bind-noloop"]') && await pg.isDisabled('[data-testid="f71-bind-noloop"]'), 'Do not re-trigger is on and cannot be switched off');
  await pg.selectOption('[data-testid="f71-bind-trigger"]', 'win_open');
  ok(!await has(pg, '[data-testid="f71-bind-err-loop"]') && await pg.isEnabled('[data-testid="f71-bind-save"]'), 'the same script on a window event does not loop');
  await pg.selectOption('[data-testid="f71-bind-where"]', 'window:F10');
  await pg.click('[data-testid="f71-bind-test-draft"]');
  ok(await has(pg, '[data-testid="f71-bind-loading"] .c11-prog') && await pg.locator('[data-testid="f71-bind-loading"] .c11-skel').count() === 2 && /Test run of recalc_and_report \(proposal mode\)\.\.\./.test(await text(pg, '[data-testid="f71-bind-loading"]')), 'loading: text, progress bar and skeleton lines');
  await pg.waitForSelector('[data-testid="f71-bind-test-result"]', { timeout: 10000 });
  ok(/Sample context: trigger=win_open, window=F10/.test(await text(pg, '[data-testid="f71-bind-test-ctx"]')), 'test run shows the sample context: ' + await text(pg, '[data-testid="f71-bind-test-ctx"]'));
  ok(/1 change\(s\) proposed, none applied/.test(await text(pg, '[data-testid="f71-bind-test-result"]')), 'test run shows the proposal and applies nothing: ' + await text(pg, '[data-testid="f71-bind-test-result"]'));
  ok(await pg.evaluate(() => window.__wsApp.project.activities[0].dur !== 99), 'the project is untouched by the test run');
  await pg.click('[data-testid="f71-bind-save"]');
  ok(await pg.locator('[data-testid^="f71-bind-state-"]').count() === 1 && /On/.test(await text(pg, '[data-testid^="f71-bind-state-"]')), 'saved: the row shows On');
  const rowTxt = await text(pg, '[data-testid="f71-bind-table"] tbody tr');
  ok(/Window opened/.test(rowTxt) && /F10/.test(rowTxt) && /recalc_and_report/.test(rowTxt) && /Proposal/.test(rowTxt), 'row: trigger, where, script, mode: ' + rowTxt);
  // a menu item and a key need admin; the key must have Ctrl or Alt
  await pg.click('[data-testid="f71-bind-add"]');
  await pg.selectOption('[data-testid="f71-bind-script"]', 'sc-ro');
  await pg.selectOption('[data-testid="f71-bind-trigger"]', 'key'); await pg.fill('[data-testid="f71-bind-key"]', 'R');
  ok(/Ctrl or Alt/.test(await text(pg, '[data-testid="f71-bind-err-key_combo"]')), 'a key without Ctrl or Alt is refused');
  await pg.fill('[data-testid="f71-bind-key"]', 'ctrl+alt+k');
  await pg.click('[data-testid="f71-bind-save"]');
  await pg.click('[data-testid="f71-bind-add"]');
  await pg.selectOption('[data-testid="f71-bind-script"]', 'sc-ro');
  await pg.selectOption('[data-testid="f71-bind-trigger"]', 'menu'); await pg.selectOption('[data-testid="f71-bind-where"]', 'reports'); await pg.fill('[data-testid="f71-bind-label"]', 'Monthly pack');
  await pg.click('[data-testid="f71-bind-save"]');
  ok(await pg.locator('[data-testid^="f71-bind-state-"]').count() === 3, 'three bindings listed');
  // runtime: the window event raises a proposal that waits for Accept
  const before = await pg.evaluate(() => window.__wsApp.project.activities[0].dur);
  await pg.evaluate(() => window.__wsApp.wsOpen('F10'));
  await pg.waitForSelector('[data-testid^="f71-bind-accept-"]', { timeout: 15000 });
  ok(/Proposals waiting \(1\)/i.test(await text(pg, '[data-testid="f71-bind-pending"]')) && await pg.evaluate(() => window.__wsApp.project.activities[0].dur) === before, 'opening F10 raised one proposal; nothing changed yet');
  await shot(pg, 'S-03');
  await pg.click('[data-testid^="f71-bind-accept-"]');
  await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__wsApp.project.activities[0].dur) === 99 && !await has(pg, '[data-testid="f71-bind-pending"]'), 'Accept applies the change (one commit) and clears the proposal');
  // the key combination takes its key; another key is left alone
  const key = await pg.evaluate(() => { let stop = false; const took = window.__wsApp.wsBindKey({ ctrlKey: true, altKey: true, shiftKey: false, metaKey: false, key: 'k', preventDefault() { stop = true; } }); return [took, stop, window.__wsApp.wsBindKey({ ctrlKey: true, altKey: false, key: 'j', preventDefault() {} })]; });
  ok(key[0] === true && key[1] === true && key[2] === false, 'Ctrl+Alt+K is taken by its binding, Ctrl+J is not');
  // a failing script: the last run is reported on the row
  await pg.evaluate(() => { const a = window.__wsApp, e = a.project.ext.F71; a.wsSetExt('F71', { ...e, bindings: [{ id: 'bnd-bad', name: 'bad_ref', trigger: 'win_close', where: '', arg: '', script: 'sc-bad', mode: 'proposal', enabled: true }] }, 'seed'); });
  await pg.evaluate(() => window.__wsApp.wsOpen('F12')); await pg.evaluate(() => window.__wsApp.wsClose('F12')); await pg.waitForTimeout(800);
  ok(/Last run failed \(exit 2\)/.test(await text(pg, '[data-testid="f71-bind-failed-bnd-bad"]').catch(() => '-')), 'a failed run is shown on the row');
  ok(/Binding runs/i.test(await text(pg, '[data-testid="f71-bind-log"]')) && /exit 2/.test(await text(pg, '[data-testid="f71-bind-log"]')), 'the failed run is in the log of runs');
  // missing script
  await pg.evaluate(() => { const a = window.__wsApp, e = a.project.ext.F71; a.wsSetExt('F71', { ...e, bindings: [{ ...e.bindings[0], script: 'gone' }] }, 'seed'); });
  await pg.waitForTimeout(800);
  ok(/Script missing/.test(await text(pg, '[data-testid="f71-bind-state-bnd-bad"]')) && await has(pg, '[data-testid="f71-bind-fix-bnd-bad"]'), 'a deleted script shows Script missing with a Fix button');
  // role locked
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(600);
  ok(await has(pg, '[data-testid="f71-bind-lock"]') && await pg.isDisabled('[data-testid="f71-bind-add"]'), 'a viewer sees the lock note and cannot add');
  await pg.context().close();
}

console.log('S-04 risk menu and Risk results (F98)');
{
  const pg = await page(true);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="rb-menus-btn"], [data-testid="bar-risk"]', { timeout: 20000 });
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);
  // the ribbon builds its Menus dropdown when it opens: close it first so every call sees the current project
  const menu = async () => { await pg.evaluate(() => window.__wsApp.setState({ menu: null })); await pg.waitForTimeout(250); if (await has(pg, '[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]'); await pg.click('[data-testid="bar-risk"]'); await pg.waitForSelector('[data-testid="bar-menu-risk"] [role="menuitem"]'); };
  await menu();
  const top = await pg.$$eval('[data-testid="bar-menu-risk"] > [role="menuitem"]', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  ok(top.some(x => /^Three scenarios/.test(x)) && top.some(x => /^Monte Carlo/.test(x)) && top.some(x => /^Risk impact/.test(x)) && top.some(x => /^Delete risk results/.test(x)), 'Risk menu: three submenus and Delete risk results: ' + top.join(' | '));
  await pg.hover('[data-testid="bar-item-rk:mc"]');
  await pg.waitForSelector('[data-testid="bar-sub-rk:mc"]');
  const mc = await text(pg, '[data-testid="bar-sub-rk:mc"]');
  ok(/Set project values/.test(mc) && /Delete Monte Carlo/.test(mc), 'Monte Carlo submenu opens on hover: ' + mc);
  ok(await pg.isDisabled('[data-testid="bar-item-rk:setvals"]') && /No Monte Carlo run/i.test(await text(pg, '[data-testid="bar-item-rk:setvals"]')), 'with no run, Set values is off and the reason is printed under it');
  await pg.keyboard.press('Escape');
  ok(!await has(pg, '[data-testid="bar-sub-rk:mc"]') && await has(pg, '[data-testid="bar-menu-risk"]'), 'Esc closes the submenu first, the menu stays');
  await pg.keyboard.press('Escape');
  ok(!await has(pg, '[data-testid="bar-menu-risk"]'), 'second Esc closes the menu');
  await shot(pg, 'S-04-menu-empty');
  // seed: two runs on real activity ids, fixed targets
  const seed = await pg.evaluate(() => {
    const a = window.__wsApp, ids = a.project.activities.filter(x => x.status !== 'Complete' && x.dur > 0).slice(0, 3).map(x => x.id), inputs = {};
    ids.forEach(id => { const d = a.project.activities.find(x => x.id === id).dur; inputs[id] = { o: Math.max(1, d - 1), ml: d, p: d + 4, dist: 'tri' }; });
    const run = (n) => ({ at: '2026-01-14T10:00:00.000Z', iterations: n, p: { 10: 100, 50: 120, 80: 140, 90: 160 }, cost: { 50: 1e6, 80: 1.1e6 }, inputs: { settings: {}, inputs } });
    a.wsSetExt('F66', { runs: [run(1000), run(500)], trends: [] }); a.wsSetExt('F63', { fixed: { x: 1 }, trends: [] });
    return { ids, before: ids.map(id => a.project.activities.find(x => x.id === id).dur) };
  });
  await pg.waitForTimeout(400);
  await menu();
  await pg.hover('[data-testid="bar-item-rk:mc"]'); await pg.waitForSelector('[data-testid="bar-sub-rk:mc"]');
  await shot(pg, 'S-04-menu');
  ok(await pg.isEnabled('[data-testid="bar-item-rk:setvals"]') && await pg.isEnabled('[data-testid="bar-item-rk:delmc"]'), 'with runs stored, Set values and Delete runs are on');
  await pg.hover('[data-testid="bar-item-rk:scen"]'); await pg.waitForSelector('[data-testid="bar-sub-rk:scen"]');
  ok(await pg.isDisabled('[data-testid="bar-item-rk:export"]') && await pg.isDisabled('[data-testid="bar-item-rk:setopt"]') && await pg.isEnabled('[data-testid="bar-item-rk:import"]'), 'with no optimistic / pessimistic set, Export and Set-to are off, Import is on');
  // set values dialog
  await pg.hover('[data-testid="bar-item-rk:mc"]'); await pg.click('[data-testid="bar-item-rk:setvals"]');
  await pg.waitForSelector('[data-testid="rr-sv"]');
  ok(await pg.locator('[data-testid="rr-sv-run"] option').count() === 2 && await pg.locator('[data-testid="rr-sv-table"] tbody tr').count() === 3, 'Set values: two runs to pick, table of finish / duration / cost');
  ok(await pg.isChecked('[data-testid="rr-sv-tick-finish"]') && await pg.isChecked('[data-testid="rr-sv-tick-duration"]') && !await pg.isChecked('[data-testid="rr-sv-tick-cost"]'), 'Set values: finish and duration ticked, total cost unticked');
  ok(/^Apply 2 values$/.test(await text(pg, '[data-testid="rr-sv-apply"]')) && /owner decision/.test(await text(pg, '[data-testid="rr-sv-note2"]')) && /ASSUMED/.test(await text(pg, '[data-testid="rr-sv-note2"]')), 'Apply 2 values and the open-question footnote with the ASSUMED chip');
  await pg.uncheck('[data-testid="rr-sv-tick-duration"]', { force: true });
  ok(/^Apply 1 values$/.test(await text(pg, '[data-testid="rr-sv-apply"]')), 'untick Project duration: Apply 1 values');
  await pg.uncheck('[data-testid="rr-sv-tick-finish"]', { force: true });
  ok(await pg.isDisabled('[data-testid="rr-sv-apply"]') && await pg.isDisabled('[data-testid="rr-sv-tick-cost"]') && await has(pg, '[data-testid="rr-sv-nodur"]'), 'nothing ticked: Apply and the cost tick are off and the reason is printed');
  await pg.check('[data-testid="rr-sv-tick-finish"]', { force: true }); await pg.check('[data-testid="rr-sv-tick-duration"]', { force: true });
  await pg.check('[data-testid="rr-sv-tick-cost"]', { force: true }); await pg.waitForTimeout(300);
  ok(await pg.inputValue('[data-testid="rr-sv-write"]') === 'durcost' && /^Apply 3 values$/.test(await text(pg, '[data-testid="rr-sv-apply"]')), 'ticking Total cost stores the Durations and costs write mode: Apply 3 values');
  await pg.uncheck('[data-testid="rr-sv-tick-cost"]', { force: true }); await pg.waitForTimeout(300);
  await pg.check('[data-testid="rr-sv-p80"]', { force: true });
  await pg.waitForTimeout(200);
  await shot(pg, 'S-04');
  await pg.click('[data-testid="rr-sv-apply"]');
  await pg.waitForSelector('#rr-msg, [data-testid="rr-msg"]', { timeout: 10000 }).catch(() => {});
  const after = await pg.evaluate((ids) => ids.map(id => window.__wsApp.project.activities.find(x => x.id === id).dur), seed.ids);
  ok(after.some((d, i) => d !== seed.before[i]) && after.every((d, i) => d >= seed.before[i]), 'Apply writes the P80 durations into the plan: ' + seed.before + ' -> ' + after);
  await pg.click('[data-testid="hdr-undo"]'); await pg.waitForTimeout(400);
  const undone = await pg.evaluate((ids) => ids.map(id => window.__wsApp.project.activities.find(x => x.id === id).dur), seed.ids);
  ok(undone.join() === seed.before.join(), 'one Undo restores every duration');
  // delete dialog
  await menu(); await pg.click('[data-testid="bar-item-rk:delall"]');
  await pg.waitForSelector('[data-testid="rr-dl"]');
  await shot(pg, 'S-04-del');
  ok(await pg.isChecked('[data-testid="rr-dl-mc"]') && await pg.isChecked('[data-testid="rr-dl-impact"]') && await pg.isDisabled('[data-testid="rr-dl-scen"]'), 'Delete dialog opens with every stored set ticked; the empty one is off');
  await pg.uncheck('[data-testid="rr-dl-impact"]', { force: true });
  ok(await pg.isEnabled('[data-testid="rr-dl-go"]'), 'one set ticked: Delete is on');
  await pg.click('[data-testid="rr-dl-go"]'); await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => window.__wsApp.project.ext.F66.runs.length === 0 && !!window.__wsApp.project.ext.F63.fixed), 'only the ticked set goes: runs deleted, fixed targets stay');
  // import dialog: a file with two scenarios is refused, three map
  await menu(); await pg.hover('[data-testid="bar-item-rk:scen"]'); await pg.click('[data-testid="bar-item-rk:import"]');
  await pg.waitForSelector('[data-testid="rr-im"]');
  const bad = JSON.stringify({ scenarios: [{ name: 'a', durations: {} }, { name: 'b', durations: {} }] });
  await pg.setInputFiles('[data-testid="rr-im-input"]', { name: 'two.json', mimeType: 'application/json', buffer: Buffer.from(bad) });
  await pg.waitForSelector('[data-testid="rr-im-refused"]', { timeout: 10000 });
  await shot(pg, 'S-04-imp-bad');
  ok(/3|three/i.test(await text(pg, '[data-testid="rr-im-refused"]')) && await pg.isDisabled('[data-testid="rr-im-go"]'), 'a file with two scenarios is refused and Import stays off: ' + await text(pg, '[data-testid="rr-im-refused"]'));
  const good = await pg.evaluate(() => { const id = window.__wsApp.project.activities.find(x => x.status !== 'Complete' && x.dur > 1).id, d = window.__wsApp.project.activities.find(x => x.id === id).dur;
    return JSON.stringify({ scenarios: [{ name: 'Opt', durations: { [id]: d - 1 } }, { name: 'ML', durations: {} }, { name: 'Pes', durations: { [id]: d + 3 } }] }); });
  await pg.setInputFiles('[data-testid="rr-im-input"]', { name: 'three.json', mimeType: 'application/json', buffer: Buffer.from(good) });
  await pg.waitForSelector('[data-testid="rr-im-table"]', { timeout: 10000 });
  await shot(pg, 'S-04-imp');
  ok(await pg.locator('[data-testid="rr-im-table"] tbody tr').count() === 3 && await pg.isEnabled('[data-testid="rr-im-go"]'), 'three scenarios map to Optimistic / Most likely / Pessimistic and Import is on');
  await pg.click('[data-testid="rr-im-go"]');
  await pg.waitForSelector('[data-testid="rr-im-progress"]', { timeout: 5000 }).catch(() => {});
  ok(await has(pg, '[data-testid="rr-im-progress"]') && /^Scenario [123] of 3$/.test(await text(pg, '[data-testid="rr-im-step"]')), 'Import shows the progress bar and Scenario N of 3');
  await pg.waitForTimeout(500);
  ok(await pg.evaluate(() => { const s = window.__wsApp.project.ext.F60; return !!s && Object.keys(s.opt.durs).length === 1 && Object.keys(s.pes.durs).length === 1; }), 'Import writes the optimistic and pessimistic durations to the stored versions');
  await pg.keyboard.press('Escape');
  await menu(); await pg.hover('[data-testid="bar-item-rk:scen"]');
  ok(await pg.isEnabled('[data-testid="bar-item-rk:export"]') && await pg.isEnabled('[data-testid="bar-item-rk:setopt"]'), 'after the import, Export and Set project to optimistic are on');
  await pg.keyboard.press('Escape'); await pg.keyboard.press('Escape');
  // export: a JSON file in the import format; dates ticked by default, Excel and HTML off
  await menu(); await pg.hover('[data-testid="bar-item-rk:scen"]'); await pg.click('[data-testid="bar-item-rk:export"]');
  await pg.waitForSelector('[data-testid="rr-ex"]');
  await shot(pg, 'S-04-exp');
  ok(await pg.isChecked('[data-testid="rr-ex-costs"]') && !await pg.isChecked('[data-testid="rr-ex-loads"]') && /^Dates and durations/.test(await text(pg, '[data-testid="rr-ex-dates"] + span')), 'Export: Dates and durations and Costs ticked, Resource loads not');
  ok(await pg.isEnabled('[data-testid="rr-ex-go"]') && await pg.isChecked('[data-testid="rr-ex-dates"]') && await pg.isDisabled('[data-testid="rr-ex-fmt-excel"]') && await pg.isDisabled('[data-testid="rr-ex-fmt-html"]') && await pg.isChecked('[data-testid="rr-ex-fmt-json"]'), 'Export is on: dates ticked, JSON the only format');
  const [dl] = await Promise.all([pg.waitForEvent('download', { timeout: 10000 }), pg.click('[data-testid="rr-ex-go"]')]);
  const fs = await import('node:fs'), body = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
  ok(/^scenarios-.*\.json$/.test(dl.suggestedFilename()) && body.scenarios.map(x => x.slot).join() === 'opt,exp,pes' && body.scenarios.every(x => x.finish && x.cost && Object.keys(x.durations).length > 3), 'the download holds the three scenarios with durations, finish and cost: ' + dl.suggestedFilename());
  ok(/Saved scenarios-/.test(await text(pg, '[data-testid="rr-msg"]')), 'the dialog says what was saved');
  // viewer lock
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  await pg.keyboard.press('Escape');
  await menu();
  ok(await pg.isDisabled('[data-testid="bar-item-rk:delall"]') && /needs planner/i.test(await text(pg, '[data-testid="bar-item-rk:delall"]')), 'a viewer cannot delete risk results and the reason is under the item: ' + await text(pg, '[data-testid="bar-item-rk:delall"]'));
  await pg.context().close();
}

console.log('S-05 Action > Script submenu and Execute script (F100)');
{
  const pg = await page(true);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="rb-menus-btn"], [data-testid="bar-action"]', { timeout: 20000 });
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);
  const menu = async () => { await pg.evaluate(() => window.__wsApp.setState({ menu: null })); await pg.waitForTimeout(250); if (await has(pg, '[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]'); await pg.click('[data-testid="bar-action"]'); await pg.waitForSelector('[data-testid="bar-menu-action"] [role="menuitem"]'); await pg.hover('[data-testid="bar-item-as:script"]'); await pg.waitForSelector('[data-testid="bar-sub-as:script"]'); };
  await menu();
  const sub = await pg.$$eval('[data-testid="bar-sub-as:script"] [role="menuitem"]', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  ok(/^New script/.test(sub[0]) && /^Execute script from file/.test(sub[1]) && /^Execute script from project/.test(sub[2]) && /^Run favourite/.test(sub[3]) && /^Open Script editor/.test(sub[4]), 'Script submenu: new, from file, from project, favourite, editor: ' + sub.join(' | '));
  ok(await pg.isDisabled('[data-testid="bar-item-as:fav"]') && /no favourite/i.test(await text(pg, '[data-testid="bar-item-as:fav"]')), 'with no favourite, Run favourite is off and the reason is printed under it');
  await shot(pg, 'S-05-menu');
  // from project: pick a library script, star it
  await pg.click('[data-testid="bar-item-as:proj"]');
  await pg.waitForSelector('[data-testid="xs-table"]');
  const rows = await pg.locator('[data-testid^="xs-row-"]').count();
  ok(rows >= 2 && await pg.isDisabled('[data-testid="xs-run"]') && await has(pg, '[data-testid="xs-why"]'), 'project dialog lists the library; Run is off until a script is picked (' + rows + ' scripts)');
  const first = await pg.getAttribute('[data-testid^="xs-row-"]', 'data-testid');
  const fid = first.replace('xs-row-', '');
  await pg.click('[data-testid="xs-pick-' + fid + '"]');
  ok(/Selected:/.test(await text(pg, '[data-testid="xs-sel"]')), 'picking a script shows what it is: ' + await text(pg, '[data-testid="xs-sel"]'));
  await pg.click('[data-testid="xs-fav"]'); await pg.waitForTimeout(300);
  ok((await text(pg, '[data-testid="xs-star-' + fid + '"]')) === '★', 'Set as favourite stars the row');
  await shot(pg, 'S-05-project');
  await pg.click('[data-testid="xs-cancel"]'); await pg.waitForTimeout(300);
  await menu();
  ok(await pg.isEnabled('[data-testid="bar-item-as:fav"]') && /^Run favourite: /.test(await text(pg, '[data-testid="bar-item-as:fav"]')), 'after starring, Run favourite is on and names the script: ' + await text(pg, '[data-testid="bar-item-as:fav"]'));
  ok(/starred in the library/.test(await text(pg, '[data-testid="bar-item-as:fav"]')), 'the Menus dropdown prints the note under the enabled item, like the classic menu: ' + await text(pg, '[data-testid="bar-item-as:fav"]'));
  await pg.click('[data-testid="bar-item-as:fav"]');
  await pg.waitForSelector('[data-testid="f71-exit"]', { timeout: 15000 });
  ok(/\d/.test(await text(pg, '[data-testid="f71-exit"]')) && !/^Scratch|^Untitled/i.test(await text(pg, '[data-testid="f71-name"]')), 'Run favourite opens the editor on that script and runs it: exit ' + await text(pg, '[data-testid="f71-exit"]') + ', ' + await text(pg, '[data-testid="f71-name"]'));
  // F10 runs the favourite from anywhere, not only inside F71
  await pg.evaluate(() => window.__wsApp.wsClose('F71')); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid="f71-exit"]').count() === 0, 'F71 is closed before the F10 check');
  await pg.keyboard.press('F10');
  await pg.waitForSelector('[data-testid="f71-exit"]', { timeout: 15000 });
  ok(/\d/.test(await text(pg, '[data-testid="f71-exit"]')) && !/^Scratch|^Untitled/i.test(await text(pg, '[data-testid="f71-name"]')), 'F10 with the editor closed opens it on the favourite and runs it: ' + await text(pg, '[data-testid="f71-name"]'));
  // from file
  await menu(); await pg.click('[data-testid="bar-item-as:file"]');
  await pg.waitForSelector('[data-testid="xs-file"]');
  ok(await pg.isDisabled('[data-testid="xs-run"]') && await pg.isDisabled('[data-testid="xs-editor"]'), 'file dialog: Run and Open in editor are off until a file is chosen');
  await pg.setInputFiles('[data-testid="xs-file-input"]', { name: 'big.spd', mimeType: 'text/plain', buffer: Buffer.alloc(256 * 1024 + 10, 'a') });
  await pg.waitForSelector('[data-testid="xs-err"]');
  ok(/256 KB/.test(await text(pg, '[data-testid="xs-err"]')) && await pg.isDisabled('[data-testid="xs-run"]'), 'a file over 256 KB is refused in words: ' + await text(pg, '[data-testid="xs-err"]'));
  await pg.setInputFiles('[data-testid="xs-file-input"]', { name: 'portfolio.spd', mimeType: 'text/plain', buffer: Buffer.from('PROJDELRISK ();\nCREATEPORTFOLIOFILE ();\n') });
  await pg.waitForSelector('[data-testid="xs-preview"]');
  ok(/not/.test(await text(pg, '[data-testid="xs-check-line"]')) && /CREATEPORTFOLIOFILE/.test(await text(pg, '[data-testid="xs-check-line"]')), 'the check names the command the run stops at: ' + await text(pg, '[data-testid="xs-check-line"]'));
  ok(/planner/.test(await text(pg, '[data-testid="xs-needs"]')) && await pg.isChecked('[data-testid="xs-mode-prop"]'), 'role needed is shown; Proposal first is the default mode');
  await shot(pg, 'S-05-file');
  await pg.setInputFiles('[data-testid="xs-file-input"]', { name: 'ok.spd', mimeType: 'text/plain', buffer: Buffer.from('PROJDELRISK ();\n') });
  await pg.waitForFunction(() => /1 commands?, all implemented/.test(document.querySelector('[data-testid="xs-check-line"]').textContent));
  await pg.click('[data-testid="xs-run"]');
  await pg.waitForSelector('[data-testid="f71-exit"]', { timeout: 15000 });
  ok(await pg.locator('[data-testid="xs"]').count() === 0 && (await pg.inputValue('[data-testid="f71-editor"]')).trim() === 'PROJDELRISK ();', 'Run closes the dialog; the file text is in the editor, not saved to the library, and has run');
  // LOADING: the run shows "command i of n"; ERROR: an unknown command stops it with the red notice
  const runFile = async (name, body) => { await menu(); await pg.click('[data-testid="bar-item-as:file"]'); await pg.waitForSelector('[data-testid="xs-file"]'); await pg.setInputFiles('[data-testid="xs-file-input"]', { name, mimeType: 'text/plain', buffer: Buffer.from(body) }); await pg.waitForSelector('[data-testid="xs-preview"]'); await pg.click('[data-testid="xs-run"]'); };
  await pg.evaluate(() => { window.__seen = []; window.__obs = new MutationObserver(() => { const el = document.querySelector('[data-testid="f71-running-text"]'); if (el && window.__seen[window.__seen.length - 1] !== el.textContent) window.__seen.push(el.textContent); }); window.__obs.observe(document.body, { childList: true, subtree: true, characterData: true }); });
  await runFile('three.spd', 'PROJDELRISK ();\nPROJDELRISK ();\nPROJDELRISK ();\n');
  await pg.waitForFunction(() => document.querySelector('[data-testid="f71-exit"]') && !document.querySelector('[data-testid="f71-running"]'), null, { timeout: 15000 });
  const seen = await pg.evaluate(() => window.__seen);
  ok(seen.length >= 2 && /^Running three\.spd, command 1 of 3\.\.\./.test(seen[0]) && /command 3 of 3/.test(seen[seen.length - 1]), 'the run shows its progress while it goes: ' + seen.join(' | '));
  await runFile('stops.spd', 'PROJDELRISK ();\nPROJFOO ();\nPROJDELRISK ();\n');
  await pg.waitForSelector('[data-testid="f71-stopped"]', { timeout: 15000 });
  ok(/Script stopped at line 2: unknown command PROJFOO\. Nothing after it ran\. Exit code 2\./.test(await text(pg, '[data-testid="f71-stopped"]')), 'an unknown command stops the run with the red notice: ' + await text(pg, '[data-testid="f71-stopped"]'));
  await pg.evaluate(() => { new MutationObserver(() => { const b = document.querySelector('[data-testid="f71-run-stop"]'); if (b) b.click(); }).observe(document.body, { childList: true, subtree: true }); });
  await runFile('three.spd', 'PROJDELRISK ();\nPROJDELRISK ();\nPROJDELRISK ();\n');
  await pg.waitForFunction(() => document.querySelector('[data-testid="f71-exit"]') && !document.querySelector('[data-testid="f71-running"]'), null, { timeout: 15000 });
  ok(/stopped/i.test(await text(pg, '[data-testid="f71-log"]')) && await pg.locator('[data-testid="f71-applied"]').count() === 0, 'Stop ends the run at once and applies nothing');
  // new script
  await menu(); await pg.click('[data-testid="bar-item-as:new"]'); await pg.waitForTimeout(500);
  ok((await pg.inputValue('[data-testid="f71-editor"]')) === '', 'New script opens the editor on an empty script');
  // viewer
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  await menu();
  ok(await pg.isDisabled('[data-testid="bar-item-as:new"]') && /needs planner/i.test(await text(pg, '[data-testid="bar-item-as:new"]')), 'a viewer cannot make a new script and the reason is under the item');
  await pg.click('[data-testid="bar-item-as:proj"]'); await pg.waitForSelector('[data-testid="xs-lock"]');
  ok(await has(pg, '[data-testid="xs-lock"]'), 'the project dialog says the viewer lock in words');
  await pg.context().close();
}

console.log('S-05 F10 in the hotkey sheet (F28)');
{
  const pg = await page();
  await pg.goto(BASE + '/ws-harness.html?f=F28'); await pg.waitForSelector('[data-testid="f28"]', { timeout: 30000 }); await pg.waitForTimeout(300);
  ok(await pg.locator('[data-testid="f28-row-23"]').getAttribute('data-status') === 'built', 'the sheet lists F10 as built');
  await pg.locator('[data-testid="f28-detail-btn-23"]').first().click(); await pg.waitForTimeout(300);
  ok(/Selected: F10/i.test(await text(pg, '[data-testid="f28-detail"]')) && /favourite/i.test(await text(pg, '[data-testid="f28-detail-why"]')), 'its detail says what F10 does: ' + await text(pg, '[data-testid="f28-detail-why"]'));
  await pg.context().close();
}

console.log('S-06 Project menu: Send notifications and Create standard reference books (F101)');
{
  const pg = await page(true);
  await pg.goto(BASE); await pg.waitForSelector('.gtop');
  await pg.click('[data-testid="switcher"]'); await pg.click('[data-testid="switch-construction"]');
  await pg.waitForSelector('[data-testid="rb-menus-btn"], [data-testid="bar-project"]', { timeout: 20000 });
  await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' })); await pg.waitForTimeout(300);
  const menu = async () => { await pg.evaluate(() => window.__wsApp.setState({ menu: null })); await pg.waitForTimeout(250); if (await has(pg, '[data-testid="rb-menus-btn"]')) await pg.click('[data-testid="rb-menus-btn"]'); await pg.click('[data-testid="bar-project"]'); await pg.waitForSelector('[data-testid="bar-menu-project"] [role="menuitem"]'); };
  await menu();
  const top = await pg.$$eval('[data-testid="bar-menu-project"] > [role="menuitem"]', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  const iE = top.findIndex(x => /^Export/.test(x));
  ok(iE > 0 && /^Send notifications/.test(top[iE + 1]) && /^Create standard reference books/.test(top[iE + 2]) && /^Close project/.test(top[iE + 3]), 'Project menu: the two items sit after Export, before Close project: ' + top.join(' | '));
  ok(await pg.isDisabled('[data-testid="bar-item-pj:notify"]') && /no people with an address/i.test(await text(pg, '[data-testid="bar-item-pj:notify"]')), 'with no organisation, Send notifications is off and the reason is under it');
  ok(await pg.isEnabled('[data-testid="bar-item-pj:books"]'), 'Create standard reference books is on');
  await shot(pg, 'S-06-menu');
  // an organisation with people who have tasks
  await pg.evaluate(() => {
    const org = { name: 'Test', users: [{ id: 'u1', name: 'M. Rossi', email: 'm.rossi@example.com', role: 'admin' }, { id: 'u2', name: 'K. Ito', email: 'k.ito@example.com', role: 'planner' }, { id: 'u3', name: 'Crew B', email: '', role: 'planner' }],
      grants: [], invites: [], mail: [], audit: [], chat: { enabled: false, threads: [] }, security: { allowedDomains: [], tokenDays: 30, minAdmins: 1 } };
    window.__wsApp.wsSetExt('F74', { org });
  });
  await pg.waitForTimeout(400);
  await menu();
  ok(await pg.isEnabled('[data-testid="bar-item-pj:notify"]'), 'with people who have an address, Send notifications is on');
  await pg.click('[data-testid="bar-item-pj:notify"]');
  await pg.waitForSelector('[data-testid="xp-table"]');
  ok(await pg.locator('[data-testid^="xp-row-"]').count() === 3 && await pg.getAttribute('[data-testid="xp-row-u3"]', 'data-off') === '1' && await pg.isDisabled('[data-testid="xp-pick-u3"]'), 'one row per person; Crew B has no address, so its row is off');
  ok(await has(pg, '[data-testid="xp-skip-u3"]') && /skipped: no address/.test(await text(pg, '[data-testid="xp-skip-u3"]')), 'the row with no address is explained in words');
  ok(/^Your tasks for the next 14 days: /.test(await pg.inputValue('[data-testid="xp-subject"]')) && /Preview and log 2 notices/.test(await text(pg, '[data-testid="xp-go"]')), 'default subject and the button counts 2 notices: ' + await text(pg, '[data-testid="xp-go"]'));
  await shot(pg, 'S-06-notify');
  await pg.fill('[data-testid="xp-days"]', '400');
  ok(/Days must be 1 to 90\. You typed 400\./.test(await text(pg, '[data-testid="xp-days-err"]')) && await pg.isDisabled('[data-testid="xp-go"]'), 'days 400: the error says what was typed and Send is off');
  await pg.fill('[data-testid="xp-days"]', '14');
  await pg.click('[data-testid="xp-go"]');
  await pg.waitForSelector('[data-testid="xp-out"]');
  ok(/2 written to the log as "not sent: no mail contract"/.test(await text(pg, '[data-testid="xp-out-line"]')) && /1 skipped: no address/.test(await text(pg, '[data-testid="xp-out-line"]')), 'preview and log: ' + await text(pg, '[data-testid="xp-out-line"]'));
  const mail = await pg.evaluate(() => window.__wsApp.project.ext.F74.org.mail.map(m => [m.to, m.delivered]));
  ok(mail.length === 2 && mail.every(m => m[1] === false) && mail[0][0] === 'm.rossi@example.com', 'the mail log has two rows, none delivered: ' + JSON.stringify(mail));
  ok(/To: M\. Rossi <m\.rossi@example\.com>/.test(await text(pg, '[data-testid="xp-msg-u1"]')), 'the notice text is shown');
  await pg.click('[data-testid="xp-copy"]'); await pg.waitForTimeout(200);
  ok(/To: K\. Ito/.test(await pg.evaluate(() => navigator.clipboard.readText())), 'Copy all puts the notices on the clipboard');
  await pg.click('[data-testid="xp-cancel"]'); await pg.waitForTimeout(300);
  // viewer: preview only
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(400);
  await menu(); await pg.click('[data-testid="bar-item-pj:notify"]'); await pg.waitForSelector('[data-testid="xp-lock"]');
  await pg.click('[data-testid="xp-go"]'); await pg.waitForSelector('[data-testid="xp-out"]');
  ok(/Preview only/.test(await text(pg, '[data-testid="xp-out-line"]')) && await pg.evaluate(() => window.__wsApp.project.ext.F74.org.mail.length) === 2, 'a viewer can preview; nothing is written to the log');
  await pg.click('[data-testid="xp-cancel"]'); await pg.waitForTimeout(300);
  // books
  await menu(); await pg.click('[data-testid="bar-item-pj:books"]');
  await pg.waitForSelector('[data-testid="xp-books"]');
  ok(await pg.isDisabled('[data-testid="xp-go"]') && /needs planner/i.test(await text(pg, '[data-testid="xp-why"]')) && await pg.isDisabled('[data-testid="xp-k-other"]') && /PROJCREATESTANDARDDOC/.test(await text(pg, '[data-testid="xp-other"]')), 'a viewer: Create books is off with the reason; other documents are off, marked not in engine');
  await pg.click('[data-testid="xp-cancel"]');
  await pg.evaluate(() => window.__wsApp.setState({ role: 'planner' })); await pg.waitForTimeout(400);
  await menu(); await pg.click('[data-testid="bar-item-pj:books"]'); await pg.waitForSelector('[data-testid="xp-books"]');
  ok(/Create 2 books/.test(await text(pg, '[data-testid="xp-go"]')) && /Neither exists/.test(await text(pg, '[data-testid="xp-info"]')), 'both ticked: Create 2 books');
  await shot(pg, 'S-06-books');
  await pg.click('[data-testid="xp-go"]'); await pg.waitForSelector('[data-testid="xp-made"]');
  const codes = await pg.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => /F48.*books|books.*F48/.test(k)))).map(b => b.code + ':' + b.rows.length));
  ok(codes.join() === 'STD-PROD:0,STD-COST:0', 'two empty standard books are in the F48 library: ' + codes);
  ok(await pg.isDisabled('[data-testid="xp-go"]') && /Both standard books already exist/.test(await text(pg, '[data-testid="xp-why"]')) && /2 of 2 already exists here/.test(await text(pg, '[data-testid="xp-info"]')), 'keep: both exist, Create is off with the reason');
  await pg.check('[data-testid="xp-mode-replace"]', { force: true });
  ok(await pg.isEnabled('[data-testid="xp-go"]') && /Replace 2 books/.test(await text(pg, '[data-testid="xp-go"]')), 'Replace turns the button on: Replace 2 books');
  await pg.click('[data-testid="xp-open-f48"]'); await pg.waitForSelector('[data-testid="f48"]');
  ok(await pg.locator('[data-testid="xp"]').count() === 0 && /STD-PROD/.test(await text(pg, '[data-testid="f48-books"]')), 'Open F48 closes the dialog and shows the new books');
  await pg.context().close();
}

await browser.close();
if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); fails++; } else console.log('no page errors');
console.log(fails ? '\nFAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
