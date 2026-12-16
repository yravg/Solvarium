// test:aud2-forensic — audit v2 W6 (AUD2-D1..D4) on small synthetic networks, every number hand-computed (Mon-Fri calendar, day 0 = Mon 15/07/2024).
// D1 calculation options panel rows (what the engine honours), D2 out-of-sequence per FS/SS/FF/SF + lag, D3 as-planned vs as-built,
// D4 TIA: completion delta in wd and cd, activities that became critical, the method name, the Markdown report. No client data.
import * as E from '../src/engine/engine.js';
import { outOfSequence, oosSummary } from '../src/analysis/forensics/oos.js';
import { asPlannedAsBuilt, asBuiltMd } from '../src/analysis/forensics/asBuilt.js';
import { solveFrom } from '../src/state/commit.js';
import { calcPanelRows, latestActual, readCalcOptions, commitCalcOption } from '../src/analysis/forensics/calcPanel.js';
import * as TIA from '../src/analysis/forensics/tia.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const H = 120, cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, H);
const act = (id, dur, preds = [], x = {}) => ({ id, name: 'Act ' + id, wbs: 'W', dur, cal: 'Std', preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req: {}, ...x });
const proj = (acts, x = {}) => ({ key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'Std', calendars: { Std: cal }, resources: [], activities: acts, dataDate: 0, ...x });
const L = (id, type, lag = 0) => ({ id, type, lag });

console.log('D2 out-of-sequence: FS / SS / FF / SF with lags, from actual dates');
{
  // A complete days 0..7 (finish exclusive 8 = last work day Mon 22/07). Working days: 0-4, 7-11, 14-18 ...
  const p = proj([
    act('A', 5, [], { status: 'Complete', actStart: 0, actFinish: 8 }),
    act('B', 3, [L('A', 'FS')], { status: 'Active', actStart: 7 }),            // FS 0: allowed 8, started 7 -> early 1 wd
    act('F', 3, [L('A', 'FS', 3)], { status: 'Active', actStart: 11 }),        // FS +3: allowed advanceWork(8,3) = 11 -> in sequence
    act('G', 3, [L('A', 'FS', 3)], { status: 'Active', actStart: 10 }),        // FS +3: started 10 -> early 1 wd
    act('C', 3, [L('A', 'SS', 2)], { status: 'Active', actStart: 1 }),         // SS +2: allowed advanceWork(0,2) = 2, started 1 -> early 1 wd
    act('D', 3, [L('A', 'FF', 1)], { status: 'Complete', actStart: 2, actFinish: 8 }), // FF +1: allowed finish 9, finished 8 -> early 1 wd
    act('E', 3, [L('A', 'SF')], { status: 'Complete', actStart: 1, actFinish: 4 }),    // SF 0: allowed finish 0 -> in sequence
    act('X', 4),                                                               // not started
    act('Hx', 2, [L('X', 'FS')], { status: 'Active', actStart: 9 }),           // FS from an unfinished predecessor
    act('Ix', 2, [L('X', 'SS')], { status: 'Active', actStart: 12 }),          // SS from an unstarted predecessor
    act('Kx', 2, [L('X', 'FS')], { status: 'Active' }),                        // no actual date: the status says started
    act('Lx', 2, [L('X', 'FF')], { status: 'Complete' }),                      // FF: finished while the predecessor is unfinished
    act('Jx', 2, [L('X', 'FS')], { actStart: 25 }),                            // actual after the data date: not progress yet
  ], { dataDate: 20 });
  const r = outOfSequence(p), by = Object.fromEntries(r.map(x => [x.to, x]));
  eq(r.map(x => x.to).sort(), ['B', 'C', 'D', 'G', 'Hx', 'Ix', 'Kx', 'Lx'], 'eight out-of-sequence links, F / E / Jx are in sequence');
  eq([by.B.reason, by.B.early], ['early', 1], 'FS: B started 1 wd before A finished');
  eq([by.G.reason, by.G.early, by.G.allowed], ['early', 1, 11], 'FS +3 lag: G allowed from day 11 (Thu 25/07), started 1 wd early');
  eq([by.C.type, by.C.early], ['SS', 1], 'SS +2 lag: C started 1 wd early');
  eq([by.D.type, by.D.early], ['FF', 1], 'FF +1 lag: D finished 1 wd early');
  eq([by.Hx.reason, by.Ix.reason, by.Kx.reason, by.Lx.reason], ['notFinished', 'notStarted', 'notFinished', 'notFinished'], 'open predecessors: FS / SS / status-only / FF');
  eq(oosSummary(r), { links: 8, acts: 8 }, 'count: 8 links on 8 activities');
  eq(outOfSequence(proj([act('A', 5), act('B', 3, ['A'])])), [], 'no progress, no out-of-sequence');
}

console.log('D3 as-planned vs as-built');
const chain = () => [act('A', 5), act('B', 5, ['A']), act('C', 5, ['B'])];
{
  const base = { label: 'Baseline', startDate: '2024-07-15', project: proj(chain()) };
  // update: A done 15/07-22/07 (6 wd), B started Tue 23/07 with 3 wd left at data date Thu 25/07 (day 10)
  const q = proj(chain(), { dataDate: 10 });
  Object.assign(q.activities[0], { status: 'Complete', actStart: 0, actFinish: 8 });
  Object.assign(q.activities[1], { status: 'Active', actStart: 8, remain: 3 });
  const cur = { label: 'Update 1', startDate: '2024-07-15', project: q };
  const res = asPlannedAsBuilt(base, cur), by = Object.fromEntries(res.rows.map(r => [r.id, r]));
  eq([by.A.state, by.A.plannedStart, by.A.plannedFinish, by.A.builtStart, by.A.builtFinish], ['actual', '2024-07-15', '2024-07-19', '2024-07-15', '2024-07-22'], 'A: planned 15-19/07, as-built 15-22/07');
  eq([by.A.plannedDur, by.A.builtDur, by.A.startVar, by.A.finishVar, by.A.finishVarCd], [5, 6, 0, 1, 3], 'A: 5 wd planned, 6 wd as built, finish +1 wd / +3 cd');
  eq([by.B.state, by.B.builtStart, by.B.builtFinish, by.B.startVar, by.B.finishVar], ['started', '2024-07-23', '2024-07-29', 1, 1], 'B: actual start Tue 23/07 (+1 wd), forecast finish Mon 29/07 (+1 wd)');
  eq([by.C.state, by.C.builtStart, by.C.builtFinish, by.C.finishVar], ['forecast', '2024-07-30', '2024-08-05', 1], 'C: forecast 30/07-05/08 (+1 wd)');
  eq(res.completion, { before: '2024-08-02', after: '2024-08-05', wd: 1, cd: 3 }, 'completion 02/08 -> 05/08: +1 wd, +3 cd');
  eq(res.slipped.map(r => r.id), ['A', 'B', 'C'], 'three slipped activities');
  ok(/MIP 3\.1 \/ 3\.2/.test(asBuiltMd(res)) && asBuiltMd(res).includes('| A |'), 'Markdown names the method and lists the rows');
}

console.log('D4 TIA: completion delta, became critical, method, Markdown');
{
  // A(5) -> C(5) -> Z(1); A -> B(3) -> Z. B has 2 wd float. Z finishes Mon 29/07 (day 14).
  const p = proj([act('A', 5), act('C', 5, ['A']), act('B', 3, ['A']), act('Z', 1, ['C', 'B'])]);
  const U1 = { label: 'Update 1', startDate: '2024-07-15', project: p, options: { retainedLogic: true } };
  const EV = { id: 'EV-01', title: 'Late design', date: '2024-07-15', tag: 'employer', fragnet: { acts: [{ id: 'F-1', name: 'Redesign', dur: 6 }], links: [], ties: [{ from: 'A', to: 'F-1' }, { from: 'F-1', to: 'B' }] } };
  const im = TIA.impact(U1, EV, []);
  // F-1 runs days 7..14 (6 wd), B 15-17, Z Fri 02/08 -> +4 wd, +4 cd
  eq([im.finish.before, im.finish.after, im.finish.days, im.finish.cd], ['2024-07-29', '2024-08-02', 4, 4], 'completion 29/07 -> 02/08: +4 wd, +4 cd');
  eq(im.crit.became.map(c => c.id + (c.fragnet ? '*' : '') + ':' + c.before + '>' + c.after), ['B:2>0', 'F-1*:null>0'], 'became critical: B (2 wd float -> 0) and the fragnet F-1');
  eq(im.crit.left.map(c => c.id + ':' + c.before + '>' + c.after), ['C:0>4'], 'C is no longer critical (0 -> 4 wd)');
  const run = TIA.tiaRun([U1], [EV], []);
  eq(run.rows[0].crit.became.map(c => c.id), ['B', 'F-1'], 'the window row carries the critical change');
  eq(TIA.methodOf(run), 'AACE 29R-03 MIP 3.7 (modelled, additive, multiple base)', 'window run: MIP 3.7 named');
  eq(TIA.methodOf(TIA.tiaRun([U1], [EV], [], 'single', 0)), 'AACE 29R-03 MIP 3.6 (modelled, additive, single base)', 'single-base run: MIP 3.6 named');
  ok(TIA.TIA_METHOD === 'AACE 29R-03 MIP 3.6 / 3.7 (modelled, additive)', 'screen label of the method');
  const md = TIA.tiaReportMd(run, 'TIA test');
  ok(md.startsWith('# TIA test') && md.includes('MIP 3.7 (modelled, additive') && md.includes('+4 wd, +4 cd') && md.includes('- EV-01: B, F-1 (fragnet); no longer critical: C'), 'Markdown: method, completion wd + cd, became critical');
  eq(p.activities.length, 4, 'the update itself is unchanged');
}

console.log('D1 calculation options panel');
{
  const row = (r, k) => r.rows.find(x => x.key === k);
  const eng = (progress = 'Retained logic', criticalType = 'CT_TotFloat', source = 'default') => ({ progress, criticalType, source });
  const day = calcPanelRows({ profile: 'day', file: null, engine: eng(), dataDate: 10, startDate: '2024-07-15', latestActual: 9 });
  eq([row(day, 'progress').value, row(day, 'progress').honoured, row(day, 'progress').source, row(day, 'progress').edit], ['Retained logic', 'yes', 'default', 'progress'], 'no file: retained logic, engine default, honoured, editable');
  eq([row(day, 'critical').value, row(day, 'critical').honoured, row(day, 'critical').edit], ['Total float <= 0h', 'yes', 'criticalType'], 'day grid: critical = TF <= 0, honoured, editable');
  eq([row(day, 'dataDate').value, row(day, 'dataDate').why], ['2024-07-25', 'dd'], 'data date Thu 25/07');
  ok(!row(day, 'floatType'), 'no file: no P6-only rows');
  const file = (o) => ({ present: true, opts: { progress: 'Retained logic', criticalType: 'CT_TotFloat', criticalHours: 0, floatType: 'FT_FF', lagCal: 'rcal_Predecessor', ...o } });
  const dayOv = calcPanelRows({ profile: 'day', file: file({ progress: 'Progress override', criticalType: 'CT_DrivPath' }), engine: eng('Progress override', 'CT_DrivPath', 'file'), dataDate: 10, startDate: '2024-07-15', latestActual: 12 });
  eq([row(dayOv, 'progress').honoured, row(dayOv, 'progress').why, row(dayOv, 'progress').source], ['yes', 'dayOverride', 'file'], 'day grid: progress override from the file is honoured');
  eq([row(dayOv, 'critical').value, row(dayOv, 'critical').honoured, row(dayOv, 'critical').why], ['Longest path', 'yes', 'dayLongest'], 'day grid: longest path honoured');
  eq([row(dayOv, 'floatType').honoured, row(dayOv, 'dataDate').why, row(dayOv, 'dataDate').latest], ['no', 'actualAfterDd', '2024-07-27'], 'float type stays P6 only; actual after the data date is flagged');
  const dayAd = calcPanelRows({ profile: 'day', file: null, engine: eng('Actual dates', 'CT_TotFloat', 'record'), dataDate: 0 });
  eq([row(dayAd, 'progress').honoured, row(dayAd, 'progress').why, row(dayAd, 'progress').source], ['no', 'dayActual', 'record'], 'day grid: Actual dates on the record is display only');
  const dayH = calcPanelRows({ profile: 'day', file: file({ criticalHours: 8 }), engine: eng(), dataDate: 0 });
  eq([row(dayH, 'critical').value, row(dayH, 'critical').honoured], ['Total float <= 8h', 'no'], 'day grid: a critical-hours threshold is not applied');
  // the panel's write path: commitCalcOption -> setCalcEngineOptions -> app.wsCommit, re-solved by commit.js solveFrom (cpmWithCalc).
  // A 5 -> B 5 is the driving path to the last finish (day 10); X 3 alone with FNLT day 2 has total float -1 wd: critical by TF, not driving.
  const lp = proj([act('A', 5), act('B', 5, ['A']), act('X', 3, [], { cstr: { type: 'FNLT', day: 2 } })]);
  const app = { project: lp, baseline: solveFrom(E, null, lp), wsCommit(next) { this.project = next; this.baseline = solveFrom(E, null, next); return { ok: true }; } };
  const crit = () => [...app.baseline.critical].sort();
  eq(crit(), ['A', 'B', 'X'], 'total float <= 0: A, B and X (TF -1) are critical');
  ok(commitCalcOption(app, { criticalType: 'CT_DrivPath' }, 'set').ok && app.project.ext.F19.p6.criticalType === 'CT_DrivPath', 'the panel commits the critical rule on the record');
  eq(crit(), ['A', 'B'], 'longest path: only the driving path A, B is critical');
  eq([row(calcPanelRows(readCalcOptions(app)), 'critical').honoured, row(calcPanelRows(readCalcOptions(app)), 'critical').source], ['yes', 'record'], 'the panel reads the committed rule back from the record');
  ok(readCalcOptions(app).whatIf === null, 'progress / critical rule on the record are not reported as what-ifs');
  const p6 = calcPanelRows({ profile: 'p6', file: file({ progress: 'Actual dates', criticalType: 'CT_DrivPath', useExpectEnd: true, multiPath: true }), dataDate: 0, startDate: '2024-07-15', latestActual: null });
  eq([row(p6, 'progress').honoured, row(p6, 'progress').why, row(p6, 'critical').honoured, row(p6, 'lagCal').honoured, row(p6, 'useExpectEnd').honoured, row(p6, 'multiPath').honoured], ['yes', 'p6', 'yes', 'yes', 'yes', 'yes'], 'P6 profile: Actual dates, longest path, lag calendar, Expected Finish, Multiple Float Paths honoured');
  ok(commitCalcOption(app, { useExpectEnd: true, multiPath: true }, 'set').ok && app.project.ext.F19.p6.useExpectEnd === true && app.project.ext.F19.p6.multiPath === true, 'the panel commits useExpectEnd and multiPath on the record');
  ok(readCalcOptions(app).whatIf === null, 'useExpectEnd and multiPath on the record are not reported as what-ifs');
  const sp = calcPanelRows({ profile: 'spider', file: null, dataDate: 0, startDate: '2024-07-15', latestActual: null });
  eq([row(sp, 'progress').honoured, row(sp, 'critical').honoured], ['na', 'na'], 'Spider profile: the P6 options do not apply');
  eq(latestActual(proj([act('A', 5, [], { status: 'Complete', actStart: 0, actFinish: 8 }), act('B', 2, [], { actStart: 3 })])), 7, 'latest actual = last working day of the exclusive finish');
}

console.log(fails ? `\ntest:aud2-forensic: ${fails} failed` : '\ntest:aud2-forensic: all passed');
process.exit(fails ? 1 : 0);
