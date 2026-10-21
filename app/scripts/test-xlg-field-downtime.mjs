// XLG-124..127 downtime by cause (src/analysis/xlg/fieldDowntime.js), board 52. Synthetic fleet built here: HLV Condor 2025 (334 events,
// 1,150 h), PLB Kestrel (441 h of 2,424 calendar h), DSV Petrel (710 h of 2,736). Hand-computed: Condor weather 870 h = 75.7 % of its
// downtime, claimable 742 agreed weather + 64 Operator = 806 h, 100 not agreed + 28 open = 128 h to resolve.
import { downtimeEvents, downtimeSummary, mapCause } from '../src/analysis/xlg/fieldDowntime.js';
import { isoOf, dayNo } from '../src/analysis/xlg/fieldUtil.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };
const hm = (q) => String(Math.floor(q / 4)).padStart(2, '0') + ':' + String((q % 4) * 15).padStart(2, '0');

// n events whose quarter hours sum to `hours`, one per day from `day0`, each starting 00:00
function fill(vessel, day0, n, hours, row) {
  const q = Math.round(hours * 4), base = Math.floor(q / n), extra = q - base * n, out = [];
  for (let i = 0; i < n; i++) { const d = base + (i < extra ? 1 : 0); out.push({ vessel, date: isoOf(dayNo(day0) + i % 200), from: '00:00', to: hm(d), source: 'DPR-' + (i + 1), ...row }); }
  return out;
}
const condor = [
  ...fill('HLV Condor', '2025-03-01', 150, 742, { cause: 'WEATHER', weather: 'Agreed', critical: 'Y', sheet: 'DOWNTIME' }),
  ...fill('HLV Condor', '2025-03-01', 30, 100, { cause: 'WEATHER ', weather: 'Not agreed', critical: 'Y', sheet: 'DOWNTIME' }),
  ...fill('HLV Condor', '2025-03-01', 10, 28, { cause: 'Weather', weather: '', critical: 'Y', sheet: 'DOWNTIME' }),
  ...fill('HLV Condor', '2025-03-01', 20, 64, { cause: 'OPR B', critical: 'Y', sheet: 'DOWNTIME' }),
  ...fill('HLV Condor', '2025-03-01', 40, 58, { cause: 'WELDING REPAIR (RISER)', critical: 'N', sheet: 'DOWNTIME' }),
  ...fill('HLV Condor', '2025-03-01', 84, 158, { cause: 'EQUIPMENT', critical: 'Y', sheet: 'DOWNTIME' }),
];
const copy = condor.slice(0, 40).map(r => ({ ...r, sheet: 'DOWNTIME (2)' })); // a copy of the summary sheet: read once
const kestrel = [
  ...fill('PLB Kestrel', '2025-10-03', 10, 31, { cause: 'weather', weather: 'Agreed', critical: 'Y' }),
  ...fill('PLB Kestrel', '2025-10-03', 4, 8, { cause: 'WEATHER', weather: 'Not agreed', critical: 'Y' }),
  ...fill('PLB Kestrel', '2025-10-03', 30, 96, { cause: 'OPERATOR STANDBY', critical: 'Y' }),
  ...fill('PLB Kestrel', '2025-10-03', 50, 124, { cause: 'ANCHOR HANDLING', critical: 'Y' }),
  ...fill('PLB Kestrel', '2025-10-03', 60, 182, { cause: 'TENSIONER', critical: 'Y' }),
];
const petrel = [
  ...fill('DSV Petrel', '2025-10-23', 60, 290, { cause: 'STAND BY - CPY', weather: 'Agreed', critical: 'Y' }),
  ...fill('DSV Petrel', '2025-10-23', 8, 22, { cause: 'STAND BY - CPY', weather: '', critical: 'Y' }),
  ...fill('DSV Petrel', '2025-10-23', 50, 236, { cause: 'OPERATOR STANDBY', critical: 'Y' }),
  ...fill('DSV Petrel', '2025-10-23', 30, 98, { cause: 'STAND BY - CTR', critical: 'N' }),
  ...fill('DSV Petrel', '2025-10-23', 20, 64, { cause: 'BREAKDOWN ROV', critical: 'Y' }),
];

// --- XLG-124 event table
const one = downtimeEvents([{ vessel: 'DSV Petrel', date: '2026-02-10', from: '21:00', to: '06:00', cause: 'STAND BY - CPY', weather: 'Agreed', critical: 'Y', source: 'DPR-109' }]).events[0];
ok(one.hours === 9 && one.group === 'Weather' && one.account === 'Operator' && one.weather === 'agreed', '21:00 - 06:00 runs past midnight: 9.00 h weather, Operator account, agreed');
ok(downtimeEvents([{ vessel: 'V', date: '2025-08-14', from: '00:00', to: '24:00', cause: 'WEATHER' }]).events[0].hours === 24, '00:00 - 24:00 is 24.00 h');
ok(mapCause('AHT Tern anchor handling').group === 'Contractor', 'spread vessel anchor handling stays Contractor');
ok(downtimeEvents([{ vessel: 'V', date: '2025-08-14', from: '25:00', to: '24:00', cause: 'WEATHER' }]).problems.length === 1, 'a time that is not a clock time is a problem, not an event');
const all = downtimeEvents([...condor, ...copy, ...kestrel, ...petrel]);
const cev = all.events.filter(e => e.vessel === 'HLV Condor');
ok(cev.length === 334 && Math.abs(cev.reduce((a, e) => a + e.hours, 0) - 1150) < 1e-9, `Condor 2025 reads as ${cev.length} events summing to 1,150 h`);
ok(all.droppedSheets.length === 1 && /DOWNTIME \(2\)/.test(all.droppedSheets[0]), 'the copy DOWNTIME (2) is read once (dropped)');

// --- XLG-125 compare vessels
const S = downtimeSummary(all.events, { calendar: { 'HLV Condor': 5208, 'PLB Kestrel': 2424, 'DSV Petrel': 2736 }, reported: { 'HLV Condor': 1150, 'PLB Kestrel': 441, 'DSV Petrel': 710 } });
const C = (v) => S.campaigns.find(c => c.vessel === v);
ok(C('HLV Condor').weatherH === 870 && C('HLV Condor').pctWeather === 75.7, `Condor weather 870 h = ${C('HLV Condor').pctWeather} % of downtime`);
ok(C('PLB Kestrel').pctCal === 18.2 && C('DSV Petrel').pctCal === 26.0 && C('HLV Condor').pctCal === 22.1, `Kestrel ${C('PLB Kestrel').pctCal} %, Petrel ${C('DSV Petrel').pctCal} %, Condor ${C('HLV Condor').pctCal} % of calendar hours`);
const by = C('HLV Condor').byAccount;
ok(by.wxAgreed === 742 && by.wxOpen === 128 && by.operator === 64 && by.contractor === 58 && by.equipment === 158, 'Condor pivot 742 / 128 / 64 / 58 / 158');
ok(C('HLV Condor').nonCriticalH === 58 && C('HLV Condor').criticalH === 1092, 'critical and non-critical apart');
ok(S.perDay['HLV Condor'][0].date === '2025-03-01' && S.perDay['HLV Condor'].length === 150, 'per vessel per day, in date order');

// --- XLG-126 claimable standby
const cl = S.claims.find(c => c.vessel === 'HLV Condor');
ok(cl.claimable === 806 && cl.toResolve === 128 && cl.notAgreed === 100 && cl.open === 28, `Condor ${cl.claimable} h claimable, ${cl.toResolve} h not agreed or open`);
ok(cl.resolve.length === 40, 'each hour to resolve is listed with its source DPR');
ok(S.claims.find(c => c.vessel === 'DSV Petrel').claimable === 526 && S.claims.find(c => c.vessel === 'DSV Petrel').open === 22, 'Petrel 526 h claimable, 22 h no flag');

// --- XLG-127 checks
ok(all.spellings.length === 4 && all.spellings.some(s => s.raw === 'OPR B' && s.cause === 'OPERATOR STANDBY'), `the ${all.spellings.length} spellings merge (${all.spellings.map(s => JSON.stringify(s.raw)).join(', ')})`);
ok(all.unlisted.length === 1 && all.unlisted[0] === 'WELDING REPAIR (RISER)', 'riser repair is used but not in the cause list');
ok(S.balance.filter(b => b.ok).length === 3, '3 / 3 vessels balance');
ok(!downtimeSummary(all.events, { reported: { 'HLV Condor': 1151 } }).balance.find(b => b.vessel === 'HLV Condor').ok, 'a grand total that is not the sum of causes fails');

console.log(`\nfield downtime: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
