// Minute-resolution CPM (T-18-10): calendars, holidays, scheduling options, P6 parity and repeat-run timing.
//   1. runs the parity suite (scripts/test-analysis-parity.mjs): calendar arithmetic, options, parity round trip
//   2. holidays on the XER calendar move the minute dates
//   3. repeat runs: the same file gives the same dates, a cached call is instant, a 2,000-activity chain solves fast
// Usage: npm run test:cpm-minutes
import { spawnSync } from 'child_process';
import { fileURLToPath } from 'url';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { analysisDates } from '../src/analysis/parity/api.js';
import { scheduleModelFromXer, validateScheduleModel, calendarFromModel, saveScheduleModel, loadScheduleModel } from '../src/projects/p6schedule.js';
import { createStore } from '../src/projects/store.js';
import * as E from '../src/engine/engine.js';

const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const U = (y, mo, d, h = 0, mi = 0) => Date.UTC(y, mo - 1, d, h, mi);

console.log('parity suite (calendars, options, parity)');
const suite = spawnSync(process.execPath, [fileURLToPath(new URL('./test-analysis-parity.mjs', import.meta.url))], { encoding: 'utf8' });
const lines = (suite.stdout || '').split('\n');
ok(suite.status === 0, 'test-analysis-parity.mjs passes (' + lines.filter(l => l.includes('✓')).length + ' checks)');
if (suite.status !== 0) console.log(lines.filter(l => l.includes('✗')).join('\n') + (suite.stderr || ''));

// 5d x 8h calendar (08-12, 13-17); holidays are P6 serial days (45581 = Wed 16/10/2024)
const cal = (ex = '') => '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + `(0||7()())))(0||Exceptions()(${ex}))))`;
const TASKF = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt'];
function xer(n, h, ex) {
  return ['ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data', '%R\t1\tY\tStandard\tCA_Base\t8\t' + cal(ex),
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tSYN\t1\t2024-10-14 08:00\t2024-10-14 08:00\tY',
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\tSYN\tSyn\t',
    '%T\tTASK', '%F\t' + TASKF.join('\t'),
    ...Array.from({ length: n }, (_, k) => ['%R', 100 + k, 1, 10, 1, 'A' + k, 'A' + k, 'TT_Task', 'TK_NotStart', h, h].join('\t')),
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
    ...Array.from({ length: n - 1 }, (_, k) => ['%R', k + 1, 101 + k, 100 + k, 1, 1, 'PR_FS', 0].join('\t')),
    '%E'].join('\r\n');
}

console.log('holidays');
{
  const plain = solveTimeCpm(networkFromXer(xer(3, 8)));
  ok(plain.ok && plain.finish === U(2024, 10, 16, 17), 'three 8 h activities from Mon 08:00 finish Wed 17:00');
  const hol = solveTimeCpm(networkFromXer(xer(3, 8, '(0||0(d|45581)())')));
  ok(hol.ok && hol.ES[2] === U(2024, 10, 17, 8) && hol.finish === U(2024, 10, 17, 17), 'a Wed holiday moves the third activity to Thu 08:00-17:00');
  const two = solveTimeCpm(networkFromXer(xer(3, 8, '(0||0(d|45581)())(0||1(d|45582)())')));
  ok(two.finish === U(2024, 10, 18, 17), 'Wed and Thu holidays: finish Fri 17:00');
  const net = networkFromXer(xer(1, 20, '(0||0(d|45581)())'));
  ok(solveTimeCpm(net).finish === U(2024, 10, 17, 12), 'a 20 h activity spans the holiday to the minute: Mon 08:00 to Thu 12:00 (before lunch)');
  ok(net.calMeta[Object.keys(net.calMeta)[0]].exceptions === 1, 'the calendar reports one holiday');
}

console.log('repeat-run timing');
{
  const text = xer(2000, 8, '(0||0(d|45581)())');
  const t0 = performance.now();
  const a = solveTimeCpm(networkFromXer(text));
  const first = performance.now() - t0;
  const t1 = performance.now();
  const b = solveTimeCpm(networkFromXer(text));
  const second = performance.now() - t1;
  ok(a.ok && a.finish === b.finish && a.EF.every((v, i) => v === b.EF[i]) && a.TF.every((v, i) => v === b.TF[i]), 'two runs of a 2,000-activity chain give identical dates and float');
  ok(first < 5000 && second < 5000, `each run solves in under 5 s (${first.toFixed(0)} ms, ${second.toFixed(0)} ms)`);
  const ctx = { source: { xer: text }, project: null };
  const d1 = analysisDates(ctx);
  const t2 = performance.now();
  const d2 = analysisDates(ctx);
  const cached = performance.now() - t2;
  ok(d1 === d2 && cached < 5, `a repeat analysisDates call on the same file is served from cache (${cached.toFixed(2)} ms)`);
  ok(d1.rows.length === 2000 && d1.finish === a.finish, 'analysisDates rows and finish match the solver');
}

console.log('calendar model and options schema in the Projects store (T-18-04)');
{
  const text = xer(3, 8, '(0||0(d|45581)())');
  const m = scheduleModelFromXer(text);
  ok(validateScheduleModel(m).length === 0, 'the model from an XER is valid');
  const c = m.calendars[0];
  ok(m.calendars.length === 1 && c.name === 'Standard' && c.hoursPerDay === 8 && JSON.stringify(c.week[2]) === '[[480,720],[780,1020]]' && c.week[1].length === 0, 'Standard calendar: 8 h, Mon 08:00-12:00 + 13:00-17:00, Sunday off');
  ok(JSON.stringify(c.exceptions) === '{"2024-10-16":[]}', 'the Wed 16/10/2024 holiday is stored by date');
  ok(m.options.progressLogic === 'Retained logic' && m.options.lagCalendar === 'rcal_Predecessor' && m.options.floatDefinition === 'FT_FF' && m.options.criticalDefinition.type === 'CT_TotFloat' && m.options.openEndsCritical === false && m.options.externalLinks === 'SD_None',
    'options: progress logic, lag calendar, float and critical definition, open ends, external links');
  const other = scheduleModelFromXer(text.replace('%T\tTASK', '%T\tSCHEDOPTIONS\r\n%F\tproj_id\tsched_progress_override\tsched_float_type\r\n%R\t1\tY\tFT_SF\r\n%T\tTASK'));
  ok(other.options.progressLogic === 'Progress override' && other.options.floatDefinition === 'FT_SF', 'a file with other options stores the other values');
  ok(validateScheduleModel({ ...m, calendars: [{ ...c, week: { ...c.week, 2: [[600, 500]] } }] }).some(e => /day 2/.test(e)), 'a malformed shift is reported');
  const cal = calendarFromModel(c, U(2024, 10, 1), U(2025, 1, 1));
  ok(cal.add(U(2024, 10, 15, 8), 16 * 60, false) === U(2024, 10, 17, 17), 'the stored calendar rebuilds to the minute: Tue 08:00 + 16 h over the holiday = Thu 17:00');
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const p = await store.createProject({ from_template: 'blank' });
  const cid = p.cutoffs[0].id;
  saveScheduleModel(store, cid, text);
  const back = loadScheduleModel(store, cid);
  ok(back && JSON.stringify(back.options) === JSON.stringify(m.options) && back.calendars[0].exceptions['2024-10-16'], 'saved on the version and read back');
  const v2 = await store.saveVersion(cid, {});
  ok(loadScheduleModel(store, v2.id) && loadScheduleModel(store, v2.id).calendars.length === 1, 'carried into the next version');
}

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ cpm-minutes suite passed');
process.exit(fails ? 1 : 0);
