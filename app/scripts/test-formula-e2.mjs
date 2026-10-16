// Spider formula functions of wave E2 (help topic Functions): Contains, StringLen, FindCharBack, Insert, ReplaceAllChar, math, date and time, project variables.
// Hand-computed from the help text. ASSUMED where the help is silent: text matching is case sensitive; positions start at 1; Insert puts the new text BEFORE the position;
// FindCharBack counts back from `from` (default: the end); InkDays = days since 1970-01-01, InkHours = hours, InkMonths = year x 12 + month - 1; Diff_X(a; b) = a - b
// (help example: Diff_Days(Fin; Start)); trig functions take radians.
// Usage: node scripts/test-formula-e2.mjs
import assert from 'node:assert/strict';
import * as F from '../src/workspace/logic/formula.js';
import * as U from '../src/workspace/logic/userFields.js';
let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ok ' + m); };
const val = (t, env = {}) => { const r = F.run(t, { get: () => 0, ...env }); return r.ok ? r.value : 'ERR ' + r.error.message; };

console.log('text');
eq(val('Contains("Hello world"; "lo w")'), true, 'Contains finds a substring');
eq(val('Contains("Hello"; "xyz")'), false, 'Contains not found');
eq(val('StringLen("Spider")'), 6, 'StringLen');
eq(val('FindCharBack("a/b/c"; "/")'), 4, 'FindCharBack from the end: last "/" is position 4');
eq(val('FindCharBack("a/b/c"; "/"; 3)'), 2, 'FindCharBack from position 3 back: "/" at 2');
eq(val('FindCharBack("abc"; "z")'), 0, 'FindCharBack not found = 0');
eq(val('Insert("abc"; 2; "XY")'), 'aXYbc', 'Insert before position 2');
eq(val('Insert("abc"; 9; "Z")'), 'abcZ', 'Insert past the end appends');
eq(val('ReplaceAllChar("a-b-c"; "-"; "+")'), 'a+b+c', 'ReplaceAllChar');
eq(val('contains("AbC"; "abc")'), false, 'case sensitive, function names are not');

console.log('math');
eq(val('RoundTo(3.14159; 2)'), 3.14, 'RoundTo 2 digits');
eq(val('pow(2; 10)'), 1024, 'pow');
eq(val('exp(0)'), 1, 'exp(0)');
eq(val('log(1)'), 0, 'log(1)');
eq(val('log(0)'), 'ERR logarithm of a non-positive number', 'log(0) is an error');
eq(val('sin(0)'), 0, 'sin(0)'); eq(val('cos(0)'), 1, 'cos(0)'); eq(val('tan(0)'), 0, 'tan(0)');
eq(val('abs(-4) + sqrt(9)'), 7, 'abs and sqrt still work');

console.log('date and time');
eq(val('CreateDate(2024; 7; 15)'), '2024-07-15', 'CreateDate');
eq(val('CreateDateTime(2024; 7; 15; 8; 30; 0)'), '2024-07-15 08:30:00', 'CreateDateTime');
eq(val('Diff_Days("2024-07-20"; "2024-07-15")'), 5, 'Diff_Days(Fin; Start) = 5');
eq(val('Diff_Days("2024-07-15 12:00"; "2024-07-15")'), 0.5, 'Diff_Days is astronomical, half a day');
eq(val('Diff_Hours("2024-07-15 18:00:00"; "2024-07-15 06:00:00")'), 12, 'Diff_Hours = 12');
eq(val('InkDays("1970-01-11")'), 10, 'InkDays 10');
eq(val('InkHours("1970-01-02")'), 24, 'InkHours 24');
eq(val('InkMonths("2024-07-15")'), 2024 * 12 + 6, 'InkMonths');
eq(val('Diff_Days_Calen("2024-07-19"; "2024-07-15")', { wd: (a, b) => (a === '2024-07-15' && b === '2024-07-19' ? 4 : -1) }), 4, 'Diff_Days_Calen asks the calendar for start -> finish');
eq(val('Diff_Days_Calen("2024-07-19"; "2024-07-15")'), 'ERR Diff_Days_Calen needs a calendar', 'no calendar = clear error');
eq(val('Add_Days_Calen("2024-07-15"; 3)', { addWd: (d, k, u) => d + '+' + k + u }), '2024-07-15+3d', 'Add_Days_Calen goes through the calendar');

console.log('project variables');
const sys = (k) => ({ '#projname': 'Road', '#datadate': '2024-07-15' })[k] ?? '';
eq(val('#ProjName & " " & #DataDate', { sys }), 'Road 2024-07-15', '#ProjName and #DataDate');
eq(val('#ProjCode', { sys }), '', 'unknown variable = empty');
const proj = { name: 'Road #5', code: 'R5', activities: [{ id: 1, name: 'a', dur: 1 }], ext: { F49: { fields: [{ code: 'T', name: 'T', type: 'text', byFormula: true, formula: '#ProjCode & "-" & Contains(Name; "a")' }], values: {} } } };
const t = U.computeTable(proj, { sysVars: {} });
eq(t.values.get(1).T, 'R5-true', 'a user field formula reads #ProjCode from the project and Contains on a standard field');
console.log(n + ' checks');
