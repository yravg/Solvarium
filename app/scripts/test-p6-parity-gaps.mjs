// Five P6 scheduling cases the other CPM / P6 suites did not pin (checked 26 Nov 2026): a lead (negative FS lag), negative
// float from SNLT, a primary + secondary constraint pair, a holiday inside an activity's duration, and an open-ended
// activity's float to the project finish. Synthetic networks, Mon-Fri calendar, day 0 is a Monday; expectations are
// derived by hand the way Primavera P6 schedules them (float in working days of the activity's calendar). No client data.
//
//   node scripts/test-p6-parity-gaps.mjs
import * as E from '../src/engine/engine.js';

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

console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
