// UI smoke for the levelling / calculation boards L-01..L-13 (mock solvarium-ui-mock-levelling-calc), in the workspace dev harness (dev server, UI_URL). Synthetic: the harness demo project.
// Usage: node node_modules/vite/bin/vite.js --port 33281 & UI_URL=http://localhost:33281 node scripts/test-ui-l-ui.mjs
import { chromium } from 'playwright';
import { build, act } from './spider-synth.mjs';

const BASE = process.env.UI_URL || 'http://localhost:33033';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const browser = await chromium.launch();
const errors = [];
const page = async () => {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); localStorage.setItem('airl.ws.F10.showReports', 'false'); } catch { /* none */ } }); // a run also opens the report in the dock: one copy only
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
};
const open = async (pg, fid, sel, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] ' + sel, { timeout: 90000 });
  const ready = await pg.evaluate(async () => (await import('/src/engine/ioWasmBridge.ts')).preloadIoWasm());
  if (!ready) throw new Error('Build the Rust WASM package before running the Spider browser fixtures.');
  await pg.waitForTimeout(500);
};
const ev = (pg, fn, arg) => pg.evaluate(fn, arg);
const txt = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const vis = (pg, sel) => pg.isVisible(sel);

console.log('L-01 day-grid target field, validation, last backward line');
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  ok(/No backward or ALAP/.test(await txt(pg, '[data-testid="f19-lb-empty"]')), 'plain forward ASAP: the last-backward panel shows its empty line');
  await pg.click('[data-testid="f19-dir-backward"]');
  ok(/^date$/.test(await ev(pg, () => document.querySelector('[data-testid="f19-target"]').type)), 'the target is a date field on the day grid');
  ok(/forward finish/i.test(await txt(pg, '[data-testid="f19-target-hint"]')), 'empty target: hint names the forward finish');
  const fin = await ev(pg, () => { const a = window.__wsApp; return { ms: a.baseline.makespan, start: a.state.startDate }; });
  const iso = (n) => new Date(Date.parse(fin.start + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  await pg.fill('[data-testid="f19-target"]', iso(-3));
  ok(/must be after the data date/i.test(await txt(pg, '[data-testid="f19-target-bad"]')), 'a date before the data date: error shown');
  ok(await pg.isDisabled('[data-testid="f19-apply"]'), 'Apply is off until the date is valid');
  ok(await ev(pg, () => { const c = getComputedStyle(document.querySelector('[data-testid="f19-target"]')); return c.borderTopColor !== 'rgb(216, 205, 184)' && c.backgroundColor !== 'rgb(255, 255, 255)'; }), 'invalid target: red border and pink fill');
  ok(await ev(pg, () => /^✗/.test(getComputedStyle(document.querySelector('[data-testid="f19-target-bad"]'), '::before').content.replace(/^"/, ''))), 'invalid target: the error line has the X mark');
  ok(/stays off until the date is valid/i.test(await txt(pg, '[data-testid="f19-apply-off"]')), 'the reason is printed next to Apply, not only a tooltip');
  await pg.fill('[data-testid="f19-target"]', iso(Math.max(1, fin.ms - 3)));
  ok(await vis(pg, '[data-testid="f19-target-early"]'), 'a target before the forward finish: warning, not blocking');
  ok(/is \d+ wd before the earliest finish/.test(await txt(pg, '[data-testid="f19-target-early"]')) && /\d+ activities get negative float \(worst −\d+ wd\)/.test(await txt(pg, '[data-testid="f19-target-early-body"]')), 'early warning counts working days and names the negative-float activities: ' + (await txt(pg, '[data-testid="f19-target-early"]')).slice(0, 160));
  ok(await pg.isEnabled('[data-testid="f19-apply"]'), 'Apply is on for a warning');
  await pg.fill('[data-testid="f19-target"]', iso(fin.ms + 4));
  ok(!(await vis(pg, '[data-testid="f19-target-early"]')) && !(await vis(pg, '[data-testid="f19-target-bad"]')), 'a later target: no message');
  await pg.click('[data-testid="f19-asap-alap"]');
  ok(await vis(pg, '[data-testid="f19-dir-changed"]') && await vis(pg, '[data-testid="f19-target-changed"]'), 'a changed Direction / ALAP / target shows the CHANGED tags');
  ok(await ev(pg, () => document.querySelector('[data-testid="f19-target-changed"]').getBoundingClientRect().width < 120), 'the target CHANGED tag is a small inline tag, not a full-width bar');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(500);
  ok(!(await vis(pg, '[data-testid="f19-dir-changed"]')) && !(await vis(pg, '[data-testid="f19-target-changed"]')), 'applied: the tags go');
  await pg.waitForSelector('[data-testid="f19-lb"]', { timeout: 5000 });
  ok(/Backward · ALAP/.test(await txt(pg, '[data-testid="f19-lb-mode"]')), 'last backward line: ' + (await txt(pg, '[data-testid="f19-lb-mode"]')));
  ok(/^✓ Margin \+\d+ wd/.test(await txt(pg, '[data-testid="f19-lb-margin"]')), 'margin chip: ' + (await txt(pg, '[data-testid="f19-lb-margin"]')));
  await pg.click('[data-testid="f19-lb-open"]'); await pg.waitForTimeout(400);
  ok(!errors.some(e => /api is not defined/.test(e)) && await vis(pg, '[data-testid="f10"], [data-testid="f10-window"], [data-ws-window="F10"]'), 'Open result opens F10 without an error');
  await ev(pg, () => { window.__wsApp.setState({ role: 'viewer' }); }); await pg.waitForTimeout(400);
  ok(await pg.isDisabled('[data-testid="f19-apply"]') && await pg.isDisabled('[data-testid="f19-run-cpm"]') && await pg.isDisabled('[data-testid="f19-dir-forward"]') && await pg.isDisabled('[data-testid="f19-target"]'), 'viewer: Apply, the run commands, Direction and the target are read-only');
  ok(/Viewer cannot Apply or run/.test(await txt(pg, '[data-testid="f19-viewer"]')), 'viewer: the reason is printed');
  await pg.context().close();
}

console.log('L-02 restore radios and unknown saved value; L-03 Without calculating floats on the CPM page');
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  ok(await ev(pg, () => ['all', 'exceptInProgress', 'inProgress', 'none'].every(m => !!document.querySelector('[data-testid="f19-restore-' + m + '"]'))), 'four restore radios in the group');
  // day-grid profile: None selectable, the other three disabled with the reason under each; NEW on the two added choices; no CHANGED tag before a change
  ok(await ev(pg, () => window.__wsApp.calcProfile()) === 'day', 'the harness project is on the day grid');
  ok(await pg.isEnabled('[data-testid="f19-restore-none"]') && (await Promise.all(['inProgress', 'all', 'exceptInProgress'].map(m => pg.isDisabled('[data-testid="f19-restore-' + m + '"]')))).every(Boolean), 'day grid: None enabled, the other three disabled');
  ok(await ev(pg, () => ['inProgress', 'all', 'exceptInProgress'].every(m => /Spider calculation profile only/.test(document.querySelector('[data-testid="f19-restore-' + m + '"]').closest('label').innerText))), 'day grid: the reason sits under each disabled choice');
  ok(await ev(pg, () => ['all', 'exceptInProgress'].every(m => /NEW/.test(document.querySelector('[data-testid="f19-restore-' + m + '"]').closest('label').innerText)) && !/NEW/.test(document.querySelector('[data-testid="f19-restore-inProgress"]').closest('label').innerText)), 'NEW badge on For all activities and For all except activities in progress only');
  ok(!(await vis(pg, '[data-testid="f19-restore-changed"]')), 'no CHANGED tag before any change');
  ok(!/Spider/.test(await txt(pg, '[data-testid="f19-profile"]')), 'day grid: the profile chip does not say Spider');
  await ev(pg, async () => {
    const { build, act, link } = await import('/scripts/spider-synth.mjs'), { spiderToProject } = await import('/src/io/spider.js');
    const { project, meta } = spiderToProject(build({ acts: [act('A', 5), act('B', 5)], links: [link('A', 'B')] }), {});
    window.__wsApp.finishImport('SPJ', 'Restore synthetic.json', project, meta, null);
  });
  await pg.waitForTimeout(800);
  ok(await ev(pg, () => window.__wsApp.calcProfile()) === 'spider', 'a Spider project is on the Spider profile');
  ok(/Spider calculation/.test(await txt(pg, '[data-testid="f19-profile"]')), 'Spider: the header chip reads Spider calculation');
  ok((await Promise.all(['none', 'inProgress', 'all', 'exceptInProgress'].map(m => pg.isEnabled('[data-testid="f19-restore-' + m + '"]')))).every(Boolean), 'Spider: all four enabled');
  await pg.click('[data-testid="f19-restore-all"]');
  ok(/CHANGED/.test(await txt(pg, '[data-testid="f19-restore-changed"]')), 'a changed choice shows the CHANGED tag');
  await pg.click('[data-testid="f19-restore-none"]');
  ok(!(await vis(pg, '[data-testid="f19-restore-changed"]')), 'back on the saved value: no CHANGED tag');
  ok(!(await vis(pg, '[data-testid="f19-restore-unknown"]')), 'no note for a valid value');
  // viewer: the group is locked and says so
  await ev(pg, () => window.__wsApp.setState({ role: 'viewer' })); await pg.waitForTimeout(500);
  ok((await Promise.all(['none', 'inProgress', 'all', 'exceptInProgress'].map(m => pg.isDisabled('[data-testid="f19-restore-' + m + '"]')))).every(Boolean), 'viewer: all four restore radios locked');
  ok(/Read-only for viewers/.test(await txt(pg, '[data-testid="f19-restore-ro"]')), 'viewer: Read-only for viewers. under the group');
  await ev(pg, () => window.__wsApp.setState({ role: 'planner' })); await pg.waitForTimeout(500);
  // "Affects now": a started activity behind an unfinished FS predecessor is one broken link, counted for the chosen restore
  ok(/Affects now: 0 \(None\)/.test(await txt(pg, '[data-testid="f19-restore-affects"]')), 'None: Affects now 0');
  await ev(pg, () => { const a = window.__wsApp, b = a.project.activities.find(x => (x.preds || []).some(p => (p.type || 'FS') === 'FS')); a.project = { ...a.project, activities: a.project.activities.map(x => (x === b ? { ...x, status: 'Active' } : { ...x, status: x.status === 'Complete' ? 'NotStart' : x.status })) }; a.setState({ _l02a: Date.now() }); });
  await pg.click('[data-testid="f19-restore-all"]');
  ok(/Affects now: [1-9]\d* broken links on [1-9]\d* activities \([1-9]\d* in progress, 0 completed\)/.test(await txt(pg, '[data-testid="f19-restore-affects"]')), 'All: the count follows the plan: ' + (await txt(pg, '[data-testid="f19-restore-affects"]')));
  await pg.click('[data-testid="f19-restore-exceptInProgress"]');
  ok(/Affects now: 0 broken links/.test(await txt(pg, '[data-testid="f19-restore-affects"]')), 'Except in-progress: none of them (the started one is in progress)');
  await ev(pg, () => { const a = window.__wsApp; a.project.ext = { ...(a.project.ext || {}), F19: { restoreBroken: 'later' } }; a.setState({ _l02: Date.now() }); });
  await pg.waitForSelector('[data-testid="f19-restore-unknown"]', { timeout: 5000 });
  ok(/later/.test(await txt(pg, '[data-testid="f19-restore-unknown"]')), 'a saved value outside the four: one-line note names it');
  await pg.context().close();
  const p2 = await page();
  await open(p2, 'F19', '.c4', { page: 'cpm' });
  ok(await vis(p2, '[data-testid="f19-cpm-nofloats"]'), 'CPM page: Without calculating floats under the algorithm choice');
  const before = await ev(p2, () => window.__wsApp.project.ext && window.__wsApp.project.ext.F06 && window.__wsApp.project.ext.F06.floats);
  await p2.click('[data-testid="f19-cpm-nofloats"]'); await p2.waitForTimeout(400);
  ok(await ev(p2, () => window.__wsApp.project.ext.F06.floats) === false && before !== false, 'ticking stores ext.F06 floats = false (one commit, the Reserves value)');
  await p2.click('[data-testid="f19-cpm-nofloats"]'); await p2.waitForTimeout(400);
  ok(await ev(p2, () => window.__wsApp.project.ext.F06.floats) !== false, 'unticking brings it back');
  ok(/NEW/.test(await txt(p2, '[data-testid="f19"] label:has([data-testid="f19-cpm-nofloats"])')), 'CPM box carries the NEW badge');
  await ev(p2, () => { window.__wsApp.setState({ role: 'viewer' }); }); await p2.waitForTimeout(400);
  ok(await p2.isDisabled('[data-testid="f19-cpm-nofloats"]'), 'viewer: the CPM box is disabled');
  ok(/Read-only for viewers/.test(await txt(p2, '[data-testid="f19"] label:has([data-testid="f19-cpm-nofloats"])')), 'viewer: hint "Read-only for viewers."');
  await p2.context().close();
}

console.log('L-05 day-grid calculation result section (F10)');
{
  const pg = await page();
  await open(pg, 'F10', '.c4');
  const f10 = pg.locator('[data-testid="f10"]').first();
  ok(await f10.locator('[data-testid="f10-dg"]').count() === 1, 'the Calculation result section is in F10 on the day grid');
  const n = await ev(pg, () => window.__wsApp.project.activities.length);
  ok(await f10.locator('[data-testid^="f10-dg-row-"]').count() === n, 'one row per activity: ' + n);
  ok(/\d+ of \d+/.test(await txt(pg, '[data-testid="f10-dg-critical"]')), 'critical KPI: ' + await txt(pg, '[data-testid="f10-dg-critical"]'));
  ok(/Forward · ASAP/.test(await txt(pg, '[data-testid="f10-dg-mode"]')), 'mode KPI on a plain run: ' + await txt(pg, '[data-testid="f10-dg-mode"]'));
  ok(/Calculated OK/.test(await txt(pg, '[data-testid="f10-dg-ok"]')) && /Solvarium day grid/.test(await txt(pg, '[data-testid="f10-dg-engine"]')), 'header chips: Calculated OK, Solvarium day grid');
  ok(/^Run \d+ · \d\d:\d\d:\d\d · /.test(await txt(pg, '[data-testid="f10-dg-run"]')), 'header readout with the clock time: ' + await txt(pg, '[data-testid="f10-dg-run"]'));
  ok(await vis(pg, '[data-testid="f10-dg-close"]'), 'header Close button');
  await pg.click('[data-testid="f10-dg-show"]'); await pg.waitForTimeout(400);
  ok(await ev(pg, () => { const w = window.__wsApp; return (w.wsApi().selection() || []).length; }) === n, 'Show in Gantt selects every activity (' + n + ')');
  await pg.context().close();
  const p2 = await page();
  await open(p2, 'F10', '.c4');
  await ev(p2, () => { const a = window.__wsApp; a.project.ext = { ...(a.project.ext || {}), F06: { ...((a.project.ext || {}).F06 || {}), floats: false } }; a.setState({ _l05: Date.now() }); });
  await p2.waitForSelector('[data-testid="f10-dg-floatsoff"]', { timeout: 5000 });
  const firstTf = await txt(p2, '[data-testid^="f10-dg-tf-"]');
  ok(firstTf === '—', 'floats off: chip shown, float column prints an em dash (' + firstTf + ')');
  await p2.context().close();
  const p3 = await page();
  await open(p3, 'F10', '.c4');
  const ms = await ev(p3, () => { const a = window.__wsApp, start = a.state.startDate; a.project.ext = { ...(a.project.ext || {}), F19: { direction: 'backward', asap: 'alap', targetFinish: new Date(Date.parse(start + 'T00:00:00Z') + 20 * 86400000).toISOString().slice(0, 10) + 'T23:59' } }; a.setState({ _l05b: Date.now() }); return a.baseline.makespan; });
  await p3.waitForTimeout(500);
  ok(/Backward · ALAP/.test(await txt(p3, '[data-testid="f10-dg-mode"]')), 'backward target: mode KPI ' + await txt(p3, '[data-testid="f10-dg-mode"]') + ' (forward finish ' + ms + ')');
  ok(await vis(p3, '[data-testid="f10-dg-margin"]') && await vis(p3, '[data-testid="f10-dg-target"]'), 'target and margin KPIs appear with a target');
  ok(/^Margin [+-]\d+d$/.test(await txt(p3, '[data-testid="f10-dg-margin"]')), 'signed margin in working days: ' + await txt(p3, '[data-testid="f10-dg-margin"]'));
  await p3.click('[data-testid="tab-dg-warn"]');
  ok(await vis(p3, '[data-testid="f10-dg-neg"]') || await vis(p3, '[data-testid="f10-dg-neg-none"]'), 'Warnings tab: negative float rows or the none line');
  await p3.context().close();
  // states: calculation aborted (cycle, Show links), viewer role (the empty state is server-rendered in test-ui-l.mjs: a run is recorded the moment F10 opens)
  const p5 = await page();
  await open(p5, 'F10', '.c4');
  await ev(p5, () => { const a = window.__wsApp, acts = a.project.activities, x = acts[0], y = acts[1]; y.preds = [{ id: x.id, type: 'FS', lag: 0 }]; x.preds = [{ id: y.id, type: 'FS', lag: 0 }]; a.setState(s => ({ editRev: (s.editRev || 0) + 1 })); });
  await p5.waitForTimeout(500);
  await p5.click('[data-testid="f10-cpm"]'); await p5.waitForTimeout(800);
  ok(/No schedule produced\./.test(await txt(p5, '[data-testid="f10-dg-aborted"]')) && /table stays empty/.test(await txt(p5, '[data-testid="f10-dg-aborted"]')), 'aborted state inside the section: ' + (await txt(p5, '[data-testid="f10-dg-aborted"]')).slice(0, 160));
  ok(await p5.locator('[data-testid^="f10-dg-row-"]').count() === 0 && await vis(p5, '[data-testid="f10-dg-table"]'), 'the table is shown and stays empty');
  ok(await p5.locator('[data-testid^="f10-dg-aborted-show-"]').count() >= 2, 'a Show link per activity of the loop');
  ok(/Link cycle: \S+ → \S+ → \S+/.test(await txt(p5, '[data-testid="f10-dg-aborted"]')), 'the loop reads Link cycle: A → B → A');
  await p5.context().close();
  const p6 = await page();
  await open(p6, 'F10', '.c4');
  await ev(p6, () => { const a = window.__wsApp; a.setState({ role: 'viewer' }); });
  await p6.waitForTimeout(400);
  ok(await p6.isDisabled('[data-testid="f10-cpm"]') && /Viewer cannot run calculations/.test(await p6.getAttribute('[data-testid="f10-cpm"]', 'title') || ''), 'viewer: Calculate CPM greyed with the reason');
  ok(await vis(p6, '[data-testid="f10-dg-table"]'), 'viewer: the result stays readable');
  await p6.context().close();
}

console.log('L-10 warning click-through (F10)');
{
  const pg = await page();
  await open(pg, 'F10', '.c4');
  await pg.click('[data-testid="f10-cpm"]'); await pg.waitForTimeout(600);
  const row = pg.locator('[data-testid="f10"]').first().locator('[data-testid="f10-warn-overload"]').first();
  ok(await row.evaluate(e => e.tagName) === 'BUTTON', 'an overload warning is a button');
  ok(/Resource/.test(await row.innerText()) && /Open in Resource table \(F17\)/.test(await row.innerText()), 'row shows the type chip and the destination: ' + (await row.innerText()).replace(/\s+/g, ' '));
  const sel0 = await ev(pg, () => window.__wsApp.state.selection);
  await row.click(); await pg.waitForTimeout(500);
  ok(/Selected: .* → Resource master table \(F17\) opens beside, resource row selected\./.test(await txt(pg, '[data-testid="f10-warn-picked"]')), 'Selected line read out: ' + await txt(pg, '[data-testid="f10-warn-picked"]'));
  ok(await ev(pg, () => !!document.querySelector('[data-testid="ws-win-F17"]')), 'the Resource table window opened');
  const mode = () => ev(pg, () => { const ws = window.__wsApp.state.ws, k = Object.keys(ws.wins).find(x => ws.wins[x].id === 'F17'), g = ws.groups.find(x => x.keys.includes(k)); return { mode: g && g.mode, zone: g && g.zone, id: ws.wins[k].props && ws.wins[k].props.id, n: Object.values(ws.wins).filter(w => w.id === 'F17').length }; });
  const m1 = await mode();
  ok(m1.mode === 'dock' && m1.zone === 'right', 'a closed destination opens docked beside F10: ' + JSON.stringify(m1));
  ok(JSON.stringify(await ev(pg, () => window.__wsApp.state.selection)) === JSON.stringify(sel0), 'a resource row selects the resource, not an activity of the Gantt');
  // an open destination only changes its selection: open F17 again on another resource
  const other = await ev(pg, (cur) => { const r = (window.__wsApp.project.resources || []).find(x => x.id !== cur); return r && r.id; }, m1.id);
  if (other) {
    await ev(pg, (id) => window.__wsApp.wsOpen('F17', { tab: 'resources', id }), other); await pg.waitForTimeout(900);
    const m2 = await mode();
    ok(m2.n === 1 && m2.id === other && m2.mode === 'dock', 'the open window is re-aimed, not duplicated: ' + JSON.stringify(m2));
    ok(await ev(pg, (id) => !!document.querySelector('[data-testid="f17-row-' + id + '"][data-sel="1"]'), other), 'the table row of ' + other + ' is the selected one');
  }
  // the project flag without a portfolio: an abort row of the catalogue, still one button to F23's Portfolio page
  await ev(pg, () => { const a = window.__wsApp; a.wsApi().setExt('F23', { ...((a.project.ext && a.project.ext.F23) || {}), portfolio: { member: true, name: '' } }); });
  const pr = pg.locator('[data-testid="f10"]').first().locator('[data-testid="f10-abort-portfolioNoPortfolio"]');
  await pr.waitFor({ timeout: 5000 });
  ok(await pr.evaluate(e => e.tagName) === 'BUTTON' && /Project/.test(await pr.innerText()) && /Open Project properties \(F23\)/.test(await pr.innerText()), 'the portfolio row is a button: ' + (await pr.innerText()).replace(/\s+/g, ' '));
  await pr.click(); await pg.waitForTimeout(900);
  ok(await ev(pg, () => !!document.querySelector('[data-testid="ws-win-F23"]')) && /Selected: .* → Project properties \(F23\) opens beside/.test(await txt(pg, '[data-testid="f10-warn-picked"]')), 'it opens Project properties and reads the choice out');
  await pg.context().close();
}

console.log('L-12 Incremental CPM switch, popover, last run lines, F23 Calculation page');
{
  const pg = await page();
  await open(pg, 'F23', '.c4');
  await pg.click('[role="tab"]:has-text("Calculation")');
  await pg.waitForSelector('[data-testid="f23-incr"]');
  ok(await pg.isChecked('[data-testid="f23-incr"]'), 'F23 Calculation page: Incremental CPM is on by default');
  ok((await txt(pg, '[data-testid="f23-cancel"]')) === 'Cancel' && (await txt(pg, '[data-testid="f23-save"]')) === 'Save', 'F23 header offers Cancel and Save');
  await pg.click('[data-testid="f23-incr"]');
  ok(!(await pg.isChecked('[data-testid="f23-incr"]')), 'unticked in the form');
  await pg.click('[data-testid="f23-cancel"]');
  ok(await pg.isChecked('[data-testid="f23-incr"]'), 'Cancel shows the stored value again');
  const edit = () => ev(pg, () => { const a = window.__wsApp, p = a.project; const e = { ...p, activities: p.activities.map((x, i) => (i === 3 ? { ...x, dur: x.dur + 1 } : x)) }; return !!a.wsCommit(e, 'edit').ok; });
  ok(await edit(), 'an edit commits');
  await pg.waitForTimeout(300);
  ok(/CPM incremental/.test(await txt(pg, '[data-testid="ws-sb-calc"]')), 'status bar says the last run was incremental: ' + await txt(pg, '[data-testid="ws-sb-calc"]'));
  ok(await pg.getAttribute('[data-testid="ws-sb-incr"]', 'data-state') === 'on', 'switch shows on');
  await pg.click('[data-testid="ws-sb-incr"]');
  await pg.waitForSelector('[data-testid="ws-incr-pop"]');
  ok(/incremental/.test(await txt(pg, '[data-testid="ws-incr-last-v"]')) && /\d+ of 30 act touched/.test(await txt(pg, '[data-testid="ws-incr-time"]')), 'popover: last calculation incremental, ' + await txt(pg, '[data-testid="ws-incr-time"]'));
  ok(await pg.isChecked('[data-testid="ws-incr-on"]'), 'popover checkbox is on');
  await pg.click('[data-testid="ws-incr-on"]'); await pg.waitForTimeout(300);
  ok(await ev(pg, () => window.__wsApp.project.ext.F23.incremental) === false, 'unticking stores ext.F23.incremental = false (same value the F23 page reads)');
  await pg.keyboard.press('Escape');
  ok(!(await vis(pg, '[data-testid="ws-incr-pop"]')), 'Escape closes the popover');
  ok(await edit(), 'second edit');
  await pg.waitForTimeout(300);
  ok(!/incremental/.test(await txt(pg, '[data-testid="ws-sb-calc"]')), 'option off: the run is a full CPM: ' + await txt(pg, '[data-testid="ws-sb-calc"]'));
  ok(/CPM full \d/.test(await txt(pg, '[data-testid="ws-sb-calc"]')), 'a full run reads "CPM full": ' + await txt(pg, '[data-testid="ws-sb-calc"]'));
  // an edit that makes a link cycle is refused: red aborted status with the cycle, the popover keeps the last good time
  const refused = await ev(pg, () => { const a = window.__wsApp, p = a.project, x = p.activities.find(q => q.preds && q.preds.length), pid = x.preds[0].id;
    return a.wsCommit({ ...p, activities: p.activities.map(q => (q.id === pid ? { ...q, preds: [...(q.preds || []), { id: x.id, type: 'FS', lag: 0 }] } : q)) }, 'cycle'); });
  ok(refused.ok === false && /cycle/i.test(refused.error), 'the cycle edit is refused: ' + refused.error);
  await pg.waitForTimeout(300);
  ok(await pg.getAttribute('[data-testid="ws-sb-calc"]', 'data-state') === 'aborted' && /aborted/.test(await txt(pg, '[data-testid="ws-sb-calc"]')), 'status bar: aborted (red dot): ' + await txt(pg, '[data-testid="ws-sb-calc"]'));
  ok(/cycle/i.test(await pg.getAttribute('[data-testid="ws-sb-calc"]', 'title')), 'the cycle is in its title');
  await pg.click('[data-testid="ws-sb-incr"]');
  ok(/Calculation aborted\./.test(await txt(pg, '[data-testid="ws-incr-error"]')) && /cycle/i.test(await txt(pg, '[data-testid="ws-incr-error"]')) && /\d\d:\d\d:\d\d/.test(await txt(pg, '[data-testid="ws-incr-last-v"]')), 'popover: aborted with the cycle, last good time kept: ' + await txt(pg, '[data-testid="ws-incr-error"]'));
  await pg.keyboard.press('Escape');
  ok(await edit(), 'a good edit clears the aborted state'); await pg.waitForTimeout(300);
  ok(await pg.getAttribute('[data-testid="ws-sb-calc"]', 'data-state') === 'idle', 'back to idle');
  await pg.click('[data-testid="ws-sb-incr"]');
  ok(/full/.test(await txt(pg, '[data-testid="ws-incr-last-v"]')) && /\d/.test(await txt(pg, '[data-testid="ws-incr-lastfull"]')), 'popover: last calculation full, last full CPM stamped');
  await pg.click('[data-testid="ws-incr-on"]'); await pg.click('[data-testid="ws-incr-auto"]'); await pg.waitForTimeout(300);
  ok(await pg.getAttribute('[data-testid="ws-sb-incr"]', 'data-state') === 'inactive', 'auto-recalc off: switch shown but inactive');
  ok(/auto-recalc/.test(await pg.getAttribute('[data-testid="ws-sb-incr"]', 'title')), 'inactive reason is in the title: ' + await pg.getAttribute('[data-testid="ws-sb-incr"]', 'title'));
  await pg.context().close();
}

console.log('L-09 Calculation menu report entries (main app shell)');
{
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 } });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); } catch { /* none */ } });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => { if (!/chunk missing/.test(e.message)) errors.push(e.message); });
  await pg.goto(BASE); await pg.waitForSelector('.gtop'); await pg.waitForSelector('[data-testid="ws-status"]', { timeout: 30000 });
  const openCalc = async () => { if (!(await pg.locator('[data-testid="rb-menus-menu"]').count())) await pg.click('[data-testid="rb-menus-btn"]'); await pg.hover('[data-testid="bar-calc"]'); await pg.waitForSelector('[data-testid="bar-item-rep:phase"]'); };
  await openCalc();
  const ph = await txt(pg, '[data-testid="bar-item-rep:phase"]'); ok(/Phase dates/.test(ph) && /NEW|BARU/.test(ph), 'Phase dates is listed in the Calculation menu with a NEW tag: ' + ph);
  ok(await pg.locator('[data-testid^="bar-item-rep:"]').count() === 4, 'four report entries');
  await pg.click('[data-testid="bar-item-rep:phase"]');
  await pg.waitForSelector('[data-testid="f55-wbs-note"]', { timeout: 15000 });
  ok(await vis(pg, '[data-testid="f55-wbs-note"]'), 'Phase dates opens the active WBS diagram');
  await pg.keyboard.press('Escape');
  await ev(pg, () => window.__wsApp.setState({ role: 'viewer', menu: null }));
  await openCalc();
  ok(await pg.isDisabled('[data-testid="bar-item-calc:cpm"]') && /Viewer cannot edit/.test(await pg.getAttribute('[data-testid="bar-item-calc:cpm"]', 'title')), 'viewer: CPM scheduling is greyed with "Viewer cannot edit"');
  ok(await pg.isDisabled('[data-testid="bar-item-calc:level"]') && await pg.isDisabled('[data-testid="bar-item-calc:costs"]') && await pg.isDisabled('[data-testid="bar-item-calc:peaks"]'), 'viewer: the other three calculate commands are greyed');
  ok(!(await pg.isDisabled('[data-testid="bar-item-rep:phase"]')) && !(await pg.isDisabled('[data-testid="bar-item-rep:workloads"]')) && !(await pg.isDisabled('[data-testid="bar-item-rep:resdates"]')), 'viewer: the four report entries stay enabled');
  await ctx.close();
}

console.log('L-06 previous-version picker: code, storage, version, order read, states');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await ev(pg, async () => {
    const a = window.__wsApp;
    await a.projApi.createProject({ from_template: 'demo-riv', code: 'BRIDGE-24', cutoff_date: '2024-07-15' });
    await a.projApi.createProject({ from_template: 'demo-riv', code: 'ROAD1', cutoff_date: '2024-07-15' });
    const rows = await a.projLoad(), p = rows.find(x => x.code === 'BRIDGE-24');
    await a.projOpen(p, p.cutoffs[p.cutoffs.length - 1].id);
    await a.projApi.saveVersion(p.cutoffs[0].id, { project: JSON.parse(JSON.stringify(a.project)) });
    await a.projLoad();
  });
  await pg.click('[data-testid="f18-m-previous"]');
  await pg.waitForSelector('[data-testid="f18-prev-version"]');
  await pg.waitForFunction(() => /found|stored version/.test(document.querySelector('[data-testid="f18-prev-state"]').innerText), null, { timeout: 8000 });
  ok(await pg.inputValue('[data-testid="f18-prev-code"]') === 'BRIDGE-24', 'Code starts as this project code');
  ok(!(await vis(pg, '[data-testid="f18-prev-changed"]')), 'no CHANGED tag on the open code');
  ok(await pg.isEnabled('[data-testid="f18-prev-code"]'), 'Code is editable');
  ok(/1 version found\./.test(await txt(pg, '[data-testid="f18-prev-state"]')), 'own versions counted, singular: ' + (await txt(pg, '[data-testid="f18-prev-state"]')));
  ok(!/spider-advance|airl-search/.test(await txt(pg, '[data-testid="f18-methods"]')), 'no raw engine id on the method chips');
  await pg.waitForFunction(() => document.querySelector('[data-testid="f18-prev-version"]').value !== '', null, { timeout: 8000 });
  ok(await pg.isEnabled('[data-testid="f18-level"]') && !/Not in Solvarium/.test(await txt(pg, '[data-testid="f18-active"]')), 'one version found: it is preselected, Level now is enabled');
  await pg.fill('[data-testid="f18-prev-code"]', 'ROAD2');
  ok(/No project with code ROAD2/.test(await txt(pg, '[data-testid="f18-prev-notfound"]')), 'unknown code: error under the field');
  ok(await vis(pg, '[data-testid="f18-prev-changed"]'), 'CHANGED tag when the code differs');
  await pg.fill('[data-testid="f18-prev-code"]', 'ROAD1');
  await pg.waitForFunction(() => document.querySelector('[data-testid="f18-prev-version"]').options.length > 1);
  const val = await ev(pg, () => [...document.querySelector('[data-testid="f18-prev-version"]').options].find(o => o.value).value);
  await pg.selectOption('[data-testid="f18-prev-version"]', val);
  await pg.waitForSelector('[data-testid="f18-prev-read"]', { timeout: 15000 });
  ok(/ROAD1 · .* activities, \d+ matched by ID/.test(await txt(pg, '[data-testid="f18-prev-read"]')), 'order read line: ' + (await txt(pg, '[data-testid="f18-prev-read"]')));
  ok(/^Running: Previous version · .* · (AIRL serial pass|Spider RSC)$/.test(await txt(pg, '[data-testid="f18-active"]')), 'Running line uses the board wording and the friendly engine name: ' + (await txt(pg, '[data-testid="f18-active"]')));
  // Storage = File: a Spider project file (synthetic JSON built here) is read in the browser; the open project's first 3 activities are in it
  ok(await pg.isEnabled('[data-testid="f18-prev-storage"] option[value="file"]'), 'Storage "File" is a live choice');
  await pg.selectOption('[data-testid="f18-prev-storage"]', 'file');
  ok(!(await vis(pg, '[data-testid="f18-prev-code"]')) && await vis(pg, '[data-testid="f18-prev-file"]'), 'File storage: the Code and Version fields give way to a file picker');
  ok(/No file chosen/.test(await txt(pg, '[data-testid="f18-prev-file-name"]')), 'no file yet: says so');
  const ids = await ev(pg, () => window.__wsApp.project.activities.slice(0, 3).map(a => a.id));
  const buffer = Buffer.from(JSON.stringify(build({ acts: ids.map(id => act(id, 8)), links: [] })));
  await pg.setInputFiles('[data-testid="f18-prev-file-input"]', { name: 'earlier.json', mimeType: 'application/json', buffer });
  await pg.waitForFunction(() => /earlier\.json/.test(document.querySelector('[data-testid="f18-prev-read"]')?.innerText || ''), null, { timeout: 15000 });
  ok(/earlier\.json · \d+ activities, 3 matched by ID/.test(await txt(pg, '[data-testid="f18-prev-read"]')), 'file order read line: ' + (await txt(pg, '[data-testid="f18-prev-read"]')));
  ok(/earlier\.json/.test(await txt(pg, '[data-testid="f18-prev-file-name"]')), 'the file name is shown');
  await pg.setInputFiles('[data-testid="f18-prev-file-input"]', { name: 'junk.json', mimeType: 'application/json', buffer: Buffer.from('{"x":1}') });
  await pg.waitForSelector('[data-testid="f18-prev-file-err"]', { timeout: 5000 });
  ok(/junk\.json not read/.test(await txt(pg, '[data-testid="f18-prev-file-err"]')), 'an unreadable file: error under the field, shown to the user');
  await pg.selectOption('[data-testid="f18-prev-storage"]', 'project');
  ok(await vis(pg, '[data-testid="f18-prev-code"]'), 'back to Project: Code and Version again');
  await pg.context().close();
}

console.log('L-11 variable load: Effect column, range block, Number min validation');
{
  const pg = await page();
  await open(pg, 'F01', '[data-testid="f01-pick"]', { id: 'A4' });
  await pg.click('[data-testid="f01-page-resources"]');
  ok(/fixed load/.test(await txt(pg, '[data-testid="f01-eff-EXC"]')), 'a fixed assignment reads "fixed load"');
  ok(!(await vis(pg, '[data-testid="f01-var-warn"]')), 'no global warning while nothing is variable');
  await pg.fill('[data-testid="f01-asg-numberMin-EXC"]', '1');
  ok(/Variable is ticked/.test(await txt(pg, '[data-testid="f01-min-hint"]')), 'Number min without Variable: hint, field stays editable');
  await pg.check('[data-testid="f01-asg-variable-EXC"]');
  ok(/stored, not modelled/.test(await txt(pg, '[data-testid="f01-eff-EXC"]')), 'day-grid project: Effect says stored, not modelled');
  ok(await vis(pg, '[data-testid="f01-var-warn"]'), 'the global warning shows for a stored row');
  ok(/1 × 100 %/.test(await txt(pg, '[data-testid="f01-range-EXC"]')) && /Lower load, longer duration/.test(await txt(pg, '[data-testid="f01-range-EXC"]')), 'range block: ' + (await txt(pg, '[data-testid="f01-range-EXC"]')).slice(0, 120));
  await pg.fill('[data-testid="f01-asg-numberMin-EXC"]', '9');
  await pg.waitForSelector('[data-testid="f01-asg-err-EXC"]', { timeout: 5000 });
  ok(/Number min cannot be above Number \(2\)/.test(await txt(pg, '[data-testid="f01-asg-err-EXC"]')), 'Number min above Number: error, Apply blocked');
  ok(/^(EXC )?Number min cannot be above Number \(2\)\.$/.test((await txt(pg, '[data-testid="f01-asg-err-EXC"]')).trim()), 'message is the board text (resource code only as a label)');
  ok(await pg.evaluate(() => { const c = (k) => document.querySelector('[data-testid="f01-asg-' + k + '-EXC"]').classList.contains('bad'); return c('numberMin') && !c('prod') && !c('load') && !c('loadMin'); }), 'only the Number min cell is red');
  ok(await pg.isDisabled('[data-testid="f01-apply"]'), 'Apply is off');
  await pg.context().close();
}

console.log('L-13 teams in the levelling result (Spider profile, synthetic file)');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await ev(pg, async () => {
    const { build, act } = await import('/scripts/spider-synth.mjs'), { spiderToProject } = await import('/src/io/spider.js');
    const res = (code, number) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL' }), asg = (op, rc, x = {}) => ({ OperCode: op, ResCode: rc, Number: '1', Load: '100', ...x });
    const spj = build({ acts: [act('X', 16, { VolPlan: '60' })], over: { resources: [res('RX', 1), res('RY', 2)], assigns: [asg('X', 'RX', { TeamCode: 'T1' }), asg('X', 'RY', { TeamCode: 'T2', Number: '3' })], teams: [{ OperCode: 'X', Code: 'T1', Name: 'T1' }, { OperCode: 'X', Code: 'T2', Name: 'T2' }] } });
    const { project, meta } = spiderToProject(spj, {});
    window.__wsApp.finishImport('SPJ', 'Teams synthetic.json', project, meta, null);
  });
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="tab-sched"]');
  await pg.waitForSelector('[data-testid="f18-teams-res"]');
  ok(/Tick Level with the teams/.test(await txt(pg, '[data-testid="f18-tm-note"]')), 'option off: the tab says Teams are off: ' + (await txt(pg, '[data-testid="f18-tm-note"]')));
  await pg.click('[data-testid="f18-teams-opt"]');
  await pg.click('[data-testid="f18-level"]');
  await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 30000 });
  await pg.waitForSelector('[data-testid="f18-tm-row-X-T1"]', { timeout: 10000 });
  ok(/RX/.test(await txt(pg, '[data-testid="f18-tm-row-X-T1"]')) && /1 \/ 1/.test(await txt(pg, '[data-testid="f18-tm-row-X-T1"]')), 'T1 row: members and load against cap: ' + (await txt(pg, '[data-testid="f18-tm-row-X-T1"]')));
  ok(/RY ×3/.test(await txt(pg, '[data-testid="f18-tm-row-X-T2"]')) && /3 \/ 2/.test(await txt(pg, '[data-testid="f18-tm-row-X-T2"]')), 'T2 row: 3 units of 2');
  ok(await vis(pg, '[data-testid="f18-tm-over-X-T2"]'), 'over cap: an alert names the team');
  const ovr = await txt(pg, '[data-testid="f18-tm-over-X-T2"]');
  ok(/T2/.test(ovr) && /3 \/ 2 on \d{2} \w{3}\./.test(ovr) && /Not expected after levelling/.test(ovr) && /Team with incompatible calendar/.test(ovr), 'over cap: team, load / cap, the date, "not expected after levelling", the F10 rule: ' + ovr);
  ok(/Spider calculation/.test(await txt(pg, '[data-testid="f18"] .c4-head')), 'the profile chip reads Spider calculation');
  const rs = await txt(pg, '[data-testid="f18-result"]');
  ok(/✓ Levelled/.test(rs) && /Standard \(Spider RSC\) · finish/.test(rs) && /Levelling results \(F44\)/.test(rs), 'result strip: Levelled chip, method (engine) · finish, Levelling results (F44): ' + rs);
  await pg.click('[data-testid="tab-tm-method"]');
  ok(/honours teams/.test(await txt(pg, '[data-testid="f18-tm-m-standard"]')) && /honours teams/.test(await txt(pg, '[data-testid="f18-tm-m-optimization"]')), 'Teams by method: Standard and Optimization honour teams');
  await pg.context().close();
}

console.log('L-07 Portfolio page on F18 (the F75 record)');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await pg.click('[data-testid="tab-port"]');
  ok(await vis(pg, '[data-testid="f18-pf-notin"]'), 'no programme: "not in a portfolio" state');
  ok(await pg.$eval('[data-testid="f18-pf-scope-members"]', e => e.disabled), 'Level together is off with the reason');
  ok(!(await pg.$eval('[data-testid="f18-pf-scope-own"]', e => e.disabled)) && await pg.isChecked('[data-testid="f18-pf-scope-own"]'), 'not in a portfolio: "This project only" is the active choice');
  ok(/not in a portfolio/.test(await txt(pg, '[data-testid="f18-pf-notin-why"]')) && /Portfolio flag without portfolio/.test(await txt(pg, '[data-testid="f18-pf-f10"]')), 'the reason and the F10 rule it matches');
  ok(!(await pg.isDisabled('[data-testid="f18-pf-base-opt"]')) && !(await pg.isChecked('[data-testid="f18-pf-base-opt"]')), 'baseline comparison: enabled and off by default (L-07, finish wave)');
  await ev(pg, async () => {
    const { demoProgramme } = await import('/src/workspace/logic/portfolioDemo.ts'), p = demoProgramme();
    window.__wsApi.setExt('F75', { prog: { ...p, members: [...p.members, { id: 'open', name: 'Open project', src: 'open', version: 'Update 1', dataDate: null, start: window.__wsApp.state.startDate, progress: 0, node: null }] } }, 'test');
  });
  await pg.waitForSelector('[data-testid="f18-pf-scope-members"]:not([disabled])', { timeout: 10000 });
  ok(!(await vis(pg, '[data-testid="f18-pf-notin"]')), 'a programme that lists the open project: Level together is available');
  await pg.click('[data-testid="f18-pf-scope-members"]');
  await pg.waitForSelector('[data-testid="f18-pf-table"]');
  ok(await ev(pg, () => window.__wsApi.ext('F75').prog.sharedLevelling === true), 'the choice is written to the F75 record');
  ok(/\+\d+ d/.test(await txt(pg, '[data-testid="f18-pf-off-land"]')), 'Landscape has a start offset: ' + (await txt(pg, '[data-testid="f18-pf-off-land"]')));
  ok(/LAB/.test(await txt(pg, '[data-testid="f18-pf-row-road"]')), 'Road works row lists the shared LAB pool');
  ok(await pg.isDisabled('[data-testid="f18-pf-mat"]'), 'materials sharing waits for Activity by activity');
  await pg.click('[data-testid="f18-pf-mode-activity"]');
  await pg.waitForSelector('[data-testid="f18-pf-mat"]:not([disabled])', { timeout: 5000 }).catch(() => {});
  ok(!(await pg.isDisabled('[data-testid="f18-pf-mat"]')), 'Activity by activity: sharing materials can be ticked');
  await pg.selectOption('[data-testid="f18-pf-prio-land"]', '2');
  await pg.waitForSelector('[data-testid="f18-pf-tie-2"]', { timeout: 5000 });
  ok(/Riverside Road works and Riverside Landscape both have priority 2\. Ties are ordered by their place in the programme list/.test(await txt(pg, '[data-testid="f18-pf-tie-2"]')), 'tie: the alert names both projects');
  ok(await ev(pg, () => window.__wsApi.ext('F75').prog.priority.land === 2 && window.__wsApi.ext('F75').prog.levelMode === 'activity'), 'priority and mode are in the F75 record');
  // the In box of the open project: out of the programme with its priority; the F23 flag keeps the project "in a portfolio", so its row stays as an unticked candidate
  await ev(pg, () => window.__wsApi.setExt('F23', { ...(window.__wsApi.ext('F23') || {}), portfolio: { member: true, name: 'P1' } }, 'test'));
  ok(!(await pg.isDisabled('[data-testid="f18-pf-in-open"]')) && await pg.isChecked('[data-testid="f18-pf-in-open"]'), 'the open project row has a live, ticked In box');
  ok(!(await pg.isDisabled('[data-testid="f18-pf-in-road"]')) && await pg.isChecked('[data-testid="f18-pf-in-road"]'), 'an other member row has a live, ticked In box too');
  await pg.click('[data-testid="f18-pf-in-road"]');
  await pg.waitForSelector('[data-testid="f18-pf-in-road"]:not(:checked)', { timeout: 5000 });
  ok(await ev(pg, () => { const p = window.__wsApi.ext('F75').prog; return !p.members.some(m => m.id === 'road') && p.parked.some(x => x.member.id === 'road') && p.priority.road === undefined; }), 'unticked: Road works left the F75 programme (parked) and stays listed, unticked');
  await pg.click('[data-testid="f18-pf-in-road"]');
  await pg.waitForSelector('[data-testid="f18-pf-in-road"]:checked', { timeout: 5000 });
  ok(await ev(pg, () => { const p = window.__wsApi.ext('F75').prog; return p.members.some(m => m.id === 'road') && p.priority.road === 2 && !(p.parked || []).length; }), 'ticked again: back with its priority');
  // the In box of the open project: out of the programme (parked); the F23 flag keeps the project "in a portfolio"
  await pg.click('[data-testid="f18-pf-in-open"]');
  await pg.waitForSelector('[data-testid="f18-pf-in-open"]:not(:checked)', { timeout: 5000 });
  ok(await ev(pg, () => !window.__wsApi.ext('F75').prog.members.some(m => m.src === 'open')), 'unticked: the open project left the F75 programme and stays listed, unticked');
  await pg.click('[data-testid="f18-pf-in-open"]');
  await pg.waitForSelector('[data-testid="f18-pf-in-open"]:checked', { timeout: 5000 });
  ok(await ev(pg, () => window.__wsApi.ext('F75').prog.members.some(m => m.src === 'open')), 'ticked again: back in the programme');
  // Level now with the portfolio scope: the members are read and planned, then the project is levelled
  await pg.click('[data-testid="f18-level"]');
  await pg.waitForSelector('[data-testid="f18-pf-result"]', { timeout: 30000 });
  ok(/Portfolio: \d+ of \d+ projects levelled together/.test(await txt(pg, '[data-testid="f18-pf-result"]')), 'Level now: the portfolio line ' + (await txt(pg, '[data-testid="f18-pf-result"]')));
  await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 30000 });
  ok(await vis(pg, '[data-testid="f18-result"]') && !(await vis(pg, '[data-testid="f18-pf-progress"]')), 'then the project run result, and no Running bar left');
  await pg.context().close();
}

console.log('L-08 cost-centre budget limit (Spider profile, synthetic file)');
{
  const pg = await page();
  await open(pg, 'F18', '.c4');
  await pg.click('[data-testid="tab-sched"]');
  await pg.waitForSelector('[data-testid="f18-limits"]');
  ok(await pg.isDisabled('[data-testid="f18-lim-kind"]'), 'day grid: the limit form is off (Spider profile only)');
  await ev(pg, async () => {
    const { build, act } = await import('/scripts/spider-synth.mjs'), { spiderToProject } = await import('/src/io/spider.js');
    const { project, meta } = spiderToProject(build({ acts: [act('X', 5)] }), {});
    window.__wsApp.finishImport('SPJ', 'Budget synthetic.json', project, meta, null);
  });
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="tab-sched"]');
  await pg.waitForSelector('[data-testid="f18-limits"]');
  await pg.selectOption('[data-testid="f18-lim-kind"]', 'costcentre');
  ok(await pg.isDisabled('[data-testid="f18-lim-cc"]') && /No cost centres defined/.test(await txt(pg, '[data-testid="f18-lim-cc"]')), 'no F58 centre: the select is off and says so');
  ok(await vis(pg, '[data-testid="f18-lim-cc-help"]') && await vis(pg, '[data-testid="f18-lim-cc-empty"]'), 'no F58 centre: the helper line and the EMPTY SOURCE chip show');
  ok(await vis(pg, '[data-testid="f18-lim-changed"]') && /Spider calculation/.test(await txt(pg, '[data-testid="f18"] .c4-head')), 'limits heading carries the CHANGED tag; the profile chip reads Spider calculation');
  ok(/up to the end of the period/.test(await txt(pg, '[data-testid="f18-limits"]')), 'Cumulative has its helper line');
  await ev(pg, () => window.__wsApi.setExt('F58', { v: 1, seq: 2, centres: [{ id: 'c1', code: 'G1', name: 'Groundworks', members: [] }, { id: 'c2', code: 'D1', name: 'Derived', members: [], derived: [{ centre: 'c1', sign: 1 }] }] }, 'test'));
  await pg.waitForSelector('[data-testid="f18-lim-cc"]:not([disabled])', { timeout: 5000 });
  ok(await pg.$$eval('[data-testid="f18-lim-cc"] option', o => o.length === 1 && /G1/.test(o[0].textContent)), 'the select lists base centres only (a derived centre draws nothing)');
  ok(/Budget/.test(await txt(pg, '[data-testid="f18-lim-p0"]')), 'the cap field reads Budget');
  await pg.fill('[data-testid="f18-lim-id"]', 'gw');
  await pg.fill('[data-testid="f18-lim-from0"]', '2024-01-01'); await pg.fill('[data-testid="f18-lim-to0"]', '2024-01-08'); await pg.fill('[data-testid="f18-lim-cap0"]', '-500');
  await pg.click('[data-testid="f18-lim-add"]');
  ok(await vis(pg, '[data-testid="f18-lim-bad"]') && await vis(pg, '[data-testid="f18-lim-none"]'), 'a negative budget is rejected with an alert');
  ok(await pg.getAttribute('[data-testid="f18-lim-cap0"]', 'aria-invalid') === 'true' && /Budget must be 0 or more/.test(await txt(pg, '[data-testid="f18-lim-bad"]')), 'the Budget field is marked invalid and the message names it');
  ok(/^✗ /.test(await txt(pg, '[data-testid="f18-lim-bad"]')), 'the invalid message starts with the error symbol, not colour alone');
  await pg.fill('[data-testid="f18-lim-cap0"]', '500');
  await pg.click('[data-testid="f18-lim-add"]');
  await pg.waitForSelector('[data-testid="f18-lim-gw"]');
  ok(await vis(pg, '[data-testid="f18-lim-new-gw"]'), 'a cost-centre row carries the NEW chip');
  ok(/Cost-centre budget G1 Groundworks/.test(await txt(pg, '[data-testid="f18-lim-gw"]')) && /500/.test(await txt(pg, '[data-testid="f18-lim-gw"]')), 'the row names the kind, the centre and the cap: ' + (await txt(pg, '[data-testid="f18-lim-gw"]')));
  ok(await ev(pg, () => window.__wsApi.ext('F18').limits.some(l => l.id === 'gw' && l.kind === 'costcentre' && l.cc === 'c1')), 'the limit is saved in the F18 record with the centre id');
  await pg.context().close();
}

console.log('L-04 Adjust activity durations on the day grid (F19)');
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  await ev(pg, async () => {
    const E = await import('/src/engine/engine.js'), H = 60;
    const acts = [{ id: 'P', dur: 2 }, { id: 'Q', dur: 5 }, { id: 'X', dur: 1, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a }));
    const project = { key: 'custom', name: 'adj', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts };
    window.__wsApp.finishImport('SM', 'adjust.sm', project, { warnings: [] }, null);
  });
  await pg.waitForTimeout(800);
  ok(!(await vis(pg, '[data-testid="f19-adj"]')), 'Adjust off: the engine choice and the table are hidden');
  ok(/Spider minute adjustment is not available here/.test(await txt(pg, '[data-testid="f19-adj-need"]')) && /no Spider source/.test(await txt(pg, '[data-testid="f19-adj-need"]')), 'no Spider file: the reason box shows at once, with the project named');
  await pg.click('[data-testid="f19-adj-profile-link"]');
  ok(await vis(pg, '[data-testid="f19-profile"]'), 'Switch calculation profile opens the Semantics profile page');
  await pg.click('[data-testid="tab-general"]');
  await pg.click('[data-testid="f19-adjust"]');
  await pg.waitForSelector('[data-testid="f19-adj-table"]');
  ok(await pg.isDisabled('[data-testid="f19-adj-engine-spider"]') && await pg.isChecked('[data-testid="f19-adj-engine-airl"]'), 'no Spider file: the Spider engine is off, the day grid is chosen');
  ok(await vis(pg, '[data-testid="f19-adj-need"]') && /Spider file needed/.test(await txt(pg, '[data-testid="f19-adj-need"]')), 'the reason shows: Spider file needed');
  ok(/3 d/.test(await txt(pg, '[data-testid="f19-adj-new-X"]')) && /1 d/.test(await txt(pg, '[data-testid="f19-adj-row-X"]')), 'table: X stored 1 d, adjusted 3 d');
  await pg.click('[data-testid="f19-adj-in-X"]');
  ok(/—/.test(await txt(pg, '[data-testid="f19-adj-new-X"]')), 'an unticked activity is left as stored');
  await pg.click('[data-testid="f19-adj-in-X"]');
  await pg.click('[data-testid="f19-cancel-adjust"]');
  ok(/Cancel adjustment wins/.test(await txt(pg, '[data-testid="f19-adj-over"]')), 'both ticked: the override is stated in words');
  await pg.click('[data-testid="f19-cancel-adjust"]');
  await pg.click('[data-testid="f19-adj-in-X"]');
  ok(/No activity is marked adjustable, durations are as stored/.test(await txt(pg, '[data-testid="f19-adj-none-marked"]')), 'every activity unticked: the empty-state sentence');
  await pg.click('[data-testid="f19-adj-in-X"]');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(600);
  ok(await ev(pg, () => { const f = window.__wsApi.ext('F19'); return f.adjustDurations === true && f.adjustEngine === 'spider' && Array.isArray(f.adjustExclude); }), 'Apply saves the record (default engine value kept)');
  const plan = await ev(pg, () => { const d = window.__wsApp.displayData(); return { s: d.S.X, f: d.F.X, m: d.makespan }; });
  ok(plan.s === 2 && plan.f === 5 && plan.m === 5, 'the plan on screen: X day 2 to day 5, finish 5: ' + JSON.stringify(plan));
  await pg.context().close();
}

console.log('L-04 round 1: the floor message on the day grid and on the Spider engine');
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  await ev(pg, async () => {
    const E = await import('/src/engine/engine.js'), H = 60;
    const acts = [{ id: 'P', dur: 2 }, { id: 'Q', dur: 5 }, { id: 'X', dur: 4, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }] }, { id: 'Y', dur: 1, preds: [{ id: 'P', type: 'FS', lag: 0 }, { id: 'Q', type: 'FF', lag: 0 }] }].map(a => ({ preds: [], req: {}, crash: null, cal: 'c', name: 'Act ' + a.id, ...a }));
    const project = { key: 'custom', name: 'adj2', unit: 'd', horizon: H, defaultCal: 'c', calendars: { c: E.makeCalendar('c', '7 days', [1, 1, 1, 1, 1, 1, 1], 0, H) }, resources: [], dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', activities: acts };
    window.__wsApp.finishImport('SM', 'adjust2.sm', project, { warnings: [] }, null);
  });
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="f19-adjust"]');
  await pg.waitForSelector('[data-testid="f19-adj-table"]');
  ok(/Act X cannot be shortened below 4 d.*Kept at 4 d/.test(await txt(pg, '[data-testid="f19-adj-floor-X"]')) && !(await vis(pg, '[data-testid="f19-adj-floor-Y"]')), 'window 3 d under the stored 4 d: the error strip names X and the kept duration, not Y');
  await pg.context().close();
}
{
  const pg = await page();
  await open(pg, 'F19', '.c4');
  await ev(pg, async () => {
    const { build, act, link } = await import('/scripts/spider-synth.mjs'), { spiderToProject } = await import('/src/io/spider.js');
    const spj = build({ acts: [act('P', 16), act('Q', 16), act('X', 20, { f_Adjusted: 'Yes' })], links: [link('P', 'X', 'FS'), link('Q', 'X', 'FF')], over: { assigns: [{ OperCode: 'X', ResCode: 'R2', Number: '1', Load: '100', LoadMin: '100', WorkLoadPlan: '8', DurPlan: '20' }] } });
    const { project, meta } = spiderToProject(spj, {});
    window.__wsApp.finishImport('SPJ', 'Floor synthetic.json', project, meta, null);
  });
  await pg.waitForTimeout(1200);
  ok(!(await vis(pg, '[data-testid="f19-adj-need"]')), 'a Spider file: no reason box');
  await pg.click('[data-testid="f19-adjust"]');
  await pg.waitForSelector('[data-testid="f19-adj-sp-table"]');
  ok(/8 h/.test(await txt(pg, '[data-testid="f19-adj-sp-new-X"]')) && /20 h/.test(await txt(pg, '[data-testid="f19-adj-sp-row-X"]')), 'Spider table: X stored 20 h, adjusted 8 h');
  ok(!(await vis(pg, '[data-testid="f19-adj-conflict"]')) && await vis(pg, '[data-testid="f19-adj-changed"]'), 'Adjust ticked: Durations shows CHANGED, no conflict box');
  await pg.click('[data-testid="f19-cancel-adjust"]');
  const warningBorder = await pg.getByTestId('f19-adj-conflict').evaluate(box => {
    const probe = document.createElement('span');
    probe.style.borderTop = '1px solid var(--warn-line)';
    box.append(probe);
    const expected = getComputedStyle(probe).borderTopColor;
    const actual = getComputedStyle(box);
    probe.remove();
    return expected !== 'rgba(0, 0, 0, 0)' && actual.borderTopColor === expected && parseFloat(actual.borderTopWidth) > 0;
  });
  ok(/conflict/.test(await txt(pg, '[data-testid="f19-adj-conflict-chip"]')) && warningBorder, 'both ticked: the warning border carries a conflict chip');
  await pg.click('[data-testid="f19-cancel-adjust"]');
  ok(/workload 8 unit-hours at 1 unit\)/.test(await txt(pg, '[data-testid="f19-adj-floor-X"]')), 'floor message quotes the workload and units');
  await pg.click('[data-testid="f19-adjust"]');
  ok(!(await vis(pg, '[data-testid="f19-adj-changed"]')), 'back to the saved values: no CHANGED tag');
  await pg.click('[data-testid="f19-adjust"]');
  ok(/Act X|X cannot be shortened below 8 h at full load.*Kept at 8 h/.test(await txt(pg, '[data-testid="f19-adj-floor-X"]')), 'Spider floor error: ' + (await txt(pg, '[data-testid="f19-adj-floor-X"]')));
  await pg.context().close();
}

await browser.close();
ok(errors.length === 0, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));
console.log(fails ? `\n✗ ui-l-ui FAILED (${fails})` : '\n✓ ui-l-ui passed');
process.exit(fails ? 1 : 0);
