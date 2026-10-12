// P1 NPV / IRR / MIRR / payback DCF (logic/npvIrr.js, finance.analyse, financeCommands, the headless PROJCALCIRR / MIRR / PAYBACK).
// Hand-computed textbook cases, 1e-9. Spider documents the OPTIONS (period, simple / complex, start / end, payback first / last, a discount rate
// and a capitalisation flag per component), not the formulas: the formulas are the textbook ones and the annual -> period rate conversion is
// ASSUMED (see npvIrr.js). The optional gate on the owner's real Spider exports (AIRL_SPIDER_DIR) has no NPV / IRR column to compare with: it SKIPs.
//
// Usage: npm run test:npv-irr
import assert from 'node:assert/strict';
import * as D from '../src/workspace/logic/npvIrr.js';
import * as FN from '../src/workspace/logic/finance.js';
import * as K from '../src/workspace/logic/financeCommands.js';
import * as E from '../src/engine/engine.js';
import { createSession } from '../src/workspace/logic/cmdSession.js';
import { entryOf } from '../src/workspace/logic/cmdRegistry.js';
import { SPIDER_DIR } from './fixtures.mjs';

let n = 0;
const ok = (c, m) => { assert.ok(c, m); n++; };
const eq = (a, b, m) => { assert.deepEqual(a, b, m); n++; };
const near = (a, b, m, tol = 1e-9) => { assert.ok(a != null && Math.abs(a - b) <= tol, (m || '') + ' expected ' + b + ' got ' + a); n++; };

// ---- NPV
const tb = [-10000, 2500, 3000, 3500, 4000, 2000];
near(D.npv(tb, 8), -10000 + 2500 / 1.08 + 3000 / 1.08 ** 2 + 3500 / 1.08 ** 3 + 4000 / 1.08 ** 4 + 2000 / 1.08 ** 5, 'NPV textbook');
near(D.npv(tb, 0), 5000, 'NPV at 0 % is the plain sum');
near(D.npv(tb, 8, { at: 'start' }), D.npv(tb, 8) * 1.08, 'NPV at start of period = NPV(end) x (1 + r)');

// ---- IRR: exact roots
const irr = (f, o) => D.irrSolve(f, o);
near(irr([-100, 110]).rate, 10, 'one period 10 %'); eq(irr([-100, 110]).status, 'ok', 'status ok');
near(irr([-100, 0, 121]).rate, 10, 'two periods 10 %');
near(irr([-1000, 0, 0, 1331]).rate, 10, 'three periods 10 %');
near(irr([-100, 50]).rate, -50, 'negative IRR -50 %');
near(irr([-100, 5]).rate, -95, 'negative IRR -95 % (below the old -90 % scan floor)');
near(irr([-100, 1100]).rate, 1000, 'IRR 1000 %');
near(irr([5, -10]).rate, 100, 'borrower flow: receive first, pay later');
{ const r = irr(tb).rate; near(D.npv(tb, r), 0, 'textbook: NPV(IRR) = 0', 1e-9); near(r, 15.10, 'textbook IRR 15.10 %', 0.005); }
near(irr([-100, 0, 121], { at: 'start' }).rate, 10, 'start of period shifts every flow by one period: same IRR');
{ const f = [-100, 60, 60], r = irr(f, { method: 'simple' }); eq(r.status, 'ok', 'simple IRR solved'); near(D.npv(f, r.rate, { method: 'simple' }), 0, 'simple: NPV(IRR) = 0', 1e-9); }

// ---- IRR: explicit statuses, never a made-up number
eq(irr([]).status, 'allZero', 'no flows'); eq(irr([0, 0, 0]).status, 'allZero', 'all zeros');
eq(irr([0, -5, 0]).status, 'singleFlow', 'single flow'); eq(irr([7]).status, 'singleFlow', 'one period');
eq(irr([100, 50]).status, 'noSignChange', 'all positive'); eq(irr([-1, -2]).status, 'noSignChange', 'all negative');
{ const r = irr([1, -3, 3]); eq([r.status, r.rate, r.signChanges, r.roots], ['noRoot', null, 2, []], 'two sign changes, NPV never zero (discriminant 9 - 12 < 0)'); }
{ const r = irr([-100, 230, -132]); eq(r.status, 'multiple', 'two roots'); eq(r.rate, null, 'no single IRR is reported'); eq(r.roots.length, 2, '2 roots'); near(r.roots[0], 10, 'root 10 %'); near(r.roots[1], 20, 'root 20 %'); eq(r.signChanges, 2, 'sign changes'); }
ok(D.describe('irr', 'multiple', { roots: [10, 20] }).includes('10.00') && D.describe('irr', 'noSignChange').length > 10, 'every status has a text');
for (const s of ['allZero', 'singleFlow', 'noSignChange', 'noRoot', 'multiple']) ok(/\S/.test(D.describe('irr', s, { roots: [1, 2] })), 'irr text ' + s);

// ---- MIRR
{ const f = [-1000, 300, 400, 500, 200], fv = 300 * 1.12 ** 3 + 400 * 1.12 ** 2 + 500 * 1.12 + 200; near(D.mirrSolve(f, 10, 12).rate, ((fv / 1000) ** (1 / 4) - 1) * 100, 'MIRR textbook (finance 10, reinvest 12)'); }
near(D.mirrSolve([-100, 0, 121], 10, 10).rate, 10, 'MIRR with finance = reinvest = IRR is the IRR');
{ const f = [-100, -50, 200], pv = -100 - 50 / 1.1, fv = 200, r = D.mirrSolve(f, 10, 12); near(r.rate, ((fv / -pv) ** (1 / 2) - 1) * 100, 'negative flows discounted at the finance rate to period 0'); }
eq(D.mirrSolve([-5], 8, 10).status, 'tooShort', 'single flow'); eq(D.mirrSolve([100, 50], 8, 10).status, 'noNegative', 'no negative flow'); eq(D.mirrSolve([-100, -50], 8, 10).status, 'noPositive', 'no positive flow');
eq(D.mirrSolve([0, 0, 0], 8, 10).status, 'noNegative', 'all zeros');

// ---- payback: simple and discounted
near(D.paybackSolve([-100, 40, 40, 40]).at, 2.5, 'simple payback 2.5 periods'); eq(D.paybackSolve([-100, 40, 40, 40]).status, 'ok', 'ok');
near(D.paybackSolve(tb).at, 3.25, 'textbook payback 3.25'); near(D.paybackSolve(tb, { at: 'start' }).at, 2.25, 'at start of period: a period earlier');
{ const f = [-100, 50, 50, 50], pv = f.map((x, i) => x / 1.1 ** i); near(D.paybackSolve(f).at, 2, 'simple payback exactly 2');
  near(D.paybackSolve(pv).at, 2 + (100 - pv[1] - pv[2]) / pv[3], 'discounted payback 2.352...'); }
eq(D.paybackSolve([-100, 10, 10]).status, 'never', 'never pays back'); eq(D.paybackSolve([-100, 10, 10]).at, null, 'no number');
eq(D.paybackSolve([0, 0]).status, 'allZero', 'all zeros: no payback'); eq(D.paybackSolve([]).status, 'allZero', 'empty');
{ const f = [-100, 150, -200]; near(D.paybackSolve(f, { which: 'first' }).at, 100 / 150, 'first crossing'); eq(D.paybackSolve(f, { which: 'last' }).status, 'notHeld', 'last: the cumulative flow ends below zero'); }
near(D.paybackSolve([20, -5, 0]).at, 0, 'positive first flow: paid back at once');

// ---- rate basis (ASSUMED conversion)
near(D.periodRate(12, 'month'), (1.12 ** (1 / 12) - 1) * 100, 'complex annual -> month'); near(D.periodRate(12, 'month', 'simple'), 1, 'simple annual -> month = a / 12');
near(D.periodRate(10, 'quarter'), (1.1 ** 0.25 - 1) * 100, 'complex annual -> quarter'); near(D.periodRate(7, 'year'), 7, 'year is the identity');
near((1 + D.periodRate(12, 'month') / 100) ** 12, 1.12, 'twelve months compound to the annual rate', 1e-12);
near(D.annualRate(D.periodRate(9, 'quarter'), 'quarter'), 9, 'round trip'); near(D.annualRate(1, 'month', 'simple'), 12, 'simple round trip');
assert.throws(() => D.periodRate(5, 'week'), /period/); n++;

// ---- analyse(): statuses, discounted payback, rate basis; defaults unchanged
{
  const an = FN.analyse({ components: FN.textbookComponents(), period: 'year', method: 'complex', at: 'end', payback: 'first' });
  near(an.npv, tb.reduce((s, x, i) => s + x / 1.08 ** i, 0), 'analyse NPV'); eq(an.irrInfo.status, 'ok', 'irrInfo'); near(an.irr, an.irrInfo.rate, 'irr = irrInfo.rate');
  eq(an.mirrInfo.status, 'ok', 'mirrInfo'); eq(an.paybackInfo.status, 'ok', 'paybackInfo'); near(an.payback, 3.25, 'payback');
  const pv = tb.map((x, i) => x / 1.08 ** i); let cum = 0, want = null; for (let i = 0; i < pv.length; i++) { const prev = cum; cum += pv[i]; if (i && prev < 0 && cum >= 0) { want = (i - 1) + (-prev) / pv[i]; break; } }
  near(an.discountedPayback, want, 'discounted payback of the textbook case'); eq(an.discountedPaybackInfo.status, 'ok', 'discounted status');
  ok(an.discountedPayback > an.payback, 'discounting delays the payback');
  eq(an.irrAnnual, null, 'no annual IRR unless the rates are annual');
  eq(JSON.stringify(FN.analyse({ components: FN.textbookComponents(), period: 'year' })), JSON.stringify(an), 'deterministic');
}
{
  const flows = Array.from({ length: 13 }, (_, i) => (i === 0 ? -100 : i === 12 ? 112 : 0));
  const an = FN.analyse({ components: [{ name: 'X', rate: 12, flows }], period: 'month', rateBasis: 'annual' });
  near(an.npv, 0, 'annual 12 % over twelve months: 112 / 1.12 - 100 = 0'); near(an.irrAnnual, 12, 'IRR as an annual rate'); near(an.irr, (1.12 ** (1 / 12) - 1) * 100, 'IRR per period');
  const per = FN.analyse({ components: [{ name: 'X', rate: 12, flows }], period: 'month' });
  near(per.npv, -100 + 112 / 1.12 ** 12, 'default basis: the rate is per period (unchanged)');
  const bad = FN.analyse({ components: [{ name: 'X', rate: 5, flows: [100, 50] }] }); eq([bad.irr, bad.irrInfo.status, bad.mirr, bad.mirrInfo.status], [null, 'noSignChange', null, 'noNegative'], 'no sign change: explicit statuses');
  const z = FN.analyse({ components: [{ name: 'X', rate: 5, flows: [0, 0, 0] }] }); eq([z.irrInfo.status, z.paybackInfo.status, z.discountedPaybackInfo.status, z.npv], ['allZero', 'allZero', 'allZero', 0], 'all zeros');
}

// ---- commands: the reason is printed
{
  const typed = (cs) => (s) => ({ components: K.applyRules(cs, s) });
  let r = K.runCommands('PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ();', K.defaultSettings(), typed(FN.textbookComponents()));
  ok(/^IRR = 15\.1\d %/.test(r.output[0]) && /^MIRR = 12\.83 %/.test(r.output[1]) && /^Payback = 3\.25 periods/.test(r.output[2]) && /discounted payback = \d\.\d\d periods/.test(r.output[2]), 'good case prints: ' + r.output.join(' | '));
  r = K.runCommands('PROJCALCIRR (); PROJCALCMIRR (); PROJCALCPAYBACK ();', K.defaultSettings(), typed([{ name: 'A', code: 'A', rate: 5, flows: [100, 50] }]));
  ok(/^IRR = not defined: /.test(r.output[0]) && /^MIRR = not defined: /.test(r.output[1]) && /^Payback = /.test(r.output[2]), 'bad case prints the reason: ' + r.output.join(' | '));
  r = K.runCommands('PROJCALCIRR ()', K.defaultSettings(), typed([{ name: 'A', code: 'A', rate: 0, flows: [-100, 230, -132] }]));
  ok(/^IRR = not unique: roots 10\.00 %, 20\.00 %/.test(r.output[0]), 'multiple roots: ' + r.output[0]);
}

// ---- the headless session (project cash flows of the F73 settings: a command and a click give the same result)
{
  const entry = (nm) => entryOf(nm);
  for (const nm of ['PROJCALCIRR', 'PROJCALCMIRR', 'PROJCALCPAYBACK']) ok(entry(nm).status !== 'unsupported', nm + ' is no longer unsupported');
  const P = E.buildConstruction();
  P.ext = { F73: { src: 'typed', typed: ['-10000, 0, 0, 0, 0, 0', '0, 2500, 3000, 3500, 4000, 2000'],
    comps: [{ name: 'Investment', code: 'INV', rate: 8, capitalise: false, capRate: null }, { name: 'Receipts', code: 'REC', rate: 8, capitalise: true, capRate: 10 }], settings: { period: 'year' } } };
  const s = createSession({ E, project: P, startDate: '2024-07-15' });
  const r = s.run('PROJCALCIRR ();\nPROJCALCMIRR ();\nPROJCALCPAYBACK ();\n');
  eq(r.exit, 0, 'clean run: ' + JSON.stringify(r.log.map(l => l.message)));
  const [a, b, c] = r.reports;
  near(a.irr, FN.analyse({ components: FN.textbookComponents(), period: 'year' }).irr, 'session IRR = F73 IRR'); eq(a.irrStatus, 'ok', 'IRR status in the report');
  near(b.mirr, 12.83, 'session MIRR (finance 8, reinvest 10)', 0.005); near(c.payback, 3.25, 'session payback'); ok(c.discountedPayback > 3.25, 'session discounted payback');
  // a Spider-style option record: PROJSETCOST / PROJSETNPV / PROJSETPAYBACK steer the same settings
  const s2 = createSession({ E, project: structuredClone(P), startDate: '2024-07-15' });
  const r2 = s2.run('PROJSETCOST (PERIOD : Y, USEDISCOUNT : N);\nPROJCALCPAYBACK ();\n');
  near(r2.reports[0].discountedPayback, r2.reports[0].payback, 'USEDISCOUNT : N: discounted payback = simple payback'); eq(r2.log[1].status, 'ok', 'the calculation itself has no warning (PROJSETCOST is a stub for its cost keys, so the run exits 1)');
  const s3 = createSession({ E, project: structuredClone(P), startDate: '2024-07-15' });
  const r3 = s3.run('PROJSETPAYBACK (*, P, moment : N);\nPROJCALCPAYBACK ();\n'); near(r3.reports[0].payback, 3.25, 'last = first on a single crossing');
  // no cash flow in the project: a visible warning, not a number
  const e = E.buildConstruction(); const s4 = createSession({ E, project: e, startDate: '2024-07-15' });
  const r4 = s4.run('PROJCALCIRR ();\n'); eq(r4.exit, 1, 'warning exit'); eq(r4.reports[0].irr, null, 'no IRR'); ok(r4.reports[0].irrStatus !== 'ok' && /IRR/.test(r4.log[0].warnings.join(' ')), 'the reason is a warning: ' + r4.log[0].warnings.join(' '));
}

// ---- gate on the owner's real Spider exports
if (!SPIDER_DIR || SPIDER_DIR === '/') console.log('SKIP real Spider gate: AIRL_SPIDER_DIR not set (and no export carries an NPV / IRR column to compare with)');

// every status the window can show has a text in both languages
{
  const { default: c06 } = await import('../src/i18n/ws/c06.strings.js');
  const statuses = ['allZero', 'singleFlow', 'noSignChange', 'noRoot', 'multiple', 'tooShort', 'noNegative', 'noPositive', 'never', 'notHeld'];
  for (const st of statuses) { const k = 'ws.inv.st_' + st.replace(/[A-Z]/g, c => '_' + c.toLowerCase()); ok(c06.en[k] && c06.id[k], 'i18n text for ' + st); }
}

console.log('test-npv-irr: ' + n + ' checks passed');
