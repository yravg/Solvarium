// Spider availability periods (PRD 9, RES-005, gap W-04): a resource's Number changes inside F57 periods and the Spider leveller, its verifier and the
// day-grid adapter all use the period's Number. Synthetic Spider JSON built here, hand-computed expected dates (2024-01-01 is a Monday; CAL works
// 08:00-12:00 + 13:00-17:00 Monday to Friday, 8 h a day). No real export is needed; the owner's exports hold no resource period rows (columns unknown),
// so nothing here reads a Spider-native period table.
//
// ASSUMED (the Spider texts say only "resource periods: availability and cost periods with recurrence and % change"): a period REPLACES the
// resource's Number inside its dates; an activity starts only where Number x Load fits over every working segment of its duration (it is not
// split); the start jumps to the next capacity change. "% change" is the derived change of the period's quantity against the previous one
// (F57 Qty %), not a second way to enter it.
//
// Usage: node scripts/test-spider-avail.mjs
import * as NW from '../src/analysis/parity/network.js';
import * as RSC from '../src/analysis/parity/spiderRsc.js';
import { verifySpiderSchedule } from '../src/analysis/parity/spiderOptimize.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';
import * as SP from '../src/io/spider.js';
import * as PER from '../src/workspace/logic/periods.js';
import { spiderCapOf } from '../src/workspace/logic/calcCommands.js';
import { overloadRows, checkWarnings } from '../src/workspace/logic/calcReport.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const t = (name, fn) => { console.log(name); try { fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };

const p2 = (n) => String(n).padStart(2, '0');
const sd = (y, m, d, h = 0) => `${p2(m)}/${p2(d)}/${p2(y % 100)}  ${p2(h)}:00:00`;
const iso = (ms) => (ms == null ? 'null' : new Date(ms).toISOString().slice(0, 16).replace('T', ' '));
const WK5 = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const hoursCols = (h) => Object.fromEntries(WK5.map(d => [d, String(h)]));
const dayRows = (week, nums, s, f) => nums.flatMap(n => s.map((st, i) => ({ WeekCode: week, DayNumber: String(n), Start: st, Fin: f[i] })));
const DAY0 = Date.UTC(2024, 0, 1);
const BASE = () => ({
  weeks: [{ Code: '0', Name: 'Blank week' }, { Code: 'W5', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', ...hoursCols(8) }],
  days: dayRows('W5', [2, 3, 4, 5, 6], ['8:00', '13:00'], ['12:00', '17:00']),
  calendars: [{ Code: 'CAL', Name: 'Mon-Fri with lunch', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5', ...hoursCols(8) }],
  excepts: [], calendarsExcepts: [],
});
const act = (code, h) => ({ Code: code, Name: code, Calen: 'CAL', DPH: 'Duration', DurPlan: String(h) });
const link = (a, b) => ({ PredCode: a, SuccCode: b, TypeSF: 'Finish-Start', LagType: 'Time', LagUnit: 'Hour', Calen: 'CAL', f_UseInSched: 'Yes', f_ResourLink: 'No' });
const asg = (op, number) => ({ OperCode: op, ResCode: 'RX', Number: String(number), Load: '100' });
// n = Number of RX; units = {activity: units}; no assignment for an activity that is not listed
const build = (n, acts, units, links = []) => ({
  ...BASE(), project: { Code: 'SYN', Name: 'Synthetic', CurTime: String(Math.floor(SP.parseSpiderDate(sd(2024, 1, 1, 8)).getTime() / 1000)) },
  obsCont: [{ Calen: 'CAL', AsapStart: sd(2024, 1, 1, 8) }], activities: acts.map(([c, h]) => act(c, h)), links,
  resources: [{ Code: 'RX', Name: 'Res RX', Number: String(n), Calen: 'CAL' }], assigns: Object.entries(units).map(([c, u]) => asg(c, u)),
});
const proj = (spj) => SP.spiderToProject(spj).project;
const period = (start, finish, qty, repeat = 'none') => ({ id: 'p1', start, finish, qty, repeat });
const when = (run, c) => iso(run.rows.get(c).S) + ' > ' + iso(run.rows.get(c).F);

t('5 -> 3 mid-project through the F57 Save: the 2-unit activity that no longer fits waits one day, exactly', () => {
  // RX Number 5; A..F 8 h, 2 units each. Period Wed 3 - Fri 5 Jan: Number 3.
  // Mon: A, B (4 of 5); C would make 6 -> blocked by A (finishes Mon 17:00) -> Tue 08:00; D Tue with C. E Wed: nobody left, 2 of 3 fits.
  // F Wed: E + F = 4 > 3 -> blocked by E (Wed 17:00) -> Thu 08:00, 2 of 3 fits. Without the period E and F both run Wed (4 of 5).
  const spj = build(5, ['A', 'B', 'C', 'D', 'E', 'F'].map(c => [c, 8]), { A: 2, B: 2, C: 2, D: 2, E: 2, F: 2 });
  const plain = runSpiderLevel(proj(spj), {});
  eq(when(plain, 'F'), '2024-01-03 08:00 > 2024-01-03 17:00', 'no period: F runs Wed with E (4 of 5)');
  const saved = PER.savePeriods(proj(spj), 'RX', [period('2024-01-03', '2024-01-05', 3)]);
  ok(!saved.error, 'periods saved');
  const run = runSpiderLevel(saved.project, {});
  eq(['A', 'B', 'C', 'D', 'E'].map(c => run.rows.get(c).S - plain.rows.get(c).S).join(), '0,0,0,0,0', 'A..E unchanged');
  eq(when(run, 'E'), '2024-01-03 08:00 > 2024-01-03 17:00', 'E Wed 08:00 (2 of 3)');
  eq(when(run, 'F'), '2024-01-04 08:00 > 2024-01-04 17:00', 'F waits for E and runs Thu 08:00');
  const d = run.rows.get('F').delay;
  ok(d.kind === 'resource' && d.resource === 'RX' && d.blocker === 'E', `F's delay reason: resource RX, blocker E (${d.kind} ${d.resource} ${d.blocker})`);
  eq(PER.periodRows(5, 0, [period('2024-01-03', '2024-01-05', 3)])[0].qtyPct, -40, '% change shown for 5 -> 3: -40');
});

t('5 -> 3: a 4-unit activity of 3 days that would run into the period waits for the period to end; 3 units fit', () => {
  // T 24 h, 4 units, from Mon 1 Jan would work Wed 3 Jan inside the Number-3 period (Wed - Fri): the first conflict is Wed, the start jumps to the
  // period end (Sat 6 Jan 00:00), rolls to Mon 8 Jan 08:00 and ends Wed 10 Jan 17:00. With 3 units it fits and runs Mon 08:00 - Wed 17:00.
  const periods = [period('2024-01-03', '2024-01-05', 3)];
  const four = runSpiderLevel(PER.savePeriods(proj(build(5, [['T', 24]], { T: 4 })), 'RX', periods).project, {});
  eq(when(four, 'T'), '2024-01-08 08:00 > 2024-01-10 17:00', 'T (4 units) Mon 8 Jan - Wed 10 Jan');
  ok(four.rows.get('T').delay.kind === 'resource' && four.rows.get('T').delay.blocker == null, 'delay reason names the resource, no blocking activity (the period is the cause)');
  const three = runSpiderLevel(PER.savePeriods(proj(build(5, [['T', 24]], { T: 3 })), 'RX', periods).project, {});
  eq(when(three, 'T'), '2024-01-01 08:00 > 2024-01-03 17:00', 'T (3 units) is not held back');
});

t('a weekly repeating 5 -> 3 period (Wed - Thu) holds back a 4-unit activity in both weeks', () => {
  // H follows P (16 h, Mon - Tue) so its logic start is Wed 3 Jan 08:00; Number 3 on Wed - Thu -> Fri 5 Jan 08:00.
  // H2 follows Q (56 h = 7 working days, ends Tue 9 Jan 17:00); logic start Wed 10 Jan, the period repeats weekly (10 - 11 Jan) -> Fri 12 Jan 08:00.
  const spj = build(5, [['P', 16], ['H', 8], ['Q', 56], ['H2', 8]], { H: 4, H2: 4 }, [link('P', 'H'), link('Q', 'H2')]);
  const run = runSpiderLevel(PER.savePeriods(proj(spj), 'RX', [period('2024-01-03', '2024-01-04', 3, 'weekly')]).project, {});
  eq(when(run, 'H'), '2024-01-05 08:00 > 2024-01-05 17:00', 'H Fri 5 Jan');
  eq(when(run, 'H2'), '2024-01-12 08:00 > 2024-01-12 17:00', 'H2 Fri 12 Jan (the second week)');
  const plain = runSpiderLevel(proj(spj), {});
  eq(when(plain, 'H') + ' | ' + when(plain, 'H2'), '2024-01-03 08:00 > 2024-01-03 17:00 | 2024-01-10 08:00 > 2024-01-10 17:00', 'no period: both run on their logic start');
});

t('a period that RAISES the Number (2 -> 4 on Mon - Tue): both 2-unit activities run together, and the verifier and the day-grid adapter agree', () => {
  // Number 2: B and C would run one after the other. With 4 available Mon - Tue they share Monday (4 of 4): the schedule is feasible, not an overload.
  const spj = build(2, [['B', 8], ['C', 8]], { B: 2, C: 2 });
  const project = PER.savePeriods(proj(spj), 'RX', [period('2024-01-01', '2024-01-02', 4)]).project;
  const run = runSpiderLevel(project, {});
  eq(when(run, 'B') + ' | ' + when(run, 'C'), '2024-01-01 08:00 > 2024-01-01 17:00 | 2024-01-01 08:00 > 2024-01-01 17:00', 'B and C both Mon');
  const v = verifySpiderSchedule(run.net, run.model, run.res);
  ok(v.ok, 'verifySpiderSchedule accepts it' + (v.ok ? '' : ': ' + v.problems.join('; ')));
  const lv = levelledForApp(project, run, { day0: DAY0 });
  eq(lv.usage.RX[0], 4, 'the adapter books 4 on Monday');
  eq(lv.overloads.length, 0, 'no overload against the Number of that day');
  // F10 warnings and the peak rows read the Number of the day too (they used the base Number 2 and called the 4 of Monday an overload)
  const capOf = spiderCapOf(run, DAY0), pj = { ...project, resources: project.resources };
  eq(overloadRows(pj, lv, capOf).length, 0, 'overloadRows: no overload on Monday (Number 4 that day)');
  eq(capOf(project.resources[0], 0) + ' / ' + capOf(project.resources[0], 2) + ' / ' + capOf(project.resources[0]), '4 / 2 / 4', 'capOf: Number of Monday 4, of Wednesday 2, the highest 4');
  eq(checkWarnings(pj, lv, { capOf }).warnings.filter(w => w.rule === 'overload' || w.rule === 'overAssigned').length, 0, 'no overload and no over-assigned warning');
  eq(overloadRows(pj, lv, (r) => 2).length, 1, 'against the base Number it would be flagged (the defect)');
  const opt = runSpiderLevel(project, { variant: 'optimise' });
  ok(opt.ok && opt.optimised && opt.optimised.feasible, 'the Optimization pass finds its best schedule feasible');
});

t('verifySpiderSchedule refuses a schedule that books more than the Number of the period', () => {
  // two 2-unit activities on Monday are fine at Number 5, not inside a Number-3 period
  const spj = build(5, [['B', 8], ['C', 8]], { B: 2, C: 2 });
  const net = NW.networkFromSpider(spj), model = RSC.readSpiderResourceModel(spj), res = RSC.solveSpiderRsc(net, model, {});
  ok(verifySpiderSchedule(net, model, res).ok, 'accepted without a period');
  model.resources.get('RX').avail = [{ s: Date.UTC(2024, 0, 1), f: Date.UTC(2024, 0, 2), cap: 3 }];
  const v = verifySpiderSchedule(net, model, res);
  ok(!v.ok && /4 of 3/.test(v.problems.join()), 'refused: ' + v.problems.join('; '));
  const model2 = RSC.readSpiderResourceModel(spj); model2.resources.get('RX').avail = [{ s: Date.UTC(2024, 0, 2), f: Date.UTC(2024, 0, 3), cap: 3 }];
  ok(verifySpiderSchedule(net, model2, res).ok, 'a period on another day does not matter');
});

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
