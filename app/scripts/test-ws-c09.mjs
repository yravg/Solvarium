// Cluster c09 (risk): the pure logic behind F43 (analyze risks), F60 (risk scenarios), F63 (targets, buffers, trends), F66 (Monte Carlo).
// Hand-computed expectations on the A20 SDPM example (O/ML/P = 12/19/35 working days from 16/07/2009 08:00, Mon-Fri 08-12 / 13-17) and
// small synthetic networks; scheduling numbers are cross-checked against engine.js, Monte Carlo against analysis/risk/mc.js. No client data.
//
// Usage: npm run test:ws-c09
import { MODELS, SPIDER_K, cdf, quantile, targetAt, probAt, wdToMoment, momentText, compareModels, A20_REFERENCE } from '../src/workspace/logic/riskCurves.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));
const near = (a, b, tol, m) => ok(Math.abs(a - b) <= tol, m + (Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b} +/- ${tol}]`));
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); } };

const TP = { o: 12, ml: 19, p: 35 };

await t('F43 curve models: O=12 ML=19 P=35 (hand computed)', () => {
  // plain triangle: F(ML) = (ML-O)/(P-O) = 7/23; P70 is on the upper branch: 1 - (P-x)^2/((P-O)(P-ML)) = 0.7 -> x = 35 - sqrt(0.3*23*16)
  near(quantile('tri', TP, 0.7), 35 - Math.sqrt(0.3 * 23 * 16), 1e-9, 'triangle P70 = 35 - sqrt(110.4) = 24.4929');
  near(cdf('tri', TP, 23), 1 - 144 / 368, 1e-9, 'triangle P(23) = 1 - 12^2/368 = 60.87 %');
  near(cdf('tri', TP, 25), 1 - 100 / 368, 1e-9, 'triangle P(25) = 1 - 10^2/368 = 72.83 %');
  near(cdf('tri', TP, 19), 7 / 23, 1e-12, 'triangle at the mode = (ML-O)/(P-O)');
  // uniform on [O, P]
  near(quantile('uniform', TP, 0.7), 12 + 0.7 * 23, 1e-9, 'uniform P70 = 28.1');
  near(cdf('uniform', TP, 23), 11 / 23, 1e-12, 'uniform P(23) = 11/23 = 47.83 %');
  near(cdf('uniform', TP, 25), 13 / 23, 1e-12, 'uniform P(25) = 13/23 = 56.52 %');
  // PERT-beta: alpha = 1 + 4*7/23, beta = 1 + 4*16/23 (checked against the mock: 22.68 d, 72.2 %, 84.1 %)
  near(quantile('pert', TP, 0.7), 22.68, 0.01, 'PERT P70 = 22.68');
  near(cdf('pert', TP, 23), 0.722, 0.0006, 'PERT P(23) = 72.2 %');
  near(cdf('pert', TP, 25), 0.841, 0.0006, 'PERT P(25) = 84.1 %');
  // Spider-calibrated: the triangle scaled about O so that P70 is Spider's 23.046 d (AT-082)
  near(SPIDER_K, 0.8841850768788966, 1e-12, 'K = (23.046 - 12) / (24.49286 - 12)');
  near(quantile('spider', TP, 0.7), 23.046, 1e-9, 'Spider-calibrated P70 = 23.046');
  near(cdf('spider', TP, 23.046), 0.7, 1e-9, 'cdf is the inverse of the quantile');
  near(cdf('spider', TP, 23), 0.697, 0.0006, 'Spider-calibrated P(23.0) = 69.7 %');
  near(cdf('spider', TP, 25), 0.813, 0.0006, 'Spider-calibrated P(25.0) = 81.3 %');
  for (const m of MODELS) {
    const q = [0.05, 0.25, 0.5, 0.75, 0.95].map(p => quantile(m, TP, p));
    ok(q.every((v, i) => i === 0 || v > q[i - 1]), m + ': quantile strictly increasing');
    near(cdf(m, TP, quantile(m, TP, 0.3)), 0.3, 1e-7, m + ': cdf(quantile(p)) = p');
    eq([cdf(m, TP, 5), cdf(m, TP, 99)], [0, 1], m + ': 0 below O, 1 above the top');
  }
  near(targetAt('tri', TP, 0.7), quantile('tri', TP, 0.7), 0, 'targetAt = quantile');
  near(probAt('tri', TP, 23), cdf('tri', TP, 23), 0, 'probAt = cdf');
  // degenerate three points
  eq(quantile('tri', { o: 5, ml: 5, p: 5 }, 0.7), 5, 'O = ML = P gives that value');
  eq(cdf('tri', { o: 5, ml: 5, p: 5 }, 5), 1, '... and probability 1 at it');
  near(quantile('tri', { o: 5, ml: 5, p: 9 }, 0.5), 9 - Math.sqrt(0.5 * 4 * 4), 1e-9, 'ML = O: a right triangle');
});

await t('F43 working-day to date: Mon-Fri 08-12 / 13-17, 8 h day', () => {
  const cal = { start: '2009-07-16', from: 8, segs: [[8, 12], [13, 17]] };
  eq(momentText(wdToMoment(cal, 23.046)), '2009-08-18 08:22', '23.046 wd from Thu 16/07/2009 08:00 = Tue 18/08/2009 08:22');
  eq(momentText(wdToMoment(cal, 23)), '2009-08-17 17:00', '23.0 wd = end of Mon 17/08/2009');
  eq(momentText(wdToMoment(cal, 25)), '2009-08-19 17:00', '25.0 wd = end of Wed 19/08/2009');
  eq(momentText(wdToMoment(cal, 19)), '2009-08-11 17:00', '19 wd (most likely) = end of 11/08/2009');
  eq(momentText(wdToMoment(cal, 12)), '2009-07-31 17:00', '12 wd (optimistic) = end of 31/07/2009');
  eq(momentText(wdToMoment(cal, 35)), '2009-09-02 17:00', '35 wd (pessimistic) = end of 02/09/2009');
  eq(momentText(wdToMoment(cal, 0.5)), '2009-07-16 12:00', 'half a day = 12:00 (lunch not counted)');
  eq(momentText(wdToMoment(cal, 0.625)), '2009-07-16 14:00', '5 h into the day = 14:00 (lunch skipped)');
  eq(momentText(wdToMoment(cal, 1)), '2009-07-16 17:00', 'one whole day ends the same day');
});

await t('F43 comparison table (the A20 curve model page)', () => {
  const rows = compareModels(TP, { prob: 0.7, values: [23, 25] });
  eq(rows.map(r => r.model), ['spider', 'tri', 'pert', 'uniform', 'lognormal'], 'Spider-calibrated, triangle, PERT, uniform, lognormal');
  const byM = Object.fromEntries(rows.map(r => [r.model, r]));
  near(byM.tri.target, 24.49, 0.005, 'triangle target 24.49 d');
  near(byM.tri.at[0], 0.609, 0.0005, 'triangle 60.9 %');
  near(byM.uniform.target, 28.1, 0.005, 'uniform target 28.10 d');
  eq(byM.lognormal.compared, false, 'lognormal is not compared (needs a fitted spread)');
  eq(A20_REFERENCE, { target: 23.046, at: { 23: 0.716, 25: 0.8 }, atPoints: 3 }, 'Spider reference as published (23.046 d at 70 %, 71.6 % at 23.0 d)');
  // the Spider points are mutually inconsistent: 70 % at 23.046 d but 71.6 % already at 23.0 d
  ok(A20_REFERENCE.at[23] > 0.7 && A20_REFERENCE.target > 23, 'no non-decreasing curve gives both published points');
});

console.log(`\ntest-ws-c09: ${passes} passed, ${fails} failed`);
if (fails) process.exit(1);
