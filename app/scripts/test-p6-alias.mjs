// P6BP-220 alias reader (D6 answer): P6 fields with a date effect map onto the fields the schedulers already read. Synthetic XER only.
//   Expected Finish (Use Expected Finish Dates on) -> day-grid remaining duration (a.remain in progress, a.dur not started)
//   Resume date of a suspended activity -> P6 minute CPM: remaining work restarts there
//   Duration type, % complete type, physical %: stored and exported unchanged (no date effect at a P6 schedule run)
import { parseXER, xerToProject, projectToXER } from '../src/io/xer.js';
import { solveCPM } from '../src/engine/engine.js';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { checkPreconditions } from '../src/analysis/parity/parity.js';
import * as G from '../src/workspace/p6bp/generalStatus.js';

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL  ' + m); } else console.log('PASS  ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b)));

const cal = '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + '(0||7()())))(0||Exceptions()())))';
const T = (...cells) => '%R\t' + cells.join('\t');
const xer = (useExp) => [
  'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tdb\tProject Management\tUSD',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', T(1, 'SYN', 1, '2024-10-07 08:00', '2024-10-14 08:00', 'Y'),
  '%T\tSCHEDOPTIONS', '%F\tschedoptions_id\tproj_id\tsched_use_expect_end_flag', T(1, 1, useExp ? 'Y' : 'N'),
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt\tclndr_data', T(1, 'Y', 'Std', 8, cal),
  '%T\tTASK', '%F\ttask_id\tproj_id\tclndr_id\ttask_code\ttask_name\ttask_type\tduration_type\tcomplete_pct_type\tphys_complete_pct\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tact_start_date\texpect_end_date\tsuspend_date\tresume_date',
  T(10, 1, 1, 'A', 'Dig', 'TT_Task', 'DT_FixedQty', 'CP_Units', 30, 'TK_Active', 80, 16, '2024-10-07 08:00', '2024-10-25 17:00', '', ''),
  T(11, 1, 1, 'B', 'Pour', 'TT_Task', 'DT_FixedDUR2', 'CP_Phys', 0, 'TK_NotStart', 16, 16, '', '', '', ''),
  T(12, 1, 1, 'C', 'Form', 'TT_Task', 'DT_FixedDrtn', 'CP_Drtn', 0, 'TK_NotStart', 40, 40, '', '2024-10-22 17:00', '', ''),
  T(13, 1, 1, 'E', 'Weld', 'TT_Task', 'DT_FixedRate', 'CP_Phys', 50, 'TK_Active', 40, 16, '2024-10-07 08:00', '', '2024-10-10 08:00', '2024-10-21 08:00'),
  '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt', T(1, 11, 10, 1, 1, 'PR_FS', 0),
  '%E',
].join('\r\n');

const imp = xerToProject(xer(true)), on = imp.project, off = xerToProject(xer(false)).project;
const act = (p, id) => p.activities.find(a => a.id === id);

// 1. Expected Finish -> remaining duration, only with Use Expected Finish Dates on
eq([act(on, 'A').remain, act(on, 'C').dur], [10, 7], 'expected finish sets the remaining duration (in progress 10 d to 25 Oct, not started 7 d to 22 Oct)');
eq([act(off, 'A').remain, act(off, 'C').dur], [2, 5], 'option off: the stored remaining duration stays');
eq([act(on, 'B').dur, act(on, 'E').remain], [2, 2], 'activities without an expected finish keep their durations');

// 2. same dates as the same project with the remaining durations entered by hand
{
  const hand = { ...off, activities: off.activities.map(a => (a.id === 'A' ? { ...a, remain: 10 } : a.id === 'C' ? { ...a, dur: 7 } : a)) };
  const r1 = solveCPM(on), r2 = solveCPM(hand);
  eq(on.activities.map(a => [a.id, r1.S[a.id], r1.F[a.id]]), hand.activities.map(a => [a.id, r2.S[a.id], r2.F[a.id]]), 'imported schedule = hand-entered remaining durations');
  eq([r1.F.A, r1.S.B], [19, 21], 'the in-progress activity finishes on 25 Oct and its successor starts the next working day');
}

// 3. an edited expected finish re-derives the duration (P6 does it on the next schedule run)
{
  const c = act(on, 'C'), r = G.setStoredDay(on, 'C', 'expFinish', c.expFinish + 1);
  ok(r.ok, 'expected finish edit accepted');
  eq(act(r.project, 'C').dur, 8, 'a later expected finish lengthens the not-started activity');
  const o = G.setStoredDay(off, 'C', 'expFinish', act(off, 'C').expFinish + 1);
  eq(act(o.project, 'C').dur, 5, 'option off: the edit is stored only');
}

// 4. export writes the P6 fields back unchanged
{
  const src = parseXER(xer(true)).tables.TASK.rows, out = parseXER(projectToXER(on, solveCPM(on), { start: new Date(imp.meta.day0 + 'T00:00:00Z'), source: xer(true), taskIdMap: imp.meta.taskIdMap })).tables.TASK.rows;
  const F = ['duration_type', 'complete_pct_type', 'phys_complete_pct', 'expect_end_date', 'suspend_date', 'resume_date'];
  for (const s of src) {
    const o = out.find(r => r.task_code === s.task_code);
    eq(F.map(f => (o[f] || '').slice(0, 16)), F.map(f => (s[f] || '').slice(0, 16)), s.task_code + ': export keeps duration type, % type, physical %, expected finish, suspend, resume');
  }
}

// 5. P6 minute CPM: the remaining work of a suspended activity restarts at its resume date
{
  const net = networkFromXer(xer(true)), res = solveTimeCpm(net), i = net.tasks.findIndex(t => t.code === 'E'), j = net.tasks.findIndex(t => t.code === 'A');
  eq(new Date(res.RS[i]).toISOString().slice(0, 16), '2024-10-21T08:00', 'P6 minute CPM: remaining work starts at the resume date');
  eq(new Date(res.EF[i]).toISOString().slice(0, 16), '2024-10-22T17:00', 'P6 minute CPM: 16 h remaining finish two days later');
  eq(new Date(res.RS[j]).toISOString().slice(0, 16), '2024-10-14T08:00', 'P6 minute CPM: an activity without a resume date starts at the data date');
  const pre = checkPreconditions(net);
  ok(pre.items.some(x => x.key === 'opts' && !x.ok), 'parity still refuses to certify a file with a resume date (no P6 reference result yet)');
}

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
