// XLG-179..182 risk, LDs and payments per CD (src/analysis/xlg/cdRisk.js) on the synthetic PFCC contract: Acumen P-dates and P(meet) from
// 1,000 iterations, LD deterministic and at P80 against the cap (draft), dispute D-02 both ways, EoT time bars, payment milestones. Board 64.
import { PFCC, demoSamples } from '../src/analysis/xlg/contractDemo.js';
import { cdRegister } from '../src/analysis/xlg/cdRegister.js';
import { pDates, ldExposure, disputeReadings, eotTracker, paymentShifts } from '../src/analysis/xlg/cdRisk.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (want ' + JSON.stringify(b) + ')'}`);

const open = cdRegister(PFCC).rows.filter((r) => !r.actual);
const risk = Object.fromEntries(open.map((r) => [r.key, pDates(demoSamples(PFCC.risk.anchors[r.key], r.required, PFCC.risk.iterations), r.required)]));

// --- XLG-179
const f22 = risk['F#2/CD2'];
eq([f22.n, f22.p[50], f22.p[80], f22.p[90], Math.round(f22.meet * 100)], [1000, '2027-03-30', '2027-04-09', '2027-04-15', 21], 'F#2 CD2 P50 30 Mar / P80 09 Apr / P90 15 Apr 2027, P(meet) 21 % from 1,000 iterations');
for (const r of open) {
  const a = PFCC.risk.anchors[r.key], got = risk[r.key];
  eq([got.p[50], got.p[80], got.p[90], Math.round(got.meet * 100)], [a.p50, a.p80, a.p90, Math.round(a.meet * 100)], `${r.key} P-dates and P(meet)`);
}
eq(pDates([5, 1, 3], '1970-01-04', [50]).meet, 2 / 3, 'P(meet) counts iterations on or before the required day, any order');
ok(throws(() => pDates([], '2027-01-01'), /non-empty/), 'no samples refused');
ok(throws(() => pDates([1.5], '2027-01-01'), /whole days/), 'fractional days refused');

// --- XLG-180
const ld = ldExposure(open.map((r) => ({ key: r.key, required: r.required, forecast: r.forecast, p80: risk[r.key].p[80] })), PFCC.ld), l = (k) => ld.rows.find((x) => x.key === k);
eq([l('E#5/CD2').days, l('E#5/CD2').usd, l('E#5/CD2').p80Days, l('E#5/CD2').p80Usd], [53, 2385000, 62, 2790000], 'E#5 CD2 53 d = USD 2.39 M deterministic, 62 d = USD 2.79 M at P80');
eq(ld.rows.map((x) => x.days), [53, 18, 0, 0, 0, 4, 0, 0], 'LD days per open CD');
eq(ld.rows.map((x) => x.p80Days), [62, 26, 8, 12, 11, 18, 12, 11], 'P80 LD days per open CD');
eq([ld.total, ld.p80Total, ld.cap, ld.capStatus, ld.rateStatus, Math.round(ld.p80OfCap * 100)], [3375000, 7200000, 42000000, 'draft', 'confirmed', 17], 'totals 3.38 M / 7.20 M, cap USD 42.0 M draft, P80 17 % of the cap');

// --- XLG-181
const d = disputeReadings(PFCC, 'D-02', { forecast: '2026-09-22', p80: risk['E#5/CD2'].p[80] });
eq(d.readings.map((x) => [x.party, x.days, x.required, x.late, x.ld, x.p80Late]), [['Operator B', 14, '2026-07-31', 53, 2385000, 62], ['Contractor A', 21, '2026-08-07', 46, 2070000, 55]], 'D-02: 14 d gives 31 Jul 2026, 21 d gives 07 Aug 2026');
eq([d.stakeDays, d.stakeUsd, d.key, d.status], [7, 315000, 'E#5/CD2', 'open'], '7 d x 45,000 = USD 315 k at stake');
ok(throws(() => disputeReadings(PFCC, 'D-99'), /unknown dispute/), 'unknown dispute refused');

// --- XLG-182
const ev = eotTracker(PFCC.eot, PFCC.dataDate), e = (id) => ev.find((x) => x.id === id);
eq([e('EV-07').status, e('EV-07').noticeDue, e('EV-07').lateDays], ['barred', '2026-07-16', 8], 'EV-07 time-barred (notice 24 Jul, due 16 Jul)');
eq([e('EV-13').status, e('EV-13').noticeDue, e('EV-13').notifyDue], ['open', '2026-09-15', '2026-09-04'], 'EV-13 due 15 Sep, open');
eq([e('EV-11').status, e('EV-12').status, e('EV-12').lateDays], ['in time', 'late', 1], 'EV-11 in time, EV-12 1 d late');
eq(eotTracker(PFCC.eot, '2026-09-16').find((x) => x.id === 'EV-13').status, 'barred', 'EV-13 barred once the data date passes 15 Sep without a notice');
const reg = cdRegister(PFCC).rows, pm = paymentShifts(PFCC, reg), m = (id) => pm.find((x) => x.id === id);
eq([m('PM-4').plan, m('PM-4').forecast, m('PM-4').delta], ['2027-06-05', '2027-06-13', 8], 'PM-4 moves from 05 Jun to 13 Jun 2027');
eq([m('PA').plan, m('PA').forecast], ['2027-08-04', '2027-08-12'], 'provisional acceptance 04 Aug to 12 Aug 2027');
eq([m('PM-3').plan, m('PM-3').forecast, m('PM-3').delta], ['2026-10-01', '2026-10-22', 21], 'PM-3 01 Oct to 22 Oct 2026');
eq(paymentShifts(PFCC, cdRegister(PFCC, { driver: 'airl' }).rows).find((x) => x.id === 'PM-4').forecast, '2027-06-20', 'payments follow the driver');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
