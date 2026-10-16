// Help wave E1 (assignment productivity periods, help idh_dlgassper, audit 276-277): a productivity period of an assignment has Start, Finish, Productivity, a
// recurrence, "Use in calculations" and "Value change as percentage of previous period". The productivity of a day is the period's value; the work takes longer when it is
// below the assignment's own productivity. Hand-computed with 40 h of work, 8 h a day, every day a working day, assignment productivity 10 / h:
//   5 / h on days 0-1 (50 %): 8 h in 2 d, 32 h left = 4 d -> 6 d       -50 % then +50 % on days 0-1 / 2-3: 4+4+6+6 = 20 h, 20 h left = 2.5 d -> 6.5 d
//   Use off -> 5 d      weekly repeat of a one-day 50 % period, 56 h: day 0 gives 4 h, days 1-6 give 48 h, day 7 gives the last 4 h -> 8 d
// Usage: node scripts/test-help-e1-prodperiods.mjs   (npm run test:help-e1-prodperiods)
import assert from 'node:assert/strict';
import * as E from '../src/engine/engine.js';
import * as PK from '../src/workspace/logic/propsKit.js';
import * as PR from '../src/workspace/logic/periods.js';
import * as RM from '../src/workspace/logic/resModel.js';

let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; }; const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-9) => { assert.ok(Math.abs(a - b) <= tol, m + ' expected ' + b + ' got ' + a); n++; };
const D = (y, m, d) => Date.UTC(y, m - 1, d), DAY = 86400000, day0Ms = D(2024, 7, 15);
const iso = (t) => new Date(day0Ms + t * DAY).toISOString().slice(0, 10);

let p = E.buildConstruction();
const act = 'A26', key = act + '|r|CRP';
p = RM.setAssignment(p, key, { prod: 10 }).project;
const withRows = (rows) => { const r = PK.setProps(p, 'asg', [key], { prodPeriods: rows }); assert.ok(!r.error, 'setProps ' + r.error); return r.project; };
const row = (s, f, value, o = {}) => ({ start: iso(s), finish: iso(f), value, ...o });
const days = (proj, hours = 40) => PR.seasonalDays({ hours, hpd: 8, start: 0, day0Ms, isWork: () => true, season: PR.assignmentSeason(proj, 'CRP', act, 10, PR.seasonOf(proj, 'CRP')) });

near(days(p), 5, 'no periods: 40 h / 8 = 5 d');
near(days(withRows([row(0, 1, 5)])), 6, '5 / h of 10 on two days: 6 d');
near(days(withRows([row(0, 1, -50, { pctPrev: true }), row(2, 3, 50, { pctPrev: true })])), 6.5, '-50 % then +50 % of the previous period: 6.5 d');
near(days(withRows([row(0, 1, 5, { use: false })])), 5, 'Use in calculations off: ignored');
near(days(withRows([row(0, 0, 5, { repeat: 'weekly' })]), 56), 8, 'weekly repeat of a one-day 50 % period: 8 d');
// a period of the resource (F57 seasonal) and of the assignment: the assignment's period wins on its days
const both = PR.setSeason(withRows([row(0, 0, 10)]), 'CRP', { months: Array(12).fill(100), dated: [{ start: iso(0), finish: iso(3), pct: 50 }] }).project;
near(days(both), 6.5, 'resource 50 % on days 0-3, the assignment back to 100 % on day 0: 8 + 3 x 4 = 20 h in 4 d, 20 h left = 2.5 d -> 6.5 d');
// it reaches the durations through the existing path: 50 % over the whole plan doubles the duration
const whole = withRows([{ start: '2024-01-01', finish: '2030-12-31', value: 5 }]);
const c0 = E.solveCPM(p), eff0 = PR.seasonalEffect(p, 'CRP', { S: c0.S }, day0Ms, E), eff1 = PR.seasonalEffect(whole, 'CRP', { S: E.solveCPM(whole).S }, day0Ms, E);
ok(eff0.rows[0].dur === eff0.rows[0].base, 'without periods the duration holds');
eq(eff1.rows[0].dur, 2 * eff1.rows[0].base, 'a 50 % assignment period over the whole plan doubles A26: ' + eff1.rows[0].base + ' -> ' + eff1.rows[0].dur + ' wd');
// stored shape and validation
eq(PK.setProps(p, 'asg', [key], { prodPeriods: [row(0, 1, 5, { repeat: 'daily' })] }).error, 'prodPeriods', 'unknown recurrence refused');
eq(PK.fieldInfo('asg', 'prodPeriods').calc, true, 'schema marks productivity periods as used in calculation');
console.log('help-e1-prodperiods: ' + n + ' checks passed');
