// P6 profile wiring: when the calculation profile is P6 and the P6 parity passed, ONE CPM (the P6 minute CPM the Gantt table shows) feeds
// cpmForView (DCMA health, health report, assurance narrative, scenarios), the Dashboard KPIs and the chat agent answers; the Gantt free-float
// cell is the P6 free float. When parity did not pass (or the day grid was edited after the import) the day-grid numbers stay and the
// "P6 unchecked" state names the reason; the health checks then read the dates and floats P6 stored in the file (never a day-grid float P6
// does not have). After a day-grid edit the stored values no longer describe the project and the day grid answers. The day profile is unchanged.
// Pure logic, no DOM: the headless App stand-in (scripts/agent-harness.mjs) runs the app's own state/*.js methods.
// Fixture: a synthetic XER whose dates are written back from the analysis CPM (parity passes) and a copy with one wrong late date (parity fails).
// Usage: node scripts/test-p6-wiring.mjs
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { loadKit } from './agent-harness.mjs';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { runParity } from '../src/analysis/parity/parity.js';
import { analysisDates } from '../src/analysis/parity/api.js';
import { cpmForApp } from '../src/analysis/parity/spiderLevel.js';
import { xerToProject, parseXER } from '../src/io/xer.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { runHealth, buildHealthReportMd, nearCritical } from '../src/agent/dcma.js';
import { minuteFloatText } from '../src/analysis/gantt/layers.js';
import { tr } from '../src/i18n/index.js';
import '../src/i18n/ws/index.js';

let fail = 0, pass = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL  ' + m); } };
const pad = (n) => String(n).padStart(2, '0');
const p6 = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

// ---- a hand-written XER: 5d x 8h calendar (08-12, 13-17), data date Mon 14/10/2024 08:00
const DAY5 = '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + '(0||7()())))(0||Exceptions()())))';
const TASKF = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'act_start_date', 'act_end_date', 'cstr_type', 'cstr_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'restart_date', 'reend_date', 'total_float_hr_cnt', 'free_float_hr_cnt'];
function xer({ tasks, links, hpd = 8 }) {
  const sof = { sched_retained_logic: 'Y', sched_progress_override: 'N', sched_float_type: 'FT_FF', sched_calendar_on_relationship_lag: 'rcal_Predecessor', sched_open_critical_flag: 'N', sched_outer_depend_type: 'SD_None' };
  return [
    'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data', '%R\t1\tY\tStandard\tCA_Base\t' + hpd + '\t' + DAY5,
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag\tcritical_path_type\tcritical_drtn_hr_cnt', '%R\t1\tSYN\t1\t2024-10-14 08:00\t2024-10-14 08:00\tY\tCT_TotFloat\t0',
    '%T\tSCHEDOPTIONS', '%F\tproj_id\t' + Object.keys(sof).join('\t'), '%R\t1\t' + Object.values(sof).join('\t'),
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\tSYN\tSyn\t',
    '%T\tTASK', '%F\t' + TASKF.join('\t'),
    ...tasks.map((t, k) => '%R\t' + TASKF.map(f => ({ task_id: 100 + k, proj_id: 1, wbs_id: 10, clndr_id: 1, task_code: t.code, task_name: 'Task ' + t.code, task_type: t.type || 'TT_Task', status_code: 'TK_NotStart', target_drtn_hr_cnt: t.h, remain_drtn_hr_cnt: t.h, ...(t.p6 || {}) })[f] ?? '').join('\t')),
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
    ...links.map(([a, b, type = 'FS', lag = 0], k) => `%R\t${k + 1}\t${100 + tasks.findIndex(t => t.code === b)}\t${100 + tasks.findIndex(t => t.code === a)}\t1\t1\tPR_${type}\t${lag}`),
    '%E'].join('\r\n');
}
// S -> A (16 h) -> B (4 h) / C (8 h) -> D: B has half a day of float on P6's minute clock, the day grid rounds a 4 h task up to a whole day (float 0, critical)
const spec = {
  tasks: [{ code: 'S', h: 0, type: 'TT_Mile' }, { code: 'A', h: 16 }, { code: 'B', h: 4 }, { code: 'C', h: 8 }, { code: 'D', h: 0, type: 'TT_FinMile' }],
  links: [['S', 'A'], ['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D']],
};
// an XER whose TASK dates and floats are the analysis CPM's own (what P6 would have stored), with per-activity overrides
const writeBack = (sp, tweak = {}) => { const net = networkFromXer(xer(sp)), res = solveTimeCpm(net); return xer({ ...sp, tasks: sp.tasks.map((t) => {
  const i = net.tasks.findIndex(x => x.code === t.code);
  return { ...t, p6: { early_start_date: p6(res.ES[i]), early_end_date: p6(res.EF[i]), late_start_date: p6(res.LS[i]), late_end_date: p6(res.LF[i]), total_float_hr_cnt: String(res.TF[i] / 60), free_float_hr_cnt: String(res.FF[i] / 60), ...(tweak[t.code] || {}) } };
}) }); };
const withDates = (tweak = {}) => writeBack(spec, tweak);
// xerFail: C's late start is wrong (parity fails) and P6 stored -1 d (-8 h) of float on D, which the network alone does not give
const xerPass = withDates(), xerFail = withDates({ C: { late_start_date: '2024-10-17 08:00' }, D: { total_float_hr_cnt: '-8' } });
ok(runParity(xerPass).state === 'passed', 'fixture: the XER written back from the analysis CPM passes the parity');
ok(runParity(xerFail).state === 'failed', 'fixture: one wrong late date fails the parity');

const src = (f) => JSON.stringify(fileURLToPath(new URL('../src/state/' + f, import.meta.url)).replace(/\\/g, '/'));
const K = await loadKit({ extra: `export { settingsActions } from ${src('settings.js')};
export { dashboardActions } from ${src('dashboard.js')};
export { qualityModel } from ${src('../views/analysis/quality/Quality.jsx')};
` });

function openApp(text, profile) {
  const { project, meta } = xerToProject(text);
  project.key = 'custom';
  const app = K.makeApp(project, { custom: true, startDate: '2024-10-14' });
  K.mixin(app, K.settingsActions, K.dashboardActions);
  Object.assign(app, { wsApi() { return { role: () => 'owner', setExt() {} }; }, indicatorInputs() { return []; }, fmtDate(d) { return 'day ' + d; }, unit() { return 'd'; }, startUTC() { return Date.UTC(2024, 9, 14); }, downloadText() {} });
  app.state.updates = []; app.state.dcma = null;
  app._custom = { kind: 'XER', name: 'syn.xer', project, meta, xer: text };
  app.calcRestore(); // what opening a version does: reads the saved profile (none here) and marks the day grid the P6 file describes
  app._calc = { profile, level: { on: false, field: 'start', direction: 'asc', variant: 'advance' } };
  return app;
}
const ids = (set) => [...set].sort().join(',');
const p6Crit = (mv) => mv.a.rows.filter(r => r.critical).map(r => r.code).sort().join(',');

console.log('— 1. P6 profile, parity passed: one CPM —');
{
  const app = openApp(xerPass, 'p6');
  const mv = app.minuteView(), base = app.baseline;
  ok(app.calcProfile() === 'p6' && mv && mv.passed, 'profile p6 and the P6 view passed');
  ok(p6Crit(mv) === 'A,C,D,S' && mv.a.byCode.get('B').TFwd === 0.5, 'P6 minute view: B has 0.5 d float and is not critical (critical ' + p6Crit(mv) + ')');
  ok(base.TF.B === 0 && base.critical.has('B'), 'day grid: B rounds up to a whole day, float 0, critical (the two engines differ on B)');
  const cv = app.cpmForView();
  ok(cv !== base && cv.ok, 'cpmForView is the P6 view, not the day-grid baseline');
  ok(ids(cv.critical) === p6Crit(mv), 'critical set = P6 critical set (' + ids(cv.critical) + ')');
  ok(cv.TF.B === 0.5 && cv.TF.C === 0 && cv.TF.A === 0, 'TF in working days of the activity calendar: B 0.5, C 0, A 0');
  const d = cpmForApp(app.project, { ok: true, byCode: mv.a.byCode, finish: mv.a.finish }, { day0: app.startUTC() });
  ok(cv.makespan === d.makespan && ['S', 'A', 'B', 'C', 'D'].every(id => cv.S[id] === d.S[id] && cv.F[id] === d.F[id] && cv.ES[id] === d.S[id] && cv.EF[id] === d.F[id]), 'dates are the Gantt table dates in the day-grid shape (cpmForApp of the same analysis)');
  ok(cv.LS && cv.LF && cv.LF.B >= cv.EF.B && cv.LS.B >= cv.ES.B, 'late dates from the P6 late dates');
  ok(app.cpmForView() === cv, 'cached while nothing changes');
  const s = scheduleOf(app.project, cv);
  ok(s.acts.filter(a => a.crit).map(a => a.id).sort().join(',') === p6Crit(mv), 'the quality schedule keeps the P6 critical flags (no day-grid threshold on top)');
  ok(s.byId.get('B').tfWd === 0.5, 'the quality schedule float (DCMA 14 #6 / #7) is the P6 float in working days, not whole days between the day-grid dates (' + s.byId.get('B').tfWd + ')');
  ok(app.p6Status() && app.p6Status().checked === true && !app.p6Status().reason, 'status: checked');

  // DCMA / scenarios: runDcmaChecks reads cpmForView
  const r = app.runDcmaChecks();
  const want = runHealth(app.project, cv, app.activeScheme());
  ok(r && r.findings.length === 18 && JSON.stringify(r.findings.map(f => [f.id, f.status, f.message])) === JSON.stringify(want.map(f => [f.id, f.status, f.message])), 'runDcmaChecks = the strict DCMA 14 + 4 extras on the P6 CPM');
  const day = runHealth(app.project, base, app.activeScheme());
  ok(JSON.stringify(day.map(f => f.ids)) !== JSON.stringify(want.map(f => f.ids)) || ids(base.critical) !== ids(cv.critical), 'and the day-grid run would have read another critical set');

  // Dashboard KPIs
  const dd = app.displayData();
  const dv = app.dashVals(app.state, dd, 'ok', '#fff', '#000');
  const critCard = dv.cards.find(c => c.key === 'crit');
  ok(critCard.value === String(p6Crit(mv).split(',').length), 'Dashboard critical card = P6 critical count (' + critCard.value + ')');
  ok(dv.critRows.map(x => x.id).sort().join(',') === p6Crit(mv), 'Dashboard critical path rows = the P6 critical activities');
  ok(dv.healthRows.length === 18 && JSON.stringify(dv.healthRows.map(h => [h.key, h.status])) === JSON.stringify(want.map(f => [f.id, f.status])), 'Dashboard health rows = the DCMA run on the P6 CPM');
  const ms = dv.msRows.find(x => x.key === 'D');
  ok(ms && ms.tf === '0d', 'Dashboard milestone float from the P6 CPM (' + (ms && ms.tf) + ')');

  // chat agent answers
  const crit = app.agentAnswerQuery({ type: 'critical' });
  ok(crit && /^4 critical activities/.test(crit.text), 'agent "critical": ' + (crit && crit.text.slice(0, 40)));
  const zero = app.agentAnswerQuery({ type: 'zerofloat' });
  ok(zero && /^4 activities have zero total float/.test(zero.text) && !/B[, ]/.test(zero.text.split(':')[1] || ''), 'agent "zero float": 4 activities, B not among them');
  const fl = app.agentAnswerQuery({ type: 'float_of', chip: { kind: 'activity', id: 'B' }, chips: [] });
  ok(fl && /total float is 0\.5d/.test(fl.text), 'agent "float of B": 0.5 d (' + (fl && fl.text) + ')');
  const dur = app.agentAnswerQuery({ type: 'duration' });
  ok(dur && dur.text.includes('elapsed days') && dur.text.includes('finishing day ' + (cv.makespan - 1)) || dur && dur.text.includes('finishing'), 'agent "duration" answers from the P6 schedule');

  // Gantt free float column
  const a1 = mv.a.byCode.get('B');
  ok(minuteFloatText('ff', mv, a1) === mv.work(a1.FF, a1) && minuteFloatText('tf', mv, a1) === mv.work(a1.TF, a1), 'Gantt float cell: ff reads the P6 free float, tf the total float, same unit');
  ok(a1.FF !== a1.TF || minuteFloatText('ff', mv, { ...a1, FF: null }) === '—', 'a row without free float shows a dash');
}

console.log('— 2. P6 profile, parity failed: checks read the values P6 stored, the status names the reason —');
{
  const app = openApp(xerFail, 'p6');
  const mv = app.minuteView(), base = app.baseline;
  ok(app.calcProfile() === 'p6' && mv && !mv.passed, 'profile p6, P6 view not passed');
  const cv = app.cpmForView();
  ok(cv !== base && cv.ok && cv.p6Stored === true, 'cpmForView = the P6 stored view, not the day-grid baseline');
  // hand-computed from the file: S 0, A 0, B 4 h = 0.5 d, C 0, D -8 h = -1 d (8 h days); critical = TF <= 0 (CT_TotFloat, 0 h)
  ok(cv.TF.S === 0 && cv.TF.A === 0 && cv.TF.B === 0.5 && cv.TF.C === 0 && cv.TF.D === -1, 'TF = P6 stored hours / 8 h: ' + ['S', 'A', 'B', 'C', 'D'].map(id => id + ' ' + cv.TF[id]).join(', '));
  ok(ids(cv.critical) === 'A,C,D,S', 'critical = P6 stored float <= 0 (' + ids(cv.critical) + ')');
  ok(base.TF.D === 0 && base.critical.has('B'), 'the day grid has no negative float and B critical (what the checks used to read)');
  ok(cv.LS.C === 3 && cv.ES.C === 2, 'dates = the P6 stored dates in the day-grid shape: C early start day 2, late start day 3 (17/10)');
  const st = app.p6Status();
  ok(st && st.checked === false && typeof st.reason === 'string' && st.reason.length > 0, 'status: unchecked with a reason (' + (st && st.reason) + ')');
  ok(/late|Late|float|P6/.test(st.reason), 'the reason is the parity item text');
  ok(st.text === tr('ws.p6w.stored') && tr('ws.p6w.stored') === 'P6 unchecked: the Gantt shows day-grid dates, the health checks read the dates and floats P6 stored in the file', 'EN text: ' + st.text);
  const sv = app.spiderVals(app.state);
  ok(sv && sv.p6 && sv.p6.checked === false && sv.p6.reason === st.reason && sv.p6.text === st.text, 'v.spider.p6 carries the visible state');
  ok(app.calcStamp().includes(tr('spider.stamp_p6_unchecked')), 'exports still carry the unchecked stamp');
  const r = app.runDcmaChecks();
  const neg = r.findings.find(f => f.code === 'FL2'), want = runHealth(app.project, cv, app.activeScheme());
  ok(r.findings.length === 18 && JSON.stringify(r.findings.map(f => [f.id, f.status, f.ids])) === JSON.stringify(want.map(f => [f.id, f.status, f.ids])), 'DCMA runs on the P6 stored view');
  ok(neg.status === 'fail' && neg.ids.join(',') === 'D', 'negative float: D only, the float P6 stored (' + neg.ids + ')');
  ok(runHealth(app.project, base, app.activeScheme()).find(f => f.code === 'FL2').ids.length === 0, 'the day grid would have missed it');
  ok(scheduleOf(app.project, cv).byId.get('D').tfWd === -1, 'DCMA 14 #7 reads the same -1 d');
  ok(buildHealthReportMd(app.project, cv, r.findings).includes('**Dates and floats:** as P6 stored them in the file · SchedMate health checks, not Acumen Fuse DCMA 14 Point'), 'the health report names its numbers and its definition');
  ok(!buildHealthReportMd(app.project, base, r.findings).includes('**Dates and floats:**'), 'and adds nothing on the day grid');
  // the agent's DCMA answer names both definitions; on an XER it quotes Fuse's DCMA 14 Point (fuse.js) on the values P6 stored
  const ans = (await app.agentAnswerQuery({ type: 'dcma' })).text;
  ok(/^SchedMate health checks \(metric set: /.test(ans), 'agent DCMA: the checks are named as SchedMate health checks (' + ans.split('\n')[0] + ')');
  // without a baseline Fuse's population is empty: a primary formula over no records is N/A, a count stays 0 (fuse.js, ACC-FUSE.12, golden-checked)
  ok(ans.includes('\nAcumen Fuse DCMA 14 Point (Fuse definitions on the dates and floats P6 stored in the file, no baseline loaded: every check filters on Baseline Duration, load one under Assurance › Fuse › Baseline…): 1. Logic N/A ·') && / 6\. High Float 0 · /.test(ans), 'agent DCMA: Fuse DCMA 14 Point line, Fuse\'s own numbers, and why they are N/A / 0 without a baseline');
  app.state.an = { ...app.state.an, fuse: { baseline: { name: 'self.xer', xer: parseXER(xerFail) } } }; // the baseline the Fuse screen loaded
  const ans2 = (await app.agentAnswerQuery({ type: 'dcma' })).text;
  // hand-computed: Fuse DCMA 7 counts planned / in-progress normal + milestones with Baseline Duration > 0: D (-1 d) is a milestone with
  // baseline duration 0, so Fuse counts 0 where SchedMate's VT7 (every activity) counts D
  ok(/baseline self\.xer\): /.test(ans2) && / 7\. Negative Float 0 \(0%\) /.test(ans2) && / 6\. High Float 0 /.test(ans2), 'with the Fuse baseline: 6. High Float 0, 7. Negative Float 0 (0%)');
  const dv = app.dashVals(app.state, app.displayData(), 'ok', '#fff', '#000');
  ok(dv.cards.find(c => c.key === 'crit').value === '4', 'Dashboard critical count = P6 stored critical count (' + dv.cards.find(c => c.key === 'crit').value + ')');
  const a = app.project.activities.find(x => x.id === 'C'); a.dur += 1; app.state.editRev++;
  ok(app.cpmForView() === app.baseline && app.p6Status().text === tr('ws.p6w.unchecked'), 'after a day-grid edit: the day-grid baseline again, "showing day-grid numbers"');
}

console.log('— 3. P6 passed, then the day grid is edited: the P6 view no longer describes the project —');
{
  const app = openApp(xerPass, 'p6');
  ok(app.cpmForView() !== app.baseline, 'before the edit: P6 view');
  const a = app.project.activities.find(x => x.id === 'C'); a.dur += 1; app.state.editRev++;
  const mv = app.minuteView();
  ok(!mv.passed && app.cpmForView() === app.baseline, 'after an edit: day-grid baseline again');
  const st = app.p6Status();
  ok(st && st.checked === false && st.reason === tr('ws.p6w.stale'), 'status names the edit (' + (st && st.reason) + ')');
}

console.log('— 5. critical path test (CP1, DCMA #12) on a P6 view runs on the P6 minute CPM, never the day grid —');
{
  // S -> B (4 h) -> D and S -> C (8 h) -> D. P6 minute CPM: C critical, B has 4 h of float. Day grid: B rounds up to 1 d, so B and C are both
  // critical and B (first by id) would be the one delayed. Hand-computed P6 test: delay C by 10 wd (80 h) -> D moves 10 wd, C's finish 10 wd: pass.
  const xer2 = writeBack({ tasks: [{ code: 'S', h: 0, type: 'TT_Mile' }, { code: 'B', h: 4 }, { code: 'C', h: 8 }, { code: 'D', h: 0, type: 'TT_FinMile' }],
    links: [['S', 'B'], ['S', 'C'], ['B', 'D'], ['C', 'D']] });
  const app = openApp(xer2, 'p6');
  ok(app.minuteView().passed && app.baseline.critical.has('B'), 'fixture: parity passed, the day grid has B critical');
  const vt = app.runDcmaChecks().findings.find(f => f.code === 'CP1');
  ok(vt.status === 'pass' && vt.items.length === 0 && /^delay 10 wd at C → finish \+10 wd \(activity \+10 wd\)/.test(vt.message), 'CP1 (DCMA #12) passes on the P6 minute CPM: finish +10 wd (' + vt.message + ')');
  const t = runHealth(app.project, app.cpmForView(), app.activeScheme()).find(f => f.code === 'CP1');
  ok(t.metric === 10, 'CP1 metric = 10 wd finish shift (' + t.metric + ')');
  const r = scheduleOf(app.project, app.cpmForView());
  ok(r.cpm.minuteAd && r.cpm.minuteAd.net, 'the P6 view carries its minute analysis');
  const fail2 = openApp(xerFail, 'p6').runDcmaChecks().findings.find(f => f.code === 'CP1');
  ok(fail2.status === 'n/c' && /P6 parity failed/.test(fail2.message), 'parity failed: CP1 not run, the reason says why (' + fail2.message + ')');
  const day = openApp(xer2, 'day').runDcmaChecks().findings.find(f => f.code === 'CP1');
  ok(day.status === 'pass' && /^delay 10 wd at B → finish \+10 wd /.test(day.message), 'day profile: the day-grid test, in working days of the activity calendar (AUD2-C5) (' + day.message + ')');
}

console.log('— 6. Dashboard numbers on a P6 view = the values P6 shows —');
{
  // float buckets: B has 0.5 d of P6 float and is not critical, so it is a 1-10 d bar, not "0d (critical)"; S, A, C, D are P6 critical
  const app = openApp(xerPass, 'p6');
  const fr = Object.fromEntries(app.dashVals(app.state, app.displayData(), 'ok', '#fff', '#000').floatRows.map(r => [r.key, r.count]));
  ok(fr.zero === 4 && fr.low === 1 && fr.neg === 0, 'float distribution: 0d (critical) 4, 1-10d 1 (' + JSON.stringify(fr) + ')');
  // P6 shows a float in days = hours / the calendar's hours per day (day_hr_cnt), not its working hours: 8 h working day, day_hr_cnt 10 -> B 4 h = 0.4 d
  const app10 = openApp(writeBack({ ...spec, hpd: 10 }), 'p6');
  ok(app10.minuteView().passed && app10.cpmForView().TF.B === 0.4, 'P6 view TF of B = 4 h / 10 h per day = 0.4 d (' + app10.cpmForView().TF.B + ')');
  // a level of effort P6 marks critical by its own rule (stored float 0 h <= 0 h) counts as critical; a completed activity P6 stored without dates
  // or float shows no float (not the day grid's 0)
  const loe = { tasks: [...spec.tasks, { code: 'L', h: 16, type: 'TT_LOE' }, { code: 'X', h: 8, p6: { status_code: 'TK_Complete', act_start_date: '2024-10-07 08:00', act_end_date: '2024-10-07 17:00', remain_drtn_hr_cnt: 0 } }],
    links: [...spec.links, ['S', 'L', 'SS'], ['L', 'D', 'FF'], ['X', 'A']] };
  const x2 = writeBack(loe, { C: { late_start_date: '2024-10-17 08:00' }, L: { total_float_hr_cnt: '0' }, X: { early_start_date: '', early_end_date: '', late_start_date: '', late_end_date: '', total_float_hr_cnt: '', free_float_hr_cnt: '' } });
  const appL = openApp(x2, 'p6'), cv = appL.cpmForView();
  ok(cv.p6Stored && cv.critical.has('L'), 'P6 stored view: the LOE with 0 h float is critical (' + ids(cv.critical) + ')');
  ok(cv.TF.X === null && appL.baseline.TF.X != null, 'completed X without P6 float: TF blank, not the day grid ' + appL.baseline.TF.X + ' (' + cv.TF.X + ')');
  const dv = appL.dashVals(appL.state, appL.displayData(), 'ok', '#fff', '#000');
  ok(dv.cards.find(c => c.key === 'crit').value === String(cv.critical.size) && dv.critRows.some(r => r.id === 'L'), 'Dashboard critical card and list count the LOE');
  // Fuse % Near Critical: open normal + milestones, float in whole days half to even (blank = 0) <= 30 d
  const P = { activities: [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }, { id: 'e', status: 'Complete' }, { id: 'f', kind: 'LOE' }] };
  const nc = nearCritical(P, { TF: { a: 30.5, b: 31.5, c: null, d: 29, e: 0, f: 0 } });
  ok(nc.n === 3 && nc.of === 4 && nc.ids.join() === 'a,c,d', 'near critical: 30.5 -> 30 in, 31.5 -> 32 out, blank -> 0 in; completed and LOE outside (' + nc.ids + ' of ' + nc.of + ')');
  const dn = app.dashVals(app.state, app.displayData(), 'ok', '#fff', '#000').nearCrit;
  ok(dn && dn.n === 5 && dn.of === 5 && dn.text === 'Near critical (Acumen Fuse % Near Critical: total float ≤ 30 d, open tasks + milestones): 100.0% · 5 / 5', 'Dashboard line: ' + (dn && dn.text));
}

console.log('— 7. Assurance DCMA 14-point on a P6 view: the P6 view floats, its definition named next to Fuse —');
{
  const app = openApp(xerFail, 'p6');
  const ctx = app.analysisCtx({ switchLabel: 'syn' });
  ok(ctx.p6Cpm === app.cpmForView() && ctx.cpm === app.baseline, 'the analysis context carries the P6 view next to the day-grid cpm');
  const m = K.qualityModel(ctx, {});
  const r7 = m.rows.find(r => r.no === 7);
  // hand-computed: P6 stored -8 h on D (a finish milestone, incomplete) = -1 d; the day grid has no negative float
  ok(r7.num === 1 && r7.ids.join() === 'D' && r7.result === 'fail', 'DCMA 14 #7 counts D from the P6 stored float (' + r7.num + ' ' + r7.ids + ')');
  ok(m.defNote === tr('ws.fuse.dcma14_def', { set: 'DCMA-EA PAM 200.1 defaults', floats: tr('ws.fuse.def_fl_stored') }) && /Acumen Fuse's DCMA 14 Point is Fuse's own definition/.test(m.defNote), 'definition note: ' + (m.defNote || '').slice(0, 60));
  const mp = K.qualityModel(openApp(xerPass, 'p6').analysisCtx({ switchLabel: 'syn' }), {});
  ok(mp.defNote.includes(tr('ws.fuse.def_fl_minute')), 'parity passed: floats from the P6 minute CPM');
  const md = K.qualityModel(openApp(xerPass, 'day').analysisCtx({ switchLabel: 'syn' }), {});
  ok(md.defNote.includes(tr('ws.fuse.def_fl_day')) && md.rows.find(r => r.no === 7).num === 0, 'day profile: day-grid floats, said so');
  const demo = K.makeApp(K.E.buildConstruction()); K.mixin(demo, K.dashboardActions);
  ok(K.qualityModel(demo.analysisCtx({ switchLabel: 'demo' }), {}).defNote == null, 'no P6 file: no note');
}

console.log('— 4. day profile and no profile: unchanged —');
{
  const app = openApp(xerPass, 'day');
  ok(app.calcProfile() === 'day' && app.cpmForView() === app.baseline, 'day profile: cpmForView = baseline');
  ok(app.p6Status() === null, 'day profile: no P6 status');
  const sv = app.spiderVals(app.state);
  ok(sv && sv.p6 === null, 'v.spider.p6 is null');
  const dv = app.dashVals(app.state, app.displayData(), 'ok', '#fff', '#000');
  ok(dv.cards.find(c => c.key === 'crit').value === String(app.project.activities.filter(a => app.baseline.critical.has(a.id)).length), 'Dashboard on the day grid');
  const demo = K.makeApp(K.E.buildConstruction());
  ok(demo.cpmForView() === demo.baseline, 'a demo project: cpmForView = baseline');
}

console.log('— 8. days on a P6 view = hours / day_hr_cnt (P6 hours per day), not the working hours of the calendar —');
{
  // the 5d x 8h calendar with day_hr_cnt 10: B's 4 h float is 0.4 d in P6 (0.5 d on the calendar's 8 working hours); A's 16 h duration 1.6 d
  const sp10 = { ...spec, hpd: 10 }, app = openApp(writeBack(sp10), 'p6');
  app.state.an = { ...(app.state.an || {}), parity: { display: 'd' } };
  const mv = app.minuteView(), b = mv && mv.a.byCode.get('B'), a = mv && mv.a.byCode.get('A');
  ok(mv && mv.passed, 'fixture: day_hr_cnt 10 passes the parity');
  ok(mv.work(b.TF, b) === '0.4d' && minuteFloatText('tf', mv, b) === '0.4d', 'Gantt TF cell of B: 4 h / 10 = 0.4d (' + mv.work(b.TF, b) + ')');
  ok(mv.work(mv.a.net.tasks[a.i].dur, a) === '1.6d', 'Gantt duration cell of A: 16 h / 10 = 1.6d (' + mv.work(mv.a.net.tasks[a.i].dur, a) + ')');
  app.state.an.parity.display = 'h:mm';
  ok(app.minuteView().work(mv.a.net.tasks[a.i].dur, a) === '1d 06:00', 'h:mm splits days at day_hr_cnt too: 16 h = 1d 06:00');
  ok(app.cpmForView().TF.B === 0.4, 'the P6 view TF (Dashboard, DCMA) agrees: 0.4');
  // the Critical card names P6's rule: total float <= the project threshold (critical_drtn_hr_cnt 20 h / day_hr_cnt 10 = 2 d), or longest path
  const sub = (text) => { const ap = openApp(text, 'p6'); return ap.dashVals(ap.state, ap.displayData(), 'ok', '#fff', '#000').cards.find(c => c.key === 'crit').sub; };
  const t10 = writeBack(sp10), pct = (n) => Math.round((n / 5) * 100);
  ok(sub(t10) === tr('ws.fuse.crit_sub_tf', { pct: pct(4), d: 0 }) && !/zero float/.test(sub(t10)), 'Critical card on a P6 view: ' + sub(t10));
  const s20 = sub(t10.replace('CT_TotFloat\t0', 'CT_TotFloat\t20'));
  ok(s20 === tr('ws.fuse.crit_sub_tf', { pct: pct(5), d: 2 }), 'threshold 20 h on a 10 h day = 2 d, B (4 h) critical too: ' + s20);
  const lp = sub(t10.replace('CT_TotFloat\t0', 'CT_DrivPath\t0'));
  ok(/P6 rule: longest path/.test(lp), 'longest path project: ' + lp);
}

console.log('— 9. golden (optional): Gantt float / duration cells against P6 stored hours / day_hr_cnt (fixtures.local.json fuse-mdr-a..f) —');
{
  const map = new URL('./fixtures.local.json', import.meta.url), fx = existsSync(map) ? JSON.parse(readFileSync(map, 'utf8')) : {};
  const keys = ['a', 'b', 'c', 'd', 'e', 'f'].map(k => 'fuse-mdr-' + k).filter(k => fx[k] && fx[k].xer && existsSync(fx[k].xer));
  if (!keys.length) console.log('SKIP  no fuse-mdr-a..f XER (fixtures.local.json)');
  const num = (s) => +String(s).replace('−', '-').replace(/d$/, '');
  for (const k of keys) {
    const text = readFileSync(fx[k].xer, 'utf8'), x = parseXER(text);
    const hpd = Object.fromEntries(x.tables.CALENDAR.rows.map(c => [c.clndr_id, +c.day_hr_cnt || 8]));
    const p6 = new Map(x.tables.TASK.rows.map(t => [t.task_code, t]));
    const app = openApp(text, 'p6'), mv = app.minuteView(), cv = app.cpmForView(), md = mv && mv.passed ? mv : null;
    app.state.an = { ...(app.state.an || {}), parity: { display: 'd' } };
    const mvd = md ? app.minuteView() : null;
    const sc = { tf: [0, 0], tfSame: [0, 0], ff: [0, 0], dur: [0, 0] };
    for (const a of app.project.activities) {
      const t = p6.get(a.id); if (!t || t.status_code === 'TK_Complete') continue;
      const h = hpd[t.clndr_id] || 8, mr = mvd ? mvd.a.byCode.get(a.id) : null, hit = (s, cell, want) => { s[1]++; if (Math.abs(num(cell) - want) <= 0.05 + 1e-9) s[0]++; };
      if (t.total_float_hr_cnt !== '') {
        const cell = mr ? mvd.work(mr.TF, mr) : cv.TF[a.id] == null ? '' : cv.TF[a.id] + 'd', want = +t.total_float_hr_cnt / h;
        hit(sc.tf, cell, want);
        if (mr && mr.TFh != null && Math.abs(mr.TFh - +t.total_float_hr_cnt) < 1e-6) hit(sc.tfSame, cell, want);
      }
      if (mr && t.free_float_hr_cnt !== '' && mr.FF != null) hit(sc.ff, minuteFloatText('ff', mvd, mr), +t.free_float_hr_cnt / h);
      if (mr) hit(sc.dur, mvd.work(mvd.a.net.tasks[mr.i].dur, mr), +t.remain_drtn_hr_cnt / h);
    }
    const pc = ([e, n]) => e + '/' + n + ' (' + (n ? (100 * e / n).toFixed(1) : '—') + ' %)';
    console.log('  ' + k + (md ? ' parity passed' : ' parity ' + (mv ? mv.a.parity.state : 'n/a')) + ' · TF ' + pc(sc.tf) + ' · TF where the minute CPM hours = P6 hours ' + pc(sc.tfSame) + ' · FF ' + pc(sc.ff) + ' · Dur ' + pc(sc.dur));
    ok(sc.tfSame[0] === sc.tfSame[1], k + ': every float cell whose hours equal P6\'s shows P6\'s days (hours / day_hr_cnt)');
    if (md) ok(sc.tf[0] === sc.tf[1] && sc.ff[0] === sc.ff[1], k + ': parity passed, so every total / free float cell shows P6\'s value (level of effort included)');
  }
}

console.log('\n' + (fail ? '✗ ' + fail + ' failed, ' + pass + ' passed' : '✓ ' + pass + ' checks passed'));
process.exit(fail ? 1 : 0);
