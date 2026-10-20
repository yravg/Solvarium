// XLG-171 / 172 / 173 CD rule engine (src/analysis/xlg/cdRules.js): EDATE with the month-end clamp, calendar-day adjustments as terms,
// struck items, extension lines (approved only), the continuous-campaign NTP chain, a disputed reading as a second catalogue.
// Hand-computed synthetic vectors only (the PRD worked example: NTP 08 Mar 2024, platforms PC-01..PC-06).
import { edate, daysBetween, cdFromNtp, ntpChain, timeToCd, DEFAULT_ADJ } from '../src/analysis/xlg/cdRules.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

// --- EDATE (Excel semantics)
for (const [iso, m, want] of [
  ['2024-03-08', 14, '2025-05-08'],
  ['2024-01-31', 1, '2024-02-29'], // leap year clamp
  ['2025-01-31', 1, '2025-02-28'],
  ['2024-12-31', 14, '2026-02-28'],
  ['2024-02-29', 12, '2025-02-28'],
  ['2024-03-31', -1, '2024-02-29'],
  ['2024-05-31', 19, '2025-12-31'],
  ['2024-08-31', 22, '2026-06-30'],
]) ok(edate(iso, m) === want, `EDATE(${iso}, ${m}) = ${edate(iso, m)} (want ${want})`);
ok(throws(() => edate('2024-02-30', 1), /not a date/), 'EDATE rejects 30 Feb');
ok(throws(() => edate('2024-03-08', 1.5), /whole number/), 'EDATE rejects a fractional month');
ok(daysBetween('2025-05-20', '2025-08-11') === 83, 'daysBetween 20 May -> 11 Aug 2025 = 83');

// --- worked example: NTP#1 effective 08 Mar 2024, Phase E +14 m
const ntp1 = {
  effective: '2024-03-08', months: 14,
  first: [{ code: 'P', qty: 5, platform: 'PC-01' }, { code: 'S', qty: 1, platform: 'PC-01' }],
  further: [
    { code: 'O', qty: 4, platform: 'PC-02..06' }, { code: 'V', qty: 2, platform: 'PC-03' },
    { code: 'P', qty: 3, platform: 'PC-05' }, { code: 'Q', qty: 2, platform: 'PC-06' },
  ],
};
const r1 = cdFromNtp(ntp1);
ok(r1.base === '2025-05-08', `base EDATE +14 m = ${r1.base} (want 2025-05-08)`);
ok(r1.cd1 === '2025-05-20', `CD1 = ${r1.cd1} (want 2025-05-20: + 5 km + 7 WYE)`);
ok(r1.cd2 === '2025-08-11', `CD2 = ${r1.cd2} (want 2025-08-11)`);
const cd2Sum = r1.terms.filter((t) => t.cd === 'CD2').reduce((s, t) => s + t.days, 0);
ok(cd2Sum === 83 && r1.terms.length === 6, `CD2 terms sum ${cd2Sum} over ${r1.terms.length} terms (want 83, 6)`);
ok(r1.terms[0].label === DEFAULT_ADJ.P.label && r1.terms[0].platform === 'PC-01' && r1.terms[0].days === 5, 'each term carries label, platform, days');

// --- scope instruction strikes an adjustment: kept visible, 0 days
const struck = cdFromNtp({ ...ntp1, further: [...ntp1.further, { code: 'T', qty: 1, platform: 'PC-06', struck: 'INS-39' }] });
const tStruck = struck.terms.find((t) => t.code === 'T');
ok(struck.cd2 === r1.cd2 && tStruck && tStruck.struck === 'INS-39' && tStruck.days === 0 && !tStruck.counted, 'INS-39 strikes the riser: term shown, CD2 unchanged');
const live = cdFromNtp({ ...ntp1, further: [...ntp1.further, { code: 'T', qty: 1, platform: 'PC-06' }] });
ok(daysBetween(live.cd2, struck.cd2) === -4, 'the same riser unstruck adds 4 d');

// --- extension lines: approved moves the CD, submitted stays out
const ext = cdFromNtp({ ...ntp1, extensions: [
  { id: 'CO-03', days: 7, cd: 'CD2', status: 'approved' },
  { id: 'EOT-11', days: 18, cd: 'CD2', status: 'submitted' },
  { id: 'CO-21', days: -9, cd: 'CD1', status: 'approved' },
] });
ok(ext.cd1 === '2025-05-11', `CD1 with CO-21 -9 = ${ext.cd1} (want 2025-05-11)`);
ok(ext.cd2 === '2025-08-09', `CD2 = CD1 + 83 + CO-03 7 = ${ext.cd2} (want 2025-08-09; EOT-11 not counted)`);
const eot = ext.terms.find((t) => t.label === 'EOT-11');
ok(eot && !eot.counted && eot.days === 0 && eot.status === 'submitted', 'EOT-11 listed as submitted, 0 days');

// --- disputed reading: total reuse 14 (Operator B) vs 7 + 14 = 21 (Contractor A)
const reuse = { ...ntp1, further: [...ntp1.further, { code: 'R', qty: 1, platform: 'PC-04' }] };
const opB = cdFromNtp(reuse), ctrA = cdFromNtp(reuse, { ...DEFAULT_ADJ, R: { ...DEFAULT_ADJ.R, days: 21 } });
ok(daysBetween(opB.cd2, ctrA.cd2) === 7, `two readings of total reuse differ by ${daysBetween(opB.cd2, ctrA.cd2)} d (want 7)`);

ok(throws(() => cdFromNtp({ ...ntp1, first: [{ code: 'Z', qty: 1 }] }), /unknown adjustment code: Z/), 'unknown adjustment code throws');
ok(throws(() => cdFromNtp({ ...ntp1, first: [{ code: 'P', qty: 2.5 }] }), /whole number/), 'fractional quantity throws');

// --- continuous-campaign chain in sequence order (#1 > #2 > #4 > #3)
const chain = ntpChain([
  { id: 'NTP#1', stated: '2024-03-08', interval: [{ label: '(6-1) x 15', days: 75 }, { label: 'km over 7', days: 8 }, { label: 'optional work', days: 27 }] },
  { id: 'NTP#2', stated: '2024-07-01', interval: 60 },
  { id: 'NTP#4', interval: 45 },
  { id: 'NTP#3', stated: '2024-10-01', interval: 30 },
]);
ok(chain[0].interval === 110 && chain[1].computed === '2024-06-26', `NTP#2 computed ${chain[1].computed} (want 2024-06-26 = 08 Mar + 110)`);
ok(chain[1].delta === 5, `NTP#2 stated 01 Jul vs computed: +${chain[1].delta} d (want 5)`);
ok(chain[2].computed === '2024-08-25' && chain[2].delta === null, `NTP#4 computed ${chain[2].computed} (want 2024-08-25), no stated date`);
ok(chain[3].computed === '2024-10-09' && chain[3].delta === -8, `NTP#3 computed ${chain[3].computed}, delta ${chain[3].delta} (want 2024-10-09, -8)`);
ok(throws(() => ntpChain([{ id: 'NTP#1', interval: 10 }]), /needs a stated effective date/), 'chain without a first stated date throws');

// --- time to CD (XLG-175 / 176), data date 14 Sep 2026
{
  const t = timeToCd({ start: '2025-08-08', required: '2027-03-22', dataDate: '2026-09-14', progress: 0.44, forecasts: [
    { source: 'P6', finish: '2027-03-26', stamp: 'P6 R14' }, { source: 'Spider', finish: '2027-03-20' },
  ] });
  ok(t.left === 189 && t.band === '>90', `F#2 CD2: ${t.left} d left, band ${t.band} (want 189, >90)`);
  ok(Math.round(t.used * 100) === 68, `time used ${Math.round(t.used * 100)} % (want 68 = 402 / 591)`);
  ok(t.forecasts[0].float === -4 && t.forecasts[0].stamp === 'P6 R14' && t.forecasts[1].float === 2, 'float to CD per source: P6 -4, Spider +2');
  const o = timeToCd({ start: '2025-03-08', required: '2026-07-31', dataDate: '2026-09-14' });
  ok(o.left === -45 && o.band === 'overdue' && o.used > 1, `E#5 CD2 overdue ${o.left} d (want -45)`);
  ok(timeToCd({ start: '2025-03-08', required: '2026-07-31', dataDate: '2026-09-14', actual: '2026-08-02' }).band === 'achieved', 'an actual date makes the band achieved');
  ok(timeToCd({ start: '2026-01-01', required: '2026-10-14', dataDate: '2026-09-14' }).band === '<=30', '30 d left is band <=30');
  ok(timeToCd({ start: '2026-01-01', required: '2026-10-15', dataDate: '2026-09-14' }).band === '31-90', '31 d left is band 31-90');
  ok(throws(() => timeToCd({ start: '2026-10-15', required: '2026-10-15', dataDate: '2026-09-14' }), /not after start/), 'required on the start date throws');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
