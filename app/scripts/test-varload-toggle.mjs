// L-11 variable load toggle on the day grid: ext.F18.varLoad (off | spider | extend | minimum) read by levelWithOptions, ranges from the F11 assignments.
//   off (default) = levelWithOptions is today's levelAroundLOE, byte for byte; the other modes only act on a variable assignment with a Number min below Number x Load.
import * as E from '../src/engine/engine.js';
import { levelWithOptions, engineOptionsOn } from '../src/workspace/logic/engineOptions.js';
import { varLoadMode, varLoadRanges, varLoadOption } from '../src/workspace/logic/varLoad.js';
import { normalizeRcsOptions, RCS_DEFAULTS } from '../src/workspace/logic/calcOptions.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('FAIL', m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + ' - got ' + JSON.stringify(a) + ' want ' + JSON.stringify(b));

const H = 60;
const base = (ext) => ({
  key: 'vl', name: 'vl', unit: 'd', horizon: H, defaultCal: 'all7', calendars: { all7: E.makeCalendar('all7', 'Continuous', [1, 1, 1, 1, 1, 1, 1], 0, H) },
  resources: [{ id: 'R', name: 'R', cap: 3, rate: 100 }],
  activities: [
    { id: 'A', name: 'A', dur: 6, preds: [], req: { R: 2 }, cal: 'all7', crash: null },
    { id: 'B', name: 'B', dur: 4, preds: [], req: { R: 2 }, cal: 'all7', crash: null },
    { id: 'C', name: 'C', dur: 2, preds: [{ id: 'B', type: 'FS', lag: 0 }], req: {}, cal: 'all7', crash: null },
  ],
  dayCost: 0, deadlineWd: null, penaltyPerDay: 0, currency: '', ext,
});
const asg = { 'B|r|R': { variable: true, numberMin: 1 } };
const order = ['A', 'B', 'C'];
const mk = (mode, a = asg) => base({ F11: { v: 1, asg: a }, ...(mode ? { F18: { varLoad: mode } } : {}) });

// toggle read
eq(varLoadMode(mk(null)), 'off', 'no F18 = off');
eq(varLoadMode(mk('bogus')), 'off', 'an unknown value = off');
for (const m of ['spider', 'extend', 'minimum']) eq(varLoadMode(mk(m)), m, 'mode ' + m);
eq(normalizeRcsOptions({ varLoad: 'extend' }).varLoad, 'extend', 'F18 options keep a valid varLoad');
eq(normalizeRcsOptions({ varLoad: 'x' }).varLoad, 'off', 'F18 options drop an unknown varLoad');
eq(RCS_DEFAULTS.varLoad, 'off', 'default off');

// ranges
eq(varLoadRanges(mk('extend')), { B: { R: 1 } }, 'B: Number min 1 of 2 -> floor 1');
eq(varLoadRanges(mk('extend', { 'B|r|R': { variable: true } })), {}, 'a blank Number min is no range (ASSUMED)');
eq(varLoadRanges(mk('extend', { 'B|r|R': { numberMin: 1 } })), {}, 'not flagged Variable: no range');
eq(varLoadRanges(mk('extend', { 'B|r|R': { variable: true, numberMin: 2 } })), {}, 'a min equal to the demand is no range');
eq(varLoadRanges(mk('extend', { 'B|r|R': { variable: true, numberMin: 2, loadMin: 40 } })), { B: { R: 1 } }, 'Number min x Load min: 2 x 40% = 0.8 -> floor rounds up to 1 unit');

// off is today
const flat = levelWithOptions(E, mk(null), order);
const off = levelWithOptions(E, mk('off'), order);
ok(!engineOptionsOn(mk('off')) && !engineOptionsOn(mk(null)), 'off: no engine option on');
eq([off.S, off.F, off.makespan, Array.from(off.usage.R)], [flat.S, flat.F, flat.makespan, Array.from(flat.usage.R)], 'off = no toggle');
ok(!off.engineOptions && !off.varLoad, 'off: no engineOptions / varLoad key');
eq([flat.S.B, flat.F.C], [6, 12], 'flat plan');

// no range, mode on: the same plan
const none = levelWithOptions(E, mk('extend', {}), order);
eq([none.S, none.F], [flat.S, flat.F], 'mode on without a range changes nothing');
ok(varLoadOption(mk('extend', {})) === null, 'no option object without a range');

// modes
const sp = levelWithOptions(E, mk('spider'), order);
ok(engineOptionsOn(mk('spider')), 'spider: option on');
eq([sp.S.B, sp.F.B, sp.F.C], [0, 4, 6], 'spider rule: B starts with A at its floor');
eq(sp.engineOptions.applied, ['varLoad'], 'applied lists varLoad');
const ex = levelWithOptions(E, mk('extend'), order);
eq([ex.S.B, ex.F.B, ex.F.C], [0, 8, 10], 'extend: lower load, longer, earlier finish');
eq(ex.varLoad.extended.B.dur, 8, 'extend reports the stretched duration');
const mi = levelWithOptions(E, mk('minimum'), order);
eq([mi.S.B, mi.F.B], [0, 4], 'minimum: floor for the whole duration');
ok(mi.overloads.length === 0 && ex.overloads.length === 0 && sp.overloads.length === 0, 'no overload in any mode');

// the toggle is on the version: the same project object without it levels as before
const again = levelWithOptions(E, mk(null), order);
eq([again.S, again.F], [flat.S, flat.F], 'a later run with the toggle off is the flat plan');

console.log(`varload-toggle: ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
