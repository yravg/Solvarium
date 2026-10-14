// L-11 variable load on the day-grid engine (airl opts.varLoad): lower load / longer duration, opt-in, default byte-identical.
//   mode 'spider'  : a variable assignment books its floor while placing and takes free capacity afterwards (Spider's rule, dates unchanged)
//   mode 'extend'  : the activity may run at a lower load for a longer time when that finishes it earlier (workload kept)
//   mode 'minimum' : the floor for the whole duration (RCS-014 useLoadMin on the day grid)
// Hand-computed micro project: R cap 3 (continuous calendar), A = 6 d x 2, B = 4 d x 2 (variable, min 1), A placed first.
import * as E from '../src/engine/engine.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' - got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

const wk7 = [1, 1, 1, 1, 1, 1, 1];
const H = 60;
const proj = (acts, cap = 3) => ({
  key: 'vl', name: 'vl', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', 'Continuous', wk7, 0, H) },
  resources: [{ id: 'R', name: 'R', cap, rate: 100 }], activities: acts, dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '',
});
const A = { id: 'A', name: 'A', dur: 6, preds: [], req: { R: 2 }, cal: 'all7', crash: null };
const B = { id: 'B', name: 'B', dur: 4, preds: [], req: { R: 2 }, cal: 'all7', crash: null };
const C = { id: 'C', name: 'C', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null };
const p = proj([A, B, C]);
const order = ['A', 'B', 'C'];
const mn = { B: { R: 1 } };

// off: no option = today's plan, and the option with nothing to apply is the same plan
const flat = E.airl(p, order);
eq([flat.S.B, flat.F.B, flat.F.C, flat.makespan], [6, 10, 12, 12], 'flat: B waits for A');
ok(!('varLoad' in flat), 'no varLoad key without the option');
const neutral = E.airl(p, order, { varLoad: { mode: 'spider', min: {} } });
eq([neutral.S, neutral.F, neutral.makespan], [flat.S, flat.F, flat.makespan], 'an option with no range changes nothing');
eq(Array.from(neutral.usage.R), Array.from(flat.usage.R), 'neutral usage identical');

// spider rule: floor 1 beside A (2 + 1 = 3); no free capacity to top up while A runs; dates move up, nothing is stretched
const sp = E.airl(p, order, { varLoad: { mode: 'spider', min: mn } });
eq([sp.S.B, sp.F.B, sp.F.C], [0, 4, 6], 'spider rule: B starts with A at its floor');
eq(Array.from(sp.usage.R.slice(0, 7)), [3, 3, 3, 3, 2, 2, 0], 'spider rule usage: B at 1 unit, no top-up room');
ok(sp.overloads.length === 0, 'spider rule: no overload');
eq(sp.varLoad.acts.B.R.units, [1, 1, 1, 1], 'spider rule: units per day recorded');

// spider rule top-up: capacity 4 leaves one unit free beside A; B rises from 1 to 2 on those days
const sp4 = E.airl(proj([A, B, C], 4), order, { varLoad: { mode: 'spider', min: mn } });
eq(sp4.varLoad.acts.B.R.units, [2, 2, 2, 2], 'top-up: B takes the free unit up to its Number');
eq(Array.from(sp4.usage.R.slice(0, 7)), [4, 4, 4, 4, 2, 2, 0], 'top-up usage');
ok(sp4.overloads.length === 0, 'top-up never passes the capacity');

// extend: B runs 8 days at 1 unit instead of waiting for A (finish 8 < 10), workload 8 unit-days kept
const ex = E.airl(p, order, { varLoad: { mode: 'extend', min: mn } });
eq([ex.S.B, ex.F.B, ex.F.C], [0, 8, 10], 'extend: B starts at 0 and stretches to day 8');
eq(ex.varLoad.extended.B.dur, 8, 'extend: the new duration is reported');
eq(ex.varLoad.extended.B.req, { R: 1 }, 'extend: the lower load is reported');
eq(Array.from(ex.usage.R.slice(0, 9)), [3, 3, 3, 3, 3, 3, 1, 1, 0], 'extend usage');
ok(ex.overloads.length === 0, 'extend: no overload');
ok(ex.makespan < flat.makespan, 'extend finishes earlier than flat');

// extend never makes an activity later: with room for the full load the plan is the flat one
const roomy = E.airl(proj([A, B, C], 4), order, { varLoad: { mode: 'extend', min: mn } });
const roomyFlat = E.airl(proj([A, B, C], 4), order);
eq([roomy.S, roomy.F], [roomyFlat.S, roomyFlat.F], 'extend with room keeps the full load');
ok(!roomy.varLoad.extended || !roomy.varLoad.extended.B, 'extend with room reports nothing stretched');

// minimum: the floor for the whole duration
const mi = E.airl(p, order, { varLoad: { mode: 'minimum', min: mn } });
eq([mi.S.B, mi.F.B], [0, 4], 'minimum: B at its floor for 4 days');
eq(Array.from(mi.usage.R.slice(0, 7)), [3, 3, 3, 3, 2, 2, 0], 'minimum usage');

// a range at or above the demand is no range
const same = E.airl(p, order, { varLoad: { mode: 'extend', min: { B: { R: 2 } } } });
eq([same.S, same.F], [flat.S, flat.F], 'a floor equal to the demand changes nothing');

// two variable resources: both scale, the duration follows the tighter one
const p2 = { ...proj([A, { ...B, req: { R: 2, Q: 2 } }, C]), resources: [{ id: 'R', name: 'R', cap: 3, rate: 1 }, { id: 'Q', name: 'Q', cap: 3, rate: 1 }] };
const e2 = E.airl(p2, order, { varLoad: { mode: 'extend', min: { B: { R: 1, Q: 1 } } } });
eq([e2.S.B, e2.F.B], [0, 8], 'two variable resources: both at 1 unit for 8 days');

// the plan replays through plain airl when the option is off (the dates are real, not an artefact)
const back = E.airl(p, order);
eq([back.S, back.F], [flat.S, flat.F], 'plain airl unchanged after option runs (no shared state)');

console.log(`varload-daygrid: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
