// Spider formula additions (help wave C), from the Spider help topics Functions, Modifier field, Functions window:
//   - parameters separated by semicolons; names not case sensitive; text in quotation marks or apostrophes
//   - #RowNumber (row where the formula runs), #LastRow, ColorRGB, SubString, FindString, Replace
//   - Modifier: A[-1] = a cell with offset (negative = above), A[Code, "x"] / A[Code = "x"] / A[Code <> "x"] = a cell from another row, searched from the
//     current row up and, if not found, from the last row up to the current one
// ASSUMED (the help is silent): row numbers and string positions start at 1; ColorRGB gives '#RRGGBB' (components clamped to 0..255); Replace(text; from; length; new);
// a cell above the first row or below the last is empty; no matching row gives empty.
// Usage: node scripts/test-formula-spider.mjs
import assert from 'node:assert/strict';
import * as F from '../src/workspace/logic/formula.js';
import * as U from '../src/workspace/logic/userFields.js';

let n = 0;
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; console.log('  ✓ ' + m); };
const val = (text, env = {}) => { const r = F.run(text, { get: () => 0, ...env }); return r.ok ? r.value : 'ERR ' + r.error.message; };

console.log('separators, case, quotes');
eq(val('If(5 > 3; 100; 7)'), 100, 'semicolon separates parameters (help: If (VolPlan > 100; 100; VolPlan))');
eq(val('IF(1 > 3; 100; 7)'), 7, 'function names are not case sensitive');
eq(val("SubString('abc'; 2; 1)"), 'b', 'text in apostrophes');
eq(val('max(2, 9)'), 9, 'a comma still separates');

console.log('#RowNumber, #LastRow');
eq(val('#RowNumber', { sys: (k) => ({ '#rownumber': 4, '#lastrow': 9 })[k.toLowerCase()] }), 4, '#RowNumber = the row where the formula runs');
eq(val('#LastRow - #RowNumber', { sys: (k) => ({ '#rownumber': 4, '#lastrow': 9 })[k.toLowerCase()] }), 5, '#LastRow - #RowNumber = 9 - 4');
eq(val('#RowNumber'), 'ERR #RowNumber needs a table', 'without a table the error says so');
eq(val('#Nope', { sys: () => 0 }), 'ERR unknown #Nope', 'an unknown # name is an error');

console.log('ColorRGB, SubString, FindString, Replace');
eq(val('ColorRGB(255; 128; 0)'), '#FF8000', 'ColorRGB(255;128;0)');
eq(val('ColorRGB(300; -5; 16)'), '#FF0010', 'components clamp to 0..255');
eq(val('SubString("Hello world"; 7; 5)'), 'world', 'SubString from position 7, length 5');
eq(val('SubString("Hello"; 4; 99)'), 'lo', 'length past the end stops at the end');
eq(val('SubString("Hello"; 9; 2)'), '', 'position past the end gives empty');
eq(val('FindString("Hello world"; "o"; 1)'), 5, 'FindString "o" from 1 = 5');
eq(val('FindString("Hello world"; "o"; 6)'), 8, 'FindString "o" from 6 = 8');
eq(val('FindString("Hello world"; "z"; 1)'), 0, 'not found = 0');
eq(val('Replace("Hello world"; 1; 5; "Howdy")'), 'Howdy world', 'Replace 5 characters from position 1');
eq(val('Replace("abc"; 2; 0; "XY")'), 'aXYbc', 'length 0 inserts');

console.log('compile errors');
eq(F.compile('SubString("a"; 1)').ok, false, 'SubString needs three parameters');
eq(F.compile('A[-1]', { fields: ['A'] }).refs, ['A'], 'A[-1] reads field A');
eq(F.compile('B[-1]', { fields: ['A'] }).ok, false, 'an unknown field in a modifier is an error');

console.log('Modifier in a table (F49 user fields)');
const mk = (rows, formulas) => {
  let p = { name: 't', defaultCal: 'c', calendars: {}, resources: [], activities: rows.map((r, i) => ({ id: 'R' + (i + 1), name: 'r' + (i + 1), dur: 0, preds: [], req: {} })) };
  p = U.saveField(p, { code: 'A', name: 'A', type: 'number' });
  p = U.saveField(p, { code: 'K', name: 'K', type: 'text' });
  rows.forEach(([a, k], i) => { p = U.setUserValue(p, 'R' + (i + 1), 'A', a); p = U.setUserValue(p, 'R' + (i + 1), 'K', k); });
  for (const [code, formula] of Object.entries(formulas)) p = U.saveField(p, { code, name: code, type: 'text', byFormula: true, formula });
  const t = U.computeTable(p, {});
  return (code) => p.activities.map(a => { const v = t.values.get(a.id)[code]; return v instanceof Error ? 'ERR ' + v.message : v; });
};
const rows = [[10, 'a'], [20, 'b'], [30, 'c']];
let g = mk(rows, { PREV: 'A[-1]', NEXT: 'A[+1]', RN: '#RowNumber & "/" & #LastRow', TWO: 'A[-2]' });
eq(g('PREV'), ['', 10, 20], 'B = A[-1]: the value of the row above; nothing above the first row');
eq(g('NEXT'), [20, 30, ''], 'A[+1]: the row below; nothing below the last row');
eq(g('TWO'), ['', '', 10], 'A[-2]: two rows above');
eq(g('RN'), ['1/3', '2/3', '3/3'], '#RowNumber / #LastRow per row');
g = mk(rows, { L2: 'A[K, "b"]', L3: 'A[K = "c"]', NE: 'A[K <> "a"]' });
eq(g('L2'), [20, 20, 20], 'A[K, "b"]: the value of A in the row where K = b, from every row');
eq(g('L3'), [30, 30, 30], 'A[K = "c"] from every row (searching up wraps from the last row)');
eq(g("NE"), [30, 20, 30], 'A[K <> "a"]: row 1 wraps to row 3; rows 2 and 3 are themselves');
g = mk([[1, 'a'], [2, 'b'], [3, 'a']], { S: 'A[K = "a"]' });
eq(g('S'), [1, 1, 3], 'the search starts at the current row: row 3 finds itself, row 2 goes up to row 1');
g = mk([[1, 'b'], [2, 'b'], [3, 'a']], { S: 'A[K = "a"]' });
eq(g('S'), [3, 3, 3], 'not found above: continue from the last row up to the current one');
g = mk(rows, { Z: 'A[K = "zzz"]' });
eq(g('Z'), ['', '', ''], 'no row matches: empty');

console.log('Functions list');
eq(['#RowNumber', '#LastRow', 'colorrgb', 'substring', 'findstring', 'replace'].every(f => Object.values(F.FUNCTIONS).flat().includes(f)), true, 'the new functions are in FUNCTIONS');
eq(Object.entries(F.FUNCTIONS).filter(([c]) => c !== 'comparison').flatMap(([, l]) => l).every(f => F.FUNCTION_HELP[f] && F.FUNCTION_HELP[f].sig && F.FUNCTION_HELP[f].text), true, 'every function has a signature and a description for the picker (the comparison operators are written as symbols)');

console.log('\n' + n + ' passed, 0 failed');
