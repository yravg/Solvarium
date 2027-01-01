// UI smoke of cluster c09 (F66 Monte Carlo, F43 targets, F60 three scenarios, F63 buffers and trends) in the workspace dev harness (dev server, UI_URL).
// The reference project is the A20 SDPM example (O/ML/P = 12/19/35 working days, hand-computed in scripts/test-ws-c09.mjs), created as a saved project
// so Save version and a reload are real. Drives: a seeded run and its numbers, Risk menu actions with their report and Undo, the confirm before
// deleting results, the refusal of a version from another project, targets fixed and carried to buffers, critical schedule applied / copied, trends.
//
// Usage: npx vite --port 33119 & UI_URL=http://localhost:33119 node scripts/test-ws-c09-ui.mjs   (SHOTS=<dir> saves a screenshot per window)
import { chromium } from 'playwright';
import { a20Project } from '../src/workspace/logic/riskScenarios.ts';
import { targetRows, probOfValue, fixTargets, bufferState } from '../src/workspace/logic/riskTargets.ts';

const f2 = (x) => (x == null ? '—' : (Math.round(x * 100) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const BASE = process.env.UI_URL || 'http://localhost:33033';
const SHOTS = process.env.SHOTS || '';
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };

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
const app = (pg, fn, arg) => pg.evaluate(fn, arg);
const shot = async (pg, name) => { if (SHOTS) await pg.screenshot({ path: SHOTS + '/' + name + '.png' }); };
const fill = async (pg, id, v) => { const l = pg.locator(sel(id)).first(); await l.fill(String(v)); await l.press('Enter'); await pg.waitForTimeout(250); };

/** Open one window in the harness over the A20 example (a saved project, open as its latest version). */
async function open(pg, fid, { a20 = true } = {}) {
  await pg.goto(BASE + '/ws-harness.html?f=' + fid);
  await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  if (a20) {
    await app(pg, async () => {
      const m = await import('/src/workspace/logic/riskScenarios.ts');
      const a = window.__wsApp, p = await a.projApi.createProject({ project: m.a20Project(), name: 'A20 SDPM example', startDate: '2009-07-16', cutoff_date: '2009-07-16' });
      const rows = await a.projLoad();
      await a.projGo(rows.find(r => r.id === p.id));
    });
    await pg.waitForFunction(() => window.__wsApp.project && window.__wsApp.project.key === 'a20' || (window.__wsApp.project && window.__wsApp.project.activities.length === 5), null, { timeout: 20000 });
  }
  await pg.waitForTimeout(500);
}
const click = async (pg, id) => { await pg.locator(sel(id)).first().click(); await pg.waitForTimeout(250); };
const tab = async (pg, label) => { await pg.locator('.c4 [role="tab"], .c4 button').filter({ hasText: new RegExp('^' + label + '$') }).first().click(); await pg.waitForTimeout(250); };
const ext = (pg, id) => app(pg, (k) => JSON.parse(JSON.stringify(window.__wsApp.project.ext && window.__wsApp.project.ext[k] || null)), id);
const undo = async (pg) => { await app(pg, () => window.__wsApp.undo()); await pg.waitForTimeout(300); };
const saveReload = async (pg, fid) => {
  await app(pg, () => window.__wsApp.projSaveVersion(window.__wsApp._custom.proj.cutoffId)); await pg.waitForTimeout(900);
  await pg.reload(); await pg.waitForSelector('[data-ws-harness] .c4', { timeout: 30000 });
  await pg.waitForFunction(() => window.__wsApp._custom && window.__wsApp._custom.proj, null, { timeout: 15000 }).catch(() => {});
  await pg.waitForTimeout(600);
};

// ---------------------------------------------------------------- F66 Monte Carlo
console.log('F66 Monte Carlo');
{
  const pg = await page();
  await open(pg, 'F66');
  ok(await pg.locator(sel('f66')).count() === 1, 'the window opens over the A20 project');
  await click(pg, 'f66-run');
  await pg.waitForSelector(sel('f66-stamp'), { timeout: 60000 }); await shot(pg, 'F66');
  const st = await text(pg, 'f66-stamp');
  ok(/Seed 42/.test(st) && /iterations/.test(st), 'results carry the seed and the iteration count: ' + st);
  const run1 = await ext(pg, 'F66');
  ok(run1 && run1.runs && run1.runs.length === 1, 'the run is stored in the project');
  const p50 = run1.runs[0].p[50], p80 = run1.runs[0].p[80];
  ok(p50 > 0 && p80 >= p50, 'P50 ' + p50 + ' <= P80 ' + p80);
  // T-03 round 2: the real run is also published into an.risk, which F09 (P50 / P80 / Prob. term, risk modifier values) reads
  const pub = await app(pg, () => { const r = window.__wsApp.state.an && window.__wsApp.state.an.risk; return r && r.result ? { n: r.result.iterations, src: r.result.stamp && r.result.stamp.source, tracked: r.result.tracked.length, running: r.running || null } : null; });
  ok(pub && pub.n > 0 && pub.src === 'F66' && pub.tracked > 0 && !pub.running, 'the F66 run is published to an.risk.result for F09: ' + JSON.stringify(pub));
  await click(pg, 'f66-run'); await pg.waitForTimeout(1500);
  const run2 = await ext(pg, 'F66');
  ok(run2.runs.length === 2 && run2.runs[1].fingerprint === run2.runs[0].fingerprint, 'the same seed gives the same fingerprint again');
  await tab(pg, 'Tornado');
  ok(await pg.locator(sel('f66-tornado')).count() === 1, 'tornado is drawn');
  await tab(pg, 'Risk Gantt');
  ok(await pg.locator(sel('f66-gantt')).count() === 1, 'risk Gantt is drawn');
  await tab(pg, 'Common risks');
  ok(await pg.locator(sel('f66-common')).count() === 1 && await pg.locator(sel('f66-lim-upper')).count() === 1, 'common risks panel with limits');
  await tab(pg, 'Data');
  ok(/seed42|seed-42|42/.test(await text(pg, 'f66-csvname')), 'the CSV file name carries the seed: ' + await text(pg, 'f66-csvname'));
  const dl = pg.waitForEvent('download');
  await click(pg, 'f66-csv');
  const name = (await dl).suggestedFilename();
  ok(/42/.test(name) && /\.csv$/.test(name), 'CSV downloads as ' + name);
  await tab(pg, 'Risk analysis views');
  ok(await pg.locator('[data-testid^="f66-view-"]').count() === 11, 'View > Risk analysis lists 11 entries');
  // setup edits: one Undo step each, kept by Save version and a reload
  await tab(pg, 'Setup');
  await fill(pg, 'f66-iter', 1000); await fill(pg, 'f66-seed', 7);
  await fill(pg, 'f66-seed', 9);
  ok((await ext(pg, 'F66')).seed === 9, 'seed edit is stored');
  await undo(pg);
  ok((await ext(pg, 'F66')).seed === 7 && (await ext(pg, 'F66')).iterations === 1000, 'Undo takes back one edit only (seed 9 -> 7, iterations stay 1000)');
  await click(pg, 'f66-run');
  await pg.waitForSelector(sel('f66-crit-A1'), { timeout: 60000 });
  ok(/^1,000 of 1,000 = 1\.000$/.test((await text(pg, 'f66-crit-A1')).replace(/^A1 .*?(1,000)/, '$1')), 'criticality reads "n of N = share": ' + await text(pg, 'f66-crit-A1'));
  await saveReload(pg, 'F66');
  const kept = await ext(pg, 'F66');
  ok(kept && kept.seed === 7 && kept.iterations === 1000 && kept.runs.length >= 1, 'seed, iterations and the run survive Save version and reload');
  // Risk menu: set project values P80 with its report, one Undo step
  const before = await app(pg, () => window.__wsApp.project.activities.map(a => a.dur).join());
  await click(pg, 'f66-menu');
  await pg.selectOption(sel('f66-pv') + ' select, select' + sel('f66-pv'), '80').catch(() => {});
  await click(pg, 'f66-setvalues');
  const rep = await text(pg, 'f66-report');
  ok(/durations changed, e\.g\./.test(rep), 'Set project values reports: ' + rep);
  const after = await app(pg, () => window.__wsApp.project.activities.map(a => a.dur).join());
  ok(after !== before, 'durations moved: ' + before + ' -> ' + after);
  await undo(pg);
  ok(await app(pg, () => window.__wsApp.project.activities.map(a => a.dur).join()) === before, 'one Undo restores every duration');
  await tab(pg, 'Results');
  // delete risk results asks first
  await click(pg, 'f66-menu').catch(() => {});
  if (!(await pg.locator(sel('f66-delete')).isVisible().catch(() => false))) await click(pg, 'f66-menu');
  await click(pg, 'f66-delete');
  ok(await pg.locator(sel('f66-confirm')).count() === 1, 'Delete risk results asks for a confirmation');
  ok((await ext(pg, 'F66')).runs.length >= 1, 'nothing deleted before the confirmation');
  await click(pg, 'f66-confirm-yes');
  ok(((await ext(pg, 'F66')).runs || []).length === 0, 'confirmed: the results are gone');
  await pg.context().close();
}

// ---------------------------------------------------------------- F43 targets
console.log('F43 Analyze risks');
{
  const pg = await page();
  await open(pg, 'F43');
  const rows0 = targetRows(a20Project(), { prob: 75, probs: {}, model: 'spider', base: 'ml' }), P = rows0[0];
  ok(await pg.locator(sel('f43-prob')).inputValue() === '75', 'required probability defaults to 75');
  ok(await text(pg, 'f43-ft-project') === f2(P.finish.target), 'Finish [Target] at 75 % = ' + f2(P.finish.target) + ' wd');
  ok(await text(pg, 'f43-ct-project') === f2(P.cost.target), 'Total Cost [Target] at 75 % = ' + f2(P.cost.target));
  await fill(pg, 'f43-prob', 90);
  const R90 = targetRows(a20Project(), { prob: 90, probs: {}, model: 'spider', base: 'ml' })[0];
  ok(await text(pg, 'f43-ft-project') === f2(R90.finish.target) && R90.finish.target > P.finish.target, 'a higher probability gives a later target: ' + f2(R90.finish.target));
  ok((await ext(pg, 'F43')).prob === 90, 'the probability is stored in the project');
  await undo(pg);
  ok(await text(pg, 'f43-ft-project') === f2(P.finish.target), 'one Undo goes back to 75 %');
  await fill(pg, 'f43-p-project', 50);
  ok((await ext(pg, 'F43')).probs.project === 50, 'a parameter keeps its own probability');
  await tab(pg, 'Value to %');
  await fill(pg, 'f43-vf', 23);
  ok(await text(pg, 'f43-vf-p') === f2(probOfValue(rows0[0], 'finish', 23, 'spider')) + ' %', 'value 23 wd to % = ' + await text(pg, 'f43-vf-p'));
  await fill(pg, 'f43-vc', P.cost.target);
  ok(/^\d+\.\d\d %$/.test(await text(pg, 'f43-vc-p')), 'cost value to %: ' + await text(pg, 'f43-vc-p'));
  await tab(pg, 'Curve model');
  ok(/No curve reproduces/.test(await text(pg, 'f43-statement')), 'the page says no curve reproduces the published points');
  ok(await pg.locator(sel('f43-ref-published')).count() === 1 && /not compared/.test(await text(pg, 'f43-ref-lognormal')), 'comparison table: Spider row, lognormal not compared');
  await tab(pg, 'Targets');
  await click(pg, 'f43-fix');
  const fx = await ext(pg, 'F63');
  ok(fx && fx.fixed && fx.fixed.targets.project && fx.fixed.prob === 75, 'Fix targets writes them for the buffers (F63)');
  await undo(pg);
  ok(!(await ext(pg, 'F63')) || !(await ext(pg, 'F63')).fixed, 'one Undo takes the fix back');
  await tab(pg, 'Export');
  for (const [id, re] of [['f43-csv', /targets\.csv$/], ['f43-md', /targets\.md$/], ['f43-xlsx', /targets\.xlsx$/]]) {
    const dl = pg.waitForEvent('download'); await click(pg, id);
    const n = (await dl).suggestedFilename(); ok(re.test(n), 'export ' + n);
  }
  await saveReload(pg, 'F43');
  ok((await ext(pg, 'F43')).probs.project === 50, 'targets setup survives Save version and reload');
  await shot(pg, 'F43');
  await pg.context().close();
}

// ---------------------------------------------------------------- F63 buffers and trends
console.log('F63 Targets, buffers and trends');
{
  const pg = await page();
  await open(pg, 'F63');
  const exp = fixTargets(a20Project(), { prob: 75 });
  await tab(pg, 'Buffers');
  ok(await pg.locator(sel('f63-nofixed')).count() === 1, 'buffers need fixed targets first');
  await click(pg, 'f63-fix');
  ok(/75/.test(await text(pg, 'f63-fixed-chip')), 'fixed chip: ' + await text(pg, 'f63-fixed-chip'));
  ok((await ext(pg, 'F63')).fixed.targets.project.finish === exp.targets.project.finish, 'the fixed finish target equals the logic value');
  await tab(pg, 'Buffers');
  ok((await text(pg, 'f63-tbuf')).includes(f2(exp.targets.project.finish - exp.targets.project.finishPlan)), 'time buffer = target - plan: ' + await text(pg, 'f63-tbuf'));
  ok(/0\.00 %/.test(await text(pg, 'f63-st-project')), 'nothing consumed yet');
  // two edits of A2: consumption follows
  const edit = (d) => app(pg, (dur) => { const p = JSON.parse(JSON.stringify(window.__wsApi.project())); p.activities.find(a => a.id === 'A2').dur = dur; window.__wsApi.commit(p, 'edit A2'); }, d);
  await edit(10); await pg.waitForTimeout(400);
  const p10 = a20Project(); p10.activities.find(a => a.id === 'A2').dur = 10;
  const b10 = bufferState(exp, p10).finish;
  ok((await text(pg, 'f63-st-project')).includes(f2(b10.consumed) + ' %') && b10.state === 'watch', 'A2 6 -> 10 wd: ' + f2(b10.consumed) + ' % consumed, state watch: ' + await text(pg, 'f63-st-project'));
  await undo(pg);
  ok(/0\.00 %/.test(await text(pg, 'f63-st-project')), 'Undo brings the buffer back');
  // critical schedule
  await tab(pg, 'Critical schedule');
  ok(await pg.locator(sel('f63-target')).count() === 1 && await pg.locator(sel('f63-cs-A5')).count() === 1, 'critical schedule lists the activities with the target');
  const act0 = await app(pg, () => JSON.stringify(window.__wsApi.project().activities));
  await click(pg, 'f63-apply');
  ok(await app(pg, () => window.__wsApi.project().activities.filter(a => a.cstr && a.cstr.type === 'FNLT').length) === 5, 'Apply target finish dates: every activity gets an FNLT');
  await undo(pg);
  ok(await app(pg, () => JSON.stringify(window.__wsApi.project().activities)) === act0, 'one Undo takes all of it back');
  const n0 = await app(pg, () => window.__wsApp.state.projRows.length);
  await click(pg, 'f63-copy'); await pg.waitForTimeout(800);
  ok(await app(pg, () => window.__wsApp.state.projRows.length) === n0 + 1, 'Copy as new project adds a project');
  ok(await app(pg, () => window.__wsApi.project().activities.every(a => !a.cstr)), 'the open project is untouched by the copy');
  // trends
  await tab(pg, 'Trends');
  ok(await pg.locator(sel('f63-notrend')).count() === 1, 'no trend yet');
  await click(pg, 'f63-addpoint');
  ok(((await ext(pg, 'F63')).trends || []).length === 1, 'Add point stores one trend point');
  await undo(pg);
  ok(((await ext(pg, 'F63')).trends || []).length === 0, 'one Undo removes it');
  await app(pg, async () => {
    const a = window.__wsApp;
    if (!await a.projNewUpdate(a._custom.proj.cutoffId)) throw new Error('Could not create the second trend update');
  });
  await pg.reload();
  await pg.waitForFunction(() => window.__wsApp?.projActive?.()?.project.cutoffs.length === 2);
  await tab(pg, 'Trends');
  await click(pg, 'f63-recreate');
  await pg.getByTestId('f63-msg').filter({ hasText: 'Re-created 2 trend points' }).waitFor();
  const nVer = await app(pg, () => { const c = window.__wsApp._custom.proj; return window.__wsApp.state.projRows.find(r => r.id === c.id).cutoffs.length; });
  ok(((await ext(pg, 'F63')).trends || []).length === nVer && nVer >= 2, 'Re-create trends gives one point per saved version (' + nVer + ')');
  ok(await pg.locator(sel('f63-chart')).count() === 1 && await pg.locator(sel('f63-ro')).count() >= 1, 'chart and read-outs shown');
  await tab(pg, 'Export');
  const dl = pg.waitForEvent('download'); await click(pg, 'f63-csv'); ok(/buffers\.csv$/.test((await dl).suggestedFilename()), 'export CSV');
  await saveReload(pg, 'F63');
  const kept = await ext(pg, 'F63');
  ok(kept && kept.fixed && kept.trends.length >= 2, 'fixed targets and trends survive Save version and reload');
  await tab(pg, 'Trends'); await shot(pg, 'F63');
  await pg.context().close();
}

// ---------------------------------------------------------------- F60 three scenarios
console.log('F60 Three scenarios');
{
  const pg = await page();
  await open(pg, 'F60');
  ok(await pg.locator('[data-testid^="f60-row-"]').count() === 3, 'settings: three rows (version, storage, Clear, Select)');
  await tab(pg, 'Results');
  ok([await text(pg, 'f60-wd-opt'), await text(pg, 'f60-wd-exp'), await text(pg, 'f60-wd-pes')].join() === '12,19,35', 'side by side: optimistic 12, expected 19, pessimistic 35 wd');
  const P = targetRows(a20Project(), { prob: 75, probs: {}, model: 'spider', base: 'ml' })[0];
  ok((await text(pg, 'f60-goal-finish')).includes(f2(P.finish.target)), 'goal summary at 75 % shows the finish target ' + f2(P.finish.target));
  await tab(pg, 'Edit values');
  await fill(pg, 'f60-d-opt-A2', 2);
  ok((await ext(pg, 'F60')).opt.durs.A2 === 2, 'an optimistic duration is stored');
  await undo(pg);
  ok((await ext(pg, 'F60')).opt.durs.A2 === 4, 'one Undo takes it back to the optimistic 4');
  await fill(pg, 'f60-add-id', 'X1'); await fill(pg, 'f60-add-dur', 2); await fill(pg, 'f60-add-preds', 'A5');
  await click(pg, 'f60-add-go');
  ok((await ext(pg, 'F60')).opt.add.length === 1, 'an activity only in the optimistic version');
  await tab(pg, 'Results');
  ok(await pg.locator(sel('f60-only-X1')).count() === 1 && await text(pg, 'f60-wd-opt') === '14', 'it is flagged as existing only in some versions and lengthens that scenario (14 wd)');
  await tab(pg, 'Settings');
  await click(pg, 'f60-gen-go');
  ok(/4 activities/.test(await text(pg, 'f60-msg')), 'generate from factors: ' + await text(pg, 'f60-msg'));
  await undo(pg);
  // Save as scenario: CODE_opt / CODE_exp / CODE_pes
  const code = await pg.locator(sel('f60-code')).inputValue();
  await click(pg, 'f60-saveas'); await pg.waitForSelector(sel('f60-msg'), { timeout: 15000 });
  const labels = await app(pg, () => { const c = window.__wsApp._custom.proj; return window.__wsApp.state.projRows.find(r => r.id === c.id).cutoffs.map(x => x.label); });
  ok([code + '_opt', code + '_exp', code + '_pes'].every(l => labels.includes(l)), 'three saved versions ' + code + '_opt / _exp / _pes: ' + labels.join(', '));
  ok(Object.keys((await ext(pg, 'F60')).versions).sort().join() === 'exp,opt,pes', 'the scenario rows are bound to them');
  // a version of another project is refused
  const other = await app(pg, async () => { const m = await import('/src/workspace/logic/riskScenarios.ts'); const a = window.__wsApp, p = await a.projApi.createProject({ project: m.a20Project(), name: 'Other project', startDate: '2009-07-16', cutoff_date: '2009-07-16' }); const rows = await a.projLoad(); return rows.find(r => r.id === p.id).cutoffs[0].id; });
  await pg.waitForTimeout(400);
  const bound = (await ext(pg, 'F60')).versions.opt;
  await pg.selectOption(sel('f60-select-opt'), String(other)); await pg.waitForTimeout(300);
  ok(/belongs to project/.test(await text(pg, 'f60-refuse')), 'refused: ' + await text(pg, 'f60-refuse'));
  ok((await ext(pg, 'F60')).versions.opt === bound, 'the binding did not change');
  await click(pg, 'f60-clear-opt');
  ok(!(await ext(pg, 'F60')).versions.opt, 'Clear unbinds the row');
  await saveReload(pg, 'F60');
  ok((await ext(pg, 'F60')).versions.exp != null, 'bindings survive Save version and reload');
  await shot(pg, 'F60');
  await pg.context().close();
}
{
  const pg = await page();
  await open(pg, 'F60');
  // version 1 has no actuals; version 2 has A1 complete: synchronize version 1 from version 2
  await app(pg, () => { const p = JSON.parse(JSON.stringify(window.__wsApi.project())); Object.assign(p.activities.find(a => a.id === 'A1'), { status: 'Complete', actStart: 0, actFinish: 3, remain: 0 }); window.__wsApi.commit(p, 'A1 done'); });
  const v1 = await app(pg, () => window.__wsApp._custom.proj.cutoffId);
  const v2 = await app(pg, async (id) => (await window.__wsApp.projNewUpdate(id)).id, v1);
  await app(pg, async (c) => { const a = window.__wsApp, row = a.state.projRows.find(r => r.id === a._custom.proj.id); await a.projGo(row, c); }, v1);
  ok(await app(pg, () => window.__wsApi.project().activities.find(a => a.id === 'A1').status) !== 'Complete', 'version 1 is open without actuals');
  await pg.selectOption(sel('f60-sync-src'), String(v2));
  // default: the actuals go into NEW Opt and Pess versions; the open version is not changed
  await click(pg, 'f60-sync-go'); await pg.waitForTimeout(1200);
  ok(/Created .*_opt Update 1, .*_pes Update 1 as new versions/.test(await text(pg, 'f60-msg')), 'Synchronize writes new Opt / Pess versions: ' + await text(pg, 'f60-msg'));
  ok(await app(pg, () => window.__wsApi.project().activities.find(a => a.id === 'A1').status) !== 'Complete', 'the open version is not changed');
  ok(/dataDate|Data date/i.test(await text(pg, 'f60-sync-report')) && /A1/.test(await text(pg, 'f60-sync-report')), 'the report table lists the data date and A1 with the versions it went to');
  const nv = await app(pg, async () => { const e = window.__wsApi.ext('F60').versions, a = window.__wsApp; const o = await a.projApi.loadVersion(e.opt), q = await a.projApi.loadVersion(e.pes); return [o.project.activities.find(x => x.id === 'A1').status, q.project.activities.find(x => x.id === 'A1').status, o.project.activities.find(x => x.id === 'A2').dur, q.project.activities.find(x => x.id === 'A2').dur]; });
  ok(nv[0] === 'Complete' && nv[1] === 'Complete', 'A1 is complete in both new versions');
  // the earlier behaviour stays as an option
  await click(pg, 'f60-sync-to-open'); await click(pg, 'f60-sync-go'); await pg.waitForTimeout(500);
  ok(/Copied actuals for 1 activities \(A1/.test(await text(pg, 'f60-msg')), 'Synchronize actual data reports what it copied: ' + await text(pg, 'f60-msg'));
  ok(await app(pg, () => window.__wsApi.project().activities.find(a => a.id === 'A1').status) === 'Complete', 'the actuals are in the open version');
  await undo(pg);
  ok(await app(pg, () => window.__wsApi.project().activities.find(a => a.id === 'A1').status) !== 'Complete', 'one Undo takes the synchronisation back');
  await pg.context().close();
}

console.log('F60 Risk menu, books; F43 picker; F63 buffer table; F66 setup parts');
{
  const pg = await page();
  await open(pg, 'F60');
  await app(pg, () => { window.__opened = []; window.__wsApp.wsOpen = (id, props) => window.__opened.push([id, props]); });
  await click(pg, 'f60-menu');
  ok(await pg.locator('[data-testid^="f60-menu-"]:not([data-testid="f60-menu-list"])').count() === 6, 'the Risk menu lists six entries');
  await click(pg, 'f60-menu-success');
  ok(JSON.stringify(await app(pg, () => window.__opened.at(-1))) === JSON.stringify(['F43', { tab: 'value' }]), 'Success probability opens the value page of Analyze risks');
  await click(pg, 'f60-menu'); await click(pg, 'f60-menu-delete');
  ok(JSON.stringify(await app(pg, () => window.__opened.at(-1))) === JSON.stringify(['F66', { tab: 'setup', menu: 'delete' }]), 'Delete results opens the confirm step of the Monte Carlo window');
  await pg.keyboard.press('Control+,');
  ok((await app(pg, () => window.__opened.at(-1)))[0] === 'F66', 'Ctrl+, opens Settings');
  await pg.keyboard.press('Control+r'); await pg.waitForTimeout(200);
  ok((await app(pg, () => window.__opened.at(-1)))[0] === 'F43' && await app(pg, () => true), 'Ctrl+R opens Analyze risks (and does not reload the page)');
  await click(pg, 'f60-menu'); await click(pg, 'f60-menu-sync');
  ok(await pg.locator(sel('f60-sync')).isVisible(), 'Synchronize shows the synchronize section');
  // generate from books: multiplier on the day grid
  await fill(pg, 'f60-bk-mult-opt', 0.5); await fill(pg, 'f60-bk-mult-pes', 2);
  ok(/Optimistic \d+ -> \d+ wd/.test(await text(pg, 'f60-bk-preview')), 'the preview shows one activity before -> after: ' + await text(pg, 'f60-bk-preview'));
  await click(pg, 'f60-bk-go'); await pg.waitForTimeout(400);
  ok(/Generated: 5 optimistic and 5 pessimistic/.test(await text(pg, 'f60-msg')), 'Generate three versions from the multipliers: ' + await text(pg, 'f60-msg'));
  await click(pg, 'tab-results');
  ok(await text(pg, 'f60-wd-opt') === '10' && await text(pg, 'f60-wd-pes') === '38', 'A20 x 0.5 / x 2: finish 10 and 38 wd (A1 2 + A3 4 + A2 3 + A5 1; 8 + 14 + 12 + 4)');
  ok(/works to the optimistic plan/.test(await text(pg, 'f60-goalsum-line')) && /^\d+ wd/.test(await text(pg, 'f60-gs-time')), 'goal summary: buffers ML - OPT and PES - ML');
  ok(/^\(-?\+?/.test('') || (await text(pg, 'f60-dwd-pes')).includes('+19'), 'pessimistic is +19 wd against the most likely');
  // P2: a cost factor sets the pessimistic resource rate (EQ 400 x 1.5 = 600): cost 44 act-days x 600 = 26,400 against 22 x 400 = 8,800 ML, delta 17,600
  await click(pg, 'tab-settings'); await fill(pg, 'f60-bk-cost-pes', 1.5); await click(pg, 'f60-bk-go'); await click(pg, 'tab-results');
  ok(await app(pg, () => window.__wsApp.project.ext.F60.pes.rates.EQ === 600) && /17,600/.test(await text(pg, 'f60-dcost-pes')) && await text(pg, 'f60-dcost-exp') === '', 'cost factor 1.5: pessimistic rate 600 and cost +17,600 against the most likely: ' + await text(pg, 'f60-dcost-pes'));
  await pg.context().close();

  const pf = await page();
  await open(pf, 'F43');
  await click(pf, 'tab-analyze');
  ok(await pf.locator(sel('f43-picker')).isVisible() && await pf.locator(sel('f43-chosen-dur_cum')).count() === 1, 'the picker and the chosen list (Duration [Cumulative], Finish, Total Cost) show');
  await click(pf, 'f43-add-start');
  ok(await pf.locator(sel('f43-chosen-start')).count() === 1, 'Start is added to the chosen list');
  ok(await pf.locator(sel('f43-cp-start')).inputValue() === '75', 'a new parameter starts at 75 %');
  await pf.selectOption(sel('f43-groups'), 'materials');
  ok(await pf.locator('[data-testid^="f43-item-"]').count() === 0, 'a group with no items for the project is empty');
  await pf.selectOption(sel('f43-groups'), 'all');
  await click(pf, 'f43-run'); await pf.waitForTimeout(300);
  ok(await pf.locator(sel('f43-res-project')).count() === 1 && await pf.locator(sel('f43-report')).count() === 1, 'Analyze risks shows the results table and the calculation report');
  await click(pf, 'f43-sw-report'); await pf.waitForTimeout(250);
  ok(await pf.locator(sel('f43-report')).count() === 0, 'the Show calculation report switch hides the report');
  await click(pf, 'f43-sw-before'); await pf.waitForTimeout(250);
  ok(await app(pf, () => !!window.__wsApi.ext('F43').showBefore), 'Show this window before risk analysis is saved with the project');
  await pf.context().close();

  const pb = await page();
  await open(pb, 'F63');
  await click(pb, 'tab-table');
  ok(await pb.locator(sel('f63-table')).isVisible() && await pb.locator('[data-testid^="f63-tb-act:"]').count() === 5, 'the buffer table lists every activity');
  ok(/^\d/.test(await text(pb, 'f63-tb-res-project')) && await text(pb, 'f63-tb-share-act:A4') === '—', 'the project reserve shows; a non-critical activity has no share');
  await pb.context().close();

  const pm = await page();
  await open(pm, 'F66');
  await click(pm, 'f66-defaults'); await pm.waitForTimeout(250);
  ok(/Run 10,000/.test(await text(pm, 'f66-run')), 'the Run button names the iteration count');
  await pm.selectOption(sel('f66-fd-volume'), 'logn'); await pm.waitForTimeout(250);
  ok(await app(pm, () => window.__wsApi.ext('F66').fieldDist.volume) === 'logn', 'the Volume distribution is kept with the setup');
  ok(!/not available/i.test(await pm.innerText(sel('f66-setup'))), 'the RCS mode text does not say it is not available');
  await pm.keyboard.press('F8'); ok(await pm.locator(sel('f66-fields')).isVisible(), 'F8 shows Setup');
  await pm.context().close();
}

console.log(errors.length ? '\npage errors:\n  ' + errors.join('\n  ') : '\nno page errors');
await browser.close();
console.log(`\ntest-ws-c09-ui: ${fails} failed`);
if (fails || errors.length) process.exit(1);
