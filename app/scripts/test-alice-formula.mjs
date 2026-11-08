// ALICE duration formulas (G5, docs/roadmap/alice-parity.md): the safe expression evaluator behind "Task Duration" and "Qty Required".
// Numbers from the ALICE production-rate video: el.volume / pr.pouring with a rate of 25 gives 35.36 h for 883.99 ft3. Usage: npm run test:alice
import { parseFormula, evalFormula, formulaRange, hoursToDays, evalAmount } from '../src/analysis/alice/formula.js';
import { recipeProject } from '../src/analysis/alice/recipeMatrix.js';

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

ok(evalAmount('num_crews * 2', { num_crews: 3 }).value === 6 && evalAmount('res.dig * 0.5', { 'res.dig': 4 }).value === 2, 'assignment amounts: num_crews and res.<id>');
ok(evalAmount(4, {}).value === 4 && evalAmount('2', {}).value === 2, 'a plain number is an amount, not a formula');
const badAmt = evalAmount('nope * 2', { num_crews: 1 });
ok(!badAmt.ok && badAmt.error === '#VALUE' && badAmt.value == null, 'a bad amount formula is #VALUE and has no value to apply');

const pool = { crews: [], equipment: [], cranes: [], materials: [], rateList: [], rates: {} };
const model = { warnings: [], pool, recipes: [{ uid: 1, name: 'Pour', type: 'Construction', ops: [{
  num: 1, name: 'Pour', precedence: '', crew: 'Pour crew', min: 2, max: 2, equipment: [{ name: 'Vibrator', qty: 'num_crews' }], cranes: [], materials: [], rates: [], duration: '8',
  amounts: [{ name: 'Helper crew', qty: 'num_crews * 2' }, { name: 'Spotter', qty: 'res.pour_crew * 0.5' }, { name: 'Ghost', qty: 'nope' }],
}] }] };
const built = recipeProject(model);
const pour = built.project.activities.find(a => a.id === 'Pour.1');
ok(pour.req.pour_crew === 2 && pour.req.helper_crew === 4 && pour.req.spotter === 1 && pour.req.vibrator === 2, 'recipe amounts: secondary crews follow num_crews and res.<id>; equipment qty still evaluates');
ok(!('ghost' in pour.req) && (pour.alice.amountErrors || []).some(s => /#VALUE/.test(s)) && built.meta.warnings.some(w => /#VALUE/.test(w)), 'a bad recipe amount is #VALUE and is not applied');

console.log(`\n${n - fails}/${n} passed`);
if (fails) process.exit(1);
