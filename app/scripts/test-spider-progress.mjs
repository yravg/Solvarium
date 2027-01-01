// Spider minute CPM progress (DPH Duration only), synthetic.
//
// Data date is project.CurTime (unix seconds) when that field is set.
// Completed: FactStart and FactFin both on or before the data date. The activity stays on those
// instants; a successor FS link is taken from the actual finish.
// In progress: FactStart set, no FactFin. Spider stores the REMAINING duration in DurPlan (checked on the
// owner's in-progress exports). The activity restarts at the data date and runs DurPlan from there;
// actStart keeps FactStart.
// No actuals: NotStart, same dates as the minute CPM on a small FS chain.
//
// Usage: node scripts/test-spider-progress.mjs
import * as NW from '../src/analysis/parity/network.ts';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.ts';
import { spiderToProject } from '../src/io/spider.js';
import { spiderParityRsc } from '../src/analysis/parity/spiderParity.ts';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.ts';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = (name, fn) => {
  console.log(name);
  try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.message) || e).split('\n')[0]); }
};
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);

const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0, mi = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:${p2(mi)}:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const unix = (y, m, d, h = 0) => String(Date.UTC(y, m - 1, d, h) / 1000);
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (days, h) => Object.fromEntries(days.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => [].concat(s).map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: [].concat(f)[i] })));

const CAL = () => ({
  weeks: [
    { Code: '0', Name: 'Blank week' },
    { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(WK5, 8) },
  ],
  days: dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(WK5, 8) }],
  excepts: [], calendarsExcepts: [], resources: [], assigns: [],
});

function build({ cur, asap, acts, links = [] }) {
  return { ...CAL(), project: { Code: 'SYN', Name: 'Synthetic', ...(cur != null ? { CurTime: cur } : {}) }, obsCont: [{ Calen: 'CAL', ...(asap != null ? { AsapStart: asap } : {}) }], activities: acts, links };
}
const act = (code, h, x = {}) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h), ...x });
const link = (pred, succ) => ({ PredCode: pred, SuccCode: succ, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });

function run(spj) {
  const net = NW.networkFromSpider(spj);
  const res = solveTimeCpm(net);
  const ix = {}; net.tasks.forEach((tk, i) => { ix[tk.code] = i; });
  const U = 3600000 / net.unit;
  const row = (code) => {
    const i = ix[code], tk = net.tasks[i];
    return { status: tk.status, actStart: iso(tk.actStart), actEnd: iso(tk.actEnd), durH: tk.dur / U, ES: iso(res.ES[i]), EF: iso(res.EF[i]) };
  };
  return { net, res, row };
}

const MON = '2024-01-01 08:00', TUE_END = '2024-01-02 17:00', WED = '2024-01-03 08:00', WED_END = '2024-01-03 17:00';

t('completed: FactStart and FactFin on or before the data date stay on those actuals; the FS successor is taken from the actual finish', () => {
  const { net, row } = run(build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [act('A', 40, { FactStart: sd(2024, 1, 1, 8), FactFin: sd(2024, 1, 1, 17) }), act('B', 8)],
    links: [link('A', 'B')],
  }));
  const A = row('A'), B = row('B');
  eq(A.status, 'Complete', 'A is completed');
  eq(A.actStart, MON, 'A actStart is FactStart');
  eq(A.actEnd, '2024-01-01 17:00', 'A actEnd is FactFin');
  eq(A.durH, 0, 'A keeps no remaining duration');
  eq(A.ES, MON, 'A early start stays on FactStart');
  eq(A.EF, '2024-01-01 17:00', 'A early finish stays on FactFin');
  eq(B.ES, WED, 'B starts at the data date (actual finish is before it), not after A recomputed from the data date');
  eq(iso(net.dataDate), WED, 'data date is CurTime');
});

t('completed without FactFin (F162): all the volume is done and FactFin is missing, the activity is finished at FactStart + DurFact working hours, not re-planned', () => {
  const { row } = run(build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [{ Code: 'P', Name: 'P', Calen: 'CAL', DPH: 'Productivity', DurPlan: '0', VolPlan: '100', VolFact: '100', Unit: 'm2', FactStart: sd(2024, 1, 1, 8), DurFact: '16' }, act('Q', 8)],
    links: [link('P', 'Q')],
  }));
  const P = row('P'), Q = row('Q');
  eq(P.status, 'Complete', 'P is completed (volume done, no FactFin)');
  eq(P.actStart, MON, 'P actStart is FactStart');
  eq(P.actEnd, TUE_END, 'P actEnd is FactStart + DurFact (16 h) on the calendar');
  eq(P.durH, 0, 'P keeps no remaining duration');
  eq(Q.ES, WED, 'Q starts at the data date, not after a re-planned P');
});

t('in progress: DurPlan is the remaining duration; the activity runs from the data date; actStart stays FactStart', () => {
  // Data date Wed 08:00, remaining 24 h = Wed + Thu + Fri on this calendar -> Fri 17:00.
  const { row } = run(build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [act('C', 24, { FactStart: sd(2024, 1, 1, 8) })],
  }));
  const C = row('C');
  eq(C.status, 'Active', 'C is in progress');
  eq(C.actStart, MON, 'C actStart is FactStart');
  eq(C.actEnd, 'null', 'C has no actual finish');
  eq(C.durH, 24, 'DurPlan is the remaining duration');
  eq(C.ES, WED, 'C runs from the data date');
  eq(C.EF, '2024-01-05 17:00', 'C finish is the data date plus the 24 h remaining');
});

t('generated explicit remaining work is authoritative when progress data is incomplete', () => {
  const started = { FactStart: sd(2024, 1, 1, 8), DurFact: '16', VolPlan: '80', VolFact: '80' };
  const raw = build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [
      act('partial', 24, started),
      act('complete', 0, { ...started, VolPlan: '0', FactFin: sd(2024, 1, 2, 17) }),
      act('no_remaining_hours', 0, { ...started, DurPlan: undefined }),
      act('no_actuals', 8, { VolPlan: '80', VolFact: '80', DurFact: '16' }),
    ],
  });
  raw.schedmate = { remainingWorkIsExplicit: true };
  const { row } = run(raw);
  eq(row('partial').status, 'Active', 'equal actual and remaining volumes do not complete the activity');
  eq(row('partial').durH, 24, 'the explicit 24 hours remain');
  eq(row('partial').EF, '2024-01-05 17:00', 'remaining work runs from the data date');
  eq(row('complete').status, 'Complete', 'a recorded finish establishes completion');
  eq(row('complete').actEnd, TUE_END, 'the actual finish remains authoritative');
  eq(row('complete').durH, 0, 'a completed activity keeps zero remaining hours');
  eq(row('no_remaining_hours').status, 'Active', 'missing hours and finish do not establish completion');
  eq(row('no_remaining_hours').actEnd, 'null', 'no actual finish is invented');
  eq(row('no_actuals').status, 'NotStart', 'without an actual start the activity stays unstarted');
  const unmarked = { ...raw, schedmate: undefined };
  eq(run(unmarked).row('partial').status, 'Complete', 'the legacy inference remains available for imported Spider data');
});

t('no actuals: NotStart, and a small FS chain keeps today\'s dates', () => {
  const { row } = run(build({
    cur: unix(2024, 1, 1, 8), asap: sd(2024, 1, 1, 8),
    acts: [act('A', 16), act('B', 8)],
    links: [link('A', 'B')],
  }));
  const A = row('A'), B = row('B');
  eq(A.status, 'NotStart', 'A is not started');
  eq(B.status, 'NotStart', 'B is not started');
  eq(A.actStart, 'null', 'A has no actual start');
  eq(A.actEnd, 'null', 'A has no actual finish');
  eq(A.ES, MON, 'A starts Mon 08:00');
  eq(A.EF, TUE_END, 'A 16 h ends Tue 17:00');
  eq(B.ES, WED, 'B (FS) starts Wed 08:00');
  eq(B.EF, WED_END, 'B 8 h ends Wed 17:00');
});

t('data date: project.CurTime wins over obsCont.AsapStart', () => {
  const { net, row } = run(build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [act('N', 8)],
  }));
  eq(iso(net.dataDate), WED, 'CurTime Wednesday, not obs AsapStart Monday');
  eq(row('N').status, 'NotStart', 'N has no actuals');
  eq(row('N').ES, WED, 'N starts at CurTime');
  eq(row('N').EF, WED_END, 'N 8 h ends Wednesday 17:00');
});

t('levelled-export parity: an activity in progress is scored on its stored early start (AsapStart, the resume point), not its actual start (AUD2-B3)', () => {
  // Spider writes Start = FactStart (Mon) but AsapStart = the data date (Wed), where the 24 h remaining run from.
  const { project } = spiderToProject(build({
    cur: unix(2024, 1, 3, 8), asap: sd(2024, 1, 1, 8),
    acts: [act('C', 24, { FactStart: sd(2024, 1, 1, 8), Start: sd(2024, 1, 1, 8), Fin: sd(2024, 1, 5, 17), AsapStart: sd(2024, 1, 3, 8), AsapFin: sd(2024, 1, 5, 17) })],
  }));
  const card = spiderParityRsc(project), C = card && card.rows.find(r => r.code === 'C');
  eq(card && card.state, 'passed', 'the RSC parity card passes');
  eq(C && iso(C.checks.find(c => c.f === 'ES').live), WED, 'ES compares the computed early start (Wed), like the stored AsapStart');
  eq(iso(runSpiderLevel(project, {}).rows.get('C').start), MON, 'the levelled row still shows the actual start (Mon)');
});

console.log(fails ? `\n✗ ${fails} failed, ${passes} passed` : `\n✓ spider-progress suite passed (${passes} checks)`);
process.exit(fails ? 1 : 0);
