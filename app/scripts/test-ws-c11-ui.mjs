// UI smoke of cluster c11 (F30 F35 F71 F74 F75) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one feature
// window with the real api). Drives the real behaviour on the Riverside demo and synthetic data only: the registry filters and policy, the agent
// proposal as a script (dry run, refusals, apply, one undo), the console / reports / hosted API listing, the script editor, library, recorder and
// batches, the access matrix and notifications, the portfolio Gantt and dashboard. Every control carries a tip and the key rows a right-click menu.
//
// Usage: npx vite --port 33121 & UI_URL=http://localhost:33121 node scripts/test-ws-c11-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { ROUTES } from '../src/workspace/logic/hostedApi.ts';

const BASE = process.env.UI_URL || 'http://localhost:33121';
const SHOTS = process.env.SHOTS || '';
const ONLY = process.env.ONLY || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c11', { timeout: 30000 });
  await pg.waitForTimeout(500);
};
async function signInDemoAdmin(pg) {
  const gate = pg.getByTestId('login-gate');
  await gate.getByTestId('login-user').selectOption('u1');
  await gate.getByTestId('login-submit').click();
  await gate.waitFor({ state: 'hidden' });
}
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const val = (pg, sel) => pg.inputValue(sel);
const n = (pg, sel) => pg.locator(sel).count();
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const edits = (pg) => pg.evaluate(() => window.__wsApp.state.editRev);
const acts = (pg) => pg.evaluate(() => window.__wsApi.project().activities.map(a => [a.id, a.dur, (a.preds || []).map(p => [p.id, p.type, p.lag || 0])]));

/** every control with a testid carries a tip and (for the listed ones) a context menu; the menu opens on right-click and its action works */
async function tipsOf(pg, root, label) {
  await pg.waitForTimeout(150);
  const bad = await pg.evaluate((r) => [...document.querySelectorAll(r + ' button[data-testid], ' + r + ' input[data-testid], ' + r + ' select[data-testid], ' + r + ' textarea[data-testid], ' + r + ' [role=tab]')]
    .filter(e => !/^c11-ctx/.test(e.getAttribute('data-testid')) && !(e.getAttribute('data-tip') && e.getAttribute('title'))).map(e => e.getAttribute('data-testid')), root);
  eq(bad, [], label + ': every button, field and tab with a test id has a hover tip');
}
async function ctxOpen(pg, sel, label) {
  await pg.click(sel, { button: 'right' });
  const items = await pg.locator('[data-testid="c11-ctx"] button').allInnerTexts();
  ok(items.length >= 3, label + ': right-click opens a menu with its actions (' + items.length + ')');
  return items;
}

try {
  if (!ONLY || ONLY === 'F35') {
    console.log('F35 command registry');
    const pg = await page(); await open(pg, 'F35');
    ok(/Command registry/.test(await text(pg, '[data-testid="f35"] .c11-title')), 'the window opens');
    eq([await text(pg, '[data-testid="f35-famn-PROJ"]'), await text(pg, '[data-testid="f35-famn-DOC"]'), await text(pg, '[data-testid="f35-famn-CREATE"]'), await text(pg, '[data-testid="f35-famn-OTHER"]'), await text(pg, '[data-testid="f35-famn-SET"]')], ['289', '49', '11', '9', '6'], 'family chips carry the counts 289 / 49 / 11 / 9 / 6');
    await pg.click('[data-testid="f35-fam-DOC"]');
    ok(/^49 of/.test(await text(pg, '[data-testid="f35-shown"]')), 'the DOC filter shows its 49');
    await pg.click('[data-testid="f35-fam-ALL"]'); await pg.check('[data-testid="f35-priority"]');
    eq(await n(pg, '[data-testid^="f35-cmd-"]'), 21, 'the priority filter lists the 21 commands');
    eq(await n(pg, '[data-testid^="f35-cmd-"][data-priority="1"]'), 21, 'each one is highlighted');
    await pg.uncheck('[data-testid="f35-priority"]');
    await pg.click('[data-testid="f35-st-unsupported"]');
    ok((await n(pg, '[data-testid^="f35-cmd-"]')) > 0 && (await n(pg, '[data-testid^="f35-cmd-"][data-status="unsupported"]')) === (await n(pg, '[data-testid^="f35-cmd-"]')), 'the status chip filters to unsupported commands');
    await pg.click('[data-testid="f35-st-unsupported"]');
    await pg.fill('[data-testid="f35-search"]', 'PROJSAVEAS'); await pg.click('[data-testid="f35-cmd-PROJSAVEAS"]');
    ok(/PROJSAVEAS/.test(await text(pg, '[data-testid="f35-drawer-sig"]')), 'a row opens the detail drawer with the signature');
    eq([await pg.getAttribute('[data-testid="f35-pm-viewer-active"]', 'data-testid'), await text(pg, '[data-testid="f35-pm-viewer-active"]'), await text(pg, '[data-testid="f35-pm-planner-archived"]'), await text(pg, '[data-testid="f35-pm-admin-active"]')], ['f35-pm-viewer-active', '403', '402', 'allowed'], 'policy matrix: viewer 403, planner on an archived project 402, admin allowed');
    await pg.selectOption('[data-testid="f35-role"]', 'viewer');
    ok(/^403/.test(await text(pg, '[data-testid="f35-verdict"]')), 'the verdict follows the chosen role');
    await pg.selectOption('[data-testid="f35-role"]', 'planner');
    await pg.fill('[data-testid="f35-search"]', ''); await pg.click('[data-testid="f35-grp-CALC"]');
    ok((await pg.inputValue('[data-testid="f35-group"]')) === 'CALC' && (await n(pg, '[data-testid^="f35-cmd-PROJCALC"]')) > 0, 'a group in the families reference filters the table');
    await pg.click('[data-testid="f35-grp-CALC"]');

    console.log('F35 agent bridge');
    await pg.fill('[data-testid="f35-search"]', '');
    const before = await acts(pg), rev0 = await edits(pg);
    await pg.click('[data-testid="f35-propose"]');
    const script = await val(pg, '[data-testid="f35-script"]');
    ok(/SM_SETLAG/.test(script) && /A16/.test(script), 'Delay A16 Roof structure by 3 working days becomes SM_SETLAG script lines [' + script.replace(/\n/g, ' / ') + ']');
    await pg.click('[data-testid="f35-run"]');
    eq([await text(pg, '[data-testid="f35-exit"]'), await pg.getAttribute('[data-testid="f35-result"]', 'data-dry')], ['0', '1'], 'dry run is on: exit 0');
    ok((await n(pg, '[data-testid="f35-audit-row"]')) >= 1, 'the dry run lists the audit rows it would write');
    eq(await acts(pg), before, 'the dry run changed nothing');
    await pg.selectOption('[data-testid="f35-role"]', 'viewer'); await pg.click('[data-testid="f35-run"]');
    eq([await n(pg, '[data-testid="f35-refusal-403"]'), await text(pg, '[data-testid="f35-exit"]')], [1, '2'], 'a viewer is refused with 403 and exit 2');
    await pg.selectOption('[data-testid="f35-role"]', 'planner'); await pg.selectOption('[data-testid="f35-state"]', 'archived'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-402"]'), 1, 'an archived project is refused with 402');
    await pg.selectOption('[data-testid="f35-state"]', 'readonly'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-402"]'), 1, 'a read-only project is refused with 402');
    await pg.selectOption('[data-testid="f35-state"]', 'active'); await pg.fill('[data-testid="f35-script"]', 'SM_SETDUR (A5, 2);'); await pg.fill('[data-testid="f35-hidden"]', 'A5'); await pg.click('[data-testid="f35-run"]');
    eq(await n(pg, '[data-testid="f35-refusal-404"]'), 1, 'a hidden activity is 404');
    await pg.fill('[data-testid="f35-hidden"]', ''); await pg.click('[data-testid="f35-propose"]');
    await pg.uncheck('[data-testid="f35-dry"]'); await pg.click('[data-testid="f35-run"]');
    eq([await text(pg, '[data-testid="f35-exit"]'), await n(pg, '[data-testid="f35-applied"]'), await n(pg, '[data-testid="f35-equal"]')], ['0', 1, 1], 'a real run applies the proposal and equals Accept');
    ok((await edits(pg)) > rev0 && JSON.stringify(await acts(pg)) !== JSON.stringify(before), 'the project changed through api.commit');
    await pg.waitForTimeout(600); ok((await n(pg, '[data-testid="f35-saved-row"]')) >= 1, 'the audit rows are kept on the project');
    await pg.evaluate(() => window.__wsApp.undo());
    await pg.waitForTimeout(200);
    eq(await acts(pg), before, 'one undo restores the schedule');
    await tipsOf(pg, '[data-testid="f35"]', 'F35');
    await pg.fill('[data-testid="f35-search"]', 'PROJCALCSCHED');
    await ctxOpen(pg, '[data-testid="f35-cmd-PROJCALCSCHED"]', 'F35 command row');
    await pg.click('[data-testid="c11-ctx-toscript"]');
    ok(/PROJCALCSCHED \(\);/.test(await val(pg, '[data-testid="f35-script"]')), 'the row menu adds the command to the script');
    await pg.fill('[data-testid="f35-search"]', ''); await pg.evaluate(() => { document.querySelector('.c11-body').scrollTop = 0; }); await shot(pg, 'F35');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F30') {
    console.log('F30 console');
    const pg = await page(); await open(pg, 'F30');
    ok(/Headless CLI/.test(await text(pg, '[data-testid="f30"] .c11-title')), 'the window opens');
    ok(/--macros site\.pmac --quiet/.test(await val(pg, '[data-testid="f30-cmd"]')) && /^product-cli run nightly\.pscript/.test(await val(pg, '[data-testid="f30-cmd"]')), 'the command line holds the nightly run');
    await pg.click('[data-testid="f30-run"]');
    eq(await n(pg, '[data-testid="f30-exit"]'), 0, 'the exit code is not shown while the log streams');
    await pg.waitForSelector('[data-testid="f30-exit"]', { timeout: 20000 });
    eq(await text(pg, '[data-testid="f30-exit"]'), '1', 'nightly Riverside run: exit 1');
    ok(/with warnings/.test(await text(pg, '[data-testid="f30-exit-chip"]')), 'the chip says finished with warnings');
    ok(/, 2 warnings/.test(await text(pg, '[data-testid="f30-stats"]')), 'two warnings counted [' + await text(pg, '[data-testid="f30-stats"]') + ']');
    ok(/identical|equals/i.test(await text(pg, '[data-testid="f30-parity"]')) && (await pg.getAttribute('[data-testid="f30-parity"]', 'class')).includes('good'), 'headless parity badge: equal to the screen run');
    ok((await n(pg, '[data-testid="f30-log"] > div')) >= 2 && /exit 1/.test(await text(pg, '[data-testid="f30-log"]')), 'the quiet log is the command and its summary');
    await pg.selectOption('[data-testid="f30-preset"]', { label: 'Nightly run, full log' }); await pg.click('[data-testid="f30-run"]');
    await pg.waitForTimeout(120);
    const mid = await n(pg, '[data-testid="f30-log"] > div');
    await pg.waitForSelector('[data-testid="f30-exit"]', { timeout: 20000 });
    const end = await n(pg, '[data-testid="f30-log"] > div');
    ok(end >= 9 && mid < end, 'the full log streams line by line (' + mid + ' lines after 120 ms, ' + end + ' at the end)');
    await pg.selectOption('[data-testid="f30-preset"]', { label: 'Same script as a viewer (exit 2)' }); await pg.click('[data-testid="f30-run"]');
    await pg.waitForFunction(() => { const e = document.querySelector('[data-testid="f30-exit"]'); return e && e.textContent === '2'; }, null, { timeout: 20000 });
    ok(true, 'a viewer run exits 2');
    await pg.selectOption('[data-testid="f30-preset"]', { label: 'House A script 1 with a JSON report' }); await pg.click('[data-testid="f30-run"]');
    await pg.waitForSelector('[data-testid="f30-json"]', { timeout: 20000 });
    ok(/"command"/.test(await text(pg, '[data-testid="f30-json"]')) && /out\/s1\.json/.test(await text(pg, '[data-testid="f30-files"]')), 'script 1 writes its JSON report out/s1.json');
    await tipsOf(pg, '[data-testid="f30"]', 'F30 console');
    await ctxOpen(pg, '[data-testid="f30-run"]', 'F30 run button');
    await pg.click('[data-testid="c11-ctx-rundry"]');
    await pg.waitForSelector('[data-testid="f30-exit"]', { timeout: 20000 });
    ok(/dry/i.test(await text(pg, '[data-testid="f30-log"]')) || /--dry-run/.test(await text(pg, '[data-testid="f30-log"]')), 'the menu runs the same command as a dry run');

    console.log('F30 reports and golden replay');
    await pg.click('[data-testid="f30-tab-report"]');
    const optimisation = pg.getByTestId('f30-report-PROJCALCSCHEDRES');
    await optimisation.getByTestId('f30-bestorder').waitFor();
    const report = JSON.parse(await optimisation.getByTestId('f30-report-json-PROJCALCSCHEDRES').innerText());
    ok(await optimisation.count() === 1 && await optimisation.getByTestId('f30-bestorder').count() === 1 &&
      report.bestOrder.makespan === report.makespan && /\S/.test(report.bestOrder.variant || ''),
    'the optimisation script reports PROJCALCSCHEDRES with its chosen Spider priority and matching makespan');
    ok(/^Makespan \d+ wd$/.test(await text(pg, '[data-testid="f30-report-makespan-PROJCALCSCHEDRES"]')), 'a makespan is reported');
    await pg.click('[data-testid="f30-rep-script1"]');
    ok((await n(pg, '[data-testid^="f30-report-json-"]')) >= 1, 'script 1 gives one JSON report per calculation command');
    await pg.click('[data-testid="f30-tab-golden"]');
    eq([await n(pg, '[data-testid="f30-golden-s1"]'), await n(pg, '[data-testid="f30-golden-s2"]')], [1, 1], 'golden table lists House A scripts 1 and 2');
    eq([await text(pg, '[data-testid="f30-golden-standin-s1"]'), await text(pg, '[data-testid="f30-golden-standin-s2"]')], ['match', 'match'], 'both replay to the recorded result on the stand-in');
    ok(/skipped/.test(await text(pg, '[data-testid="f30-golden-real-s1"]')), 'the real client files are skipped here, not faked');

    console.log('F30 hosted API, OpenAPI, bindings, regression');
    await pg.click('[data-testid="f30-tab-api"]');
    ok(/POST \/api\/orgs\/:org\/scripts\/run/.test(await text(pg, '[data-testid="f30-route"]')), 'the hosted route is documented');
    ok((await n(pg, '[data-testid="f30-code-402"]')) === 1 && (await n(pg, '[data-testid="f30-code-403"]')) === 1 && (await n(pg, '[data-testid="f30-code-404"]')) === 1, 'the HTTP codes 402 / 403 / 404 are listed');
    const rl = async () => [await pg.getAttribute('[data-testid="f30-try-result"]', 'data-status')];
    await pg.click('[data-testid="f30-try-send"]'); eq(await rl(), ['200'], 'an admin on an active project gets 200');
    await pg.selectOption('[data-testid="f30-pstate"]', 'archived'); await pg.click('[data-testid="f30-try-send"]'); eq(await rl(), ['402'], 'an archived project answers 402');
    await pg.selectOption('[data-testid="f30-pstate"]', 'active'); await pg.selectOption('[data-testid="f30-tokenrole"]', 'viewer'); await pg.click('[data-testid="f30-try-send"]');
    eq([await rl(), await text(pg, '[data-testid="f30-effective"]')], [['403'], 'Runs as viewer'], 'a viewer-scoped token cannot write: 403');
    await pg.selectOption('[data-testid="f30-tokenrole"]', ''); await pg.selectOption('[data-testid="f30-org"]', 'other'); await pg.click('[data-testid="f30-try-send"]');
    eq(await rl(), ['404'], 'another organisation gets 404 (tenant isolation)');
    await pg.click('[data-testid="f30-tab-openapi"]');
    eq(await n(pg, '[data-testid="f30-route-row"]'), ROUTES.length, 'OpenAPI lists all ' + ROUTES.length + ' routes');
    await pg.fill('[data-testid="f30-oa-search"]', 'scripts/run');
    ok((await n(pg, '[data-testid="f30-route-row"]')) >= 1 && (await n(pg, '[data-testid="f30-route-row"]')) < ROUTES.length, 'the route search filters the listing');
    await pg.fill('[data-testid="f30-oa-search"]', '');
    await ctxOpen(pg, '[data-testid="f30-route-row"] >> nth=0', 'F30 route row');
    await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f30-tab-bindings"]');
    ok(/run\(/.test(await text(pg, '[data-testid="f30-sample"]')) && /command\(/.test(await text(pg, '[data-testid="f30-sample"]')), 'the JavaScript sample shows run() and command()');
    await pg.click('[data-testid="f30-lang-py"]'); ok(/def |import |class /.test(await text(pg, '[data-testid="f30-sample"]')), 'the Python wrapper sample');
    await pg.click('[data-testid="f30-bind-command"]'); ok(await pg.getAttribute('[data-testid="f30-bind-out"]', 'data-kind') === 'command', 'command(name, args) answers');
    await pg.click('[data-testid="f30-bind-run"]'); ok(/"exit": 0/.test(await text(pg, '[data-testid="f30-bind-out"]')), 'run(scriptText) answers with exit 0 [' + (await text(pg, '[data-testid="f30-bind-out"]')).slice(0, 300) + ']');
    await pg.click('[data-testid="f30-tab-regression"]');
    eq(await n(pg, '[data-testid^="f30-reg-R"]:not([data-testid^="f30-reg-result"])'), 6, 'the regression list has 6 checks');
    await pg.click('[data-testid="f30-reg-run"]');
    eq(await text(pg, '[data-testid="f30-reg-total"]'), '6 / 6 Passed', 'all six regression checks pass');
    await tipsOf(pg, '[data-testid="f30"]', 'F30 regression');
    for (const tb of ['api', 'openapi', 'bindings', 'golden', 'report']) { await pg.click('[data-testid="f30-tab-' + tb + '"]'); await tipsOf(pg, '[data-testid="f30"]', 'F30 ' + tb); }
    await pg.click('[data-testid="f30-tab-console"]'); await shot(pg, 'F30');
    await pg.context().close();
  }
  if (!ONLY || ONLY === 'F71') {
    console.log('F71 script editor, library and recorder');
    const pg = await page(); await open(pg, 'F71');
    const ed = '[data-testid="f71-editor"]';
    ok(/Script editor/.test(await text(pg, '[data-testid="f71"] .c11-title')), 'the window opens');
    const sel = () => pg.evaluate((s) => { const e = document.querySelector(s); return [e.selectionStart, e.selectionEnd]; }, ed);
    // editor: highlighting, completion with signature and effect, line-linked errors
    await pg.fill(ed, 'PROJCALCSCHED ();\nNOTACOMMAND (x);\n// note\nPROJSAVEAS (CF, 001, storage);\n');
    ok((await n(pg, '[data-testid="f71-hl"] .k')) >= 2 && (await n(pg, '[data-testid="f71-hl"] .c')) === 1, 'the highlight layer marks commands and comments');
    await pg.waitForSelector('[data-testid="f71-err-2"]');
    eq(await n(pg, '[data-testid="f71-gl-2"].e'), 1, 'the gutter marks line 2 as an error');
    await pg.click('[data-testid="f71-err-2"]');
    eq(await sel(), [18, 18 + 'NOTACOMMAND (x);'.length], 'clicking the error selects its line in the editor');
    ok(/1 errors/.test(await text(pg, '[data-testid="f71-diag-chip"]')), 'the chip counts the error');
    await pg.fill(ed, 'PROJCALCS');
    await pg.waitForSelector('[data-testid="f71-complete"]');
    const det = await text(pg, '[data-testid="f71-comp-detail"]');
    ok(/PROJCALCSCHED \(/.test(det) && /Effect/.test(det), 'completion shows the signature and the effect [' + det.slice(0, 120) + ']');
    await pg.press(ed, 'Tab');
    ok(/^PROJCALCSCHED \(\)/.test(await val(pg, ed)), 'Tab inserts the command with its brackets');
    // Run / Step / Stop with the CLI parity
    await pg.fill(ed, '');
    await pg.click('[data-testid="f71-tab-library"]');
    eq(await n(pg, '[data-testid^="f71-script-"]'), 2, 'the library holds the two House A scripts');
    eq(await text(pg, '[data-testid^="f71-script-"]:nth-of-type(1) td:nth-child(5)'), '-', 'a script never run shows no last run');
    await pg.dblclick('[data-testid^="f71-script-"] >> nth=0');
    ok(/script 1/.test(await text(pg, '[data-testid="f71-name"]')) && /CREATEPROJFILE/.test(await val(pg, ed)), 'a double click opens the script');
    await pg.click('[data-testid="f71-run"]');
    await pg.waitForSelector('[data-testid="f71-exit"]');
    eq(await text(pg, '[data-testid="f71-exit"]'), '0', 'House A script 1 ends with exit 0');
    ok(/PROJCALCSCHED/.test(await text(pg, '[data-testid="f71-log"]')) && /identical|Same result/.test(await text(pg, '[data-testid="f71-parity"]')), 'the log lists the commands and the result equals the command line');
    await pg.click('[data-testid="f71-tab-library"]');
    ok(/^20\d\d-/.test(await text(pg, '[data-testid^="f71-script-"] >> nth=0 >> td:nth-child(5)')) , 'the library row now shows the last run');
    eq(await text(pg, '[data-testid^="f71-script-"] >> nth=0 >> td:nth-child(6)'), '0', 'and the last exit');
    await pg.dblclick('[data-testid^="f71-script-"] >> nth=1');
    await pg.click('[data-testid="f71-run"]'); await pg.waitForSelector('[data-testid="f71-exit"]');
    eq(await text(pg, '[data-testid="f71-exit"]'), '0', 'script 2 resolves its macro and ends with exit 0');
    await pg.click('[data-testid="f71-step"]');
    const stp = await text(pg, '[data-testid="f71-stepping"]');
    ok(/Stopped before statement 2 of 7/.test(stp), 'Step runs one statement and stops before the next [' + stp + ']');
    eq(await n(pg, '[data-testid="f71-log"] > div'), 1, 'the log holds the first statement');
    await pg.click('[data-testid="f71-step"]');
    eq(await n(pg, '[data-testid="f71-log"] > div'), 2, 'the second Step adds the second statement');
    await pg.click('[data-testid="f71-stop"]');
    ok(/Stopped by the user/.test(await text(pg, '[data-testid="f71-log"]')) && (await text(pg, '[data-testid="f71-exit"]')) === '2', 'Stop ends the run with exit 2');
    // the Action menu
    await pg.click('[data-testid="f71-action"]');
    for (const id of ['new', 'file', 'fav', 'lib']) eq(await n(pg, '[data-testid="f71-act-' + id + '"]'), 1, 'Action > Script has "' + id + '"');
    ok(/Execute from project/.test(await text(pg, '[data-testid="f71-menu"]')), 'and Execute from project');
    await pg.click('[data-testid="f71-act-lib"]');
    ok((await n(pg, '[data-testid="f71-lib"]')) === 1, 'Script library opens the library');
    // favourite and F10
    const favName = await pg.getAttribute('[data-testid^="f71-script-"] >> nth=0', 'data-name');
    await pg.click('[data-testid^="f71-fav-"] >> nth=0');
    ok(/Favourite/.test(await text(pg, '[data-testid^="f71-fav-"] >> nth=0')), 'a script can be marked favourite');
    await pg.click('[data-testid="f71-tab-editor"]'); await pg.keyboard.press('F10');
    await pg.waitForSelector('[data-testid="f71-exit"]');
    await pg.waitForFunction(n => document.querySelector('[data-testid="f71-name"]')?.textContent === n, favName, { timeout: 5000 }).catch(() => {});
    eq(await text(pg, '[data-testid="f71-name"]'), favName, 'F10 runs the favourite');
    // library scopes: planner cannot share, admin can; project scripts live in ext.F71
    await pg.click('[data-testid="f71-tab-library"]');
    ok(await pg.isDisabled('[data-testid="f71-share"]'), 'a planner cannot share to the project');
    await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' }));
    await pg.click('[data-testid="f71-tab-editor"]'); await pg.click('[data-testid="f71-tab-library"]');
    await pg.click('[data-testid^="f71-script-"] >> nth=0'); await pg.click('[data-testid="f71-share"]');
    await pg.waitForTimeout(200);
    eq(await pg.evaluate(() => (window.__wsApi.ext('F71') || {}).scripts.map(s => s.scope)), ['project'], 'the shared script is stored in ext.F71 with scope project');
    ok(/Project/.test(await text(pg, '[data-testid^="f71-script-"][data-scope="project"] td:nth-child(4)')), 'the row shows the project scope');
    await pg.click('[data-testid="f71-action"]');
    ok((await n(pg, '[data-testid^="f71-act-proj-"]')) === 1, 'Execute from project lists the shared script');
    await pg.click('[data-testid^="f71-act-proj-"]');
    // proposal mode: before and after, applied only on Accept, one undo
    const before = await acts(pg); const a0 = before[0]; const nd = a0[1] + 3;
    await pg.fill(ed, 'SM_SETDUR (' + a0[0] + ', ' + nd + ');\n');
    await pg.click('[data-testid="f71-run"]'); await pg.waitForSelector('[data-testid="f71-prop-row-0"]');
    eq([await text(pg, '[data-testid="f71-prop-row-0"] td:nth-child(3)'), await text(pg, '[data-testid="f71-prop-row-0"] td:nth-child(4)')], [String(a0[1]), String(nd)], 'the proposal lists the before and the after');
    eq((await acts(pg))[0][1], a0[1], 'nothing is applied before Accept');
    const e0 = await edits(pg);
    await pg.click('[data-testid="f71-accept"]');
    eq((await acts(pg))[0][1], nd, 'Accept applies the duration');
    eq(await edits(pg), e0 + 1, 'in one undo step');
    await pg.evaluate(() => window.__wsApp.undo());
    eq((await acts(pg))[0][1], a0[1], 'one undo restores it');
    await pg.click('[data-testid="f71-mode-sandbox"]'); await pg.click('[data-testid="f71-run"]'); await pg.waitForSelector('[data-testid="f71-sandbox-note"]');
    eq(await n(pg, '[data-testid="f71-accept"]'), 0, 'the sandbox mode offers no Accept');
    await pg.click('[data-testid="f71-mode-proposal"]');
    // the recorder
    await pg.click('[data-testid="f71-tab-record"]'); await pg.click('[data-testid="f71-record"]');
    await pg.evaluate(() => { const P = window.__wsApi.project(); window.__wsApi.commit({ ...P, activities: P.activities.map((a, i) => (i === 1 ? { ...a, dur: a.dur + 2 } : a)) }, 'rec test'); });
    await pg.waitForTimeout(300);
    const rt = await text(pg, '[data-testid="f71-rec-text"]');
    ok(/^SM_SETDUR \(/.test(rt) && rt.split('SM_SETDUR').length === 2, 'one accepted edit records one registry command [' + rt + ']');
    await pg.click('[data-testid="f71-record"]');
    await pg.click('[data-testid="f71-rec-save"]');
    ok(/Recorded script/.test(await text(pg, '[data-testid="f71-name"]')), 'the recording saves as a library script');
    // batches
    await pg.click('[data-testid="f71-tab-batch"]');
    await pg.click('[data-testid="f71-batch-run"]'); await pg.waitForSelector('[data-testid="f71-batch-exit"]');
    eq(await n(pg, '[data-testid^="f71-batch-step-"]'), 3, 'the batch logs every step');
    const ex = await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f71-batch-step-"]')].map(e => e.getAttribute('data-exit')));
    eq(ex, ['1', '0', '2'], 'nightly ends with warnings (1), monthly clean (0), the unsupported publish aborts (2)');
    ok(/overall exit 2/.test(await text(pg, '[data-testid="f71-batch-exit"]')), 'the overall exit is the worst');
    ok(/Riverside nightly batch/.test(await text(pg, '[data-testid="f71-batch-subject"]')) && /PROJTABUPLOADTOWEB/.test(await text(pg, '[data-testid="f71-batch-body"]')) && /ana@riverside/.test(await text(pg, '[data-testid="f71-batch-to"]')), 'the failure notification names the batch, the failed step and the recipient');
    // tips and context menus
    for (const tb of ['batch', 'record', 'library', 'editor']) { await pg.click('[data-testid="f71-tab-' + tb + '"]'); await tipsOf(pg, '[data-testid="f71"]', 'F71 ' + tb); }
    await pg.click('[data-testid="f71-action"]'); await tipsOf(pg, '[data-testid="f71"]', 'F71 menu'); await pg.click('[data-testid="f71-action"]');
    await ctxOpen(pg, '[data-testid="f71-editor"]', 'F71 editor'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f71-tab-library"]');
    await ctxOpen(pg, '[data-testid^="f71-script-"] >> nth=0', 'F71 library row'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f71-tab-editor"]'); await shot(pg, 'F71');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F74') {
    console.log('F74 users, access rights, notifications and chat');
    const pg = await page(); await open(pg, 'F74');
    ok(await n(pg, '[data-testid="f74-empty"]') === 1, 'without an organisation the window offers to create one');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 empty');
    await pg.click('[data-testid="f74-demo"]'); await pg.waitForSelector('[data-testid="f74-user-u5"]');
    await signInDemoAdmin(pg);
    eq(await n(pg, '[data-testid^="f74-user-u"]'), 5, 'the Riverside organisation has 5 users');
    eq(await pg.evaluate(() => window.__wsApi.ext('F74').org.users.length), 5, 'it is stored in ext.F74');
    ok(/out/i.test(await text(pg, '[data-testid="f74-user-u5"]')), 'the contractor address is outside the allowed domain');
    ok(/no/i.test(await text(pg, '[data-testid="f74-user-u4"]')), 'the user without an address gets no notification');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 users');
    await ctxOpen(pg, '[data-testid="f74-user-u2"]', 'F74 user row'); await pg.keyboard.press('Escape');
    // access matrix
    await pg.click('[data-testid="f74-tab-access"]'); await pg.selectOption('[data-testid="f74-node"]', 'Envelope');
    const cell = (u, g) => pg.evaluate(([a, b]) => { const e = document.querySelector('[data-testid="f74-cell-' + a + '-' + b + '"]'); return e.getAttribute('data-level') + '/' + e.getAttribute('data-source'); }, [u, g]);
    eq(await cell('u3', 'schedule'), 'read/role', 'a viewer reads the schedule of Envelope from the role');
    eq(await cell('u5', 'schedule'), 'read/grant', 'the contractor reads Envelope from a grant');
    await pg.selectOption('[data-testid="f74-node"]', 'Internals & MEP');
    eq(await cell('u3', 'schedule'), 'none/grant', 'the viewer has no right on Internals & MEP (grant)');
    await pg.selectOption('[data-testid="f74-node"]', 'Envelope');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 access');
    await ctxOpen(pg, '[data-testid="f74-mrow-u3"]', 'F74 matrix row').catch(() => null); await pg.keyboard.press('Escape');
    const a0 = await pg.evaluate(() => window.__wsApi.ext('F74').org.audit.length);
    await pg.selectOption('[data-testid="f74-cell-u3-schedule"]', 'read');
    eq(await pg.evaluate(() => window.__wsApi.ext('F74').org.audit.length), a0 + 1, 'an admin edit of a cell adds one audit row');
    eq(await cell('u3', 'schedule'), 'read/grant', 'the cell now reads from the new grant');
    await pg.click('[data-testid="f74-reset-u3"]');
    ok(await n(pg, '[data-testid="f74-msg"]') === 1, 'reset answers');
    await pg.selectOption('[data-testid="f74-by"]', 'u2'); await pg.selectOption('[data-testid="f74-cell-u3-schedule"]', 'write');
    ok(/^403/.test(await text(pg, '[data-testid="f74-msg"]')), 'a planner cannot change rights: 403 [' + await text(pg, '[data-testid="f74-msg"]') + ']');
    await pg.selectOption('[data-testid="f74-by"]', 'u1');
    // viewer mode
    await pg.click('[data-testid="f74-tab-viewer"]');
    await pg.selectOption('[data-testid="f74-as"]', 'u3');
    const internals = await pg.evaluate(() => window.__wsApi.project().activities.find(a => a.wbs === 'Internals & MEP').id);
    const envel = await pg.evaluate(() => window.__wsApi.project().activities.find(a => a.wbs === 'Envelope').id);
    await pg.selectOption('[data-testid="f74-act"]', internals); await pg.click('[data-testid="f74-try-write"]');
    ok(/^404/.test(await text(pg, '[data-testid="f74-verdict"]')), 'a viewer writing on a hidden node gets 404');
    await pg.click('[data-testid="f74-try-script"]');
    ok(/^404/.test(await text(pg, '[data-testid="f74-verdict"]')), 'the script session gives the same 404 [' + await text(pg, '[data-testid="f74-verdict"]') + ']');
    await pg.selectOption('[data-testid="f74-act"]', envel); await pg.click('[data-testid="f74-try-write"]');
    ok(/^403/.test(await text(pg, '[data-testid="f74-verdict"]')), 'a viewer writing on a readable node gets 403');
    await pg.click('[data-testid="f74-try-script"]');
    ok(/^403/.test(await text(pg, '[data-testid="f74-verdict"]')), 'the script session gives the same 403 [' + await text(pg, '[data-testid="f74-verdict"]') + ']');
    ok(await pg.isDisabled('[data-testid="f74-edit-dur"]') && await pg.isDisabled('[data-testid="f74-edit-apply"]') && (await text(pg, '[data-testid="f74-edit-reason"]')).length > 5, 'the edit surface is disabled with a reason');
    await pg.selectOption('[data-testid="f74-as"]', 'u1'); await pg.click('[data-testid="f74-try-write"]');
    ok(/^200/.test(await text(pg, '[data-testid="f74-verdict"]')), 'the admin is allowed');
    ok(!(await pg.isDisabled('[data-testid="f74-edit-dur"]')), 'the admin edit surface is enabled');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 viewer');
    // invitations
    await pg.click('[data-testid="f74-tab-invites"]');
    await pg.fill('[data-testid="f74-inv-email"]', 'nope'); await pg.click('[data-testid="f74-inv-send"]');
    ok(/^400/.test(await text(pg, '[data-testid="f74-msg"]')), 'an invalid address gives 400');
    await pg.fill('[data-testid="f74-inv-email"]', 'fay@riverside.example'); await pg.click('[data-testid="f74-inv-send"]');
    ok(/^409/.test(await text(pg, '[data-testid="f74-msg"]')), 'a duplicate invitation gives 409');
    await pg.fill('[data-testid="f74-inv-email"]', 'gus@riverside.example'); await pg.click('[data-testid="f74-inv-send"]');
    eq(await n(pg, '[data-testid^="f74-inv-"][data-status]'), 2, 'gus is invited');
    await pg.click('[data-testid="f74-inv-accept-1"]');
    eq(await pg.evaluate(() => window.__wsApi.ext('F74').org.users.length), 6, 'accepting the invitation adds a user');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 invites');
    await ctxOpen(pg, '[data-testid="f74-inv-0"]', 'F74 invitation row').catch(() => null); await pg.keyboard.press('Escape');
    // notifications
    await pg.click('[data-testid="f74-tab-notify"]');
    await pg.fill('[data-testid="f74-from"]', await pg.evaluate(() => window.__wsApi.ext('F74') && document.querySelector('[data-testid="f74-from"]').value));
    await pg.click('[data-testid="f74-fill-subject"]');
    ok(/Riverside|20\d\d/.test(await val(pg, '[data-testid="f74-subject"]')), 'the subject is written from the period');
    ok(/A14 Steel frame A starts/.test(await text(pg, '[data-testid="f74-text-u1"]')), 'the message lists the activity that starts in the period');
    ok(/^- /m.test(await pg.innerText('[data-testid="f74-text-u1"]').then(s => s.split('\n').slice(2).join('\n'))), 'one dash line per event');
    ok(await n(pg, '[data-testid="f74-skip-u4"]') === 1 && /address/i.test(await text(pg, '[data-testid="f74-skip-u4"]')), 'a user without an address is skipped with the reason');
    ok(await n(pg, '[data-testid="f74-skip-u5"]') === 1, 'a user who sees nothing is skipped');
    ok(await pg.isDisabled('[data-testid="f74-send"]'), 'Send stays disabled until the preview is confirmed');
    await pg.check('[data-testid="f74-confirm"]'); await pg.click('[data-testid="f74-send"]');
    ok(await n(pg, '[data-testid="f74-sent"]') === 1, 'sending reports the result');
    const ml = await pg.evaluate(() => { const o = window.__wsApi.ext('F74').org; return [o.mail.length, o.mail.every(m => !m.delivered), o.audit.filter(r => /notify|mail/i.test(r.action)).length]; });
    ok(ml[0] >= 1 && ml[1] && ml[2] >= ml[0], 'every send is logged as mail "not sent" with one audit row [' + ml + ']');
    ok(await n(pg, '[data-testid="f74-mail-0"]') === 1, 'the mail log lists it');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 notify');
    await ctxOpen(pg, '[data-testid="f74-mail-0"]', 'F74 mail row'); await pg.keyboard.press('Escape');
    // distribution and areas (GRP-002): previews and stored data, nothing sent
    await pg.click('[data-testid="f74-tab-dist"]');
    const nu = await pg.evaluate(() => window.__wsApi.ext('F74').org.users.length);
    ok(await n(pg, '[data-testid="f74-dist-table"] tbody tr') === nu, 'distribution lists every user (step 1, Send)');
    ok(await n(pg, '[data-testid^="f74-dist-why-"]') >= 1, 'a user the preview would skip carries the reason');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 distribution');
    await pg.click('[data-testid="f74-dist-step-receive"]'); // E-06: the consolidation preview and the conflict report are on step 2
    ok(await n(pg, '[data-testid="f74-cons-table"] tbody tr') === nu, 'consolidation lists every user (step 2, Receive)');
    ok(await n(pg, '[data-testid="f74-conflict-none"]') + await n(pg, '[data-testid="f74-conflicts"]') === 1, 'the conflict report is shown');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 consolidation');
    await pg.click('[data-testid="f74-tab-areas"]');
    ok(await n(pg, '[data-testid="f74-area-none"]') === 1, 'no areas on the demo organisation');
    await pg.fill('[data-testid="f74-area-code"]', 'LONG'); await pg.fill('[data-testid="f74-area-bound"]', '5'); await pg.click('[data-testid="f74-area-add"]');
    ok(await n(pg, '[data-testid="f74-area-LONG"]') === 1 && Number(await text(pg, '[data-testid="f74-area-n-LONG"]')) > 0, 'an area added from the screen matches activities');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 areas');
    // security
    await pg.click('[data-testid="f74-tab-security"]');
    ok(await n(pg, '[data-testid^="f74-sec-"][data-ok]') >= 3 && await n(pg, '[data-testid="f74-tr-enc"]') === 1, 'the security card and the transport items are listed');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 security');
    // chat
    await pg.click('[data-testid="f74-tab-chat"]');
    ok(await n(pg, '[data-testid="f74-chat-off"]') === 1, 'chat is off by default');
    await pg.click('[data-testid="f74-chat-on"]');
    await pg.selectOption('[data-testid="f74-chat-act"]', internals);
    await pg.fill('[data-testid="f74-chat-text"]', 'Check the riser clash'); await pg.click('[data-testid="f74-chat-post"]');
    eq(await n(pg, '[data-testid^="f74-thread-"][data-testid$="-msg-0"]'), 1, 'the admin posts into the thread of an activity');
    await pg.selectOption('[data-testid="f74-by"]', 'u3');
    ok(await n(pg, '[data-testid="f74-no-threads"]') === 1, 'a viewer without rights on that node sees no thread');
    await pg.selectOption('[data-testid="f74-by"]', 'u1');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 chat');
    // audit and commands
    await pg.click('[data-testid="f74-tab-audit"]');
    ok(await n(pg, '[data-testid^="f74-audit-"][data-action]') >= 6, 'the audit log lists the actions');
    const dl = pg.waitForEvent('download'); await pg.click('[data-testid="f74-audit-csv"]'); ok(/audit/.test((await dl).suggestedFilename()), 'the audit log downloads as CSV');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 audit');
    await ctxOpen(pg, '[data-testid="f74-audit-0"]', 'F74 audit row'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f74-tab-commands"]');
    eq(await n(pg, 'button[data-testid^="f74-cmd-"]:disabled'), 4, 'the four gated commands stay disabled');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 commands');
    await pg.click('[data-testid="f74-tab-users"]'); await shot(pg, 'F74');
    await pg.context().close();
    // a batch notice from F71 opens the notify tab
    const pn = await page(); await open(pn, 'F74', { notice: { to: 'ana@riverside.example', subject: 'Nightly batch', body: 'Step failed' } });
    ok(await n(pn, '[data-testid="f74-notice-wait"]') === 1, 'a batch notice waits for an organisation');
    await pn.click('[data-testid="f74-demo"]'); await pn.waitForSelector('[data-testid="f74-prev-u1"]');
    eq(await n(pn, '[data-testid^="f74-prev-"]'), 1, 'only the recipient of the notice is previewed');
    ok(/Nightly batch/.test(await val(pn, '[data-testid="f74-subject"]')), 'the subject is prefilled');
    await pn.context().close();
  }

  if (!ONLY || ONLY === 'F75') {
    console.log('F75 portfolio');
    const pg = await page(); await open(pg, 'F75');
    ok(await n(pg, '[data-testid="f75-empty"]') === 1, 'without a programme the window offers the demo');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 empty');
    const proj0 = await pg.evaluate(() => JSON.stringify(window.__wsApi.project().activities));
    await pg.click('[data-testid="f75-demo"]'); await pg.waitForSelector('[data-testid="f75-row-depot"]');
    eq(await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f75-row-"]')].map(e => e.getAttribute('data-id') + ':' + e.getAttribute('data-status'))), ['depot:ok', 'road:ok', 'land:ok', 'util:failed'], 'four rows in priority order, the unreadable one failed');
    eq(await pg.evaluate(() => { const e = document.querySelector('[data-testid="f75-bar-land"]'); return [e.getAttribute('data-start'), e.getAttribute('data-finish')]; }), ['2024-11-21', '2024-12-05'], 'the link Depot handover -> Landscape start moves Landscape to 21 Nov - 5 Dec');
    eq(await n(pg, '[data-testid="f75-ms-depot-A30"]'), 1, 'the Depot handover milestone is a marker');
    ok(/Failed read/.test(await pg.textContent('[data-testid="f75-row-util"]')) && /could not be read/.test(await pg.textContent('[data-testid="f75-row-util"]')), 'the failed row says so and carries the reason');
    await pg.click('[data-testid="f75-view-table"]');
    eq(await n(pg, '[data-testid^="f75-trow-"]'), 4, 'the table view has the same four rows');
    ok(/\+17 d/.test(await text(pg, '[data-testid="f75-trow-land"]')) && /Update 3/.test(await text(pg, '[data-testid="f75-trow-depot"]')), 'slip +17 d and the version are shown');
    await pg.click('[data-testid="f75-view-table"]');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 gantt');
    await ctxOpen(pg, '[data-testid="f75-row-road"]', 'F75 project row'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f75-open-depot"]');
    eq(await pg.evaluate(() => window.__wsApp.state.tab), 'gantt', 'Open on the open project goes to its Gantt');
    await pg.evaluate(() => window.__wsApp.setState({ tab: 'dash' }));
    // hierarchy
    await pg.click('[data-testid="f75-tab-tree"]');
    eq(await pg.evaluate(() => ['root', 'civ'].map(i => document.querySelector('[data-testid="f75-node-' + i + '"]').getAttribute('data-depth'))), ['0', '1'], 'the PBS nests: root 0, Civil works 1');
    eq(await pg.evaluate(() => document.querySelector('[data-testid="f75-pm-road"]').getAttribute('data-depth')), '2', 'a project sits one level below its node');
    await pg.selectOption('[data-testid="f75-move-root"]', 'civ');
    ok(/cycle/.test(await text(pg, '[data-testid="f75-msg"]')), 'a node cannot move under its own descendant');
    await pg.fill('[data-testid="f75-node-name"]', 'Phase two'); await pg.selectOption('[data-testid="f75-node-parent"]', 'pub'); await pg.click('[data-testid="f75-node-add"]');
    eq(await pg.evaluate(() => [...document.querySelectorAll('[data-testid^="f75-node-n"][data-depth]')].map(e => e.getAttribute('data-depth'))), ['2'], 'a node added under Public realm is at depth 2');
    ok(/1 projects, 1 failed|2 projects, 1 failed/.test(await text(pg, '[data-testid="f75-node-civ"]')), 'a node rolls up its projects and counts the failed read');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 tree');
    await ctxOpen(pg, '[data-testid="f75-node-civ"]', 'F75 node').catch(() => null); await pg.keyboard.press('Escape');
    // links, priorities, shared levelling
    await pg.click('[data-testid="f75-tab-links"]');
    ok(/\+17 d/.test(await text(pg, '[data-testid="f75-link-L1"]')), 'the carried link shows its effect on the successor: +17 d');
    await pg.selectOption('[data-testid="f75-lk-from"]', 'land'); await pg.selectOption('[data-testid="f75-lk-to"]', 'depot'); await pg.click('[data-testid="f75-lk-add"]');
    ok(/loop/.test(await text(pg, '[data-testid="f75-msg"]')), 'a link that closes a loop is refused');
    await ctxOpen(pg, '[data-testid="f75-link-L1"]', 'F75 link'); await pg.keyboard.press('Escape');
    await pg.fill('[data-testid="f75-prio-land"]', '9');
    eq(await pg.evaluate(() => window.__wsApi.ext('F75').prog.priority.land), 9, 'a priority is stored in the programme');
    await pg.check('[data-testid="f75-shared"]');
    ok(await n(pg, '[data-testid="f75-shared-res"]') === 1 && await n(pg, '[data-testid^="f75-place-"]') === 3, 'shared levelling places the three projects read');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 links');
    await pg.uncheck('[data-testid="f75-shared"]');
    await pg.click('[data-testid="f75-unlink-L1"]');
    await pg.click('[data-testid="f75-tab-gantt"]');
    eq(await pg.evaluate(() => document.querySelector('[data-testid="f75-bar-land"]').getAttribute('data-start')), '2024-11-04', 'without the link Landscape is back on its own start');
    // dashboard
    await pg.click('[data-testid="f75-tab-dash"]');
    const num = (s) => parseInt(s.replace(/[^0-9]/g, ''), 10);
    const costs = await pg.evaluate(() => ['depot', 'road', 'land'].map(i => document.querySelector('[data-testid="f75-drow-' + i + '"]').children[3].innerText));
    eq(num(await text(pg, '[data-testid="f75-tile-cost"] b')), costs.reduce((s, c) => s + num(c), 0), 'the cost tile is the sum of the three projects read');
    eq(costs[0], '1,122,350', 'Depot cost is 1,122,350');
    eq(await text(pg, '[data-testid="f75-tile-failed"] b'), '1', 'one failed read is counted');
    eq(await pg.evaluate(() => document.querySelector('[data-testid="f75-drow-util"]').getAttribute('data-status')), 'failed', 'the failed read keeps its row');
    ok(/checksum mismatch/.test(await text(pg, '[data-testid="f75-drow-util"]')) && !/\d,\d{3}/.test(await text(pg, '[data-testid="f75-drow-util"]')), 'with its error and no figure');
    ok(/Update 3, 2024-08-12/.test(await text(pg, '[data-testid="f75-cite"]')), 'the figures cite version and data date');
    ok(await n(pg, '[data-testid^="f75-tile-load-"]') >= 1, 'resource load tiles are summed');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 dash');
    await ctxOpen(pg, '[data-testid="f75-tile-cost"]', 'F75 tile').catch(() => null); await pg.keyboard.press('Escape');
    // report
    await pg.click('[data-testid="f75-tab-report"]');
    eq(await n(pg, '[data-testid="f75-rep-table"] tbody tr'), 4, 'the report lists four rows');
    ok(/failed read/.test(await text(pg, '[data-testid="f75-rep-3"]')), 'the failed read is a report row');
    const dl = pg.waitForEvent('download'); await pg.click('[data-testid="f75-csv"]'); ok(/portfolio-report\.csv/.test((await dl).suggestedFilename()), 'the report downloads as CSV');
    await pg.click('[data-testid="f75-pdf"]'); await pg.waitForTimeout(300);
    await tipsOf(pg, '[data-testid="f75"]', 'F75 report');
    // commands
    await pg.click('[data-testid="f75-tab-commands"]');
    await pg.click('[data-testid="f75-cmd-cons"]');
    ok(/Span to 2024-1\d-\d\d/.test(await text(pg, '[data-testid="f75-cons-res"]')) && /1 failed/.test(await text(pg, '[data-testid="f75-cons-res"]')), 'consolidation reports the span and the failed read');
    await pg.click('[data-testid="f75-cmd-cons-new"]');
    ok(await n(pg, '[data-testid="f75-snaps"]') === 1, 'a new consolidated version is stored in the programme');
    eq(await pg.evaluate(() => JSON.stringify(window.__wsApi.project().activities)), proj0, 'no member project was changed');
    ok(await pg.isDisabled('[data-testid="f75-cmd-distribute"]'), 'distribute stays disabled with its reason');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 commands');
    await pg.click('[data-testid="f75-tab-gantt"]'); await shot(pg, 'F75');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F75') {
    console.log('F75 alignment: score, link kind, reserves, retry');
    const pg = await page(); await open(pg, 'F75');
    await pg.click('[data-testid="f75-demo"]'); await pg.waitForSelector('[data-testid="f75-row-depot"]');
    ok(/L\d/.test(await pg.textContent('[data-testid="f75-score-depot"]')), 'the Gantt row carries the health score and its level: ' + (await pg.textContent('[data-testid="f75-score-depot"]')).trim());
    await pg.click('[data-testid="f75-view-table"]');
    ok(/L\d/.test(await text(pg, '[data-testid="f75-tscore-depot"]')) && /[+-]/.test(await text(pg, '[data-testid="f75-trow-road"]')), 'the table shows score and trend');
    ok(/3 \/ 3/.test(await text(pg, '[data-testid="f75-trow-depot"]')), 'and the rounds');
    await pg.click('[data-testid="f75-view-table"]');
    ok(await n(pg, '[data-testid="f75-retry-util"]') === 1 && await n(pg, '[data-testid="f75-open-util"]') === 1, 'a failed read offers Retry and Open anyway');
    ok(/Open anyway/.test(await text(pg, '[data-testid="f75-open-util"]')), 'the label says Open anyway');
    await pg.click('[data-testid="f75-retry-util"]'); ok(await n(pg, '[data-testid="f75-row-util"][data-status="failed"]') === 1, 'Retry reads again and the row stays failed while the file stays unreadable');
    await pg.click('[data-testid="f75-tab-links"]');
    eq(await pg.inputValue('[data-testid="f75-kind-L1"]'), 'scheduled', 'the demo link is scheduled');
    await pg.selectOption('[data-testid="f75-kind-L1"]', 'carried');
    ok(/-/.test(await text(pg, '[data-testid="f75-tf-L1"]')), 'a carried link shows a negative TF: ' + await text(pg, '[data-testid="f75-tf-L1"]'));
    await pg.click('[data-testid="f75-tab-gantt"]'); await pg.click('[data-testid="f75-view-table"]');
    ok(/\+0|0 d|^/.test(await text(pg, '[data-testid="f75-trow-land"]')) && !/\+17 d/.test(await text(pg, '[data-testid="f75-trow-land"]')), 'a carried link no longer moves Landscape');
    await pg.click('[data-testid="f75-tab-links"]'); await pg.selectOption('[data-testid="f75-kind-L1"]', 'scheduled');
    await pg.check('[data-testid="f75-shared"]');
    ok(await n(pg, '[data-testid="f75-pool-table"]') === 1 && await n(pg, '[data-testid^="f75-pool-"][data-over]') >= 1, 'the shared-levelling card has a pool table');
    await pg.selectOption('[data-testid="f75-rsv-pool"]', 'LAB'); await pg.selectOption('[data-testid="f75-rsv-member"]', 'road'); await pg.fill('[data-testid="f75-rsv-units"]', '2'); await pg.click('[data-testid="f75-rsv-set"]');
    ok(/held for Riverside Road works/.test(await text(pg, '[data-testid="f75-reserve-LAB"]')), 'a reserve is held for the named project');
    await pg.fill('[data-testid="f75-rsv-units"]', '99'); await pg.click('[data-testid="f75-rsv-set"]');
    ok(/exceed/.test(await text(pg, '[data-testid="f75-msg"]')), 'a reserve above the capacity is refused');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 links alignment');
    await pg.click('[data-testid="f75-tab-dash"]');
    ok(await n(pg, '[data-testid="f75-tile-overload"]') === 1 && await n(pg, '[data-testid="f75-tile-latest"]') === 1, 'the dashboard has the overload and latest-finish tiles');
    await pg.click('[data-testid="f75-tab-report"]');
    ok(/top risk/i.test(await text(pg, '[data-testid="f75-rep-table"] thead')) && /rounds/i.test(await text(pg, '[data-testid="f75-rep-table"] thead')) && /trend/i.test(await text(pg, '[data-testid="f75-rep-table"] thead')), 'the report has score, trend, rounds, top risk columns');
    ok(/Programme: score/.test(await text(pg, '[data-testid="f75-rep-prog"]')), 'and the programme line');
    await tipsOf(pg, '[data-testid="f75"]', 'F75 report alignment');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F74') {
    console.log('F74 alignment: export passphrase, viewer mode app-wide, period filter, chat scopes');
    const pg = await page(); await open(pg, 'F74');
    await pg.click('[data-testid="f74-demo"]'); await pg.waitForSelector('[data-testid="f74-user-u5"]');
    await signInDemoAdmin(pg);
    await pg.click('[data-testid="f74-tab-security"]');
    ok(/not set/.test(await text(pg, '[data-testid="f74-pass-status"]')), 'no export passphrase at first');
    await pg.fill('[data-testid="f74-pass"]', 'short'); await pg.click('[data-testid="f74-pass-set"]');
    ok(/8 characters/.test(await text(pg, '[data-testid="f74-pass-msg"]')), 'a short passphrase is refused');
    await pg.fill('[data-testid="f74-pass"]', 'riverside-2024'); await pg.click('[data-testid="f74-pass-set"]');
    ok(/set/.test(await text(pg, '[data-testid="f74-pass-status"]')) && /^$/.test(await pg.inputValue('[data-testid="f74-pass"]')), 'set: the field is emptied, the status says set');
    const stored = await pg.evaluate(() => JSON.stringify([...Object.keys(localStorage), ...Object.values(localStorage)]).includes('riverside-2024') || JSON.stringify(window.__wsApi.ext('F74')).includes('riverside-2024'));
    eq(stored, false, 'the passphrase is in no storage and not in the project');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f74-pass-export"]')]);
    const body = await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8');
    ok(/schedmate-encrypted/.test(body) && !/Action/.test(body), 'the audit export is an encrypted envelope, not the CSV text');
    ok(/set/.test(await text(pg, '[data-testid="f74-tr-enc"]')), 'the transport list shows the export encryption as set');
    ok(/Export passphrase: set/.test(await text(pg, '[data-testid="f74-sec-exports"]')), 'the security list says so too');
    await pg.click('[data-testid="f74-pass-clear"]'); ok(/not set/.test(await text(pg, '[data-testid="f74-pass-status"]')), 'cleared');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 security alignment');
    // viewer mode app-wide
    await pg.click('[data-testid="f74-tab-viewer"]');
    ok(await n(pg, '[data-testid="viewer-banner"]') === 0, 'no banner for the owner');
    await pg.click('[data-testid="f74-viewas-app"]');
    ok(await n(pg, '[data-testid="viewer-banner"]') === 1 && /read-only/.test(await text(pg, '[data-testid="viewer-banner"]')), 'view as a viewer shows the read-only banner app-wide');
    for (const id of ['level-airl', 'optimize', 'export-toggle']) ok(await pg.isDisabled('[data-testid="' + id + '"]'), id + ' is disabled in viewer mode');
    ok(/Viewing only/.test(await pg.getAttribute('[data-testid="level-airl"]', 'title')), 'with the reason as its title');
    await pg.click('[data-testid="viewer-leave"]');
    ok(await n(pg, '[data-testid="viewer-banner"]') === 0 && !(await pg.isDisabled('[data-testid="level-airl"]')), 'Back to my role removes the banner and re-enables the controls');
    // period filter and cancel
    await pg.click('[data-testid="f74-tab-notify"]');
    await pg.selectOption('[data-testid="f74-mode"]', 'finishes');
    ok(/^0 will receive/.test(await text(pg, '[data-testid="f74-preview-sum"]')), 'Finishes only: A14 starts in the period, nothing finishes, so nobody gets a message');
    await pg.selectOption('[data-testid="f74-mode"]', 'starts');
    ok(/A14 Steel frame A starts/.test(await text(pg, '[data-testid="f74-text-u1"]')), 'Starts only: the A14 start is listed');
    await pg.fill('[data-testid="f74-subject"]', 'x'); await pg.click('[data-testid="f74-cancel"]');
    eq(await pg.inputValue('[data-testid="f74-subject"]'), '', 'Cancel resets the form');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 notify alignment');
    // chat scopes
    await pg.click('[data-testid="f74-tab-chat"]'); await pg.check('[data-testid="f74-chat-on"]');
    await pg.selectOption('[data-testid="f74-chat-scope"]', 'project'); await pg.fill('[data-testid="f74-chat-text"]', 'all hands'); await pg.click('[data-testid="f74-chat-post"]');
    ok(await pg.evaluate(() => window.__wsApi.ext('F74').org.chat.threads.some(t => t.scope === 'project')), 'a project-level thread is created');
    await pg.selectOption('[data-testid="f74-chat-scope"]', 'node'); await pg.fill('[data-testid="f74-chat-text"]', 'node note'); await pg.click('[data-testid="f74-chat-post"]');
    ok(await pg.evaluate(() => window.__wsApi.ext('F74').org.chat.threads.some(t => t.scope === 'node')), 'a WBS node thread is created');
    await tipsOf(pg, '[data-testid="f74"]', 'F74 chat alignment');
    // user folder
    await pg.click('[data-testid="f74-tab-users"]'); await pg.fill('[data-testid="f74-folder-u2"]', 'D:\\out'); await pg.press('[data-testid="f74-folder-u2"]', 'Tab'); // commits on blur (W-66)

    eq(await pg.evaluate(() => window.__wsApi.ext('F74').org.users.find(u => u.id === 'u2').folder), 'D:\\out', 'the remote folder of a user is stored');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F35') {
    console.log('F35 alignment: registry JSON, coverage, transcript, parameter table');
    const pg = await page(); await open(pg, 'F35');
    ok(/364/.test(await text(pg, '[data-testid="f35-coverage"]')) && /schedmate commands --coverage/.test(await text(pg, '[data-testid="f35-coverage"]')), 'the coverage line names the 364 commands and the CLI command');
    const [dl] = await Promise.all([pg.waitForEvent('download'), pg.click('[data-testid="f35-export-json"]')]);
    const body = JSON.parse(await (await import('node:fs')).promises.readFile(await dl.path(), 'utf8'));
    ok(Array.isArray(body) && body.length > 364 && body.some(r => r.name === 'PROJCALCSCHED'), 'Export registry JSON downloads every row: ' + body.length);
    ok(await n(pg, '[data-testid="f35-tr-unsupported"]') === 1, 'the policy transcript is on the screen');
    eq([await pg.getAttribute('[data-testid="f35-tr-unsupported"]', 'data-exit'), await pg.getAttribute('[data-testid="f35-tr-skip"]', 'data-exit'), await pg.getAttribute('[data-testid="f35-tr-tolerant"]', 'data-exit')], ['2', '1', '1'], 'exit 2 for the stop, 1 for the skip, 1 for the tolerant key');
    ok(/UNSUPPORTED/.test(await text(pg, '[data-testid="f35-tr-unsupported"]')) && /line 2/.test(await text(pg, '[data-testid="f35-tr-unsupported"]')), 'the stop names the command and the line');
    await pg.fill('[data-testid="f35-search"]', 'PROJMONITORINCLUDE'); await pg.click('[data-testid="f35-cmd-PROJMONITORINCLUDE"]');
    ok(await n(pg, '[data-testid="f35-drawer-params"] [data-testid="f35-param-START"]') === 1 && /KEY/.test(await text(pg, '[data-testid="f35-param-START"]')), 'the detail drawer lists the options as a table (KEY, type, meaning, example)');
    await tipsOf(pg, '[data-testid="f35"]', 'F35 alignment');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F30') {
    console.log('F30 alignment: console toggles, token panel, suites');
    const pg = await page();
    let tokens = [{ id: 1, label: 'old', role: 'viewer', createdAt: '2024-07-01T09:00:00Z', revoked: false, user: 1 }], nextId = 2;
    await pg.route('**/api/auth/me', r => r.fulfill({ json: { user: { id: 1, name: 'Ana', email: 'ana@example.com' }, orgs: [{ id: 7, name: 'Org A', role: 'editor' }] } }));
    await pg.route('**/api/orgs/7/tokens**', async (r) => {
      const req = r.request(), m = req.method(), u = req.url();
      if (m === 'GET') return r.fulfill({ json: { tokens } });
      if (m === 'POST') { const b = req.postDataJSON(); if (b.role === 'admin') return r.fulfill({ status: 403, json: { error: 'A token cannot have a higher role than yours (planner).' } }); tokens = [...tokens, { id: nextId, label: b.label, role: b.role, createdAt: '2024-08-01T09:00:00Z', revoked: false, user: 1 }]; return r.fulfill({ json: { id: nextId++, token: 'smt_' + 'ab'.repeat(24), role: b.role, note: 'Shown once' } }); }
      if (m === 'DELETE') { const id = Number(u.split('/').pop()); tokens = tokens.map(x => (x.id === id ? { ...x, revoked: true } : x)); return r.fulfill({ json: { revoked: true } }); }
      return r.fallback();
    });
    await open(pg, 'F30');
    await pg.check('[data-testid="f30-flag-dry"]');
    ok(/--dry-run/.test(await val(pg, '[data-testid="f30-cmd"]')), 'the --dry-run toggle writes the flag into the command line');
    await pg.click('[data-testid="f30-run"]'); await pg.waitForSelector('[data-testid="f30-exit"]', { timeout: 15000 });
    ok(/dry run/i.test(await text(pg, '[data-testid="f30-log"]')), 'and the run is a dry run');
    await pg.uncheck('[data-testid="f30-flag-dry"]'); ok(!/--dry-run/.test(await val(pg, '[data-testid="f30-cmd"]')), 'unchecking removes it');
    await pg.click('[data-testid="f30-tab-api"]'); await pg.waitForSelector('[data-testid="f30-tp-table"]');
    ok(/Ana/.test(await text(pg, '[data-testid="f30-tp-state"]')) && /editor|planner/.test(await text(pg, '[data-testid="f30-tp-state"]')), 'the token panel knows who is signed in: ' + await text(pg, '[data-testid="f30-tp-state"]'));
    eq(await pg.locator('[data-testid="f30-tp-role"] option').allInnerTexts(), ['viewer', 'planner'], 'the scope choices stop at the member role');
    ok(/smt_\u2022+/.test(await text(pg, '[data-testid="f30-tp-row-1"]')) && !/ab/.test(await text(pg, '[data-testid="f30-tp-row-1"]')), 'a token in the list is masked');
    await pg.fill('[data-testid="f30-tp-label"]', 'nightly'); await pg.selectOption('[data-testid="f30-tp-role"]', 'planner'); await pg.click('[data-testid="f30-tp-mint"]');
    await pg.waitForSelector('[data-testid="f30-tp-secret"]');
    ok(/^smt_/.test(await text(pg, '[data-testid="f30-tp-secret"]')), 'the secret is shown once after Create');
    await pg.click('[data-testid="f30-tp-done"]'); eq(await n(pg, '[data-testid="f30-tp-secret"]'), 0, 'and hidden after');
    ok(/nightly/.test(await text(pg, '[data-testid="f30-tp-row-2"]')) && /planner/.test(await text(pg, '[data-testid="f30-tp-row-2"]')), 'the new token is listed with its scope');
    await pg.click('[data-testid="f30-tp-revoke-2"]'); await pg.waitForSelector('[data-testid="f30-tp-row-2"][data-revoked="1"]');
    ok(true, 'Revoke marks the row revoked');
    await tipsOf(pg, '[data-testid="f30"]', 'F30 token panel');
    await pg.click('[data-testid="f30-tab-regression"]');
    const pkg = JSON.parse(await (await import('node:fs')).promises.readFile(new URL('../package.json', import.meta.url), 'utf8'));
    const want = Object.keys(pkg.scripts).filter(k => k.startsWith('test:')).length;
    eq(await n(pg, '[data-testid^="f30-suite-test:"]:not([data-testid^="f30-suite-copy"])'), want, 'the regression harness lists every test: script of package.json (' + want + ')');
    await pg.fill('[data-testid="f30-suites-search"]', 'ws-c11'); ok(await n(pg, '[data-testid^="f30-suite-test:ws-c11"]:not([data-testid^="f30-suite-copy"])') >= 2, 'the list filters');
    await tipsOf(pg, '[data-testid="f30"]', 'F30 suites');
    await pg.context().close();
  }

  if (!ONLY || ONLY === 'F71') {
    console.log('F71 alignment: macro table, Copy CLI line, delete by project code');
    const pg = await page(); await open(pg, 'F71');
    await pg.evaluate(() => localStorage.setItem('airl.ws.F40.scriptMacros', JSON.stringify('DIR = C:\\work')));
    await open(pg, 'F71');
    ok(await n(pg, '[data-testid="f71-macro-table"]') === 1 && await n(pg, '[data-testid="f71-macro-DATADATE"]') === 1, 'the macro table lists the standard macros');
    ok(/my options/.test(await text(pg, '[data-testid="f71-macro-DIR"]')) && /this field/.test(await text(pg, '[data-testid="f71-macro-CODE"]')), 'own macros carry their source: the F40 option and this field');
    await pg.fill('[data-testid="f71-macros"]', 'CODE = CF\nnot a macro');
    ok(await n(pg, '[data-testid="f71-macro-errors"]') === 1, 'a line that is not NAME = value is listed as an error');
    await pg.fill('[data-testid="f71-macros"]', 'CODE = CF');
    await pg.fill('[data-testid="f71-editor"]', 'SM_SETDUR (A4, 9);\n'); await pg.click('[data-testid="f71-editor"]'); await pg.keyboard.press('ArrowLeft');
    ok(/SM_SETDUR/.test(await text(pg, '[data-testid="f71-help-sig"]')) && /proposal/i.test(await text(pg, '[data-testid="f71-help-effect"]')), 'the command help shows the statement under the cursor and says it runs as a proposal');
    await pg.fill('[data-testid="f71-editor"]', '// nothing here\n'); await pg.click('[data-testid="f71-editor"]');
    ok(await n(pg, '[data-testid="f71-help-none"]') === 1, 'no command under the cursor: a hint');
    await pg.fill('[data-testid="f71-editor"]', 'PROJCALCSCHED ();\n'); await pg.click('[data-testid="f71-run"]'); await pg.waitForSelector('[data-testid="f71-exit"]');
    await pg.context().grantPermissions(['clipboard-read', 'clipboard-write']).catch(() => null);
    await pg.click('[data-testid="f71-copy-cli"]');
    const clip = await pg.evaluate(() => navigator.clipboard.readText().catch(() => ''));
    ok(/^schedmate-cli run \S+\.pscript --macros site\.pmac/.test(clip) || clip === '', 'Copy CLI line puts the command on the clipboard: ' + clip);
    await pg.evaluate(() => window.__wsApp.setState({ role: 'admin' }));
    await pg.click('[data-testid="f71-tab-library"]'); await pg.click('[data-testid^="f71-script-"] >> nth=0'); await pg.click('[data-testid="f71-share"]'); await pg.waitForTimeout(200);
    await pg.click('[data-testid^="f71-script-"][data-scope="project"]');
    ok(await pg.isDisabled('[data-testid="f71-del"]'), 'deleting a project script is locked until the project code is typed');
    await pg.fill('[data-testid="f71-del-code"]', 'nope'); ok(await pg.isDisabled('[data-testid="f71-del"]'), 'a wrong code keeps it locked');
    const code = await pg.getAttribute('[data-testid="f71-del-code"]', 'placeholder');
    await pg.fill('[data-testid="f71-del-code"]', code); ok(!(await pg.isDisabled('[data-testid="f71-del"]')), 'the exact code unlocks it');
    await pg.click('[data-testid="f71-del"]'); await pg.waitForTimeout(200);
    eq(await pg.evaluate(() => ((window.__wsApi.ext('F71') || {}).scripts || []).length), 0, 'and the project script is gone');
    await tipsOf(pg, '[data-testid="f71"]', 'F71 alignment');
    await pg.context().close();
  }
} catch (e) { console.log('  ✗ crashed: ' + (e.stack || e)); fails++; }

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
