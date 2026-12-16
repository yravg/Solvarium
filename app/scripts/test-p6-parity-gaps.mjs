// Five P6 scheduling cases the other CPM / P6 suites did not pin (checked 26 Nov 2026): a lead (negative FS lag), negative
// float from SNLT, a primary + secondary constraint pair, a holiday inside an activity's duration, and an open-ended
// activity's float to the project finish. Synthetic networks, Mon-Fri calendar, day 0 is a Monday; expectations are
// derived by hand the way Primavera P6 schedules them (float in working days of the activity's calendar). No client data.
//
//   node scripts/test-p6-parity-gaps.mjs
import * as E from '../src/engine/engine.js';
import { WorkCalendar, solveTimeCpm, levelP6Resources } from '../src/analysis/parity/timeCpm.js';
import { engineApi } from '../src/engine/engineApi.js';
import { applyP6Aliases } from '../src/io/p6Alias.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };
const wk7 = [1, 1, 1, 1, 1, 1, 1], wk5 = [1, 1, 1, 1, 1, 0, 0];
const H = 160;
const cals = (opts) => ({ wk5: E.makeCalendar('wk5', 'Mon-Fri', wk5, 0, H, opts), all7: E.makeCalendar('all7', '7 days', wk7, 0, H) });
function proj(acts, calendars = cals()) {
  return {
    key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'wk5', calendars, resources: [],
    activities: acts.map(a => ({ preds: [], req: {}, crash: null, cal: 'wk5', name: a.id, ...a })),
    dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '£',
  };
}
const L = (id, type = 'FS', lag = 0) => ({ id, type, lag });
const tfs = (r, ids) => ids.map(id => r.TF[id]).join(',');

console.log('— 1. lead: FS -2 wd —');
{
  // A Mon-Fri (days 0-4). B follows with a 2-day lead: it starts Thu day 3 and finishes with A on Fri.
  const r = E.solveCPM(proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 2, preds: [L('A', 'FS', -2)] }]));
  ok(r.ES.B === 3 && r.EF.B === 5, 'B starts Thu day 3 and ends with A (got ' + r.ES.B + '/' + r.EF.B + ')');
  ok(tfs(r, ['A', 'B']) === '0,0', 'both are driving, TF 0 / 0 (got ' + tfs(r, ['A', 'B']) + ')');
}

console.log('\n— 2. negative float from SNLT —');
{
  // A(5) -> B(5) FS; B must start no later than Wed day 2. Logic gives B Mon day 7: 3 wd late, so TF -3 on both.
  const r = E.solveCPM(proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')], cstr: { type: 'SNLT', day: 2 } }]));
  ok(tfs(r, ['A', 'B']) === '-3,-3', 'TF -3 / -3 wd (got ' + tfs(r, ['A', 'B']) + ')');
  ok([...r.critical].sort().join() === 'A,B', 'both critical (got ' + [...r.critical].sort() + ')');
}

console.log('\n— 3. primary SNET + secondary FNLT —');
{
  // A(10) cannot start before Mon day 7 and must finish no later than day 14: it ends after Fri day 18, TF -5 wd.
  const r = E.solveCPM(proj([{ id: 'A', dur: 10, cstr: { type: 'SNET', day: 7 }, cstr2: { type: 'FNLT', day: 14 } }]));
  ok(r.ES.A === 7 && r.EF.A === 19, 'A runs days 7-18 (got ' + r.ES.A + '/' + r.EF.A + ')');
  ok(r.TF.A === -5, 'TF -5 wd (got ' + r.TF.A + ')');
}

console.log('\n— 4. holiday inside a duration —');
{
  // Wed day 2 is a holiday: A(5) works Mon, Tue, Thu, Fri and the next Mon, B(1) is Tue day 8.
  const r = E.solveCPM(proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 1, preds: [L('A')] }], cals({ nonWorkDays: [2] })));
  ok(r.EF.A === 8 && r.ES.B === 8 && r.EF.B === 9, 'A ends after Mon day 7, B is Tue day 8 (got ' + r.EF.A + '/' + r.ES.B + '/' + r.EF.B + ')');
  ok(tfs(r, ['A', 'B']) === '0,0', 'no float from the holiday (got ' + tfs(r, ['A', 'B']) + ')');
}

console.log('\n— 5. open-ended activity floats to the project finish —');
{
  // A(5) -> B(5) ends the project after day 11 (10 wd). C(3) has no logic: TF 7 wd, not critical.
  const r = E.solveCPM(proj([{ id: 'A', dur: 5 }, { id: 'B', dur: 5, preds: [L('A')] }, { id: 'C', dur: 3 }]));
  ok(r.TF.C === 7, 'C TF 7 wd (got ' + r.TF.C + ')');
  ok(!r.critical.has('C') && r.critical.has('A') && r.critical.has('B'), 'A and B critical, C not');
}

console.log('\n— 6. P6 minute CPM: overnight shift, Actual dates, Expected Finish, driving links, Multiple Float Paths —');
{
  const DAY = 86400000, MIN = 60000, MON = Date.UTC(2026, 0, 5);
  const at = (d, h, m = 0) => MON + d * DAY + (h * 60 + m) * MIN;
  const nightCal = new WorkCalendar((d) => {
    const wd = new Date(d).getUTCDay();
    if (d === MON + DAY) return [];
    return wd >= 1 && wd <= 5 ? [[22 * 60, 6 * 60]] : [];
  }, MON - DAY, MON + 14 * DAY);
  ok(nightCal.add(at(0, 22), 480, false) === at(1, 6), 'overnight shift 22:00-06:00 survives next-day exception');
  ok(nightCal.add(at(0, 22), 540, false) === at(2, 23), 'overnight shift skips holiday night start to Wed 23:00');
  const stdCal = new WorkCalendar((d) => { const wd = new Date(d).getUTCDay(); return wd >= 1 && wd <= 5 ? [[8 * 60, 16 * 60]] : []; }, MON - DAY, MON + 21 * DAY);
  const adRes = solveTimeCpm({
    unit: MIN, dataDate: at(2, 8), cals: { c: stdCal },
    tasks: [
      { code: 'C', type: 'task', status: 'Complete', cal: 'c', dur: 480, actStart: at(0, 8), actEnd: at(2, 16) },
      { code: 'D', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
    ],
    links: [{ from: 0, to: 1, type: 'FS', lag: 960 }],
    options: { progress: 'Actual dates' },
  });
  ok(adRes.ok && adRes.ES[1] === at(7, 8), 'Actual dates mode drives from completed actEnd + full lag');
  const expRes = solveTimeCpm({
    unit: MIN, dataDate: at(0, 8), cals: { c: stdCal },
    tasks: [
      { code: 'A', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
      { code: 'B', type: 'task', status: 'NotStart', cal: 'c', dur: 480, expEnd: at(3, 16) },
      { code: 'C', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
      { code: 'X', type: 'task', status: 'NotStart', cal: 'c', dur: 2400 },
    ],
    links: [{ from: 0, to: 1, type: 'FS', lag: 0 }, { from: 1, to: 2, type: 'FS', lag: 0 }, { from: 3, to: 1, type: 'FF', lag: 0 }],
    options: { useExpectEnd: true },
  });
  ok(expRes.effectiveDur[1] === 1440 && expRes.EF[1] === at(3, 16) && expRes.FF[1] === 0, 'native Expected Finish recomputes duration and discards FF ties');
  const mfpNet = {
    unit: MIN, dataDate: at(0, 8), cals: { c: stdCal },
    tasks: [
      { code: 'A', type: 'task', status: 'NotStart', cal: 'c', dur: 1440 },
      { code: 'B', type: 'task', status: 'NotStart', cal: 'c', dur: 960 },
      { code: 'C', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
      { code: 'D', type: 'task', status: 'NotStart', cal: 'c', dur: 480 },
    ],
    links: [{ from: 0, to: 3, type: 'FS', lag: 0 }, { from: 1, to: 3, type: 'FS', lag: 0 }, { from: 2, to: 3, type: 'FS', lag: 0 }],
    options: { multiPath: true, floatPathCount: 5 },
  };
  const mfpRes = engineApi.p6Cpm(mfpNet, {}, solveTimeCpm);
  ok(mfpRes.ok && mfpRes.linkDriving[0] === true && mfpRes.linkDriving[1] === false && mfpRes.linkFF[1] === 480, 'linkDriving and linkFF computed');
  ok(mfpRes.floatPaths.length === 3 && mfpRes.floatPaths[0].tasks.join(',') === '0,3' && mfpRes.floatPaths[1].float_units === 480, 'Multiple Float Paths ordered by float');
  const aliasP = applyP6Aliases({ ...proj([{ id: 'A', dur: 2 }, { id: 'B', dur: 1, preds: [L('A')], expFinish: 4 }]), schedOptions: { useExpectEnd: true } });
  ok(aliasP.activities[1].dur === 3, 'single-pass applyP6Aliases derives Expected Finish duration');

  const cal7 = new WorkCalendar(() => [[8 * 60, 16 * 60]], MON - DAY, MON + 21 * DAY);
  const lvlRes = engineApi.p6Level({
    net: {
      unit: MIN, dataDate: at(0, 8), cals: { c5: stdCal, c7: cal7 },
      tasks: [
        { code: 'A', type: 'task', status: 'NotStart', cal: 'c5', priority: 1, dur: 480 },
        { code: 'B', type: 'task', status: 'NotStart', cal: 'c5', priority: 5, dur: 480 },
        { code: 'R', type: 'rsrc', status: 'NotStart', cal: 'c5', priority: 3, dur: 2880 },
      ],
      links: [], options: {},
    },
    resources: [
      { id: 'CREW', name: 'Crew', cal: 'c5', maxUnitsPerHour: 1 },
      { id: 'R7', name: '7-day', cal: 'c7', maxUnitsPerHour: 2 },
    ],
    curves: [{ id: 'FRONT', name: 'Front', points: [0, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2] }],
    assignments: [
      { task: 0, resource: 0, unitsPerHour: 1, budgetedUnits: 8, remainingUnits: 8 },
      { task: 1, resource: 0, unitsPerHour: 1, budgetedUnits: 8, remainingUnits: 8 },
      { task: 2, resource: 1, unitsPerHour: 1, budgetedUnits: 100, remainingUnits: 100, curve: 0 },
    ],
    levelOptions: {},
  }, (inp) => levelP6Resources(inp.net, inp.resources, inp.curves, inp.assignments, inp.levelOptions));
  ok(lvlRes.ok && lvlRes.overloads.length === 0 && lvlRes.leveledES[0] === at(0, 8) && lvlRes.leveledES[1] === at(1, 8), 'P6 leveling delays lower-priority B by 1 day with 0 overloads');
  ok(lvlRes.log.length === 1 && lvlRes.log[0].code === 'B' && lvlRes.log[0].delayUnits === 480, 'P6 leveling log records delay and blocking resource');
  ok(lvlRes.leveledEF[2] === at(5, 16), 'TT_Rsrc schedules on 7-day resource calendar (finishes Sat 16:00)');
  const spreadSum = lvlRes.spreads[2].reduce((s, b) => s + b.units, 0);
  ok(Math.abs(spreadSum - 100) < 1e-6, '21-point RSRCCURVDATA curve spread conserves total units (' + spreadSum + ')');
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
