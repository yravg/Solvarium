// XLG-136..139 gates on the look-ahead (src/analysis/xlg/fieldGates.js), board 55. Synthetic HLV Aurora two-week look-ahead, data date
// 30 Jan 2026: CoA / RFI / install for PB-04..06, 24 passage plans (21 approved, 2 pending, 1 cancelled), handover PB-04 on 30 Jan.
import { mwsChain, passagePlans, handover, gateWarnings, lookahead } from '../src/analysis/xlg/fieldGates.js';

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('PASS  ' + m); } else { fail++; console.log('FAIL  ' + m); } };

const certs = [
  { id: 'COA-PF-009', type: 'MWS CoA', platform: 'PB-04', date: '2026-01-20' },
  { id: 'COA-PF-011', type: 'MWS CoA', platform: 'PB-05', date: '2026-01-24', scan: true, file: 'COA-PF-011_PB-05_signed_scan.pdf' },
];
const rfis = [{ platform: 'PB-04', date: '2026-01-21' }, { platform: 'PB-05', date: '2026-01-25' }];
const installs = [{ platform: 'PB-04', date: '2026-01-22' }, { platform: 'PB-05', date: '2026-01-26' }, { platform: 'PB-06', planned: '2026-02-05', coa: 'COA-PF-014' }];

// --- XLG-136 MWS chain
const chain = mwsChain({ certs, rfis, installs });
const C = (p) => chain.find(c => c.platform === p);
ok(C('PB-04').complete && C('PB-05').complete && C('PB-04').install === '2026-01-22', 'PB-04 and PB-05 show complete chains CoA / RFI / install');
ok(C('PB-06').held && !C('PB-06').coa && !C('PB-06').rfi && C('PB-06').planned === '2026-02-05', 'PB-06 has no CoA and its 05 Feb lift is held');
ok(!mwsChain({ certs: [...certs, { id: 'COA-PF-014', type: 'MWS CoA', platform: 'PB-06', date: '2026-02-02' }], rfis, installs }).find(c => c.platform === 'PB-06').held, 'the hold lifts once the CoA is in the register');

// --- XLG-137 passage plans
const st = (...d) => d.map((date, i) => ({ who: ['Contractor A marine superintendent', 'Master', 'Operator B marine control'][i], date }));
const plans = [
  ...Array.from({ length: 21 }, (_, i) => ({ id: 'PP-' + (100 + i), route: 'route ' + i, steps: st('2026-01-10', '2026-01-11', '2026-01-12') })).slice(0, 20),
  { id: 'PP-016', route: 'Tern to base', status: 'Cancelled', steps: st('2026-01-12', null, null) },
  { id: 'PP-021', route: 'Aurora PB-05 to PB-06', steps: st('2026-01-28', '2026-01-29', null), transit: '2026-02-04 06:00' },
  { id: 'PP-022', route: 'Meridian to PB-04', steps: st('2026-01-29', null, null), transit: '2026-02-06 12:00' },
  { id: 'PP-023', route: 'Aurora PB-06 to PB-07', steps: st('2026-01-25', '2026-01-26', '2026-01-27') },
];
const PP = passagePlans(plans);
ok(PP.routes === 24 && PP.approved === 21 && PP.pending === 2 && PP.cancelled === 1, `register ${PP.approved} / ${PP.routes} approved, ${PP.pending} pending, ${PP.cancelled} cancelled`);
const p21 = PP.plans.find(p => p.id === 'PP-021');
ok(p21.done === 2 && p21.steps === 3 && !p21.approved && p21.pendingWith === 'Operator B marine control', 'PP-021 at 2 / 3, Operator B pending');
ok(p21.transit === '2026-02-04 06:00' && p21.neededBy === '2026-02-03 18:00', 'needed by 03 Feb 18:00 for the 04 Feb 06:00 transit');

// --- XLG-138 handover
const H = handover({ platform: 'PB-04', effective: '2026-01-30', punch: ['CP anode', 'grating', 'label', 'paint touch-up'], vessel: 'CSV Meridian', prefix: 'A-M-', siteMemo: '2026-02-06', qcMemo: null }, { firstNo: 31 });
ok(H.rows.length === 4 && H.rows.map(r => r.id).join(',') === 'A-M-031,A-M-032,A-M-033,A-M-034' && H.rows.every(r => r.vessel === 'CSV Meridian'), 'PB-04 gives 4 Meridian rows A-M-031..034');
ok(H.siteLag === 7 && H.qcPending && H.qcLag === null, 'site memo 7 days after the handover, QC memo pending');

// --- XLG-139 warnings
const W = gateWarnings({ chain, handovers: [H], certs });
ok(W.missing.length === 3 && W.missing.map(m => m.kind + ' ' + (m.id || m.for)).join(', ') === 'CoA COA-PF-014, RFI PB-06, QC memo PB-04', 'the 3 missing items: ' + W.missing.map(m => m.kind + ' ' + (m.id || m.for)).join(', '));
ok(W.scans.length === 1 && W.scans[0].id === 'COA-PF-011', 'COA-PF-011 is a scan, to confirm');

// --- the look-ahead
const acts = [{ id: 'A-H-210', gate: 'HO-PB-04' }, { id: 'A-M-031', gate: 'HO-PB-04', punch: true }, { id: 'A-H-221', gate: 'COA-PF-011' }, { id: 'A-H-224', gate: '-' },
  { id: 'A-H-226', gate: 'PP-021' }, { id: 'A-H-232', gate: 'COA-PF-014' }, { id: 'A-M-040', gate: 'PP-022' }];
const L = lookahead(acts, { certs, chain, pp: PP, handovers: [H] });
const S = (id) => L.find(l => l.id === id);
ok(L.length === 6 && S('A-H-210').status === 'Effective' && S('A-M-031').status === '4 open' && S('A-H-221').status === 'Complete', 'handover effective, 4 open punch, PB-05 complete');
ok(S('A-H-226').status === '2 / 3' && S('A-H-226').held && S('A-H-232').status === 'Blocked' && S('A-H-232').held && S('A-M-040').status === '1 / 3', 'transit 2 / 3, PB-06 lift blocked, Meridian move 1 / 3');

console.log(`\nfield gates: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
