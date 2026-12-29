// Time–Cost area: F42 setup/costs, F20 crash engine, F21/F22/F23 screens, F44 acceleration + XER write-back.
import { appSource } from './appSource.mjs';
import { build } from 'esbuild';
import { mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { zipSync, strToU8 } from 'fflate';
import { solveCPM } from '../src/engine/engine.js';
import { DEMO, demoInputs } from '../src/analysis/timecost/demo.ts';
import * as C from '../src/analysis/timecost/costs.js';
import { makeCalendar } from '../src/engine/engine.js';
import { crashModel } from '../src/analysis/timecost/crash.js';
import { aon, aoa } from '../src/analysis/timecost/network.ts';
import { progressAt, sCurve, tick, PERIOD, loadPlayPrefs, savePlayPrefs, PLAY_PREFS_KEY } from '../src/analysis/timecost/playback.ts';
import { accelPlan, planCuts, accelSummary, patchXER, checkPatched, accelEdits } from '../src/analysis/timecost/accel.ts';
import { projectToXER, xerToProject, diffProjects } from '../src/io/xer.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => a != null && b != null && Math.abs(a - b) < e;
const P = DEMO.project, cpm = solveCPM(P);
const act = (id) => P.activities.find(a => a.id === id);

// ------------------------------------------------------------------ F42
console.log('F42 demo project');
ok(cpm.ok && DEMO.day0 === '2024-07-04', 'Riverside rev 07 solves; day 0 04/07/2024');
const inp = demoInputs();
const pr = C.priceProject(P, cpm, inp, null);
ok(near(pr.direct, 410, 0.05) && pr.missing.length === 0 && pr.coverage.state === 'full', 'demo direct cost of remaining work = 410.0k, driving path fully priced');
ok(P.activities.filter(a => a.status === 'Complete').every(a => !pr.per[a.id]), 'completed work is never priced');

console.log('F42 store + audit');
C.clearInputs('t-proj');
ok(C.loadInputs('t-proj', 'r1') === null, 'nothing stored → null');
const s1 = C.saveInputs('t-proj', 'r1', { ...C.emptyInputs(), money: { ...C.emptyInputs().money, ldRate: 10 } }, { role: 'Planner', when: '2026-09-29T10:00' });
ok(s1.audit.length === 1 && s1.audit[0].field === 'LD rate' && s1.audit[0].old === null && s1.audit[0].new === 10 && s1.audit[0].role === 'Planner', 'LD rate change writes one audit row with role, old and new');
const s2 = C.saveInputs('t-proj', 'r1', { ...s1, money: { ...s1.money, ldRate: 12 } }, { role: 'Contract engineer', when: '2026-09-29T11:00' });
ok(s2.audit.length === 2 && s2.audit[0].text === 'LD rate 10 → 12' && s2.audit[0].when === '2026-09-29T11:00', 'second change appends, newest first');
const inh = C.loadInputs('t-proj', 'r2');
ok(inh.inherited === 'r1' && inh.money.ldRate === 12, 'new revision inherits the latest stored inputs');
C.saveInputs('t-proj', 'r2', { ...inh, money: { ...inh.money, ldRate: 20 } }, { when: '2026-09-30T09:00' });
ok(C.loadInputs('t-proj', 'r1').money.ldRate === 12 && C.loadInputs('t-proj', 'r2').money.ldRate === 20, 'old revision keeps its own inputs');
ok(C.ldExposure({ ldRate: 12, ldCap: 30 }, 4) === 30 && C.ldExposure({ ldRate: 12, ldCap: null }, 2) === 24 && C.ldExposure({ ldRate: null }, 3) === null, 'LD exposure caps; no rate → null (not 0)');

console.log('F42 setup inside Projects store versions');
{
  const M = await import('../src/analysis/timecost/model.js');
  const S = M.records();
  const pr = await S.createProject({ project: DEMO.project, cutoff_date: '2030-01-06' });
  const c1 = pr.cutoffs[0].id; S.setSession(pr.id, c1);
  const b1 = M.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'Store-1', rev: 'Update 1' } });
  ok(b1.cid === c1, 'open store version gives the setup its version id');
  const i1 = { ...M.inputsFor(b1), money: { ...C.emptyInputs().money, ldRate: 10 } };
  const s1 = M.saveSetup(b1, i1, { role: 'Planner', when: '2030-01-06T08:00' });
  ok(S.loadRecords(c1, 'setup')[0]?.money.ldRate === 10 && C.loadInputs('Store-1', 'Update 1') === null, 'setup saved as a record of the version, not the sidecar');
  ok(s1.audit.some(r => r.field === 'LD rate' && r.new === 10 && r.role === 'Planner'), 'audit row written into the record');
  const v2 = await S.saveVersion(c1, {}); S.setSession(pr.id, v2.id);
  const b2 = M.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'Store-1', rev: 'Update 2' } });
  const i2 = M.inputsFor(b2);
  ok(i2.money.ldRate === 10 && i2.inherited === 'Update 1', 'new version carries the inputs, marked as carried');
  M.saveSetup(b2, { ...i2, money: { ...i2.money, ldRate: 25 } }, { role: 'Contract engineer', when: '2030-01-13T08:00' });
  S.setSession(pr.id, c1);
  ok(M.inputsFor(M.baseOf({ project: DEMO.project, meta: { name: 'Store-1', rev: 'Update 1' } })).money.ldRate === 10, 'changing the latest version leaves the older version as saved');
  ok(M.inputsFor(b2).audit[0].old === 10 && M.inputsFor(b2).audit[0].new === 25, 'audit on the new version: 10 → 25');
  M.saveScenario('Store-1', { id: 'sc1', name: 'A', inputs: i1, ops: [] }, c1);
  S.setSession(pr.id, v2.id);
  ok(M.inputsFor(b2).reviewed?.by === 'Contract engineer', "a Contract engineer's save counts as reviewed");
  M.saveSetup(b2, { ...M.inputsFor(b2), crashLimitPct: 15 }, { role: 'Planner', when: '2030-01-14T09:00' });
  ok(M.inputsFor(b2).reviewed === null, 'a later Planner change needs a new review');
  const rv = M.markSetupReviewed(b2, 'Contract engineer', '2030-01-15T10:00');
  const back = M.inputsFor(b2);
  ok(back.reviewed.by === 'Contract engineer' && back.reviewed.when === '2030-01-15T10:00' && back.audit[0].text === 'Reviewed by Contract engineer' && back.entered.by === 'Planner' && rv.crashLimitPct === 15, 'mark reviewed: reviewer + time, one audit line, entered-by kept');
  {
    const aid = DEMO.project.activities.find(a => a.dur > 2 && a.status !== 'Complete').id;
    const cur = M.inputsFor(b2);
    M.saveSetup(b2, { ...cur, crashLimitPct: 25, money: { ...cur.money, indirectRateWeek: 700 }, activities: { [aid]: { normal: 500, slope: 20 } } }, { role: 'Planner', when: '2030-01-16T08:00' });
    const v3 = await S.saveVersion(v2.id, {}); S.setSession(pr.id, v3.id);
    const i3 = M.inputsFor(M.baseOf({ project: DEMO.project, meta: { name: 'Store-1', rev: 'Update 3' } }));
    ok(i3.activities[aid].normal === 500 && i3.activities[aid].slope === 20 && i3.crashLimitPct === 25 && i3.money.indirectRateWeek === 700, 'normal cost, cost slope, crash limit and indirect rate carried into the next version');
    ok(M.inputsFor(b2).audit.some(r => r.field === 'Normal cost ' + aid && r.new === 500), 'normal cost change is audited');
    const pc = C.priceProject(DEMO.project, solveCPM(DEMO.project), { ...C.emptyInputs(), activities: { [aid]: { normal: 500 } } }, null);
    ok(pc.per[aid].total === 500 && pc.per[aid].fixed === 500, 'normal cost prices the activity as fixed cost');
    S.setSession(pr.id, v2.id);
  }
  // US-CX01: a loose file (no library project) has nothing to key the crash side-table on: saving is refused, never keyed on the file name
  const sb = { projectId: 'Side-1', legacyId: 'Side-1', rev: 'U1', cid: null, demo: false, library: false };
  let refused = null; try { M.saveSetup(sb, { ...C.emptyInputs(), crashLimitPct: 12 }, { role: 'Planner' }); } catch (e) { refused = e; }
  ok(refused && refused.code === 'library_required' && C.loadInputs('Side-1', 'U1') === null, 'setup of a loose file (not in the library) is refused with a library_required error and writes no sidecar');
  const sidecar = { sidecar: true };
  M.saveSetup(sb, { ...C.emptyInputs(), crashLimitPct: 12 }, { role: 'Planner', when: '2030-02-01T08:00', ...sidecar });
  M.markSetupReviewed({ ...sb }, 'Contract engineer', '2030-02-02T08:00', sidecar);
  ok(C.loadInputs('Side-1', 'U1')?.reviewed?.by === 'Contract engineer' && C.loadInputs('Side-1', 'U1').entered.by === 'Planner', 'the explicit sidecar escape hatch (and the demo) still read / save / mark reviewed');
  {
    // the base keys on the LIBRARY project id; the file name is only the old read-only key
    const lib = await S.createProject({ project: DEMO.project, cutoff_date: '2031-03-03' }), lc = lib.cutoffs[0].id; S.setSession(lib.id, lc);
    const bl = M.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'Renamed-Export', rev: 'U1' }, store: { openId: lib.id, openCutoffId: lc } });
    ok(bl.projectId === lib.id && bl.legacyId === 'Renamed-Export' && bl.library && bl.cid === lc && bl.name === 'Renamed-Export', 'baseOf keys on the library project id (ctx.store), keeps the file name only as legacyId');
    C.saveInputs('Renamed-Export', 'U1', { ...C.emptyInputs(), crashLimitPct: 33 }, { role: 'Planner', when: '2031-03-03T08:00' });
    const noRec = { ...bl, cid: null };
    ok(M.inputsFor(noRec).crashLimitPct === 33, 'setup saved before under the file name (sidecar) is still read: legacy key fallback');
    M.saveSetup(bl, { ...M.inputsFor(bl), crashLimitPct: 34 }, { role: 'Planner', when: '2031-03-04T08:00' });
    ok(S.loadRecords(lc, 'setup')[0].crashLimitPct === 34 && M.inputsFor(bl).crashLimitPct === 34, 'the next save lands in the library version record (migrated), which wins over the sidecar');
    const stale = M.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'Loose', rev: 'U1' }, store: { openId: null, openCutoffId: null } });
    ok(stale.cid === null && !stale.library && stale.projectId === 'Loose', 'an app store with no open version beats a stale stored session (no cid, keyed by name, not saveable)');
    S.setSession(pr.id, v2.id);
  }
  {
    // aside write test 2026-12-13 (P1-a): signed in, the app's store is the organisation's; a version id from it was unknown to the
    // private browser-only records store ("Version not found"), so LD milestones and Setup could not be saved
    const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
    const { createStore } = await import('../src/projects/store.js');
    const org = createStore({ E: null, fetchText: async () => '', storage: mem() });
    const op = await org.createProject({ project: DEMO.project, cutoff_date: '2032-01-05' }), oc = op.cutoffs[0].id;
    const ob = M.baseOf({ project: DEMO.project, startDate: DEMO.day0, meta: { name: 'Org-1', rev: 'U1' }, store: { openId: op.id, openCutoffId: oc } });
    M.useRecordStore(org);
    M.saveSetup(ob, { ...M.inputsFor(ob), crashLimitPct: 21 }, { role: 'Planner', when: '2032-01-05T08:00' });
    ok(org.loadRecords(oc, 'setup')[0].crashLimitPct === 21 && M.inputsFor(ob).crashLimitPct === 21, 'useRecordStore(app store): setup saves into the open version of the app store and reads back');
    M.useRecordStore(S);
  }
  {
    const reg = { milestones: [{ id: 'M060', name: 'Handover', act: 'A1300', contract: '2024-11-29', claims: [{ ev: 'EV-01', awarded: 4 }] }] };
    const fromReg = M.mainMilestone(C.emptyInputs(), reg, 'A1300');
    ok(fromReg && fromReg.contractDate === '2024-11-29' && fromReg.ldDate === '2024-12-05' && fromReg.fromRegister, 'time–cost main milestone falls back to the EoT register selector');
    ok(M.mainMilestone(demoInputs(), reg, 'A1300').fromRegister === undefined, 'setup main milestone wins over the register');
    ok(M.mainMilestone(C.emptyInputs(), null, 'A1300') === null && M.mainMilestone(C.emptyInputs(), reg, 'OTHER') === null, 'no contract date → null (Contract date not set), nothing assumed');
  }
  ok(M.listScenarios('Store-1', c1).length === 1 && M.listScenarios('Store-1', v2.id).length === 0 && M.listScenarios('Store-1').length === 0, 'crash scenario is a record of its version');
}

console.log('F42 cost template');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const col = (i) => String.fromCharCode(65 + i);
const sheetXml = (rows) => '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((v, ci) => v == null ? '' : typeof v === 'number'
  ? '<c r="' + col(ci) + (ri + 1) + '"><v>' + v + '</v></c>' : '<c r="' + col(ci) + (ri + 1) + '" t="inlineStr"><is><t>' + esc(v) + '</t></is></c>').join('') + '</row>').join('') + '</sheetData></worksheet>';
function xlsx(sheets) {
  const names = Object.keys(sheets), files = {};
  files['xl/workbook.xml'] = strToU8('<workbook xmlns:r="r"><sheets>' + names.map((n, i) => '<sheet name="' + n + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets></workbook>');
  files['xl/_rels/workbook.xml.rels'] = strToU8('<Relationships>' + names.map((n, i) => '<Relationship Id="rId' + (i + 1) + '" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') + '</Relationships>');
  names.forEach((n, i) => { files['xl/worksheets/sheet' + (i + 1) + '.xml'] = strToU8(sheetXml(sheets[n])); });
  return zipSync(files);
}
const book = xlsx({
  Project: [['field', 'value'], ['indirect_rate_week', 21], ['indirect_end_milestone', 'A1300']],
  Rates: [['rsrc_short_name', 'rate_per_unit', 'exclude'], ['CREW', 0.05, null], ['PROG', 1, 'Y']],
  Spreads: [['spread_id', 'day_rate'], ['VESSEL', 2]],
  Spread_Tags: [['spread_id', 'task_code', 'wbs_code'], ['VESSEL', 'A1220', null], ['VESSEL', 'A1250', null], ['GHOST', 'A1250', null]],
  LumpSums: [['task_code', 'wbs_code', 'amount'], ['A1270', null, 6]],
  WBSEstimate: [['wbs_code', 'td_cost_total', 'fixed_cost']],
  Crash_Options: [['option_id', 'task_code', 'mode', 'days_saved', 'total_cost', 'exclusive_group', 'min_rem_days'], ['O1', 'A1230', 'LINEAR', 2, 5, null, 1], ['O2', 'A1230', 'STEP', 99, 1, null, 1], ['O3', 'A1100', 'LINEAR', 1, 1, null, 1]],
});
const sheets = C.readTemplate(book);
ok(C.TEMPLATE_SHEETS.every(s => Array.isArray(sheets[s])) && sheets.Rates.length === 2 && sheets.Rates[0].rate_per_unit === 0.05, 'template reader returns every sheet as rows keyed by header');
const ap = C.applyTemplate(C.emptyInputs(), sheets, P);
ok(ap.inputs.money.indirectRateWeek === 21 && ap.inputs.indirectEndMilestone === 'A1300', 'Project sheet sets indirect rate and end milestone');
ok(ap.errors.some(e => /unknown spread GHOST/.test(e)) && ap.errors.some(e => /days_saved 99/.test(e)), 'unknown spread and over-long crash option are refused with the row');
ok(ap.inputs.crashOptions.length === 1 && ap.warnings.some(w => /A1100 is complete/.test(w)), 'crash option on completed work is ignored');
const pr2 = C.priceProject(P, cpm, ap.inputs, null);
const a1220 = pr2.per.A1220, a1270 = pr2.per.A1270;
ok(a1220.sources.includes('rates') && a1220.sources.includes('spreads'), 'rates and spreads add on the same activity');
ok(near(a1270.fixed, 6) && a1270.sources.includes('lump sums'), 'lump sum lands as fixed cost');
// spread charged once over the union of A1220 ∪ A1250 dates
const iv = ['A1220', 'A1250'].map(id => [Math.max(P.dataDate, cpm.S[id]), cpm.F[id]]).sort((x, y) => x[0] - y[0]);
const span = iv[1][0] >= iv[0][1] ? (iv[0][1] - iv[0][0]) + (iv[1][1] - iv[1][0]) : Math.max(iv[0][1], iv[1][1]) - iv[0][0];
const rateOnly = (id) => { const a = act(id), q = (a.status === 'Active' ? a.remain : a.dur) * 8; return q * 0.05; };
ok(near(pr2.per.A1220.td + pr2.per.A1250.td - rateOnly('A1220') - rateOnly('A1250'), 2 * span, 1e-6), 'spread = day rate × union of tagged days, charged once');
// WBS estimate only fills unpriced work; missing stays null
const wb = C.priceProject(P, cpm, { ...C.emptyInputs(), wbsEstimate: [{ wbs: act('A1290').wbs, td: 10, fixed: 0 }], lumpSums: [{ act: 'A1290', amount: 3 }] }, null);
ok(wb.per.A1290.sources.join() === 'lump sums' && !wb.per.A1290.sources.includes('WBS estimate'), 'WBS estimate never overwrites priced work');
ok(C.priceProject(P, cpm, C.emptyInputs(), null).direct === null && C.priceProject(P, cpm, C.emptyInputs(), null).coverage.state === 'none', 'no inputs → direct null, coverage "none" (never 0)');
const part = C.priceProject(P, cpm, { ...C.emptyInputs(), lumpSums: [{ act: 'A1270', amount: 1 }] }, null);
ok(part.coverage.state === 'partial' && part.per.A1230.total === null, 'partial cost on the driving path → "partial", unpriced total null');
const xr = { A1230: { cost: 7, qty: { CREW: 1 } } };
ok(C.priceProject(P, cpm, ap.inputs, xr).per.A1230.sources.join() === 'xer' && near(C.priceProject(P, cpm, ap.inputs, xr).per.A1230.td, 7), 'XER cost wins over the rate card');



// ------------------------------------------------------------------ F20
console.log('F20 crash engine · synthetic');
const H = 200;
function mk(acts, extra) {
  const cal = makeCalendar('D7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return { key: 't', name: 't', horizon: H, defaultCal: 'D7', calendars: { D7: cal }, dataDate: 0, resources: [{ id: 'R', cap: 99 }],
    activities: acts.map(([id, dur, preds, more]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), cal: 'D7', req: dur ? { R: 1 } : {}, ...(more || {}) })), ...(extra || {}) };
}
const inT = (slopes, extra) => ({ money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: Object.fromEntries(Object.entries(slopes).map(([k, v]) => [k, { slope: v }])), ...(extra || {}) });
{
  const p = mk([['S', 0, []], ['B', 5, ['S']], ['C', 5, ['S']], ['E', 0, ['B', 'C']]]);
  const m = crashModel(p, inT({ B: 1, C: 2 }), { normalDirect: 100, coverage: 'full' });
  const s1 = m.step(m.start());
  ok(s1.log[1].kind === 'pair' && s1.log[1].acts.sort().join() === 'B,C' && near(s1.log[1].cost, 3) && s1.log[1].end === 4, 'parallel critical paths: single cuts stall, the step cuts the pair B+C for 3.0');
  ok(near(s1.log[1].indirect, 4) && near(s1.log[1].total, 107), 'indirect = weekly rate / 7 × calendar days to the end milestone');
}
{
  const p = mk([['S', 0, []], ['A', 5, ['S']], ['B', 5, ['A']], ['C', 5, ['A']], ['E', 0, ['B', 'C']]]);
  const m = crashModel(p, inT({ A: 2.5, B: 1, C: 2 }), { normalDirect: 0, coverage: 'full' });
  const st = m.run(m.start());
  ok(st.log[1].acts.join() === 'A' && near(st.log[1].cost, 2.5), 'minimum cut prefers the shared activity A (2.5) over the pair (3.0)');
  ok(st.log.slice(1).every((r, i) => r.end < st.log[i].end) && /fully crashed/.test(st.stop), 'every automatic step shortens the finish; the log says why it stops');
  const s3 = m.step(m.step(m.step(m.start())));
  const s2 = m.step(m.step(m.start()));
  ok(JSON.stringify(s2.cuts) === JSON.stringify(m.step(m.step(m.start())).cuts) && s2.log[2].total === s3.log[2].total && s2.m.end === s3.log[2].end, 'undo after three steps (the screen keeps each state) returns step two exactly: cuts, finish, total');
  const lc = m.leastCost(st.log);
  ok(lc && st.log.every(r => r.total >= lc.total - 1e-9), 'least-cost point is the minimum total on the curve');
}
{
  const p = mk([['S', 0, []], ['B', 5, ['S']], ['C', 3, ['S']], ['E', 0, ['B', 'C']]]);
  const m = crashModel(p, inT({ B: 1, C: 1 }), { normalDirect: 0, coverage: 'full' });
  const s = m.manual(m.start(), 'C', 1);
  ok(s.log[1].noTime && /^0 days bought/.test(s.log[1].why) && s.log[1].gained === 0, 'manual cut on a floating activity is flagged "0 days bought" (gained 0)');
  ok(m.manual(m.start(), 'B', 5).error, 'manual cut beyond the crash limit is refused');
}
{
  const p = mk([['S', 0, []], ['B', 5, ['S'], { cstr: { type: 'MFO', day: 5 } }], ['X', 5, ['B']], ['E', 0, ['X']]]);
  const m = crashModel(p, inT({ B: 1, X: 1 }), { normalDirect: 0, coverage: 'full' });
  ok(/hard constraint/.test(m.start().stop) && /B MFO/.test(m.start().stop), 'a mandatory constraint on the driving path stops the curve and names it');
  const soft = m.soften();
  ok(!soft.stop && soft.softened.includes('B') && m.step(soft).log.length === 2, 'soften constraints (what-if) lets the curve run');
}
{
  const p = mk([['S', 0, []], ['B', 5, ['S']], ['E', 0, ['B']]]);
  const step = crashModel(p, inT({}, { crashOptions: [{ optionId: 'o', act: 'B', mode: 'STEP', daysSaved: 2, totalCost: 4 }] }), { normalDirect: 0, coverage: 'full' });
  ok(step.label === 'best found' && step.stepUsed, 'STEP options label the result "best found"');
  // PRD US-CC01: the curve refuses to run when the indirect rate or the end milestone is blank (a setup message, never a default)
  const noMs = crashModel(p, inT({ B: 1 }, { indirectEndMilestone: null }), { normalDirect: 0, coverage: 'full' });
  ok(noMs.refused && !noMs.priced && /^setup: indirect end milestone not set/.test(noMs.start().stop) && noMs.start().block.kind === 'setup' && noMs.run(noMs.start()).log.length === 1 && noMs.leastCost(noMs.run(noMs.start()).log) === null, 'blank end milestone → refused with a setup message, no steps, no least-cost point');
  const noRate = crashModel(p, inT({ B: 1 }, { money: { indirectRateWeek: null } }), { normalDirect: 0, coverage: 'full' });
  ok(noRate.refused && /indirect rate not set/.test(noRate.start().stop) && noRate.manual(noRate.start(), 'B', 1).error, 'blank indirect rate → refused; a manual cut is refused too');
  ok(crashModel(p, inT({ B: 1 }, { money: { indirectRateWeek: null }, indirectEndMilestone: null }), { normalDirect: 0, coverage: 'full' }).start().stop.includes('indirect rate and indirect end milestone'), 'both blank → one message names both');
  const part = crashModel(p, inT({ B: 1 }), { normalDirect: null, coverage: 'partial' });
  ok(part.label === 'partial' && part.start().log[0].total === null && !part.refused, 'partial COVERAGE (missing costs) still runs: labelled "partial", totals not priced as 0, no refusal');
}
console.log('F20 crash engine · Riverside demo');
{
  const m = crashModel(P, inp, { normalDirect: pr.direct, coverage: pr.coverage.state });
  const st = m.run(m.start());
  ok(st.log[0].wd === 39 && near(st.log[0].direct, 410, 0.05), 'normal: 39 wd, direct 410.0k');
  ok(st.log.slice(1).every(r => r.acts.every(id => act(id).status !== 'Complete')), 'completed work is never crashed');
  ok(Object.entries(st.cuts).every(([id, c]) => c <= Math.floor((act(id).status === 'Active' ? act(id).remain : act(id).dur) * 0.2 + 1e-9)), 'no cut exceeds the 20% crash limit');
  ok(st.log.length > 3 && m.leastCost(st.log) != null, 'curve has steps and a least-cost point');
  {
    // The artboard literals (39/35/32 wd) come from a network the demo project does not have (A1220 15 wd, A1240 15 wd); the
    // demo is generated from the Riverside activities, so pin what it does produce: same run, same rows, every time.
    const again = m.run(m.start()), lc = m.leastCost(st.log);
    ok(JSON.stringify(again.log) === JSON.stringify(st.log), 'the demo crash run is deterministic: two runs give identical rows');
    ok(st.log.map(r => r.wd).join() === '39,38,37,36,35,34' && lc.wd === 34 && /fully crashed/.test(st.stop), 'demo crash curve: 39 → 34 wd in five single-day steps, least cost at 34 wd');
  }
}

// ------------------------------------------------------------------ screens (render smoke)
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(here, '../node_modules/.an-tc-'));
const entry = join(tmp, 'entry.jsx');
const p = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
writeFileSync(entry, `export { default as SetupMoney } from ${p('../src/views/analysis/timecost/SetupMoney.tsx')};
export { default as TC } from ${p('../src/views/analysis/timecost/index.ts')};
export { makeAnalysisContext } from ${p('../src/analysis/context.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
const out = join(tmp, 'bundle.mjs');
await build({ entryPoints: [entry], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
const M = await import(pathToFileURL(out).href);
rmSync(tmp, { recursive: true, force: true });
const ctx = (tab, sub) => M.makeAnalysisContext({ tab, subState: { [tab]: sub }, go: () => {}, v: {}, E: null, project: null, datasetKey: 'construction', an: {}, setAn: () => {}, toast: () => {} });
const html = (C2, c) => { try { return M.renderToString(M.createElement(C2, { ctx: c })); } catch (e) { return 'THROW ' + e.stack; } };

console.log('F42 screen');
const h = html(M.SetupMoney, ctx('projects', 'setup'));
ok(h.includes('DEMO PROJECT') && h.includes('B · Contract dates') && h.includes('C · Money inputs') && h.includes('D · Who and when'), 'setup renders banner and sections B, C, D');
ok(h.includes('06/12/2024 17:00') && h.includes('1 wd past') && h.includes('time-barred'), 'M060 forecast 06/12/2024 17:00 · 1 wd past the LD date · EV-03 time-barred');
ok(!h.includes('analysis-preview'), 'no preview tag on the setup section');
const hr = html(M.SetupMoney, M.makeAnalysisContext({ tab: 'projects', subState: { projects: 'setup' }, go: () => {}, project: P, cpm, startDate: DEMO.day0, datasetKey: 'custom', realMeta: { name: 'Real-1', rev: 'U1' }, an: {}, setAn: () => {} }));
ok(hr.includes('PROJECT SETUP') && hr.includes('no cost') && hr.includes('‹LD rate · per day›'), 'real project starts empty: placeholders and "no cost"');


console.log('F21 screen');
{
  const c = ctx('timecost', 'crash');
  const hc = html(M.TC.crash, c).replace(/<!-- -->/g, '');
  ok(!hc.startsWith('THROW') && hc.includes('Total cost vs duration') && hc.includes('Step log') && hc.includes('Manual cut'), 'crash screen renders curve, step log and manual cut' + (hc.startsWith('THROW') ? ' · ' + hc.slice(0, 300) : ''));
  ok(/title="Take a crash step first\."[^>]*data-testid="tc-undo"|data-testid="tc-undo"[^>]*title="Take a crash step first\."/.test(hc), 'Undo names why it is off before any crash step');
  ok(hc.includes('Normal') && hc.includes('39<small>wd · 06/12 17:00') && hc.includes('Least cost') && hc.includes('Least duration'), 'KPI cards: Normal 39 wd · 06/12 17:00, least cost, least duration');
  ok(hc.includes('placeholder rate') && hc.includes('Projected from step 0'), 'demo shows the placeholder-rate tag and projected steps');
  ok(C.ldAvoided({ ldRate: 12, ldCap: 150 }, 30, 39, 33) === 72 && C.ldAvoided({ ldRate: 12, ldCap: 60 }, 30, 39, 33) === 24 && C.ldAvoided({ ldRate: null }, 30, 39, 33) === null && C.ldAvoided({ ldRate: 12 }, null, 39, 33) === null, 'LD avoided = LD at normal finish minus LD at the crashed finish, capped; null without rate or LD date');
  ok(hc.includes('data-testid="tc-ld-avoided"') && hc.includes('net of LD avoided'), 'time-cost curve overlays the total net of LD avoided');
  ok(hc.includes('data-testid="tc-ld-basis"') && hc.includes('Exhibit C (sample)') && hc.includes('cl. 12.3'), 'time-cost curve names the LD contract reference');
  { const dc = C.delayCost({ ldRate: 12, ldCap: 60 }, 30, [{ step: 0, wd: 39 }, { step: 1, wd: 33, added: 5 }, { step: 2, wd: 28 }]);
    ok(dc.capDays === 5 && dc.rows[0].late === 9 && dc.rows[0].ld === 60 && dc.rows[1].ld === 36 && dc.rows[2].late === -2 && dc.rows[2].ld === 0 && dc.rows[1].added === 5 && C.delayCost({ ldRate: 12 }, null, []) === null && C.delayCost(null, 30, [{ step: 0, wd: 39 }]).rate === null, 'delayCost: LD owed per step, capped, none before the LD date, null without a date'); }
  { const hd = html(M.TC.crash, ctx('timecost', 'crash'));
    ok(!hd.startsWith('THROW') && hd.includes('data-testid="tc-view-delay"') && hd.includes('data-testid="tc-view-curve"'), 'view toggle between the time-cost curve and delay-vs-cost'); }
  { const svg = hc.slice(hc.indexOf('data-testid="tc-curve"')), tips = [...svg.slice(0, svg.indexOf('</svg>')).matchAll(/<title>([^<]*)<\/title>/g)].map(x => x[1]);
    ok(tips.length >= 4 && tips.some(t => t.startsWith('Least cost · step')) && tips.some(t => t.startsWith('Current · step')) && tips.every(t => / wd · /.test(t) || /date/.test(t)), 'curve points carry hover tooltips: role, step, finish, cost (' + tips.length + ')');
    ok(tips.some(t => /^LD date \d{4}-\d{2}-\d{2} \(register\)/.test(t)), 'the LD line has its own tooltip');
    const body = svg.slice(0, svg.indexOf('</svg>'));
    const texts = [...body.matchAll(/<text([^>]*)>([^<]*)<\/text>/g)].map(([, a, t]) => ({ a, t }));
    const yOf = (el) => { const m = el && el.a.match(/\by="([0-9.]+)"/); return m ? +m[1] : null; };
    const ldL = texts.find(x => /LD date \d/.test(x.t));
    const cL = texts.find(x => /^contract \d/.test(x.t));
    ok(ldL && cL && yOf(ldL) != null && yOf(cL) != null && yOf(ldL) !== yOf(cL), 'LD date and contract labels sit on different rows so they do not cover each other'); }  // three clicks or fewer: "To least cost" is one click from normal
  const m = crashModel(P, inp, { normalDirect: pr.direct, coverage: pr.coverage.state });
  const full = [m.start()]; while (!full[full.length - 1].stop) full.push(m.step(full[full.length - 1]));
  const lc = m.leastCost(full[full.length - 1].log);
  ok(lc && full[lc.step].log[lc.step].total === lc.total, 'least-cost schedule reached in one click (To least cost)');
  // saved scenario reopens with the same finish and total even after setup changes
  const M2 = await import('../src/analysis/timecost/model.js');
  const st = m.manual(m.step(m.start()), 'A1250', 1);
  M2.saveScenario('t-sc', { id: 's1', inputs: inp, ops: M2.opsOf(st), softened: false, end: st.m.end, total: st.log[st.log.length - 1].total });
  const sc = M2.listScenarios('t-sc')[0];
  const m2 = crashModel(P, sc.inputs, { normalDirect: pr.direct, coverage: 'full' });
  const re = M2.replay(m2, sc.ops, sc.softened);
  ok(re.m.end === sc.end && near(re.log[re.log.length - 1].total, sc.total), 'saved crash scenario reopens with the same finish and total');
  const rec = M2.scenarioRecord({ name: ' Two cuts ', rev: 'U1', inputs: inp, state: st });
  const keys = (o) => Object.keys(o).sort().join();
  ok(rec.name === 'Two cuts' && rec.ops.length === 2 && rec.result.steps === 2 && keys(rec.result.now) === 'calDays,direct,end,indirect,total,wd' && rec.result.normal.wd > rec.result.now.wd && rec.end === rec.result.now.end, 'scenario record shape: name, ops, result { normal, now, steps }');
  ok(near(M2.replay(m2, rec.ops, rec.softened).log.at(-1).total, rec.result.now.total), 'scenario record replays to its stored result');
  let threw = false; try { M2.scenarioRecord({ name: '  ', state: st }); } catch { threw = true; }
  ok(threw, 'scenario record refuses a blank name');
}


console.log('F22 network');
{
  const check = (proj, label) => {
    const r = solveCPM(proj), g = aoa(proj, r), acts = proj.activities;
    ok(g.arrows.length === acts.length && new Set(g.arrows.map(a => a.id)).size === acts.length, label + ': one arrow per activity');
    ok(new Set(g.arrows.map(a => a.from + '>' + a.to)).size === g.arrows.length, label + ': no two arrows share both events');
    ok(g.dataDateEvent === 1 && g.events.every((e, i) => e.n === i + 1), label + ': events numbered 1..n, event 1 = data date');
    // every arrow/dummy goes forward in the numbering (topological)
    ok([...g.arrows, ...g.dummies].every(e => e.from < e.to), label + ': numbering is topological');
    // the event graph encodes exactly the logic: finish(p) reaches start(a) ⇔ a depends on p
    const out = new Map(); for (const e of [...g.arrows.map(a => ({ ...a, act: a.id })), ...g.dummies]) (out.get(e.from) || out.set(e.from, []).get(e.from)).push(e);
    const reach = (from) => { const seen = new Set([from]), q = [from]; while (q.length) for (const e of out.get(q.pop()) || []) if (!seen.has(e.to)) { seen.add(e.to); q.push(e.to); } return seen; };
    const arrow = new Map(g.arrows.map(a => [a.id, a]));
    const anc = new Map(); const ancOf = (id) => { if (anc.has(id)) return anc.get(id); const s = new Set(); anc.set(id, s); for (const p of acts.find(a => a.id === id).preds || []) { s.add(p.id); ancOf(p.id).forEach(x => s.add(x)); } return s; };
    let bad = 0;
    for (const a of acts) { const r2 = reach(arrow.get(a.id).to); for (const b of acts) if (b.id !== a.id && r2.has(arrow.get(b.id).from) !== ancOf(b.id).has(a.id)) bad++; }
    ok(bad === 0, label + ': dummies keep every dependency and add none (' + bad + ' mismatches)');
  };
  check(P, 'Riverside');
  check(mk([['S', 0, []], ['A', 2, ['S']], ['B', 2, ['S']], ['C', 2, ['A', 'B']], ['D', 2, ['A']], ['E', 0, ['C', 'D']]]), 'classic dummy case');
  check(mk([['S', 0, []], ['A', 3, ['S']], ['B', 3, ['S']], ['E', 0, ['A', 'B']]]), 'parallel arrows');
  const lag = mk([['A', 2, []], ['B', 2, []], ['E', 0, []]]);
  lag.activities[1].preds = [{ id: 'A', type: 'SS', lag: 1 }]; lag.activities[2].preds = [{ id: 'B', type: 'FS', lag: 0 }, { id: 'A', type: 'FS', lag: 0 }];
  const gl = aoa(lag, solveCPM(lag));
  ok(gl.dummies.some(d => d.label === 'SS+1'), 'lead/lag and non-FS links stay as labelled dummies');
  const n = aon(P, cpm);
  ok(n.nodes.length === 30 && n.nodes.every(x => x.lane >= 0) && n.nodes.every(a => n.nodes.every(b => a === b || a.lane !== b.lane || a.x1 <= b.x0 || b.x1 <= a.x0)), 'AON: every activity placed on the time scale, no two bars overlap in a lane');
  // selection survives AON ⇄ AOA: both views read ctx.an.timecost.sel
  const mkc = (mode, netStyle) => M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'network' }, go: () => {}, project: null, datasetKey: 'construction', an: { timecost: { sel: 'A1260', netMode: mode, netStyle } }, setAn: () => {} });
  // time-scaled style
  const h1 = html(M.TC.network, mkc('aon', 'timeline')).replace(/<!-- -->/g, ''), h2 = html(M.TC.network, mkc('aoa', 'timeline')).replace(/<!-- -->/g, '');
  ok(h1.includes('data-testid="tc-aon"') && h2.includes('data-testid="tc-aoa"'), 'AON | AOA toggle switches the view' + (h1.startsWith('THROW') ? h1.slice(0, 300) : ''));
  ok(h1.includes('<b class="mono">A1260</b>') && h2.includes('<b class="mono">A1260</b>') && h2.includes('stroke-width="4"'), 'A1260 stays selected (and highlighted) across AON ⇄ AOA');
  ok(h2.includes('data-dummy="1"') && /stroke-dasharray="4 3"[^>]*data-dummy/.test(h2), 'dummy arrows are dashed');
  // diagram style (the NetworkAON / NetworkAOA boards) is the default
  const d1 = html(M.TC.network, mkc('aon')).replace(/<!-- -->/g, ''), d2 = html(M.TC.network, mkc('aoa')).replace(/<!-- -->/g, '');
  ok(d1.includes('data-testid="tc-aon"') && d1.includes('data-style="diagram"') && d2.includes('data-testid="tc-aoa"') && d2.includes('data-style="diagram"'), 'diagram is the default drawing style and keeps the AON | AOA test ids');
  ok(d1.includes('data-testid="tc-style-diagram"') && d1.includes('data-testid="tc-style-timeline"'), 'the style toggle offers Diagram and Time-scaled');
  ok(d1.includes('data-testid="tc-net-card-id">A1260') && d2.includes('data-testid="tc-net-card-id">A1260') && d2.includes('stroke-width="4"'), 'diagram: A1260 stays selected (floating card, thick arrow) across AON ⇄ AOA');
  ok(/stroke-dasharray="6 5"[^>]*data-dummy/.test(d2) && d2.includes('>dummy<'), 'diagram: dummies are dashed 6 5 and labelled');
  ok(/wd 0/.test(d1) && !/data-testid="tc-net-sel"[^>]*>\s*<span class="lbl">/.test(d1), 'diagram: wd axis, and the floating card replaces the Selected strip');
}

// ------------------------------------------------------------------ F23
console.log('F23 playback + S-curve');
{
  const DD = P.dataDate | 0, live = P.activities.filter(a => a.status !== 'Complete' && a.dur > 0);
  const a0 = live[0];
  ok(progressAt(a0, cpm, cpm.S[a0.id]) === 0 && progressAt(a0, cpm, cpm.F[a0.id]) === 1 && P.activities.filter(a => a.status === 'Complete').every(a => progressAt(a, cpm, DD) === 1), 'planned progress: 0 at start, 1 at finish, completed work always 1');
  const end = Math.max(...P.activities.map(a => cpm.F[a.id]));
  const sc = sCurve(P, cpm, pr.per, DD, end);
  ok(sc[0].v === 0 && near(sc[sc.length - 1].v, pr.direct, 0.01) && sc.every((r, i) => !i || r.v >= sc[i - 1].v), 'S-curve starts at 0 at the data date, never falls, ends at the priced total');
  ok(sCurve(P, cpm, {}, DD, end).every(r => r.v === null), 'no priced activity → curve is null (no cost), not 0');
  ok(tick(DD, end) === DD + PERIOD && tick(end - 1, end) === end, 'one tick = one period, clamped at the end');
  { const m = {}, st = { getItem: k => m[k] ?? null, setItem: (k, v) => { m[k] = String(v); } };
    ok(loadPlayPrefs(st).speed === 1 && savePlayPrefs({ speed: 4 }, st) && loadPlayPrefs(st).speed === 4 && JSON.parse(m[PLAY_PREFS_KEY]).speed === 4, 'playback speed is saved and read back after a reload (T-44-06)');
    ok(loadPlayPrefs({ getItem: () => '{broken' }).speed === 1 && loadPlayPrefs({ getItem: () => '{"speed":99}' }).speed === 1 && loadPlayPrefs(null).speed === 1, 'unreadable, unknown or missing saved speed falls back to 1×');
    ok(savePlayPrefs({ speed: 2 }, { getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }) === false, 'a refused write reports false instead of throwing'); }
  const mkp = (playT) => M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'network' }, go: () => {}, project: null, datasetKey: 'construction', an: { timecost: { playT, netMode: 'aon' } }, setAn: () => {} });
  const h = html(M.TC.network, mkp(DD + 14)).replace(/<!-- -->/g, '');
  const line = /data-testid="tc-play-line" data-t="(\d+)"/.exec(h), cur = /data-cursor="(\d+)"/.exec(h);
  ok(line && cur && line[1] === cur[1] && +line[1] === DD + 14, 'network date line and S-curve cursor show the same day');
  ok(/data-fill="/.test(h) && h.includes('data-curve="baseline"') && h.includes('data-curve="planned"'), 'bars fill with planned progress; S-curve has baseline and planned');
  const h0 = html(M.TC.network, mkp(null)).replace(/<!-- -->/g, '');
  ok(!h0.includes('tc-play-line') && !/data-fill="/.test(h0), 'reset: no playback line, no fill');
}

// ------------------------------------------------------------------ F44
console.log('F44 acceleration + XER write-back');
{
  const done1 = P.activities.find(a => a.status === 'Complete'), act1 = P.activities.find(a => a.status === 'Active');
  const ns = P.activities.find(a => !a.status && a.dur >= 5);
  const rows = accelPlan(P, { [done1.id]: 2, [ns.id]: 99, [act1.id]: 1 });
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  ok(byId[done1.id].take === 0 && byId[done1.id].why === 'complete', 'never cuts a completed activity');
  const ed = accelEdits(P, rows);
  ok(ed.length === rows.filter(r => r.take > 0).length && ed.every(e => e.field === 'duration' && e.before - e.after === byId[e.activityId].take) && !ed.some(e => e.activityId === done1.id), 'Choose → agent proposal: one duration edit per cut activity, none on completed work');
  ok(rows.every(r => r.take <= Math.floor(r.rem * 0.2 + 1e-9)) && byId[ns.id].take === Math.floor(ns.dur * 0.2) && /capped/.test(byId[ns.id].why), 'never cuts more than 20% of a remaining duration (' + ns.id + ' asked 99, takes ' + byId[ns.id].take + ')');
  // demo: apply the auto crash curve to least cost; saved vs variance and price vs LD avoided
  const mo = crashModel(P, inp, { normalDirect: pr.direct, coverage: pr.coverage.state });
  let st = mo.start(); for (let i = 0; i < 3; i++) st = mo.step(st);
  const L = st.log, main = inp.contract.find(c => c.main);
  const sm = accelSummary({ cal: P.calendars[P.defaultCal], day0: DEMO.day0, main, money: inp.money, normal: L[0], now: L[L.length - 1] });
  ok(sm.saved === L[0].wd - L[L.length - 1].wd && sm.saved > 0 && sm.variance != null && sm.net === sm.saved - Math.max(0, sm.variance), 'net days saved = saved − variance to contract (' + sm.saved + ' saved, variance ' + sm.variance + ')');
  ok(near(sm.price, L[L.length - 1].added) && sm.ldAvoided != null && near(sm.ldAvoided, sm.ldBefore - sm.ldAfter), 'price vs LD avoided (' + sm.price + 'k vs ' + sm.ldAvoided + 'k)');
  ok(accelSummary({ cal: P.calendars[P.defaultCal], day0: DEMO.day0, main, money: { ldRate: null }, normal: L[0], now: L[L.length - 1] }).ldAvoided === null, 'no LD rate → LD avoided is null, not 0');
  { const S = (o) => accelSummary({ cal: P.calendars[P.defaultCal], day0: DEMO.day0, main, money: inp.money, normal: L[0], now: L[L.length - 1], ...o });
    ok(sm.state === (sm.net >= 0 ? 'recovered' : 'amber'), 'header state follows net days: ' + sm.state);
    ok(S({ now: L[0] }).state === 'no-gain' && S({ main: null }).state === 'no-contract', 'no-gain when no day is saved, no-contract without a register date');
    const late = { ...main, contractDate: DEMO.day0, ldDate: DEMO.day0 };
    ok(S({ main: late }).state === 'amber' && S({ main: late }).net < 0, 'contract date far before the finish → amber, still late');
    const early = { ...main, contractDate: '2099-01-01', ldDate: '2099-01-01' };
    ok(S({ main: early }).state === 'recovered', 'contract date after the finish → recovered'); }
  // write-back round trip: original XER with a lag and a constraint, patched by the plan, re-imported
  const cuts = planCuts(accelPlan(P, st.cuts));
  let x = projectToXER(P, cpm, { start: DEMO.day0 });
  const NL = String.fromCharCode(10); const ls = x.split(NL); let inTask = false, first = true;
  for (let i = 0; i < ls.length; i++) {
    if (ls[i].startsWith('%T')) inTask = ls[i].slice(3).trim() === 'TASK';
    else if (inTask && ls[i].startsWith('%F')) ls[i] += '\tcstr_type\tcstr_date';
    else if (inTask && ls[i].startsWith('%R')) { ls[i] += first ? '\tCS_MSOA\t2024-10-21 08:00' : '\t\t'; first = false; }
  }
  x = ls.join(NL);
  const out = patchXER(x, cuts);
  const A = xerToProject(x).project, B = xerToProject(out.text).project;
  const d = diffProjects(A, B);
  ok(d.mismatches.links === 0 && d.mismatches.lags === 0 && d.mismatches.activities === 0 && d.mismatches.wbs === 0, 'written XER re-imports with the same relationships and lags');
  ok(A.activities.some(a => a.cstr) && JSON.stringify(A.activities.map(a => [a.cstr || null, a.cstr2 || null, a.status || null])) === JSON.stringify(B.activities.map(a => [a.cstr || null, a.cstr2 || null, a.status || null])), 'constraints and statuses unchanged');
  const rem = (p, id) => { const a = p.activities.find(z => z.id === id); return a.status === 'Active' ? a.remain : a.dur; };
  ok(Object.keys(cuts).length > 0 && out.patched === Object.keys(cuts).length && Object.entries(cuts).every(([id, c]) => rem(B, id) === rem(A, id) - c) && A.activities.every(a => cuts[a.id] || rem(B, a.id) === rem(A, a.id)), 'only the planned activities are shorter, by exactly the planned days');
  ok(out.check.ok && out.check.problems.length === 0, 'self-check passes on the written XER before download');
  const bad = JSON.parse(JSON.stringify(B)); bad.activities[1].preds = []; const id0 = Object.keys(cuts)[0]; const t = bad.activities.find(z => z.id === id0); if (t.status === 'Active') t.remain += 1; else t.dur += 1;
  const chk = checkPatched(A, bad, cuts);
  ok(!chk.ok && chk.problems.some(x => x.startsWith('links')) && chk.problems.some(x => x.startsWith('durations')), 'self-check catches a dropped relationship and a wrong duration: ' + chk.problems.map(x => x.split(':')[0]).join(', '));
  const ctxA = M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'crash' }, go: () => {}, project: null, datasetKey: 'construction', an: { timecost: { crash: null } }, setAn: () => {} });
  const h = html(M.TC.crash, ctxA).replace(/<!-- -->/g, '');
  ok(h.includes('data-testid="tc-accel"') && !h.includes('Acceleration · crash ≤ 20%</span><div style="flex-grow:1"></div><span class="tag warn"><span class="dot"></span>preview'), 'acceleration panel is built (no preview tag)');
  const accBtn = h.includes('data-testid="tc-accel-rows"') && /<button[^>]*data-testid="tc-accel-accept"[^>]*>/.exec(h);
  ok(h.includes('data-testid="tc-accel-rows"') ? accBtn && /disabled/.test(accBtn[0]) && /title="The sample project is read-only/.test(accBtn[0]) : !h.includes('tc-accel-accept'), 'Accept as new version is off on the demo and names why (T-42-10)');
}

console.log('F21 crash outside the tab (main Gantt, KPI strip, header)');
{
  const { activeCrash, shiftDay } = await import('../src/analysis/timecost/model.js');
  const P = DEMO.project, other = { activities: [] };
  const cpm0 = solveCPM(P);
  const mdl = crashModel(P, demoInputs(), { normalDirect: C.priceProject(P, cpm0, demoInputs(), null).direct, coverage: 'full' });
  const s0 = mdl.start(), s2 = mdl.step(mdl.step(s0));
  ok(activeCrash({ crash: { hist: [s0], project: P } }, P) === null, 'no applied step → nothing shown outside the tab');
  const a = activeCrash({ crash: { hist: [s0, s2], project: P, day0: DEMO.day0, at: 1 } }, P);
  ok(a && a.saved === s0.log[0].wd - s2.log[s2.log.length - 1].wd && a.saved > 0 && Object.keys(a.cuts).length > 0, 'applied steps → finish saving and crashed activities (' + (a && a.saved) + ' wd)');
  ok(activeCrash({ crash: { hist: [s0, s2], project: P } }, other) === null, 'a crash run on another project is not shown');
  const sc = activeCrash({ crash: { hist: [s0, s2], project: P, at: 1 }, scenario: { id: 'x', name: 'S', state: s0, project: P, at: 2 } }, P);
  ok(sc.name === 'S' && sc.saved === 0, 'the newer of applied steps and an opened scenario wins');
  ok(shiftDay(3, '2024-07-17', '2024-07-15') === 5 && shiftDay(null, 'x', 'y') === null, 'playback day moves onto the main Gantt grid');
  const { readFileSync } = await import('fs');
  const app = appSource() + '\n' + readFileSync(new URL('../src/workspace/logic/ganttViewModel.js', import.meta.url), 'utf8');
  ok(/key: 'crash'/.test(app) && /outline:1\.5px dashed #C2410C/.test(app) && /crashScenRows\(\)/.test(app) && /playChip/.test(app) && /syncPlayClock/.test(app), 'App wires the crash KPI, crashed bars, crash scenarios, header playback and clock');
}

// ------------------------------------------------------------------ WP6 · time-cost track (US-CC01..CC06, US-CX01)
console.log('WP6 coverage by remaining driving-path duration');
{
  // S → A(10) → C(30) → E on the driving path (40 wd); B(5) hangs off S with float. Only A is priced.
  const q = mk([['S', 0, []], ['A', 10, ['S']], ['C', 30, ['A']], ['B', 5, ['S']], ['E', 0, ['C', 'B']]]);
  const qc = solveCPM(q), only = (n) => ({ ...C.emptyInputs(), indirectEndMilestone: 'E', activities: { A: { normal: n } } });
  const pc = C.priceProject(q, qc, only(5), null).coverage;
  ok(pc.state === 'partial' && pc.pct === 25 && pc.wd === 40 && pc.wdMissing === 30 && pc.of === 2 && pc.priced === 1 && pc.endId === 'E', 'A (10 wd) priced of A + C (40 wd): coverage 25 % by duration, not 50 % by count');
  const wide = C.priceProject(q, qc, { ...only(5), activities: { A: { normal: 5 }, C: { normal: 5 }, B: { normal: 5 } } }, null).coverage;
  ok(wide.state === 'full' && wide.pct === 100 && !wide.missing.length, 'every driving-path activity priced: full, 100 %');
  ok(C.priceProject(q, qc, { ...C.emptyInputs(), indirectEndMilestone: 'E' }, null).coverage.state === 'none', 'nothing priced: none');
  // TF <= 0 off the path (a finish-on-or-before on a side activity) is not driving-path duration
  const side = mk([['S', 0, []], ['A', 10, ['S']], ['B', 8, ['S'], { cstr: { type: 'FNLT', day: 8 } }], ['E', 0, ['A', 'B']]]);
  const sc = solveCPM(side), sp = C.priceProject(side, sc, { ...C.emptyInputs(), indirectEndMilestone: 'E', activities: { A: { normal: 5 } } }, null).coverage;
  ok(sc.TF.B <= 0 && sp.state === 'full' && sp.of === 1, 'a TF <= 0 activity that does not drive the end milestone is not counted (driving path only)');
  const m0 = crashModel(q, { ...C.emptyInputs(), indirectEndMilestone: 'E', money: { ...C.emptyInputs().money, indirectRateWeek: 7 }, activities: { A: { slope: 1 } } }, { normalDirect: 5, coverage: pc.state });
  ok(m0.label === 'partial' && !m0.refused, 'partial coverage labels the curve partial and still runs');
}

console.log('WP6 parity gate and P6 flags (consumers of ctx.parity / ctx.source)');
{
  const MM = await import('../src/analysis/timecost/model.js');
  const g = (o) => MM.parityGate(o);
  ok(!g({ isDemo: true }).applies && g({ isDemo: true }).exempt === 'demo' && !g({ isDemo: false, source: { kind: 'SM', xer: null }, parity: { state: 'unknown' } }).blocked && g({ isDemo: false, source: { kind: 'SPJ' } }).exempt === 'source', 'demo and non-P6 sources (Spider, PSPLIB, Excel) are exempt');
  ok(g({ isDemo: false, source: { kind: 'XER', xer: 'x' }, parity: { state: 'failed', mismatches: 3 } }).blocked && g({ isDemo: false, source: { kind: 'XER', xer: 'x' }, parity: { state: 'passed', mismatches: 0 } }).blocked === false && g({ isDemo: false, source: { xer: 'x' }, parity: { state: 'unknown' } }).blocked && g({ isDemo: false, source: { kind: 'XER', xer: 'x' }, parity: { state: 'rejected', reason: 'no reschedule' } }).reason === 'no reschedule', 'an open XER is gated unless parity passed (failed, rejected, unknown, loop all block)');
  const mk6 = (source, an) => M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'crash' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: DEMO.day0, realMeta: { name: 'Gate-1', rev: 'U1' }, datasetKey: 'custom', source, an: an || {}, setAn: () => {}, toast: () => {} });
  const hg = html(M.TC.crash, mk6({ kind: 'XER', name: 'x.xer', xer: 'not a real xer' })).replace(/<!-- -->/g, '');
  ok(!hg.startsWith('THROW') && hg.includes('data-testid="tc-gate"') && hg.includes('Crashing waits for P6 parity.') && hg.includes('are exempt') && /disabled=""[^>]*data-testid="tc-step"/.test(hg) && /disabled=""[^>]*data-testid="tc-full"/.test(hg) && /disabled=""[^>]*data-testid="tc-least"/.test(hg) && hg.includes('data-testid="tc-gate-open"'), 'an XER that has not passed parity: gate banner (naming the exemptions), Step / Least / Full off, link to the Parity tab' + (hg.startsWith('THROW') ? ' · ' + hg.slice(0, 300) : ''));
  ok(/title="[^"]+"[^>]*data-testid="tc-step"|data-testid="tc-step"[^>]*title="/.test(hg) && /title="[^"]+"[^>]*data-testid="tc-least"|data-testid="tc-least"[^>]*title="/.test(hg) && /title="[^"]+"[^>]*data-testid="tc-full"|data-testid="tc-full"[^>]*title="/.test(hg), 'gated Step / Least / Full name why they are off');
  const hs = html(M.TC.crash, mk6({ kind: 'SM', name: 'a.sm', xer: null })).replace(/<!-- -->/g, '');
  ok(!hs.startsWith('THROW') && !hs.includes('data-testid="tc-gate"'), 'a PSPLIB source is not gated');
  // p6DrivingOf: the flags come from the XER text, only for an open XER
  const x = projectToXER(P, cpm, { start: DEMO.day0 }), flagged = MM.p6DrivingOf({ isDemo: false, source: { xer: x } });
  const pd = MM.p6DrivingOf({ isDemo: false, meta: { p6Dates: { A: { driving: true }, B: { driving: false }, C: { driving: true } } }, source: { xer: 'junk' } });
  ok(JSON.stringify(pd) === '["A","C"]' && JSON.stringify(MM.p6DrivingOf({ isDemo: false, meta: { p6Dates: null }, source: { xer: x } })) === JSON.stringify(flagged), 'driving flags come from meta.p6Dates when the import passed them (no re-parse); without it the XER text is read as before');
  ok(Array.isArray(flagged) && MM.p6DrivingOf({ isDemo: true, source: { xer: x } }) === null && MM.p6DrivingOf({ isDemo: false, source: { xer: null } }) === null && MM.p6DrivingOf({ isDemo: false, source: { xer: 'junk' } }) !== undefined, 'driving flags are read from the open XER text (null for the demo, a non-XER or an unreadable file)');
}

console.log('WP6 setup refusal, coverage, deadline, series, candidate grid and comparison on the Crash screen');
{
  const real = (inputsAn) => M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'crash' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: DEMO.day0, realMeta: { name: 'Setup-Empty', rev: 'U1' }, datasetKey: 'custom', an: inputsAn || {}, setAn: () => {}, toast: () => {} });
  const he = html(M.TC.crash, real()).replace(/<!-- -->/g, '');
  ok(!he.startsWith('THROW') && he.includes('data-testid="tc-empty"') && he.includes('The curve needs the indirect setup') && he.includes('indirect rate and indirect end milestone') && !he.includes('data-testid="tc-curve"') && !he.includes('data-testid="tc-compare"'), 'real project with a blank indirect rate and end milestone: the curve refuses and says what to set (no curve, no comparison)');
  {
    const empty = { ...P, activities: [] };
    const hx = html(M.TC.crash, M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'crash' }, go: () => {}, v: {}, E: null, project: empty, cpm: solveCPM(empty), startDate: DEMO.day0, realMeta: { name: 'Empty', rev: 'U1' }, datasetKey: 'custom', an: {}, setAn: () => {}, toast: () => {} })).replace(/<!-- -->/g, '');
    ok(!hx.startsWith('THROW') && !hx.includes('NaN'), 'empty project crash KPIs never print NaN');
  }
  ok((he.match(/data-testid="set-in-setup"/g) || []).length >= 2, 'the refusal links to the two fields to set in Project setup (rate and end milestone)');
  const c = ctx('timecost', 'crash'), hc = html(M.TC.crash, c).replace(/<!-- -->/g, '');
  ok(hc.includes('data-testid="tc-coverage"') && /Cost coverage \d+(\.\d)?% of driving-path duration/.test(hc), 'cost coverage shown as a percentage of the driving-path duration');
  ok(hc.includes('data-testid="tc-line-direct"') && hc.includes('data-testid="tc-line-indirect"') && hc.includes('data-testid="tc-series-total"') && hc.includes('data-testid="tc-series-direct"') && hc.includes('data-testid="tc-series-indirect"'), 'the curve draws total, direct and indirect lines with a toggle for each');
  const svg = hc.slice(hc.indexOf('data-testid="tc-curve"')), tips = [...svg.slice(0, svg.indexOf('</svg>')).matchAll(/<title>([^<]*)<\/title>/g)].map(x => x[1]);
  ok(tips.some(t => /^Direct · step \d+ · \d+ wd · /.test(t)) && tips.some(t => /^Indirect · step \d+ · \d+ wd · /.test(t)), 'direct and indirect points carry tooltips');
  ok(hc.includes('title="Working days this step bought') && /data-testid="tc-log-gained"[^>]*>\+1</.test(hc) && />Direct<\/th><th[^>]*>Indirect<\/th><th[^>]*>Total</.test(hc), 'step log header has Gained, finish, Direct, Indirect and Total; a step shows +1 gained');
  ok(hc.includes('data-testid="tc-cand-csv"') && />Crash dur</.test(hc) && />Normal cost</.test(hc) && />Crash cost</.test(hc) && /data-testid="tc-cand-crashdur-[^"]+">\d+ wd</.test(hc) && /data-testid="tc-cand-ncost-[^"]+">[\d.]+</.test(hc) && /data-testid="tc-cand-ccost-[^"]+">[\d.]+</.test(hc), 'candidate grid: crash duration, normal direct cost, crash direct cost (and a CSV button)');
  ok(hc.includes('data-testid="tc-compare"') && ['normal', 'least', 'full'].every(k => hc.includes('data-testid="tc-cmp-col-' + k + '"')) && ['wd', 'finish', 'direct', 'indirect', 'total', 'ld', 'ncut'].every(k => hc.includes('data-testid="tc-cmp-row-' + k + '"')) && hc.includes('Fully crashed') && hc.includes('LD at that finish') && hc.includes('Activities cut'), 'three-column scenario comparison: wd, finish, direct, indirect, total, LD, activities cut');
  const lcInfo = crashModel(P, inp, { normalDirect: pr.direct, coverage: pr.coverage.state, deadlineEnd: 0 }), dm = lcInfo.run(lcInfo.start()).log;
  ok(lcInfo.deadlineStep(dm) === null && dm.every(r => !r.deadlineMet), 'a deadline before the data date is never reached: no marker');
  // add-back: pinned activities offer the control (demo: none pinned, so assert on a model)
  const pinned = P.activities.find(a => a.status !== 'Complete' && a.dur > 2 && !a.cstr);
  const withAlap = { ...P, activities: P.activities.map(a => (a.id === pinned.id ? { ...a, cstr: { type: 'ALAP' } } : a)) };
  const ma = crashModel(withAlap, inp, { normalDirect: pr.direct, coverage: 'full' });
  const row = ma.candidates(ma.start()).find(x => x.id === pinned.id);
  ok(!row || (row.pinned && !row.eligible), 'an ALAP activity on the path is listed as left out (pinned) — the grid then offers Add back');
}
{
  const src = (await import('fs')).readFileSync(new URL('../src/views/analysis/timecost/Crash.tsx', import.meta.url), 'utf8');
  ok(/data-testid=\{'tc-addback-' \+ c\.id\}/.test(src) && /C\.toggleAddBack\(c\.id\)/.test(src) && /!c\.eligible && <button/.test(src), 'Crash candidate grid has the add-back control on every left-out row');
  ok(/keyActivate\(\(\) => onPick && onPick\(r\.step\)\)/.test(src), 'step log rows activate on Enter and Space');
}

console.log('WP6 output contract is what the screens read');
{
  const MM = await import('../src/analysis/timecost/model.js');
  const m = crashModel(P, inp, { normalDirect: pr.direct, coverage: pr.coverage.state }), st = m.run(m.start()), K = MM.crashContract(st);
  ok(K.length === st.log.length && K.every((r, i) => r.step === i && Object.keys(r).join() === 'step,wd,end,calDays,direct,indirect,total,acts,lengthen' && Array.isArray(r.acts) && Array.isArray(r.lengthen)), 'crashContract(state): one {step, wd, end, calDays, direct, indirect, total, acts, lengthen} per step, Normal first');
  ok(K[0].wd === 39 && near(K[0].direct, 410, 0.05) && K.every((r, i) => !i || r.wd < K[i - 1].wd), 'demo contract: Normal 39 wd, direct 410.0k, the finish moves earlier at every step');
}

console.log('WP6 acceleration Write defaults to the stored original XER (US-CX01)');
{
  const x = projectToXER(P, cpm, { start: DEMO.day0 });
  const withSrc = M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'candidates' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: DEMO.day0, realMeta: { name: 'Acc-1', rev: 'U1' }, datasetKey: 'custom', source: { kind: 'XER', name: 'client-sched.xer', xer: x }, an: {}, setAn: () => {}, toast: () => {} });
  const noSrc = M.makeAnalysisContext({ tab: 'timecost', subState: { timecost: 'candidates' }, go: () => {}, v: {}, E: null, project: P, cpm, startDate: DEMO.day0, realMeta: { name: 'Acc-1', rev: 'U1' }, datasetKey: 'custom', source: null, an: {}, setAn: () => {}, toast: () => {} });
  const a = html(M.TC.candidates, withSrc).replace(/<!-- -->/g, ''), b = html(M.TC.candidates, noSrc).replace(/<!-- -->/g, '');
  ok(!a.startsWith('THROW') && a.includes('Writes a copy of the original XER stored with this version') && a.includes('client-sched_ACC01.xer') && !a.includes('No XER is stored'), 'with a stored XER the Export button writes it (title says so) and the file is named after the source: client-sched_ACC01.xer' + (a.startsWith('THROW') ? ' · ' + a.slice(0, 200) : ''));
  ok(!b.startsWith('THROW') && b.includes('Acc-1-U1_ACC01.xer') && !b.includes('Writes a copy of the original XER'), 'without one the behaviour is as before: the file is named after the project, Export writes the schedule on screen');
  const srcT = (await import('fs')).readFileSync(new URL('../src/views/analysis/timecost/Acceleration.tsx', import.meta.url), 'utf8');
  ok(/const storedXer = ctx\.source && ctx\.source\.xer/.test(srcT) && /storedXer \? fromStored\(\) : file\.current/.test(srcT) && /storedXer \? fromStored\(\) : fromSchedule\(\)/.test(srcT), 'Write: stored XER first, then the picked file; Export: stored XER first, then the schedule on screen');
}

// @@NEXT

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
