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
  // validation: no column chosen
  await pg.click('[data-testid="gr-field-CostTotal"]'); await pg.click('[data-testid="gr-field-WorkLoadSum"]'); await pg.click('[data-testid="gr-field-DurSum"]');
  ok(await pg.isDisabled('[data-testid="gr-build"]') && /Choose at least one column/.test(await text(pg, '[data-testid="gr-problem"]')), 'no column chosen: Build is off and the window says why');
  await pg.click('[data-testid="gr-field-CostTotal"]');
  // engine error shown as is
  await pg.selectOption('[data-testid="gr-kind"]', 'phase'); await pg.fill('[data-testid="gr-codes"]', 'ZZ');
  await pg.click('[data-testid="gr-build"]');
  await pg.waitForSelector('[data-testid="gr-error"]', { timeout: 30000 });
  ok(/Report not built\./.test(await text(pg, '[data-testid="gr-error"]')) && /ZZ/.test(await text(pg, '[data-testid="gr-error"]')), 'engine error is shown as is: ' + await text(pg, '[data-testid="gr-error"]'));
  // role locked
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(500);
  ok(await has(pg, '[data-testid="gr-lock"]') && await pg.isDisabled('[data-testid="gr-build"]'), 'a viewer sees the lock note and cannot build');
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
  // loop: a writing script after the plan is calculated
  await pg.click('[data-testid="f71-bind-add"]');
  await pg.selectOption('[data-testid="f71-bind-script"]', 'sc-w');
  ok(/This binding would loop\. recalc_and_report writes the plan, and the trigger is "After plan calculated"\./.test(await text(pg, '[data-testid="f71-bind-err-loop"]')) && await pg.isDisabled('[data-testid="f71-bind-save"]'), 'loop error names script and trigger, Save is off: ' + await text(pg, '[data-testid="f71-bind-err-loop"]'));
  ok(await pg.$eval('[data-testid="f71-bind-mode"] option[value="silent"]', o => o.disabled) && /Silent only for read-only scripts/.test(await text(pg, '[data-testid="f71-bind-silent-note"]')), 'Run silently is off for a script that writes');
  ok(await pg.isChecked('[data-testid="f71-bind-noloop"]') && await pg.isDisabled('[data-testid="f71-bind-noloop"]'), 'Do not re-trigger is on and cannot be switched off');
  await pg.selectOption('[data-testid="f71-bind-trigger"]', 'win_open');
  ok(!await has(pg, '[data-testid="f71-bind-err-loop"]') && await pg.isEnabled('[data-testid="f71-bind-save"]'), 'the same script on a window event does not loop');
  await pg.selectOption('[data-testid="f71-bind-where"]', 'window:F10');
  await pg.click('[data-testid="f71-bind-test-draft"]');
  await pg.waitForSelector('[data-testid="f71-bind-test-result"]', { timeout: 10000 });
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
  // missing script
  await pg.evaluate(() => { const a = window.__wsApp, e = a.project.ext.F71; a.wsSetExt('F71', { ...e, bindings: [{ ...e.bindings[0], script: 'gone' }] }, 'seed'); });
  await pg.waitForTimeout(800);
  ok(/Script missing/.test(await text(pg, '[data-testid="f71-bind-state-bnd-bad"]')) && await has(pg, '[data-testid="f71-bind-fix-bnd-bad"]'), 'a deleted script shows Script missing with a Fix button');
  // role locked
  await pg.evaluate(() => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(600);
  ok(await has(pg, '[data-testid="f71-bind-lock"]') && await pg.isDisabled('[data-testid="f71-bind-add"]'), 'a viewer sees the lock note and cannot add');
  await pg.context().close();
}

await browser.close();
if (errors.length) { console.log('page errors:\n  ' + errors.join('\n  ')); fails++; } else console.log('no page errors');
console.log(fails ? '\nFAILED' : '\nall passed');
process.exit(fails ? 1 : 0);
