// Help wave E1 (overtime objects, help idh_overtime / idh_dlgovertime, audit 256-259): an Overtime object has a Code, Name, Calendar (the overtime periods), cost
// components with a Percentage per hour, and the resources it is assigned to. A resource's hours that fall in the object's calendar cost that much more.
// Hand-computed on the 24/7 day-grid project j30: 7 days of 08-16 (56 h a week); the overtime calendar WE is Sat + Sun (16 h).
//   +100 % on WE -> (40 + 16 x 2) / 56 = 72 / 56      +50 % -> (40 + 16 x 1.5) / 56 = 64 / 56
// Usage: node scripts/test-help-e1-overtime.mjs   (npm run test:help-e1-overtime)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as RM from '../src/workspace/logic/resModel.js';
import * as PR from '../src/workspace/logic/periods.js';
import * as OO from '../src/workspace/logic/overtimeObjects.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-9) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const must = (r) => { assert.ok(!r.error, 'error ' + r.error); return r.project; };

const j = E.buildJ30(), withWE = { ...j, calendars: { ...j.calendars, WE: { ...j.calendars[j.defaultCal], week: [0, 0, 0, 0, 0, 1, 1] } } };
const rows = (p) => RM.readAssignments(p).rows;
const r0 = rows(withWE)[0], rid = r0.code, other = rows(withWE).find(r => r.code !== rid);
ok(r0.cost > 0 && other, 'fixture: a priced assignment and a second resource');
const obj = (patch = {}) => ({ code: 'OT1', name: 'Weekend', calendar: 'WE', comps: [{ comp: '*', pct: 100 }], resources: [rid], ...patch });
const withOT = (o) => must(OO.setOvertimeObjects(withWE, [o]));

eq(OO.readOvertimeObjects(withWE), [], 'no objects by default');
near(rows(withOT(obj()))[0].cost / r0.cost, 72 / 56, '+100 % on the weekend calendar: 72 / 56');
if (other) near(rows(withOT(obj())).find(r => r.key === other.key).cost, other.cost, 'a resource that is not assigned to the object pays the same');
near(rows(withOT(obj({ comps: [{ comp: '*', pct: 50 }] })))[0].cost / r0.cost, 64 / 56, '+50 %: 64 / 56');
near(rows(withOT(obj({ comps: [{ comp: 'Nonexistent', pct: 100 }] })))[0].cost / r0.cost, 1, 'a percentage on a cost component the resource does not have changes nothing');
near(rows(withOT(obj({ resources: [] })))[0].cost / r0.cost, 1, 'an object assigned to no resource changes nothing');
// the activity works on a calendar that never meets the overtime calendar: no overtime hour
const weekdays = { ...withWE, calendars: { ...withWE.calendars, WD: { ...j.calendars[j.defaultCal], week: [1, 1, 1, 1, 1, 0, 0] } }, defaultCal: 'WD', activities: withWE.activities.map(a => ({ ...a, cal: undefined })) };
near(rows(must(OO.setOvertimeObjects(weekdays, [obj()])))[0].cost / rows(weekdays)[0].cost, 1, 'work on Mon-Fri never meets a Sat-Sun overtime calendar: factor 1');
// two components: the factor weights each component by its cost per hour
const two = must(PR.setOvertime(withWE, null));
// composes with the project rule without adding (the larger percentage of a minute wins)
const ruled = must(PR.setOvertime(withWE, { tiers: [{ comp: '*', from: '00:00', to: '24:00', days: [5, 6], pct: 100 }], weekly: { regular: 40, pct: 0 } }));
near(rows(must(OO.setOvertimeObjects(ruled, [obj({ comps: [{ comp: '*', pct: 50 }] })])))[0].cost, rows(ruled)[0].cost, 'tiers do not add up: the larger of rule and object applies');
// the effect table sees it
const eff = PR.overtimeEffect(withOT(obj()));
near(eff.delta / eff.base > 0 ? eff.byRes.find(x => x.id === rid).factor : 0, 72 / 56, 'overtimeEffect reports the factor of the assigned resource');
// validation at the boundary
eq(OO.setOvertimeObjects(withWE, [obj({ calendar: 'NOPE' })]).error, 'calendar', 'unknown calendar refused');
eq(OO.setOvertimeObjects(withWE, [obj({ comps: [{ comp: '*', pct: -5 }] })]).error, 'pct', 'negative percentage refused');
eq(OO.setOvertimeObjects(withWE, [obj(), obj({ name: 'x' })]).error, 'code', 'duplicate code refused');
eq(OO.setOvertimeObjects(withWE, [obj({ code: '' })]).error, 'code', 'blank code refused');
eq(OO.setOvertimeObjects(withWE, [obj({ resources: ['ZZ'] })]).error, 'resource', 'unknown resource refused');
eq(OO.readOvertimeObjects(withOT(obj())).map(o => o.code), ['OT1'], 'stored on the project, plain JSON');
ok(!('F57' in (must(OO.setOvertimeObjects(withOT(obj()), [])).ext || {})) || !must(OO.setOvertimeObjects(withOT(obj()), [])).ext.F57.otObjects, 'an empty list removes them');
// the shape the reference-book wave stores (comps as a map { code: pct }, notes) prices the same, and two components keep both
const mapped = { ...withWE, ext: { ...(withWE.ext || {}), F57: { otObjects: [{ code: 'OT1', name: 'W', calendar: 'WE', notes: 'n', comps: { '*': 100 }, resources: [rid] }] } } };
near(rows(mapped)[0].cost / r0.cost, 72 / 56, 'objects stored with a comps map are priced');
eq(OO.readOvertimeObjects(withOT(obj({ comps: [{ comp: 'A', pct: 10 }, { comp: 'B', pct: 20 }] }))).map(o => o.comps), [[{ comp: 'A', pct: 10 }, { comp: 'B', pct: 20 }]], 'several components are kept');
console.log('help-e1-overtime: ' + n + ' checks passed');
