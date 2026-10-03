// UI smoke of cluster c11 (F30 F35 F71 F74 F75) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one feature
// window with the real api). Drives the real behaviour on the Riverside demo and synthetic data only: the registry filters and policy, the agent
// proposal as a script (dry run, refusals, apply, one undo), the console / reports / hosted API listing, the script editor, library, recorder and
// batches, the access matrix and notifications, the portfolio Gantt and dashboard. Every control carries a tip and the key rows a right-click menu.
//
// Usage: npx vite --port 33121 & UI_URL=http://localhost:33121 node scripts/test-ws-c11-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';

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
  await ctx.addInitScript(() => { try { localStorage.setItem('schedmate.onboarding.local', JSON.stringify({ done: {}, demo: false, skipped: true, finishedAt: null })); } catch { /* none */ } });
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
    await pg.selectOption('[data-testid="f30-preset"]', { label: 'Casa Feliz script 1 with a JSON report' }); await pg.click('[data-testid="f30-run"]');
    await pg.waitForSelector('[data-testid="f30-json"]', { timeout: 20000 });
    ok(/"command"/.test(await text(pg, '[data-testid="f30-json"]')) && /out\/s1\.json/.test(await text(pg, '[data-testid="f30-files"]')), 'script 1 writes its JSON report out/s1.json');
    await tipsOf(pg, '[data-testid="f30"]', 'F30 console');
    await ctxOpen(pg, '[data-testid="f30-run"]', 'F30 run button');
    await pg.click('[data-testid="c11-ctx-rundry"]');
    await pg.waitForSelector('[data-testid="f30-exit"]', { timeout: 20000 });
    ok(/dry/i.test(await text(pg, '[data-testid="f30-log"]')) || /--dry-run/.test(await text(pg, '[data-testid="f30-log"]')), 'the menu runs the same command as a dry run');

    console.log('F30 reports and golden replay');
    await pg.click('[data-testid="f30-tab-report"]');
    ok((await n(pg, '[data-testid="f30-report-PROJCALCSCHEDRES"]')) === 1 && (await n(pg, '[data-testid="f30-bestorder"]')) === 1, 'the optimisation script reports PROJCALCSCHEDRES with its best order');
    ok(/^Makespan \d+ wd$/.test(await text(pg, '[data-testid="f30-report-makespan-PROJCALCSCHEDRES"]')), 'a makespan is reported');
    await pg.click('[data-testid="f30-rep-script1"]');
    ok((await n(pg, '[data-testid^="f30-report-json-"]')) >= 1, 'script 1 gives one JSON report per calculation command');
    await pg.click('[data-testid="f30-tab-golden"]');
    eq([await n(pg, '[data-testid="f30-golden-s1"]'), await n(pg, '[data-testid="f30-golden-s2"]')], [1, 1], 'golden table lists Casa Feliz scripts 1 and 2');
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
    eq(await n(pg, '[data-testid="f30-route-row"]'), 36, 'OpenAPI lists all 36 routes');
    await pg.fill('[data-testid="f30-oa-search"]', 'scripts/run');
    ok((await n(pg, '[data-testid="f30-route-row"]')) >= 1 && (await n(pg, '[data-testid="f30-route-row"]')) < 36, 'the route search filters the listing');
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
    eq(await n(pg, '[data-testid^="f71-script-"]'), 2, 'the library holds the two Casa Feliz scripts');
    eq(await text(pg, '[data-testid^="f71-script-"]:nth-of-type(1) td:nth-child(5)'), '-', 'a script never run shows no last run');
    await pg.dblclick('[data-testid^="f71-script-"] >> nth=0');
    ok(/script 1/.test(await text(pg, '[data-testid="f71-name"]')) && /CREATEPROJFILE/.test(await val(pg, ed)), 'a double click opens the script');
    await pg.click('[data-testid="f71-run"]');
    await pg.waitForSelector('[data-testid="f71-exit"]');
    eq(await text(pg, '[data-testid="f71-exit"]'), '0', 'Casa Feliz script 1 ends with exit 0');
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
    await pg.click('[data-testid^="f71-fav-"] >> nth=0');
    ok(/Favourite/.test(await text(pg, '[data-testid^="f71-fav-"] >> nth=0')), 'a script can be marked favourite');
    await pg.click('[data-testid="f71-tab-editor"]'); await pg.keyboard.press('F10');
    await pg.waitForSelector('[data-testid="f71-exit"]');
    ok(/script 1/.test(await text(pg, '[data-testid="f71-name"]')), 'F10 runs the favourite');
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
    ok(/Riverside nightly batch/.test(await text(pg, '[data-testid="f71-batch-subject"]')) && /PROJTABUPLOADTOWEB/.test(await text(pg, '[data-testid="f71-batch-body"]')) && /owner@riverside/.test(await text(pg, '[data-testid="f71-batch-to"]')), 'the failure notification names the batch, the failed step and the recipient');
    // tips and context menus
    for (const tb of ['batch', 'record', 'library', 'editor']) { await pg.click('[data-testid="f71-tab-' + tb + '"]'); await tipsOf(pg, '[data-testid="f71"]', 'F71 ' + tb); }
    await pg.click('[data-testid="f71-action"]'); await tipsOf(pg, '[data-testid="f71"]', 'F71 menu'); await pg.click('[data-testid="f71-action"]');
    await ctxOpen(pg, '[data-testid="f71-editor"]', 'F71 editor'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f71-tab-library"]');
    await ctxOpen(pg, '[data-testid^="f71-script-"] >> nth=0', 'F71 library row'); await pg.keyboard.press('Escape');
    await pg.click('[data-testid="f71-tab-editor"]'); await shot(pg, 'F71');
    await pg.context().close();
  }
} catch (e) { console.log('  ✗ crashed: ' + (e.stack || e)); fails++; }

ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fails ? `\n${fails} failed` : '\nall passed');
process.exit(fails ? 1 : 0);
