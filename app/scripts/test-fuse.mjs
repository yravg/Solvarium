// Acumen Fuse metrics (src/analysis/quality/fuse.js) and the .afw metric reader (src/io/afw.js), hand-computed on synthetic data.
// The rules come from the owner's Fuse exports (scripts/test-fuse-golden.mjs scores them); each check below names the rule it holds.
import { parseXER } from '../src/io/xer.js';
import { readAfwMetrics } from '../src/io/afw.js';
import { fuseRowsFromXer, evalFormula, passes, evalMetric, bandOf, roundEven, fuseRibbons, fuseFormat, fuseScore, fusePhases, phaseRows, FUSE_LIBRARY } from '../src/analysis/quality/fuse.js';

let fail = 0;
const chk = (cond, msg) => { if (!cond) fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${msg}`); };
const near = (a, b, e = 1e-9) => typeof a === 'number' && Math.abs(a - b) <= e;
const D = (s) => Date.parse(s.replace(' ', 'T') + ':00Z') / 86400000;

// ---------------------------------------------------------------- synthetic XER
const table = (name, fields, rows) => ['%T\t' + name, '%F\t' + fields.join('\t'), ...rows.map(r => '%R\t' + fields.map(f => r[f] ?? '').join('\t'))].join('\n');
const day = (n, shifts) => '(0||' + n + '()(' + shifts.map((s, i) => '(0||' + i + '(s|' + s[0] + '|f|' + s[1] + ')())').join('') + '))';
const C8 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => day(d, d === 1 || d === 7 ? [] : [['08:00', '12:00'], ['13:00', '17:00']])).join('') + '))(0||Exceptions()())))';
const C24 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => day(d, [['00:00', '00:00']])).join('') + '))(0||Exceptions()())))';
const TF = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_type', 'status_code', 'task_code', 'task_name', 'total_float_hr_cnt', 'free_float_hr_cnt', 'remain_drtn_hr_cnt', 'target_drtn_hr_cnt',
  'cstr_type', 'act_start_date', 'act_end_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'restart_date', 'reend_date', 'driving_path_flag'];
const xer = (...a) => parseXER(xerText(...a));
let curText = null;
function xerText(tnow, tasks, links = []) {
  return (['ERMHDR\t19.12', table('PROJECT', ['proj_id', 'proj_short_name', 'last_recalc_date', 'critical_drtn_hr_cnt', 'critical_path_type'], [{ proj_id: '1', proj_short_name: 'P', last_recalc_date: tnow, critical_drtn_hr_cnt: '0', critical_path_type: 'CT_TotFloat' }]),
    table('CALENDAR', ['clndr_id', 'clndr_name', 'day_hr_cnt', 'clndr_data'], [{ clndr_id: '8', clndr_name: '5x8', day_hr_cnt: '8', clndr_data: C8 }, { clndr_id: '24', clndr_name: '7x24', day_hr_cnt: '24', clndr_data: C24 }]),
    table('PROJWBS', ['wbs_id', 'proj_id', 'parent_wbs_id', 'proj_node_flag', 'wbs_short_name', 'wbs_name'], [{ wbs_id: '1', proj_id: '1', proj_node_flag: 'Y', wbs_short_name: 'P' },
      { wbs_id: '2', proj_id: '1', parent_wbs_id: '1', proj_node_flag: 'N', wbs_short_name: 'CIV', wbs_name: 'Civil' }, { wbs_id: '3', proj_id: '1', parent_wbs_id: '2', proj_node_flag: 'N', wbs_short_name: 'FDN', wbs_name: 'Foundations' }]),
    table('TASK', TF, tasks.map(t => ({ proj_id: '1', wbs_id: '1', ...t }))),
    table('TASKPRED', ['task_pred_id', 'task_id', 'pred_task_id', 'pred_type', 'lag_hr_cnt'], links), '%E'].join('\n'));
}
//   A complete on 5x8: Tue 2 Jan 08:00 -> Fri 5 Jan 17:00 = 4 working days; blank float reads as 0.
//   B in progress on 5x8 since Mon 8 Jan 13:00, data date Wed 10 Jan 00:00: Mon 4 h + Tue 8 h = 12 h = 1.5 d; float 244 h / 8 = 30.5 d -> 30 (half to even).
//   C planned on 7x24, float 732 h / 24 = 30.5 d -> 30, Start On constraint; D finish milestone, blank float; E level of effort; F WBS summary.
//   Links: X (other project) -> A FS, A -> B FS, B -> C SS +8 h (a lag), C -> D FS -24 h (a lead).
const cur = parseXER(curText = xerText('2024-01-10 00:00', [
  { task_id: '1', wbs_id: '3', clndr_id: '8', task_type: 'TT_Task', status_code: 'TK_Complete', task_code: 'A', target_drtn_hr_cnt: '32', remain_drtn_hr_cnt: '0', act_start_date: '2024-01-02 08:00', act_end_date: '2024-01-05 17:00' },
  { task_id: '2', clndr_id: '8', task_type: 'TT_Task', status_code: 'TK_Active', task_code: 'B', target_drtn_hr_cnt: '40', remain_drtn_hr_cnt: '24', total_float_hr_cnt: '244', act_start_date: '2024-01-08 13:00', reend_date: '2024-01-12 17:00' },
  { task_id: '3', clndr_id: '24', task_type: 'TT_Task', status_code: 'TK_NotStart', task_code: 'C', target_drtn_hr_cnt: '48', remain_drtn_hr_cnt: '48', total_float_hr_cnt: '732', cstr_type: 'CS_MSO', early_start_date: '2024-01-11 00:00', early_end_date: '2024-01-13 00:00' },
  { task_id: '4', clndr_id: '24', task_type: 'TT_FinMile', status_code: 'TK_NotStart', task_code: 'D', target_drtn_hr_cnt: '0', remain_drtn_hr_cnt: '0', early_start_date: '2024-01-14 00:00', early_end_date: '2024-01-14 00:00' },
  { task_id: '5', clndr_id: '24', task_type: 'TT_LOE', status_code: 'TK_NotStart', task_code: 'E', target_drtn_hr_cnt: '24', remain_drtn_hr_cnt: '24', total_float_hr_cnt: '0', early_start_date: '2024-01-11 00:00', early_end_date: '2024-01-12 00:00' },
  { task_id: '6', clndr_id: '24', task_type: 'TT_WBS', status_code: 'TK_NotStart', task_code: 'F', target_drtn_hr_cnt: '24', remain_drtn_hr_cnt: '24', total_float_hr_cnt: '0', early_start_date: '2024-01-11 00:00', early_end_date: '2024-01-12 00:00' },
], [
  { task_pred_id: '1', task_id: '1', pred_task_id: '999', pred_type: 'PR_FS', lag_hr_cnt: '0' },
  { task_pred_id: '2', task_id: '2', pred_task_id: '1', pred_type: 'PR_FS', lag_hr_cnt: '0' },
  { task_pred_id: '3', task_id: '3', pred_task_id: '2', pred_type: 'PR_SS', lag_hr_cnt: '8' },
  { task_pred_id: '4', task_id: '4', pred_task_id: '3', pred_type: 'PR_FS', lag_hr_cnt: '-24' },
]));
// baseline (previous update, data date 1 Jan): planned starts A 2 Jan, B 3 Jan, C 9 Jan (all inside (1 Jan, 10 Jan]); D finishes 12 Jan (outside)
const base = xer('2024-01-01 00:00', [
  { task_id: '11', clndr_id: '8', task_type: 'TT_Task', status_code: 'TK_NotStart', task_code: 'A', target_drtn_hr_cnt: '32', early_start_date: '2024-01-02 08:00', early_end_date: '2024-01-05 17:00' },
  { task_id: '12', clndr_id: '8', task_type: 'TT_Task', status_code: 'TK_NotStart', task_code: 'B', target_drtn_hr_cnt: '40', early_start_date: '2024-01-03 08:00', early_end_date: '2024-01-09 17:00' },
  { task_id: '13', clndr_id: '24', task_type: 'TT_Task', status_code: 'TK_NotStart', task_code: 'C', target_drtn_hr_cnt: '48', early_start_date: '2024-01-09 00:00', early_end_date: '2024-01-11 00:00' },
  { task_id: '14', clndr_id: '24', task_type: 'TT_FinMile', status_code: 'TK_NotStart', task_code: 'D', target_drtn_hr_cnt: '0', early_start_date: '2024-01-12 00:00', early_end_date: '2024-01-12 00:00' },
]);

console.log('— rows from the XER —');
const { rows, project } = fuseRowsFromXer(cur, { baseline: base });
const R = Object.fromEntries(rows.map(r => [r.id, r]));
chk(rows.length === 6, '6 activities of the subject project');
chk(R.A.totalfloat === 0 && R.D.totalfloat === 0, 'a blank total float reads as 0 (completed A, open milestone D)');
chk(R.B.totalfloat === 30 && R.C.totalfloat === 30, 'floats in whole days of the own calendar, half to even: 244 h / 8 = 30.5 -> 30, 732 h / 24 = 30.5 -> 30');
chk(near(R.A.actualduration, 4), 'Actual Duration of a completed activity = working days start -> finish on its calendar (4)');
chk(near(R.B.actualduration, 1.5), 'Actual Duration while in progress = working days start -> data date (Mon 13-17 + Tue = 12 h = 1.5)');
chk(R.C.actualduration === 0 && near(R.B.remainingduration, 3) && near(R.B.originalduration, 5), 'not started = 0; remaining / original in days (24 h / 8, 40 h / 8)');
chk(R.A.numberofpredecessors === 0 && R.A.numberofexternalpredecessors === 1 && R.A.numberofsuccessors === 1, 'a predecessor in another project counts as external');
chk(R.A.wbs === 'CIV.FDN' && R.A._wbs1 === 'Civil' && R.B.wbs === null, 'WBS code below the project node; its top level names the WBS ribbon');
chk(fuseRibbons(rows, '_wbs1').map(g => g.label + ':' + g.rows.length).join(' ') === 'Civil:1 (blank):5' && fuseRibbons(rows, '').map(g => g.rows.length).join() === '6', 'ribbons by a field (blank last) and the whole project');
chk(R.C.numberoflags === 1 && R.D.numberofleads === 1 && R.B.numberoflags === 0, 'a positive lag / a negative lag (lead) counts on the successor');
chk(R.C.numberoffspredecessors === 0 && R.C.numberofpredecessors === 1 && R.D.numberoffspredecessors === 1, 'FS predecessors counted apart (C has one SS)');
chk(R.C.activityconstraint === 'MustStartOn' && R.A.activityconstraint === null, 'P6 Start On -> MustStartOn');
chk(R.D.activitytypeex === 'Finish Milestone' && R.E.activitytypeex === 'Level of Effort' && R.F.activitytypeex === 'WBS Summary', 'Activity Type Ex values');
chk(R.B.activitystatus === 'In Progress' && R.A.activitystatus === 'Complete' && R.C.activitystatus === 'Planned', 'Activity Status values');
chk(R.C.baselinestart === D('2024-01-09 00:00') && near(R.B.baselineduration, 5) && R.E.baselinestart === null, 'baseline fields from the previous update matched by Activity ID; none for a new activity');
chk(project.projecttimenow === D('2024-01-10 00:00') && project.baselineprojecttimenow === D('2024-01-01 00:00'), 'Project Time Now = data date; Baseline Project Time Now = the baseline data date');
chk(R.A.start === D('2024-01-02 08:00') && R.C.start === D('2024-01-11 00:00') && R.B.finish === D('2024-01-12 17:00'), 'Start / Finish = actual, else remaining early dates');
chk(roundEven(2.5) === 2 && roundEven(3.5) === 4 && roundEven(-2.5) === -2 && roundEven(2.6) === 3, 'round half to even');

console.log('\n— filters —');
const env = { project, vars: { floatcriticality: 30 } };
const all = { complete: true, hammock: true, inProgress: true, milestone: true, normal: true, planned: true, summary: true };
const ids = (f) => rows.filter(r => passes(r, f, env)).map(r => r.id).join('');
chk(ids({ expressions: [], include: { ...all, milestone: false, hammock: false, summary: false } }) === 'ABC', 'include flags: no milestone / hammock / summary');
chk(ids({ expressions: [], include: { ...all, complete: false } }) === 'BCDEF', 'include flags: no complete');
chk(ids({ expressions: [{ left: 'Actual Start', op: '<>', right: 'False' }], include: all }) === 'ABCDEF', '"Actual Start <> False" on a date filters nothing');
chk(ids({ expressions: [{ left: 'Actual Start', op: '<>', right: '' }], include: all }) === 'AB', '"<> blank" = has a value');
chk(ids({ expressions: [{ left: 'Baseline Start', op: '<=', right: 'Project Time Now' }, { left: 'Baseline Start', op: '>=', right: 'Baseline Project Time Now' }], include: all }) === 'ABC', 'right side naming a project field; expressions AND');
chk(ids({ expressions: [{ left: 'Total Float', op: '<=', right: 'Float Criticality' }], include: all }) === 'ABCDEF', 'right side naming a variable');
chk(ids({ expressions: [{ left: 'Some Code', op: '<>', right: 'Deleted Scope' }], include: all }) === 'ABCDEF', 'an activity without the code passes "<> value"');
chk(ids({ expressions: [{ left: 'Total Float', op: '<', right: '0' }], include: all }) === '', 'numeric literal');

console.log('\n— formulas —');
const F = (s, rs = rows) => evalFormula(s, { rows: rs, ...env, periodStart: D('2024-01-05 00:00'), periodFinish: D('2024-01-13 00:00') });
chk(F('SUM((NumberOfPredecessors+NumberofExternalPredecessors=0)*1)') === 2, 'SUM of a boolean array times 1 (E, F have no predecessor)');
chk(F('SUM(NumberOfPredecessors=0)') === 0, 'SUM skips booleans in a range (Excel)');
chk(near(F('AVERAGE(TotalFloat)', rows.slice(0, 4)), 15), 'AVERAGE over A..D floats 0, 30, 30, 0 = 15');
chk(F('COUNTA(ID)') === 6 && F('SUM(ISNUMBER(ActualStart)*1)') === 2 && F('SUM(ISBLANK(ActualFinish)*1)') === 5, 'COUNTA / ISNUMBER / ISBLANK');
chk(F('MIN(IF(ISNUMBER(BaselineStart), BaselineStart, FALSE))') === D('2024-01-02 08:00'), 'MIN(IF(ISNUMBER(x), x, FALSE)) skips the FALSE entries');
chk(F('SUM((Start>=_PeriodStart)*1)') === 5, '_PeriodStart (B..F start on or after 5 Jan)');
chk(F('SUM(((ActivityConstraint="mustStartOn")+(ActivityConstraint="MandatoryStart")>0)*1)') === 1, 'text compares ignore case; OR as a sum > 0');
chk(F('IF(SUM((NumberOfLeads>0)*1)=1, "X", "ok")') === 'X', 'IF returning text');
chk(F('(ProjectTimeNow-BaselineProjectTimeNow)/0') === null, 'division by zero = blank (#DIV/0!)');
chk(evalFormula('AND(NumberOfLags>0, TotalFloat<=30)', { row: R.C, ...env }) === true, 'per-activity (highlight) evaluation');

console.log('\n— one metric —');
const period = [{ left: 'Baseline Start', op: '<=', right: 'Project Time Now' }, { left: 'Baseline Start', op: '>=', right: 'Baseline Project Time Now' }];
const inc = { ...all, hammock: false, summary: false };
const started = { name: 'Planned Starts - Started', formula: 'Sum(isnumber(actualstart)*1)', percentFormula: 'Sum(isblank(actualstart)*1)/3', advancedPrimary: true, advancedSecondary: false, usePercentFormula: true,
  filters: { primary: { expressions: period, include: inc }, secondary: { expressions: period, include: inc } }, thresholds: [{ name: 'Low', min: 0, color: '#FF008000' }, { name: 'High', min: 0.5, color: '#FFFF0000' }] };
const r1 = evalMetric(started, rows, project, env.vars);
chk(r1.primary === 2 && near(r1.secondary, 2 / 3), 'Formula over the primary population (2 of A, B, C started); a PercentFormula the metric does not use is ignored: secondary = 2 / 3');
chk(r1.band && r1.band.name === 'High', 'band = largest MinValue <= value (0.667 -> High)');
chk(r1.ids.length === 0, 'tripwire tab off (UseHighlightFormula false): no exceptions, the Activity Browser lists nothing (Acumen help)');
const r2 = evalMetric({ ...started, advancedSecondary: true }, rows, project, env.vars);
chk(near(r2.secondary, 1 / 3), 'AdvancedSecondaryFormula on: the PercentFormula is evaluated (1 not started / 3)');
const r3 = evalMetric({ ...started, advancedPrimary: false, useHighlightFormula: true, highlightFormula: 'ISNUMBER(ActualStart)' }, rows, project, env.vars);
chk(r3.primary === 3 && r3.ids.join('') === 'AB', 'AdvancedPrimaryFormula off: primary = the population count; highlight formula picks the drill-down');
chk(evalMetric({ ...started, usePercentFormula: false }, rows, project, env.vars).secondary === null, 'no UsePercentFormula: secondary blank');
const ml = [{ name: 'Low', min: 0.00001 }, { name: 'Medium', min: 0.1 }, { name: 'High', min: 0.25 }, { name: 'None', min: 0 }];
chk(bandOf(ml, 0).name === 'None' && bandOf(ml, 0.05).name === 'Low' && bandOf(ml, 0.1).name === 'Medium' && bandOf(ml, 0.3).name === 'High', 'Missing Logic bands (unsorted thresholds)');
chk(bandOf([{ name: 'Bad', min: 1.9 }, { name: 'Excellent', min: 2 }, { name: 'Bad', min: 4 }], 1.2).name === 'Bad', 'below every band: the lowest band (Logic Density 1.2)');

console.log('\n— tripwire, score, phases —');
{
  // P0 complete 1-20 Nov 2023, TF 0; P1 Dec 2023 -> Feb 2024, TF -5, baseline Mar -> Apr 2024; P2 Jun 2024, TF 10, baseline Nov -> Dec 2023;
  // P3 10 Jan -> 1 Mar 2025, TF -1, no baseline. Phases by year: 2023 = 1 Nov 2023 (project start) -> 1 Jan 2024, 2024, 2025 -> 1 Mar 2025.
  const Y = (s) => D(s + ' 00:00');
  const mk = (id, st, s, f, tf, bs = null, bf = null) => ({ id, activitystatus: st, activitytypeex: 'Task Dependent', start: Y(s), finish: Y(f), totalfloat: tf, baselinestart: bs && Y(bs), baselinefinish: bf && Y(bf), numberofpredecessors: 1 });
  const rs = [mk('P0', 'Complete', '2023-11-01', '2023-11-20', 0), mk('P1', 'Planned', '2023-12-01', '2024-02-01', -5, '2024-03-01', '2024-04-01'),
    mk('P2', 'Planned', '2024-06-01', '2024-07-01', 10, '2023-11-15', '2023-12-15'), mk('P3', 'Planned', '2025-01-10', '2025-03-01', -1)];
  const flt = (exprs, extra = {}) => ({ expressions: exprs, include: all, ...extra });
  const neg = [{ left: 'Total Float', op: '<', right: '0' }];
  const m = (o) => ({ name: 'm', formula: '', usePercentFormula: false, useHighlightFormula: true, weight: -5, thresholds: [{ name: 'Low', min: 0 }], ...o });
  const run = (o, ph) => evalMetric(m(o), rs, {}, {}, ph);
  // tripwire (Acumen help, Metrics form: "Auto Calculated by Primary Formula" = the primary inclusions and filters; Advanced = the
  // tripwire inclusions and filters, then the tripwire formula per activity)
  chk(run({ filters: { primary: flt(neg) } }).ids.join() === 'P1,P3', 'auto tripwire = the primary population (TF < 0: P1, P3)');
  chk(run({ filters: { primary: flt(neg) }, advancedTripwire: false, highlightFormula: 'TotalFloat<-3' }).ids.join() === 'P1,P3', 'auto tripwire ignores a formula left in the metric');
  const advT = { primary: flt(neg), tripwire: flt([{ left: 'Total Float', op: '>=', right: '0' }]) };
  chk(run({ filters: advT, advancedTripwire: true, highlightFormula: 'TotalFloat>5' }).ids.join() === 'P2', 'advanced tripwire = tripwire population (P0, P2) where the formula is true (P2), not the primary population');
  chk(run({ filters: advT, advancedTripwire: true }).ids.join() === 'P0,P2', 'advanced tripwire without a formula = the tripwire population');
  chk(run({ filters: { primary: flt(neg) }, useHighlightFormula: false }).ids.length === 0, 'tripwire tab off: no exceptions');
  // record-based score (Acumen help, Project Scoring: "Record Fails if 1 Metric Fails" is the default; any "Bad" (negative weight) trip
  // fails the record, a "Good" (positive weight) metric the record does not meet does not count; neutral and tripwire-less metrics
  // do not score; no tripwire in the group = N/A)
  const bad = m({ filters: { primary: flt(neg) } }), good = m({ weight: 5, filters: { primary: flt([{ left: 'Total Float', op: '=', right: '0' }]) } });
  const neutral = m({ weight: 0, filters: { primary: flt([]) } }), off = m({ weight: -10, useHighlightFormula: false, filters: { primary: flt([]) } });
  const sc = (ms, rows2 = rs, ph) => fuseScore(ms, ms.map(x => evalMetric(x, rows2, {}, {}, ph)), rows2);
  chk(sc([bad, neutral, off]) === 0.5, 'score = records with no Bad trip / all records: P0, P2 of 4 = 50 % (neutral and tripwire-less metrics ignored)');
  chk(sc([bad, good]) === 0.25, 'a Good metric must be met: only P0 (TF = 0, no Bad trip) passes = 25 %');
  chk(sc([off]) === null && sc([neutral]) === 1, 'no metric with a tripwire = N/A; tripwires but none weighted = every record passes');
  // phases (Acumen help: Time Phase All = every period the activity spans, Start = the period it starts in, Finish = the one it ends in;
  // Date Basis Scheduled / Late / Baseline; _PeriodStart / _PeriodFinish = the phase)
  const ph = fusePhases(rs);
  chk(ph.map(p => p.label).join() === '2023,2024,2025' && ph[0].start === Y('2023-11-01') && ph[1].start === Y('2024-01-01') && ph[1].finish === Y('2025-01-01') && ph[2].finish === Y('2025-03-01'),
    'year phases from the project start to its finish (first and last clipped)');
  const cnt = (tp, basis = 0) => ph.map(p => run({ filters: { primary: flt(neg, { timePhase: tp, basis }) } }, p).primary).join();
  chk(cnt(1) === '1,0,1' && cnt(2) === '0,1,1' && cnt(0) === '1,1,1', 'Time Phase Start: P1 in 2023; Finish: P1 in 2024; All: P1 in both; P3 in 2025');
  chk(cnt(1, 2) === '0,1,0', 'Date Basis Baseline: P1 counted where its baseline starts (2024); P3 has no baseline');
  chk(ph.map(p => run({ formula: 'SUM((Start>=_PeriodStart)*1)', filters: { primary: flt([]) } }, p).primary).join() === '2,1,1', '_PeriodStart = the phase start (2023: P0, P1; 2024: P2 of P1, P2; 2025: P3)');
  const na = run({ formula: 'SUM(TotalFloat)', usePercentFormula: true, filters: { primary: flt(neg, { timePhase: 2 }), secondary: flt(neg, { timePhase: 2 }) } }, ph[0]);
  const zero = run({ usePercentFormula: true, filters: { primary: flt(neg, { timePhase: 2 }), secondary: flt(neg, { timePhase: 2 }) } }, ph[0]);
  chk(na.primary === null && na.secondary === null && zero.primary === 0 && zero.secondary === null, 'no record in the phase: an advanced formula is N/A (N/A), a basic count 0 (N/A) (Fuse phase analyzer, training video)');
  chk(phaseRows(rs, ph[1]).map(r => r.id).join() === 'P1,P2' && sc([bad, neutral], phaseRows(rs, ph[1]), ph[1]) === 0.5, 'phase score over the records the phase spans: 2024 = P1 (Bad trip), P2 (passes) = 50 %');
}

console.log('\n— built-in library —');
const fsi = FUSE_LIBRARY.find(g => g.name === 'Schedule Quality'), dcma = FUSE_LIBRARY.find(g => g.name === 'DCMA 14 Point');
chk(fsi && fsi.metrics.map(m => m.name).join('|') === 'Missing Logic|Logic Density™|Critical|Hard Constraints|Negative Float|Insufficient Detail™|Number of Lags|Number of Leads|Merge Hotspot', 'Fuse Schedule Index = the nine Schedule Quality metrics in Fuse order');
chk(dcma && dcma.metrics.length === 16 && dcma.metrics[0].name === '1. Logic', 'DCMA 14 Point: 16 metrics (4 and 9 split in two), starting with 1. Logic');
const hc = evalMetric(fsi.metrics.find(m => m.name === 'Hard Constraints'), rows, project, env.vars);
chk(hc.primary === 1 && near(hc.secondary, 1 / 4) && hc.band.name === 'High' && hc.ids.join('') === 'C', 'FSI Hard Constraints on A..D: 1 of 4 (C Start On), High (>= 25 %), drill-down C');
const neg = evalMetric(fsi.metrics.find(m => m.name === 'Negative Float'), rows, project, env.vars);
chk(neg.primary === 0 && neg.secondary === 0 && neg.band.name === 'Low', 'FSI Negative Float: 0 of 3 open activities');

console.log('\n— .afw reader —');
{
  // u24 length + UTF-16LE member name, then the value; 0x02 id len text = new string, 0x04 id = reference, 0x01 = empty
  const out = []; let sid = 1;
  const name = (k) => { out.push(k.length * 2, 0, 0); for (const c of k) out.push(c.charCodeAt(0), 0); };
  const S = (k, v) => { name(k); const id = sid++; out.push(2, id & 255, 0, 0, 0, (v.length * 2) & 255, (v.length * 2) >> 8, 0); for (const c of v) out.push(c.charCodeAt(0) & 255, c.charCodeAt(0) >> 8); return id; };
  const Ref = (k, id) => { name(k); out.push(4, id, 0, 0, 0); };
  const B = (k, v) => { name(k); out.push(v ? 1 : 0); };
  const Dbl = (k, v) => { name(k); out.push(...new Uint8Array(new Float64Array([v]).buffer)); };
  const I32 = (k, v) => { name(k); out.push(...new Uint8Array(new Int32Array([v]).buffer)); };
  const En = (k, v) => { name(k); out.push(0, 0, v, 0, 0, 0); };
  const flt = (key, exprs, incs, phase) => { name(key); out.push(0x22, 9, 0, 0, 0); for (const [l, op, r] of exprs) { S('LeftField', l); En('Operation', op); S('RightField', r); } incs.forEach((v, i) => B(['IncludeComplete', 'IncludeHammock', 'IncludeInProgress', 'IncludeMilestone', 'IncludeNormal', 'IncludePlanned', 'IncludeSummary'][i], v)); if (phase) { En('PhaseAnalysisBasis', phase[0]); En('ProrateSwitch', phase[1]); En('TimePhaseFilter', phase[2]); } };
  B('AdvancedPrimaryFormula', 1); B('AdvancedSecondaryFormula', 0); B('AdvancedTripwireFormula', 1); B('AppliesToPhases', 0); B('AppliesToRibbons', 1); B('BaseMetricsOnPercentFormula', 0);
  S('Description', 'Activities with total float below zero.'); S('Formula', 'SUM((TotalFloat<0)*1)'); name('HighlightFormula'); out.push(1);
  B('IsRelationshipBased', 0); S('Name', 'Negative Float'); S('PercentFormula', 'x');
  flt('PrimaryFilter', [['Total Float', 20, '0']], [0, 0, 1, 1, 1, 1, 0], [2, 0, 1]); flt('SecondaryFilter', [], [0, 0, 1, 1, 1, 1, 0]);
  S('Remarks', 'r'); const green = S('Color', '#FF008000'); S('Description', 'ok'); B('Fail', 0); Dbl('MinValue', 0); S('Name', 'Low');
  Ref('Color', green); S('Description', 'bad'); B('Fail', 1); Dbl('MinValue', 0.05); S('Name', 'High');
  flt('TripwireFilter', [], [0, 0, 1, 1, 1, 1, 0]); En('Type', 0); B('UseGradient', 0); B('UseHighlightFormula', 1); B('UsePercentFormula', 1); I32('Version', 1); I32('Weight', -10);
  S('Name', 'My Group'); S('Remarks', 'group remarks');
  const g = readAfwMetrics(new Uint8Array(out)).groups;
  const m = g[0] && g[0].metrics[0];
  chk(g.length === 1 && g[0].name === 'My Group' && g[0].remarks === 'group remarks', 'group name follows its last metric');
  chk(m && m.name === 'Negative Float' && m.formula === 'SUM((TotalFloat<0)*1)' && m.highlightFormula === '' && m.weight === -10, 'metric name, formula, empty string, int32 weight');
  chk(m && m.advancedPrimary === true && m.advancedSecondary === false && m.usePercentFormula === true && m.useHighlightFormula === true, 'flags');
  chk(m && m.filters.primary.expressions[0].left === 'Total Float' && m.filters.primary.expressions[0].op === '<' && m.filters.primary.expressions[0].right === '0', 'filter expression with operation code 20 = <');
  chk(m && m.filters.primary.include.complete === false && m.filters.primary.include.milestone === true && m.filters.primary.include.summary === false, 'include flags');
  chk(m && m.filters.primary.basis === 2 && m.filters.primary.prorate === false && m.filters.primary.timePhase === 1 && m.filters.secondary.timePhase === 0 && m.filters.secondary.prorate === true,
    'Phase Analyzer settings: Date Basis 2 (Baseline), Prorating Off, Time Phase 1 (Start); absent = All, Scheduled, On');
  chk(m && m.appliesToPhases === false && m.appliesToRibbons === true, 'Applies To: phases off, ribbons on');
  chk(m && m.thresholds.length === 2 && m.thresholds[1].color === '#FF008000' && m.thresholds[1].min === 0.05 && m.thresholds[1].fail === true && m.thresholds[1].name === 'High', 'thresholds: referenced colour string, double MinValue, Fail, Name');
}

console.log('\n— Fuse screen (Assurance · Fuse) —');
{
  // bundle the screen (react external) and render it on the synthetic XER, as the app does with ctx.source.xer
  const { build } = await import('esbuild');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.fuse-ui-'));
  try {
    const out = join(tmp, 'b.mjs');
    const src = join(here, '../src/views/analysis/quality/FuseMetrics.jsx').split(String.fromCharCode(92)).join('/');
    await build({ stdin: { contents: `export { default } from ${JSON.stringify(src)}; export { renderToString } from 'react-dom/server'; export { createElement } from 'react';`, resolveDir: here, loader: 'jsx' },
      bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx', '.css': 'empty' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
    const M = await import(pathToFileURL(out).href);
    const html = (an, source = { kind: 'XER', xer: curText }) => M.renderToString(M.createElement(M.default, { ctx: { source, an: { fuse: an }, setAn: () => {}, meta: { name: 'P' } } }));
    const h = html({});
    chk((h.match(/data-testid="fuse-cell"/g) || []).length === 9 && (h.match(/role="tab"/g) || []).length === 2 && h.includes('Missing Logic') && h.includes('Merge Hotspot'), 'one ribbon (the project) x the nine Schedule Quality metrics; two metric views');
    const hc = /<button[^>]*aria-label="Hard Constraints in P: 1 \(25%\) \(High\)"[^>]*>/.exec(h);
    chk(!!hc && /background:\s*#FF0000/i.test(hc[0]), 'Hard Constraints cell = 1 (25%), High, on Fuse red #FF0000 (the ARGB tripwire colour)');
    // Score by hand: every Schedule Quality metric with a tripwire is Bad, so a record passes when it trips none. Insufficient Detail
    // (Original Duration > 10 % of the 12-day project) trips A 4 d, B 5 d, C 2 d (C also Hard Constraints and Lags); Missing Logic and Leads trip D (no successor, a lead);
    // the LOE E and the WBS summary F are outside every tripwire population -> 2 / 6 = 33 %, under 50 % = red
    const sc = /<span data-testid="fuse-score"[^>]*>([^<]*)<\/span>/.exec(h);
    chk(!!sc && sc[1] === '33%' && /aria-label="Score of P: 33%"/.test(sc[0]) && /background:\s*#FF0000/i.test(sc[0]) && /color:\s*#111/.test(sc[0]), 'ribbon Score = 33 % (2 of 6 records trip no Bad metric), red under 50 % with dark ink');
    // Phase Analyzer: all dates fall in 2024 -> one phase column; its score counts the same records as the ribbon
    chk((h.match(/data-testid="fuse-phase-row"/g) || []).length === 9 && (h.match(/data-testid="fuse-phase-cell"/g) || []).length === 9 && />2024<\/th>/.test(h), 'Phase Analyzer: one year phase (2024) x the nine metrics');
    chk(/data-testid="fuse-phase-score"[^>]*>33%</.test(h), 'phase Score 2024 = the ribbon Score (33 %)');
    chk((html({ field: '_wbs1' }).match(/data-testid="fuse-ribbon"/g) || []).length === 2, 'ribbons by WBS level 1: Civil and (blank)');
    chk((html({ view: 1 }).match(/data-testid="fuse-cell"/g) || []).length === 16, 'DCMA 14 Point view: 16 metric columns');
    chk(html({}, null).includes('fuse-empty') && html({}, null).includes('fuse-empty-import') && html({}, null).includes('Import another file'), 'no XER: the screen says what it needs and offers Import another file');
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
