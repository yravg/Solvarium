// UI smoke of cluster c04 (F10 F18 F19 F23 F25 F41 F44) in the workspace dev harness (dev server, UI_URL; the harness mounts the real App and one
// feature window with the real api). Drives the real behaviour: calculation commands and their report, aborts from an imported file, options that
// change the engines, levelling options and results, resource links committed and disabled, the benchmark table, project properties and a new
// project, the performance monitor; Undo, Save version and a reload keep what they should. Synthetic Spider JSON only (scripts/spider-synth.mjs).
//
// Usage: npx vite --port 33114 & UI_URL=http://localhost:33114 node scripts/test-ws-c04-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { build, act, link } from './spider-synth.mjs';
import { benchSpiderFile } from './spider-bench-synth.mjs';
import * as E from '../src/engine/engine.js';
import { projectToXER } from '../src/io/xer.js';

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const res = (code, number, x = {}) => ({ Code: code, Name: 'Res ' + code, Number: String(number), Calen: 'CAL', ...x });
const asg = (op, rc, number = 1) => ({ OperCode: op, ResCode: rc, Number: String(number), Load: '100' });
const file = (name, spj) => ({ name, mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(spj)) });
// S -> A 16 h (R1) -> C -> E ; S -> B 8 h (R1) -> D -> E ; R1 capacity 1 (hand-computed in scripts/test-spider-ui.mjs: RSC B Mon, A Tue-Wed, E Fri 17:00)
const spiderFile = () => build({
  acts: [act('S', 0, { Name: 'Notice' }), act('A', 16, { Name: 'Excavation' }), act('B', 8, { Name: 'Clearing' }), act('C', 8, { Name: 'Piling' }), act('D', 8, { Name: 'Drainage' }), act('E', 8, { Name: 'Slab' })],
  links: [link('S', 'A'), link('S', 'B'), link('A', 'C'), link('B', 'D'), link('C', 'E'), link('D', 'E')],
  over: { resources: [res('R1', 1)], assigns: [asg('A', 'R1'), asg('B', 'R1')] },
});
// a file with a link cycle C <-> D and a negative duration on B (the abort example)
const badFile = () => build({
  acts: [act('A', 16, { Name: 'Alpha' }), act('B', -8, { Name: 'Beta' }), act('C', 8, { Name: 'Gamma' }), act('D', 8, { Name: 'Delta' })],
  links: [link('A', 'B'), link('B', 'C'), link('C', 'D'), link('D', 'C')],
});

const browser = await chromium.launch();
const errors = [];
async function page() {
  const ctx = await browser.newContext({ viewport: { width: 1560, height: 1000 }, acceptDownloads: true });
  await ctx.addInitScript(() => { try { localStorage.setItem('solv.plannerOnboarding.v1', JSON.stringify({ welcomeDismissed: true, checklistOpen: false })); localStorage.setItem('airl.ws.F10.showReports', 'false'); } catch { /* none */ } }); // a run opens the report in the real dock too (default); the harness overlay would then have two [data-testid=f10-*] and a click lands on the covered dock copy
  const pg = await ctx.newPage();
  pg.on('pageerror', e => errors.push(e.message));
  pg.on('console', m => { if (m.type() === 'error' && !/ERR_CERT|Failed to load resource|favicon/i.test(m.text())) errors.push(m.text().slice(0, 200)); });
  return pg;
}
const open = async (pg, fid, props) => {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid + (props ? '&props=' + encodeURIComponent(JSON.stringify(props)) : ''));
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForTimeout(400);
};
const text = async (pg, sel) => (await pg.innerText(sel)).replace(/\s+/g, ' ').trim();
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const importSpider = async (pg, f) => {
  await pg.setInputFiles('[data-testid="project-import-input"]', f);
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource && window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  await pg.waitForTimeout(600);
};

// ---------------------------------------------------------------- F10 calculation report
console.log('F10 calculation report');
{
  const pg = await page();
  await open(pg, 'F10');
  ok(/OK/.test(await text(pg, '[data-testid="f10-status"]')), 'opens on Riverside: ' + await text(pg, '[data-testid="f10-status"]'));
  await pg.click('[data-testid="f10-cpm"]'); await pg.waitForTimeout(500);
  ok(await pg.locator('[data-testid="f10"]').first().locator('[data-testid="f10-warn-overload"]').count() === 5, 'Calculate CPM: five overload warnings (EXC, PIL, CRP, STL, MEP)');
  ok(/EXC \(Excavators\) exceeds available capacity for 8 day\(s\), peaking at 5 against a limit of 2/.test(await text(pg, '[data-testid="f10-warnings"]')), 'EXC overloaded 8 d, peak 5 of 2');
  ok(await pg.isVisible('[data-testid="f10-peaks-table"]') && await pg.isVisible('[data-testid="f10-costs-table"]'), 'chained peaks and costs tables');
  await pg.click('[data-testid="f10-level"]'); await pg.waitForTimeout(700);
  ok(/\+14/.test(await text(pg, '[data-testid="f10-delta-finishWd"]')), 'Level: finish +14 wd against the CPM run (93 -> 107)');
  ok(await pg.locator('[data-testid="f10"]').first().locator('[data-testid="f10-resolved-item"]').count() === 5, 'the five overloads are resolved');
  ok(/0 warnings/.test(await text(pg, '[data-testid="f10-status"]')), 'no warning on the levelled plan');
  await shot(pg, 'F10-level');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(700);
  ok(/5 warnings/.test(await text(pg, '[data-testid="f10-status"]')) && /93/.test(await text(pg, '[data-testid="f10-delta-finishWd"]')), 'Undo: back to the CPM, the panel records it (93 wd, 5 warnings)');
  // aborts: a file with a cycle and a negative duration
  await importSpider(pg, file('bad-network.json', badFile()));
  await pg.waitForTimeout(800);
  await pg.click('[data-testid="f10-cpm"]');
  await pg.getByTestId('f10-loop').waitFor();
  const ab = await text(pg, '[data-testid="f10-aborts"]');
  ok(/Negative duration/.test(ab) && /B \(Beta\) has a negative duration \(-8 h\)/.test(ab), 'abort: B Beta negative duration -8 h');
  ok(/C → D → C/.test(await text(pg, '[data-testid="f10-loop"]')), 'loop block names C → D → C');
  // the banner on the Spider / P6 profiles, the Calculation result section (L-05) on the day grid
  ok(/No schedule (was )?produced/.test(await text(pg, '[data-testid="f10-noschedule"], [data-testid="f10-dg-aborted"]')), 'Calculate CPM: no schedule, the run is aborted');
  await shot(pg, 'F10-abort');
  await pg.click('[data-testid="f10-loop-C"]'); await pg.waitForTimeout(300);
  const sel = await app(pg, () => ({ tab: window.__wsApp.state.tab, sel: window.__wsApp.state.selection }));
  ok(sel.tab === 'gantt' && (sel.sel === 'C' || (Array.isArray(sel.sel) && sel.sel.includes('C'))), 'Show in Gantt: the Gantt tab with C selected');
  await pg.context().close();
}

// ---------------------------------------------------------------- F19 scheduling options
console.log('F19 scheduling options');
{
  const pg = await page();
  await open(pg, 'F19');
  await pg.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // the unchanged General sections are folded (L-01 mock)
  await pg.click('[data-testid="f19-chain-costs"]');
  await pg.click('[data-testid="f19-scope-afterDate"]');
  await pg.fill('[data-testid="f19-scope-date"]', '2024-07-29');
  ok(await pg.isVisible('[data-testid="f19-dirty"]'), 'edits show "Changes not applied"');
  await pg.click('[data-testid="f19-run-cpm"]'); await pg.waitForTimeout(700);
  const r = await app(pg, () => { const a = window.__wsApp; return { ext: a.project.ext && a.project.ext.F19, dd: a.project.dataDate, minS: Math.min(...a.project.activities.map(x => a.baseline.S[x.id])) }; });
  ok(r.ext && r.ext.scope === 'afterDate' && r.ext.chainCosts === false, 'Calculate applies the options first (saved on the project)');
  ok(r.dd === 14 && r.minS >= 14, 'scope Following date 29-Jul-24: data date day 14, nothing starts earlier');
  await pg.click('[data-testid="tab-rcs"]');
  await pg.click('[data-testid="f19-rule-LFT"]');
  await pg.fill('[data-testid="f19-seed"]', '33');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(300);
  const tw = await app(pg, () => window.__wsApp.tw());
  ok(tw.rule === 'LFT' && tw.seed === 33, 'RCS page: priority rule LFT and seed 33 reach the engine settings');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => !(window.__wsApp.project.ext && window.__wsApp.project.ext.F19 && window.__wsApp.project.ext.F19.rcs && window.__wsApp.project.ext.F19.rcs.seed === 33)), 'Undo takes the last options record back');
  // a saved Spider project: the profile switch, options saved with the version and back after a reload
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await pg.click('[data-testid="tab-profile"]');
  await pg.click('[data-testid="f19-prof-day"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.calcProfile()) === 'day', 'profile switch to the day grid');
  await pg.click('[data-testid="f19-prof-spider"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.calcProfile()) === 'spider', 'and back to Spider');
  const diffs = await text(pg, '[data-testid="f19-diffs"]');
  ok(/FinDir/.test(diffs) && /effective calendar/i.test(diffs), 'where P6 and Spider differ is listed' + (/FinDir/.test(diffs) ? '' : ': ' + diffs.slice(0, 200)));
  await pg.click('[data-testid="tab-general"]');
  await pg.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // the unchanged General sections are folded (L-01 mock)
  await pg.click('[data-testid="f19-chain-peaks"]');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(300);
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByTestId('picker-new-update').click();
  await pg.getByTestId('new-update-label').fill('Update 2');
  await pg.getByTestId('new-update-submit').click();
  await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
  await shot(pg, 'F19');
  await pg.reload();
  await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
  const options = pg.getByTestId('f19-other');
  if (await options.getAttribute('open') === null) await options.locator('summary').click();
  await pg.getByTestId('f19-chain-peaks').waitFor();
  await pg.waitForFunction(() => window.__wsApp && window.__wsApp.project && window.__wsApp.project.spiderSource, null, { timeout: 15000 }).catch(() => {});
  const after = await app(pg, () => ({ ext: window.__wsApp.project.ext && window.__wsApp.project.ext.F19, label: window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.label }));
  ok(after.ext && after.ext.chainPeaks === false && after.label === 'Update 2', 'after New Update and a reload the options are on the new version (' + after.label + ')');
  ok(!(await pg.isChecked('[data-testid="f19-chain-peaks"]')), 'and the dialog shows them');
  await pg.context().close();
}

// ---------------------------------------------------------------- F19 on an imported XER: the P6 SCHEDOPTIONS and the minute CPM with edited options
{
  const pg = await page();
  await open(pg, 'F19');
  const rv = E.buildConstruction();
  await pg.setInputFiles('[data-testid="project-import-input"]', { name: 'riverside.xer', mimeType: 'text/plain', buffer: Buffer.from(projectToXER(rv, E.solveCPM(rv), { start: '2024-07-15' })) });
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.xer, null, { timeout: 20000 }).catch(() => {});
  if (await pg.isVisible('[data-testid="parent-new"]').catch(() => false)) { await pg.click('[data-testid="parent-new"]', { force: true }); await pg.waitForTimeout(800); }
  ok(await app(pg, () => window.__wsApp.calcProfile()) === 'p6', 'an XER opens on the P6 profile');
  await pg.click('[data-testid="tab-p6"]');
  ok(/Retained logic/.test(await text(pg, '[data-testid="f19-p6"]')) && /rcal_Predecessor/.test(await text(pg, '[data-testid="f19-p6"]')), 'the imported SCHEDOPTIONS are listed with their file fields');
  await pg.fill('[data-testid="f19-p6-critical"]', '40'); await pg.waitForTimeout(300);
  ok(/critical 22 \(file 15\)/.test(await text(pg, '[data-testid="f19-p6-whatif"]')), 'critical when float <= 40 h: the minute CPM flags 22 activities against the file 15');
  await pg.click('[data-testid="f19-apply"]'); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.ext.F19.p6.criticalHours) === 40, 'the edited option is saved with the version');
  await pg.context().close();
}

// ---------------------------------------------------------------- F10 progress toast with Cancel, F8 and F9 keys
console.log('F10 progress toast, Cancel and keys');
{
  const pg = await page();
  await open(pg, 'F10');
  const n0 = await app(pg, () => window.__wsApp.project.activities.length);
  await app(pg, () => {
    const a = window.__wsApp;
    a.wsSetExt('F19', { ...a.project.ext?.F19, showBefore: false }, 'Run keyboard calculations directly');
  });
  // slow the steps down (each pause between two steps takes 700 ms) so the 300 ms toast can be seen
  await pg.evaluate(() => { const st = window.setTimeout; window.__stOrig = st; window.setTimeout = (f, ms, ...a) => st(f, ms === 0 ? 700 : ms, ...a); });
  const runs0 = await text(pg, '[data-testid="f10-runs"] tbody tr:first-child td:first-child');
  await pg.click('[data-testid="f10-costs"]');
  await pg.waitForSelector('[data-testid="f10-toast"]', { timeout: 5000 });
  ok(/Calculating costs/.test(await text(pg, '[data-testid="f10-toast"]')) && await pg.isVisible('[data-testid="f10-toast-cancel"]'), 'a run longer than 300 ms shows "Calculating costs" with Cancel');
  await pg.click('[data-testid="f10-toast-cancel"]');
  await pg.waitForFunction(() => !document.querySelector('[data-testid="f10-toast"]'), null, { timeout: 5000 });
  ok(await text(pg, '[data-testid="f10-runs"] tbody tr:first-child td:first-child') === runs0, 'Cancel: the run is not recorded');
  // F8 runs the costs, Ctrl+F8 the peaks, F9 the CPM: the toast shows for each
  for (const [keys, what] of [['F8', 'costs'], ['ControlOrMeta+F8', 'peak workloads'], ['F9', 'CPM']]) {
    await pg.getByTestId('f10').press(keys);
    await pg.waitForSelector('[data-testid="f10-toast"]', { timeout: 5000 });
    ok(new RegExp('Calculating ' + what).test(await text(pg, '[data-testid="f10-toast"]')), keys + ' starts the calculation of ' + what);
    await pg.waitForFunction(() => !document.querySelector('[data-testid="f10-toast"]'), null, { timeout: 15000 });
  }
  await pg.evaluate(() => { window.setTimeout = window.__stOrig; });
  ok(await app(pg, () => window.__wsApp.project.activities.length) === n0, 'nothing in the schedule changed');
  await pg.close();
}

// ---------------------------------------------------------------- F18 RCS options (Spider and day grid)
console.log('F18 resource-constrained scheduling options');
{
  const pg = await page();
  await open(pg, 'F18');
  await importSpider(pg, file('synthetic-spider.json', spiderFile()));
  await open(pg, 'F18');
  await pg.click('[data-testid="f18-m-advanced"] input');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 10000 });
  const r1 = await app(pg, () => { const a = window.__wsApp, run = a.spiderRunOf(a.leveled); return run ? { links: run.links.map(l => l.pred + '>' + l.succ), finish: new Date(run.finish).toISOString() } : null; });
  ok(r1 && r1.links.join() === 'B>A' && r1.finish === '2024-01-05T17:00:00.000Z', 'Advanced = Spider RSC: B -> A, finish Fri 05-Jan 17:00 (hand-computed)');
  await pg.click('[data-testid="tab-res"]');
  await pg.click('[data-testid="f18-lv-R1-off"]');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForTimeout(800);
  const r2 = await app(pg, () => { const a = window.__wsApp, run = a.spiderRunOf(a.leveled); return { use: a.project.spiderSource.resources[0].f_UseInSched, links: run ? run.links.length : -1 }; });
  ok(r2.use === 'No' && r2.links === 0, 'R1 Do not level: Spider f_UseInSched = No on the source, no resource dependency');
  await pg.click('[data-testid="f18-lv-R1-on"]');
  await pg.click('[data-testid="tab-method"]');
  await pg.click('[data-testid="f18-m-optimization"] input');
  await pg.click('[data-testid="f18-level"]'); await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 15000 });
  const r3 = await app(pg, () => { const a = window.__wsApp, run = a.spiderRunOf(a.leveled); return { picked: run && run.picked, use: a.project.spiderSource.resources[0].f_UseInSched }; });
  ok(r3.picked && r3.use === 'Yes', 'Optimization: best of the dispatch variants (' + (r3.picked && r3.picked.field) + '), R1 levelled again');
  await pg.click('[data-testid="tab-general"]');
  ok(/PROJSETSCHED\(TYPE:OPTIM/.test(await text(pg, '[data-testid="f18-script"]')), 'script equivalent line');
  await shot(pg, 'F18-spider');
  await pg.context().close();
  // day grid: the AIRL search with a 1 s budget, progress, result
  const pd = await page();
  await open(pd, 'F18');
  await pd.click('[data-testid="f18-m-optimization"] input');
  await pd.fill('[data-testid="f18-budget"]', '1');
  await pd.click('[data-testid="f18-level"]');
  await pd.waitForSelector('[data-testid="f18-progress"]', { timeout: 5000 }).catch(() => {});
  ok(await pd.isVisible('[data-testid="f18-progress"]').catch(() => false) || await pd.isVisible('[data-testid="f18-result"]'), 'the AIRL search shows its progress bar');
  await pd.waitForSelector('[data-testid="f18-result"]', { timeout: 20000 });
  const day = await app(pd, () => ({ wd: window.__wsApp.span(window.__wsApp.leveled), phase: window.__wsApp.state.anim.phase }));
  ok(day.wd > 0 && day.wd <= 107 && /wd/.test(await text(pd, '[data-testid="f18-result"]')), 'budget reached or search done: the best plan is kept (' + day.wd + ' wd <= one AIRL pass 107 wd)');
  await shot(pd, 'F18-day');
  await pd.context().close();
}

// ---------------------------------------------------------------- F18 / F19: output toggles, priorities, scheduling options, G1, determinism, fill reason of delay
console.log('F18 / F19 board additions');
{
  const pg = await page();
  await open(pg, 'F18');
  await app(pg, () => { const a = window.__wsApp, o = a.wsOpen; a.opened = []; a.wsOpen = (id, props) => { a.opened.push([id, props]); return o && o.call(a, id, props); }; });
  ok(/SEED 12 · RULE LST/.test(await text(pg, '[data-testid="f18-facts"]')), 'F18 header facts: ' + await text(pg, '[data-testid="f18-facts"]'));
  await pg.click('[data-testid="f18-m-previous"] input');
  ok(await pg.locator('[data-testid="f18-prev-code"]').isEnabled() && await pg.$eval('[data-testid="f18-prev-storage"] option[value="file"]', o => !o.disabled) && await pg.locator('[data-testid="f18-prev-version"]').count() === 1 && /version store/.test(await text(pg, '[data-testid="f18-prev-note"]')), 'Previous version: Code / Version / Storage fields, the version list is live (the plan on screen or a stored Update), Storage offers Project and File (84fd0fab), Code editable (L-06)');
  await pg.click('[data-testid="f18-m-standard"] input');
  await pg.click('[data-testid="tab-general"]');
  for (const k of ['detailed', 'split', 'peaks', 'costs', 'compare']) ok(await pg.locator('[data-testid="f18-o-' + k + '"]').count() === 1, 'General: Output has ' + k);
  ok(await pg.locator('[data-testid="f18-o-split"]').isDisabled(), 'Split into resource periods is shown off (not in the engine)');
  await pg.click('[data-testid="f18-o-costs"]');
  ok(await app(pg, () => window.__wsApp.project.ext.F19.chainCosts === false), 'Calculate costs here is the F19 chain flag (off)');
  await pg.click('[data-testid="f18-o-costs"]');
  await pg.click('[data-testid="f18-o-detailed"]'); await pg.click('[data-testid="f18-o-compare"]');
  await pg.click('[data-testid="tab-prio"]');
  ok(await pg.locator('[data-testid="f18-urg"]').count() === 1 && await pg.locator('[data-testid="f18-phase"]').count() === 1 && await pg.locator('[data-testid="f18-eff"]').count() === 1, 'Priorities: effective priority, phase priority and the ARCL urgency map');
  ok(await pg.locator('[data-testid="f18-urg-map"]').isDisabled(), 'the urgency map is off on a project without urgency levels');
  await pg.click('[data-testid="tab-sched"]');
  ok(await pg.locator('[data-testid="f18-sched"] input[disabled]').count() >= 6 && await pg.locator('[data-testid="f18-fill-delay"]').isEnabled(), 'Scheduling options: the engine-less options are off with their reason, Fill reason of delay is live');
  await pg.click('[data-testid="f18-scope-r-all"]');
  ok(await app(pg, () => window.__wsApp.project.ext.F19.scope) === 'all', 'Scope here is the F19 scope');
  ok(await pg.locator('[data-testid^="f18-ref-"]').count() === 6, 'Reference results: 6 House A rows with a Check column');
  await pg.click('[data-testid="f18-level-foot"]');
  await pg.waitForSelector('[data-testid="f18-result"]', { timeout: 15000 });
  await pg.waitForTimeout(500);
  const g = await app(pg, () => ({ why: window.__wsApp.state.gantt && window.__wsApp.state.gantt.whyCol, cmp: window.__wsApp.state.gantt && window.__wsApp.state.gantt.showCompared, opened: window.__wsApp.opened.map(o => o[0]) }));
  ok(g.why === true && g.cmp === true && g.opened.includes('F53'), 'after Level now: the reason-of-delay column is on (fill reason of delay), the CPM ghost is on, the detailed schedule (F53) opened');
  await pg.click('[data-testid="f18-reset"]');
  await pg.click('[data-testid="tab-general"]');
  ok(!(await pg.isChecked('[data-testid="f18-o-detailed"]')), 'Reset to defaults puts the output toggles back');
  await pg.context().close();
  const pf = await page();
  await open(pf, 'F19');
  await pf.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // the unchanged General sections are folded (L-01 mock)
  ok(await pf.locator('[data-testid="f19-g1"]').count() === 1 && /82 wd/.test(await text(pf, '[data-testid="f19-g1-target"]')) && /502,094\.40/.test(await text(pf, '[data-testid="f19-g1-target"]')), 'F19 G1 checkpoint: target House A s1 82 wd, R$502,094.40 against this project');
  await pf.click('[data-testid="f19-det-run"]');
  await pf.waitForSelector('[data-testid="f19-det"] .c4-row', { timeout: 20000 });
  ok(/identical/.test(await text(pf, '[data-testid="f19-det"]')) && !/different/.test(await text(pf, '[data-testid="f19-det"]')), 'F19 determinism: CPM, AIRL and the seeded search identical on rerun');
  ok(await pf.locator('[data-testid="f19-fill-delay"]').isEnabled(), 'F19: Fill reason of delay is a live option');
  await pf.click('[data-testid="tab-reserves"]');
  await pf.fill('[data-testid="f19-rv-threshold"]', '16');
  ok(await app(pf, () => window.__wsApp.project.ext.F23.critical.hours === 16 && window.__wsApp.project.ext.F06.thresholdH === 16), 'F19 Reserves page: the critical threshold is the one value (F23) and the F06 record');
  await pf.click('[data-testid="f19-rv-unit-d"]');
  ok(await app(pf, () => window.__wsApp.project.ext.F06.unit === 'd'), 'F19 Reserves page: float units');
  await app(pf, () => { window.__wsApp.undo(); window.__wsApp.undo(); });
  await pf.click('[data-testid="tab-general"]');
  await pf.evaluate(() => { const o = document.querySelector('[data-testid="f19-other"]'); if (o) o.open = true; }); // back on General the unchanged sections are folded again
  await pf.click('[data-testid="f19-fill-delay"]');
  await pf.click('[data-testid="f19-reset"]');
  ok(await pf.isChecked('[data-testid="f19-fill-delay"]'), 'F19 Reset to defaults restores it (on)');
  await pf.context().close();
}

// ---------------------------------------------------------------- F44 levelling results
console.log('F44 levelling results');
{
  const pg = await page();
  await open(pg, 'F44');
  ok(await pg.isVisible('[data-testid="f44-none"]'), 'no levelled plan: says so');
  await pg.click('[data-testid="f44-level"]'); await pg.waitForSelector('[data-testid="f44-report"]', { timeout: 10000 });
  ok(/107/.test(await text(pg, '[data-testid="f44-k-dur"]')) && /CPM 93/.test(await text(pg, '[data-testid="f44-k-dur"]')), 'post-run report: 107 wd against CPM 93 wd');
  ok((await pg.$$('[data-testid^="f44-link-"]')).length === 5, 'five resource dependencies listed');
  ok(/Identical/.test(await text(pg, '[data-testid="f44-det"]')) && /RCP = CPM path/.test(await text(pg, '[data-testid="f44-unl"]')), 'determinism and unlimited-resource chips');
  ok(/held by A4/.test(await text(pg, '[data-testid="f44-delay-A5"]')), 'reason for delay: A5 held by A4');
  await pg.waitForFunction(() => {
    const text = document.querySelector('[data-testid="f44-invariants"]')?.textContent || '';
    return /j301_1 optimum 43 ok/.test(text) && /227 d ok/.test(text);
  }, null, { timeout: 25000 }).catch(() => {});
  const invariants = await text(pg, '[data-testid="f44-invariants"]');
  ok(/j301_1 optimum 43 ok/.test(invariants) && /227 d ok/.test(invariants), 'engine invariants: j301_1 43, j12051_2 227 d (' + invariants + ')');
  await shot(pg, 'F44');
  // cost split, XER column, Gantt layers (RCP highlight, resource links, CPM ghost)
  ok(/\d/.test(await text(pg, '[data-testid="f44-k-idle"]')) && /\//.test(await text(pg, '[data-testid="f44-k-idle"]')), 'post-run report: idle cost / LD split: ' + await text(pg, '[data-testid="f44-k-idle"]'));
  ok(await pg.locator('[data-testid^="f44-xer-"]').count() === 5, 'resource links table: an XER column');
  await pg.click('[data-testid="f44-ly-links"]');
  await app(pg, () => { window.__wsApp.setState({ tab: 'gantt' }); document.querySelector('[data-ws-harness]').style.display = 'none'; });
  await pg.waitForSelector('[data-testid="gt-bar-A9"]');
  const redBars = () => pg.evaluate(() => [...document.querySelectorAll('[data-bar]')].filter(bar => {
    const style = getComputedStyle(bar);
    return [style.boxShadow, style.backgroundColor, style.backgroundImage].some(color => color.includes('rgb(194, 65, 12)'));
  }).length);
  const rcpOn = await redBars();
  await app(pg, () => window.__wsApp.gtSet('rcpHighlight', false));
  await pg.waitForTimeout(400);
  const rcpOff = await redBars();
  ok(rcpOn > 0 && rcpOn !== rcpOff, 'the Gantt marks the resource critical path in red (' + rcpOn + ' bars) and the CPM critical path with it off (' + rcpOff + ')');
  ok(await pg.locator('svg path[stroke="#C2410C"][stroke-dasharray]').count() > 0 || await pg.locator('svg path[stroke="#7D5BA6"]').count() > 0, 'the resource links are drawn on the Gantt');
  await app(pg, () => { window.__wsApp.gtSet('rcpHighlight', true); window.__wsApp.setState({ tab: 'gantt' }); document.querySelector('[data-ws-harness]').style.display = ''; });
  const before = await app(pg, () => window.__wsApp.baseline.makespanWd);
  await pg.click('[data-testid="f44-store"]'); await pg.waitForTimeout(600);
  const st = await app(pg, () => ({ rl: window.__wsApp.project.activities.flatMap(a => a.preds.filter(p => p.rl)).length, wd: window.__wsApp.baseline.makespanWd }));
  ok(st.rl === 5 && st.wd > before, 'Add as logic links: 5 flagged FS links, the CPM now ' + st.wd + ' wd (was ' + before + ')');
  ok(await pg.isVisible('[data-testid="f44-stored"]'), 'the stored links stay listed without a levelled plan');
  await pg.click('[data-testid^="f44-stored-A4-A5"] button'); await pg.waitForTimeout(500);
  const dis = await app(pg, () => ({ rl: window.__wsApp.project.activities.flatMap(a => a.preds.filter(p => p.rl)).length, off: (window.__wsApp.project.ext.F44 || {}).disabled }));
  ok(dis.rl === 4 && dis.off && dis.off.length === 1, 'Disable A4 -> A5: 4 links left, listed as disabled');
  await pg.click('[data-testid^="f44-stored-A4-A5"] button'); await pg.waitForTimeout(500);
  ok(await app(pg, () => window.__wsApp.project.activities.flatMap(a => a.preds.filter(p => p.rl)).length) === 5, 'Enable puts it back');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(400);
  ok(await app(pg, () => window.__wsApp.project.activities.flatMap(a => a.preds.filter(p => p.rl)).length) === 4, 'Undo: one step back');
  await pg.context().close();
}

// ---------------------------------------------------------------- F41 levelling benchmark
console.log('F41 levelling benchmark vs Spider');
{
  const pg = await page();
  await open(pg, 'F41');
  await pg.waitForFunction(() => /PSPLIB 3\/4/.test(document.querySelector('[data-testid="f41-chip-psplib"]')?.textContent || ''), null, { timeout: 25000 }).catch(() => {});
  ok(/PASS/.test(await text(pg, '[data-testid="f41-res-syn-a"]')) && /PASS/.test(await text(pg, '[data-testid="f41-res-syn-b"]')), 'synthetic Spider RSC exports reproduced');
  ok(/PASS/.test(await text(pg, '[data-testid="f41-res-j120"]')) && /PASS/.test(await text(pg, '[data-testid="f41-res-j30"]')), 'PSPLIB rows pass (j301_1 43, j12051_2 227 d)');
  ok(/SKIP/.test(await text(pg, '[data-testid="f41-res-cf-s2-std"]')), 'House A SKIP without the file');
  ok(/goal met/.test(await text(pg, '[data-testid="f41-goal"]')), 'goal G2 met on the evaluated rows');
  // run controls, the suite chips, Run selected row, Replay best order, the Gantt overlay
  ok(await pg.locator('[data-testid="f41-effort"]').count() === 1 && await pg.locator('[data-testid="f41-seed"]').count() === 1 && await pg.locator('[data-testid="f41-stop"]').count() === 1, 'F41: Effort, Seed and Stop at bound controls');
  ok(await pg.locator('[data-testid^="f41-chip-"]').count() === 5 && /PSPLIB 3\/4/.test(await text(pg, '[data-testid="f41-chip-psplib"]')), 'F41: the five suite chips (PSPLIB 3/4, the warm-started row waits to be run)');
  await pg.selectOption('[data-testid="f41-effort"]', 'quick');
  await pg.fill('[data-testid="f41-seed"]', '12');
  ok(await app(pg, () => window.__wsApp.project.ext.F41.effort) === 'quick', 'the controls are saved on the project (ext.F41)');
  await pg.click('[data-testid="f41-row-j30"]');
  await pg.click('[data-testid="f41-run-row"]');
  await pg.waitForFunction(() => /best 43 d/.test((document.querySelector('[data-testid="f41"] .c4-sub') || {}).textContent || ''), null, { timeout: 30000 });
  ok(/stopped at the bound/.test(await text(pg, '[data-testid="f41"] .c4-sub')), 'Run selected row on j301_1: the search reaches 43 and stops at the bound: ' + await text(pg, '[data-testid="f41"] .c4-sub'));
  ok(await pg.locator('[data-testid="f41-last"]').count() === 1, 'the last run is stamped');
  await pg.click('[data-testid="f41-row-j120w"]');
  await pg.click('[data-testid="f41-run-row"]');
  await pg.waitForFunction(() => /PASS/.test((document.querySelector('[data-testid="f41-res-j120w"]') || {}).textContent || ''), null, { timeout: 60000 });
  ok(/PSPLIB 4\/4/.test(await text(pg, '[data-testid="f41-chip-psplib"]')), 'the warm-started j12051_2 search passes (at most 227 d): PSPLIB 4/4');
  await pg.click('[data-testid="f41-replay"]');
  await pg.waitForFunction(() => /replayed through plain airl\(\): 227 d/.test((document.querySelector('[data-testid="f41"] .c4-sub') || {}).textContent || ''), null, { timeout: 15000 });
  ok(/audit passed/.test(await text(pg, '[data-testid="f41"] .c4-sub')) && /Solvarium 227/.test(await text(pg, '[data-testid="f41-j120-ours"]')), 'Replay best order: 227 d, the audit passed');
  await pg.click('[data-testid="f41-overlay-open"]');
  await pg.waitForFunction(() => window.__wsApp.state.tab === 'gantt' && window.__wsApp.leveled, null, { timeout: 15000 });
  ok(await app(pg, () => window.__wsApp.state.gantt.showCompared === true && window.__wsApp.state.gantt.compareKey === 'baseline'), 'Open overlay on Gantt: the levelled plan with the CPM ghost');
  await app(pg, () => { window.__wsApp.setState({ tab: 'dash' }); });
  await pg.setInputFiles('[data-testid="f41-file"]', file('stand-in.json', benchSpiderFile(40, 5)));
  await pg.waitForTimeout(800);
  ok(!/SKIP/.test(await text(pg, '[data-testid="f41-res-cf-s2-std"]')), 'a loaded file is levelled and scored (s2 Standard row evaluated)');
  await shot(pg, 'F41');
  await pg.context().close();
}

// ---------------------------------------------------------------- F23 project properties
console.log('F23 project properties');
{
  const pg = await page();
  await open(pg, 'F23');
  ok(/\+12\.0 wd/.test(await text(pg, '[data-testid="f23-variance"]')), 'Riverside: target finish (working day 105) +12 wd against the CPM 93 wd');
  await pg.fill('[data-testid="f23-target"]', '2024-11-29');
  ok(/\+7\.0 wd/.test(await text(pg, '[data-testid="f23-variance"]')), 'target 29-Nov-24 = working day 100: +7 wd, live');
  const c0 = await text(pg, '[data-testid="f23-crit-count"]');
  await pg.fill('[data-testid="f23-crit-hours"]', '40');
  ok(c0 !== await text(pg, '[data-testid="f23-crit-count"]'), 'critical threshold 40 h: the live count changes (' + c0 + ' -> ' + await text(pg, '[data-testid="f23-crit-count"]') + ')');
  await pg.click('[data-testid="f23-save"]'); await pg.waitForTimeout(500);
  const sv = await app(pg, () => ({ dl: window.__wsApp.project.deadlineWd, crit: window.__wsApp.project.ext.F23.critical }));
  ok(sv.dl === 100 && sv.crit.hours === 40, 'Save: deadlineWd 100 on the project, threshold 40 h in the record');
  // the blocker: the value of this dialog is the one the Gantt, DCMA and Dashboard read
  const nChip = +(c0 === '' ? 0 : (await text(pg, '[data-testid="f23-crit-count"]')).match(/\d+/)[0]);
  const reads = await app(pg, () => { const a = window.__wsApp; return { gantt: a.critSet({ kind: 'cpm' }).size, dash: a.dashVals ? null : null }; });
  ok(reads.gantt === nChip, 'the Gantt critical set follows the F23 threshold: ' + reads.gantt + ' = the live count ' + nChip);
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  ok(await app(pg, () => window.__wsApp.project.deadlineWd) === 105, 'Undo: deadline back to 105');
  // the strip, the DCMA bands, the time units, the portfolio page and the per-risk re-band
  ok(await pg.locator('[data-testid^="f23-strip-"]').count() === 5 && /15/.test(await text(pg, '[data-testid="f23-strip-0"]')) && /16/.test(await text(pg, '[data-testid="f23-strip-8"]')), 'General: "if the limit were" shows 0 / 8 / 16 / 40 / 80 h with the counts (15, 16 ...)');
  ok(/\(/.test(await text(pg, '[data-testid="f23-user"]')), 'General: the current user and role are shown: ' + await text(pg, '[data-testid="f23-user"]'));
  await pg.click('[data-testid="tab-additional"]');
  ok(await pg.locator('[data-testid^="f23-dcma-"]').count() >= 8, 'Additional: the DCMA bands table lists ' + await pg.locator('[data-testid^="f23-dcma-"]').count() + ' metrics with pass, warn and now');
  await pg.fill('[data-testid="f23-u-ld"]', '16000'); await pg.fill('[data-testid="f23-u-daycost"]', '9000');
  await pg.click('[data-testid="f23-save"]'); await pg.waitForTimeout(500);
  ok(await app(pg, () => [window.__wsApp.project.penaltyPerDay, window.__wsApp.project.dayCost].join()) === '16000,9000', 'Additional: LDs per wd and day cost are edited here and committed (16,000 / 9,000)');
  await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300);
  await pg.click('[data-testid="tab-risks"]');
  await app(pg, () => window.__wsApp.setState(s => ({ an: { ...s.an, risk: { ...((s.an && s.an.risk) || {}), register: [{ id: 'R2', name: 'Piling rig breakdown', prob: 45, ml: 6 }, { id: 'R6', name: 'Design change MEP', prob: 85, ml: 25 }] } } })));
  await pg.fill('[data-testid="f23-risk-limits"] input >> nth=1', '6');
  await pg.getByTestId('f23-reband-R2').waitFor();
  ok(await pg.locator('[data-testid="f23-reband-R2"]').count() === 1 && /1 risks change band/.test(await text(pg, '[data-testid="f23-reband-changed"]')), 'Common risks: Average 8 -> 6 re-bands R2 (low -> average): ' + await text(pg, '[data-testid="f23-reband-changed"]'));
  await pg.click('[data-testid="tab-portfolio"]');
  await pg.fill('[data-testid="f23-prio"]', '60'); await pg.fill('[data-testid="f23-manager"]', 'J. Okafor');
  ok(await pg.locator('[data-testid="f23-pf-include"]').count() === 1 && await pg.locator('[data-testid="f23-pf-none"]').count() === 1, 'Portfolio: priority, manager, include / share / lock and the (empty) programme list');
  await pg.click('[data-testid="f23-member"]');
  await pg.click('[data-testid="f23-save"]'); await pg.waitForTimeout(300);
  // the demo project is not saved, so a reload would rebuild it: the report's own check runs in the page (the dev server serves the module)
  const pf = await pg.evaluate(async () => { const m = await import('/src/workspace/logic/calcReport.ts'); return m.checkAborts(window.__wsApp.project).aborts.map(a => a.rule); });
  ok(pf.includes('portfolioNoPortfolio'), 'a member flag without a portfolio is an abort of the calculation report');
  await open(pg, 'F23', { mode: 'new' });
  ok(/1 of 2/i.test(await text(pg, '[data-testid="f23-new"]')) && await pg.locator('[data-testid="f23-new-from"]').count() === 1, 'New project step 1 of 2: name, code, version, start from');
  await pg.click('[data-testid="f23-new-next"]');
  ok(/2 of 2/i.test(await text(pg, '[data-testid="f23-new"]')) && await pg.locator('[data-testid="f23-new-cal"]').count() === 1 && await pg.locator('[data-testid="f23-new-crit"]').count() === 1 && await pg.locator('[data-testid="f23-new-dur"]').count() === 1, 'step 2 of 2: data date, target, calendar, date-time format, critical if float, default duration');
  await pg.click('[data-testid="f23-new-back"]'); await pg.click('[data-testid="f23-new-next"]');
  await pg.click('[data-testid="f23-create"]');
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.code === 'SW001', null, { timeout: 10000 }).catch(() => {});
  const np = await app(pg, () => { const a = window.__wsApp; return { code: a._custom && a._custom.proj && a._custom.proj.code, n: a.project.activities.length, wbs: a.project.activities[0].wbs, dl: a.project.deadlineWd, start: a.state.startDate }; });
  ok(np.code === 'SW001' && np.n === 1 && np.wbs === 'Teste de Marcos Decisorios' && np.dl === 24 && np.start === '2010-05-31', 'New project: SW001 opens with a root phase, data date 31/05/2010, target = working day 24');
  await pg.waitForTimeout(500);
  ok(await pg.inputValue('[data-testid="f23-code"]') === 'SW001' && await pg.inputValue('[data-testid="f23-target"]') === '2010-07-01', 'the dialog follows the new project (code SW001, target 01/07/2010)');
  await shot(pg, 'F23');
  // a saved project: properties survive New Update and a reload
  await pg.fill('[data-testid="f23-crit-hours"]', '8');
  await pg.fill('[data-testid="f23-version"]', 'v1');
  await pg.click('[data-testid="f23-save"]'); await pg.waitForTimeout(600);
  await pg.getByTestId('version-picker-btn').click();
  await pg.getByTestId('picker-new-update').click();
  await pg.getByTestId('new-update-date').fill('2010-06-07');
  await pg.getByTestId('new-update-label').fill('Update 2');
  await pg.getByTestId('new-update-submit').click();
  await pg.getByTestId('version-picker-btn').getByText('Update 2', { exact: true }).waitFor();
  await open(pg, 'F23');
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj && window.__wsApp._custom.proj.code === 'SW001', null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
  const rl = await app(pg, () => ({
    hours: window.__wsApp.project.ext?.F23?.critical?.hours,
    deadline: window.__wsApp.project.deadlineWd,
    label: window.__wsApp._custom.proj.label,
  }));
  const hoursField = await pg.inputValue('[data-testid="f23-crit-hours"]');
  ok(rl.hours === 8 && rl.deadline === 24 && rl.label === 'Update 2' && hoursField === '8',
    'after New Update and a reload: threshold 8 h and the target are on the new version (' + JSON.stringify({ ...rl, hoursField }) + ')');
  // a changed data date on a saved version: Apply creates the next version and keeps the first
  const v0 = await app(pg, () => ({ n: (window.__wsApp.state.projRows.find(r => r.code === 'SW001') || { cutoffs: [] }).cutoffs.length, id: window.__wsApp._custom.proj.cutoffId }));
  await pg.fill('[data-testid="f23-data-date"]', '2010-06-14');
  ok(await pg.locator('[data-testid="f23-newver"]').count() === 1, 'a changed data date offers the next version');
  await pg.click('[data-testid="f23-save"]');
  await pg.waitForFunction((n) => window.__wsApp.state.projRows.find(r => r.code === 'SW001')?.cutoffs.length === n + 1, v0.n);
  const v1 = await app(pg, () => { const row = window.__wsApp.state.projRows.find(r => r.code === 'SW001'); return { n: row.cutoffs.length, id: window.__wsApp._custom.proj.cutoffId, dates: row.cutoffs.map(c => c.cutoff_date).sort() }; });
  ok(v1.n === v0.n + 1 && v1.id !== v0.id && v1.dates.includes('2010-06-14') && v1.dates.includes('2010-06-07') && v1.dates.includes('2010-05-31'), 'Apply: ' + v1.n + ' versions now (was ' + v0.n + '), the earlier ones keep their dates, the new one has 14/06/2010');
  await pg.context().close();
}

// ---------------------------------------------------------------- F25 performance monitor
console.log('F25 performance, capacity and determinism');
{
  const pg = await page();
  await open(pg, 'F25');
  await pg.click('[data-testid="f25-quick"]');
  await pg.waitForFunction(() => /within budget|over budget/.test((document.querySelector('[data-testid="f25-b-riverside"]') || {}).textContent || ''), null, { timeout: 60000 });
  ok(/within budget/.test(await text(pg, '[data-testid="f25-b-cpm10k"]')), 'CPM 10,000 activities within 1 s: ' + await text(pg, '[data-testid="f25-b-cpm10k"]'));
  await pg.click('[data-testid="f25-det-run"]');
  await pg.waitForFunction(() => /identical|differs/.test((document.querySelector('[data-testid="f25-det-mc"]') || {}).textContent || ''), null, { timeout: 30000 }).catch(() => {});
  ok(/identical/.test(await text(pg, '[data-testid="f25-det-search"]')) && /identical/.test(await text(pg, '[data-testid="f25-det-mc"]')), 'determinism: seeded search x5 and Monte Carlo on 1 vs 3 workers identical');
  await pg.click('[data-testid="f25-measure"]');
  await pg.waitForSelector('[data-testid="f25-rows"]', { timeout: 10000 });
  ok(/: (\d+) of 30 activities/.test(await text(pg, '[data-testid="f25-rows"]')) && !/: 0 of/.test(await text(pg, '[data-testid="f25-rows"]')), 'UI readout on the Gantt: ' + await text(pg, '[data-testid="f25-rows"]'));
  ok(await pg.locator('[data-testid="f25-trace"] rect').count() >= 30, 'F25: the frame-time trace chart of the last frames (' + await pg.locator('[data-testid="f25-trace"] rect').count() + ' bars)');
  // Monte Carlo run control: Cancel keeps the first n iterations
  await pg.fill('[data-testid="f25-mc-iters"]', '100000');
  await pg.click('[data-testid="f25-mc-start"]');
  await pg.waitForSelector('[data-testid="f25-mc-cancel"]');
  // Cancel before the first block is back answers 'cancelled before the first iteration' (mcPool): wait for progress, not a fixed 400 ms (worker start-up varies with load)
  await pg.waitForFunction(() => { const i = document.querySelector('[data-ws-harness] [data-testid="f25-mc-state"] .c4-bar i'); return i && parseFloat(i.style.width) > 0; }, null, { timeout: 20000 });
  await pg.click('[data-testid="f25-mc-cancel"]');
  await pg.waitForSelector('[data-testid="f25-mc-result"]', { timeout: 20000 });
  ok(/Cancelled: the first \d+ of 100000 iterations are kept/.test(await text(pg, '[data-testid="f25-mc-result"]')) || /Done/.test(await text(pg, '[data-testid="f25-mc-result"]')), 'F25 Monte Carlo: ' + await text(pg, '[data-testid="f25-mc-result"]'));
  await shot(pg, 'F25');
  await pg.context().close();
}

// ---------------------------------------------------------------- F25 footer calculation indicator and "Recalculate diagrams automatically"
console.log('F25 footer indicator and auto-recalc');
{
  const pg = await page();
  await open(pg, 'F25');
  const st = () => pg.getAttribute('[data-testid="ws-sb-calc"]', 'data-state');
  ok(await st() === 'idle' && /not calculated yet|calculated/.test(await text(pg, '[data-testid="ws-sb-calc"]')), 'the status bar has the calculation indicator, idle: ' + await text(pg, '[data-testid="ws-sb-calc"]'));
  // an edit with auto-recalc on is recalculated at once and stamped
  await app(pg, () => { const a = window.__wsApp; const p = a.project; window.__wsApi.commit({ ...p, activities: p.activities.map(x => (x.id === 'A2' ? { ...x, dur: x.dur + 1 } : x)) }, 'edit A2'); });
  await pg.waitForFunction(() => /calculated \d\d:\d\d:\d\d · CPM/.test(document.querySelector('[data-testid="ws-sb-calc"]').textContent));
  ok(true, 'auto-recalc on: the edit re-ran the CPM and the footer stamps it: ' + await text(pg, '[data-testid="ws-sb-calc"]'));
  // a long run: calculating with Cancel
  await pg.evaluate(() => { const so = window.setTimeout; window.__stOrig = so; window.setTimeout = (f, ms, ...a) => so(f, ms === 0 ? 700 : ms, ...a); });
  await pg.evaluate(() => window.__wsApi.open('F10'));
  await pg.waitForSelector('[data-testid="f10-cpm"]');
  await pg.dispatchEvent('[data-testid="f10-cpm"]', 'click'); // this report opens in the real dock under the harness overlay: no pointer hit-test
  await pg.waitForFunction(() => document.querySelector('[data-testid="ws-sb-calc"]').dataset.state === 'calculating');
  ok(/CPM · 30 act/.test(await text(pg, '[data-testid="ws-sb-calc"]')) && await pg.isVisible('[data-testid="ws-sb-calc-cancel"]'), 'calculating: ' + await text(pg, '[data-testid="ws-sb-calc"]'));
  await pg.click('[data-testid="ws-sb-calc-cancel"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="ws-sb-calc"]').dataset.state === 'idle', null, { timeout: 5000 });
  ok(true, 'Cancel in the footer stops the run');
  await pg.evaluate(() => { window.setTimeout = window.__stOrig; });
  // auto-recalc off: the edit is flagged, the diagrams keep the last calculation, running the CPM brings them up to date
  await pg.click('[data-testid="ws-sb-auto"]');
  ok(await app(pg, () => window.__wsApp.project.ext.F23.autoRecalc === false), 'the auto-recalc chip switches the project flag (ext.F23.autoRecalc) off');
  await app(pg, () => { const a = window.__wsApp; const p = a.project; window.__wsApi.commit({ ...p, activities: p.activities.map(x => (x.id === 'A2' ? { ...x, dur: x.dur + 2 } : x)) }, 'edit A2 again'); });
  await pg.waitForFunction(() => document.querySelector('[data-testid="ws-sb-calc"]').dataset.state === 'edited');
  ok(/edited · auto-recalc off · click to run F9/.test(await text(pg, '[data-testid="ws-sb-calc"]')), 'auto-recalc off: the footer says "' + await text(pg, '[data-testid="ws-sb-calc"]') + '"');
  const dur0 = await app(pg, () => window.__wsApp._calcSnap.project.activities.find(a => a.id === 'A2').dur), dur1 = await app(pg, () => window.__wsApp.project.activities.find(a => a.id === 'A2').dur);
  ok(dur1 === dur0 + 2, 'the diagrams hold the project as it was at the last calculation (A2 ' + dur0 + ' wd), the schedule has ' + dur1);
  await pg.click('[data-testid="ws-sb-calc"]');
  await pg.waitForFunction(() => document.querySelector('[data-testid="ws-sb-calc"]').dataset.state === 'idle' && !window.__wsApp._calcSnap, null, { timeout: 8000 });
  ok(true, 'a click on the indicator runs the CPM: idle again, the diagrams are up to date');
  await pg.click('[data-testid="ws-sb-auto"]');
  ok(await app(pg, () => window.__wsApp.project.ext.F23.autoRecalc === true), 'switching auto-recalc on again');
  await pg.context().close();
}

ok(!errors.length, 'no page errors' + (errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''));
await browser.close();
console.log(fails ? `\ntest-ws-c04-ui: ${fails} FAILED` : '\ntest-ws-c04-ui: all passed');
if (fails) process.exit(1);
