// ALICE duration formulas (G5, docs/roadmap/alice-parity.md): the safe expression evaluator behind "Task Duration" and "Qty Required".
// Numbers from the ALICE production-rate video: el.volume / pr.pouring with a rate of 25 gives 35.36 h for 883.99 ft3. Usage: npm run test:alice
import { parseFormula, evalFormula, formulaRange, hoursToDays } from '../src/analysis/alice/formula.js';

let n = 0, fails = 0;
const ok = (c, m) => { n++; if (!c) { fails++; console.log('  FAIL ' + m); } else console.log('  ok   ' + m); };
const near = (a, b, m) => ok(Math.abs(a - b) < 1e-2, m + ' (' + a + ')');

near(evalFormula('el.volume/pr.pouring', { 'el.volume': 883.99, 'pr.pouring': 25 }), 35.36, 'rate formula from the video');
ok(evalFormula('1*8', {}) === 8 && evalFormula('2*10', {}) === 20, 'days x hours shorthand');
ok(evalFormula('32 / num_crews', { num_crews: 2 }) === 16, 'crew term');
ok(evalFormula('-(2 + 3) * 4', {}) === -20, 'unary minus and brackets');
ok(evalFormula('max(4, el.volume / 10) + ceil(1.2)', { 'el.volume': 30 }) === 6, 'functions');
ok(Number.isNaN(evalFormula('mat.concrete / pr.pouring', { 'pr.pouring': 25 })), 'unknown variable is #VALUE (NaN), never 0');
const bad = parseFormula('el.volume / / 2');
ok(!bad.ok && bad.error === '#VALUE', 'syntax error -> #VALUE');
ok(!parseFormula('constructor.constructor("x")()').ok, 'no code execution: calls only to the listed functions');
ok(!parseFormula('a; b').ok && !parseFormula('').ok, 'stray characters and empty refused');
ok(Number.isNaN(evalFormula('1/0', {})), 'division by zero is #VALUE');
ok(JSON.stringify(parseFormula('el.volume / pr.pouring * num_crews').names) === '["el.volume","pr.pouring","num_crews"]', 'variable names listed');
const r = formulaRange('el.volume/pr.pouring', [{ 'el.volume': 883.99, 'pr.pouring': 25 }, { 'el.volume': 70748.49, 'pr.pouring': 25 }]);
near(r.min, 35.36, 'range min'); near(r.max, 2829.94, 'range max');
ok(evalFormula('(el.$.Rock_Vol  *10) / (pr.excavate_rock * eq.backhoe)', { 'el.$.Rock_Vol': 50, 'pr.excavate_rock': 25, 'eq.backhoe': 2 }) === 10, 'custom element property el.$.<name> (sample book)');
ok(hoursToDays(16, 8) === 2 && hoursToDays(17, 8) === 3 && hoursToDays(0, 8) === 0 && hoursToDays(8.0000001, 8) === 1, 'hours to whole working days');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
