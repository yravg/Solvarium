// XLG-50..57 the DSV book registers (src/analysis/xlg/dsvRegisters.js, boards 33 / 34) on the synthetic book of scripts/xlg-dsv-synth.mjs:
// spool status from the Gantt, the gasket rule and computed tie-in counts, removal events, the name-variant merge, the chain and lift check,
// the Punch List and certificates, the Mech. Connector fragnet and the leftover deliverables sheet.
import { spoolStatus, gasketOf, register, tieInCounts, removalLog, mergeVariants, spoolChain, liftCheck, punchSummary, closePunch, certificates,
  fragnet, deliverables, archiveSheet } from '../src/analysis/xlg/dsvRegisters.js';
import { tmin, fmtMin } from '../src/analysis/xlg/dsvTime.js';
import { dsvSteps, dsvSpools, SPOOL_MENTIONS, PUNCH, CERTIFICATES, FRAGNET, dsvDeliverables } from './xlg-dsv-synth.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };

const steps = dsvSteps(), spools = dsvSpools(steps);

// ---- XLG-50 the register linked to the Gantt by spool ID
const st = spoolStatus(spools, steps);
ok(spools.filter((s) => s.kind === 'new').length === 30 && spools.filter((s) => s.kind === 'removal').length === 6, '30 new spools and 6 removals');
ok(st.get('SP-04-07').status === 'in progress' && st.get('SP-04-07').pct === 80, 'SP-04-07 reads 80 % from its Gantt row');
ok(st.get('SP-04-08').status === 'planned', 'closing spool 8 is planned');
ok(st.get('R-04-2').status === 'wet stored' && st.get('R-04-1').status === 'recovered', 'R-04-2 wet stored, R-04-1 recovered');
ok(spools.filter((s) => s.kind === 'new' && st.get(s.id).status === 'installed').length === 26, '26 of 30 new spools installed');
ok(st.get('SP-04-01').date === tmin('2026-01-15 18:00'), 'installed date is the actual finish of the step');
ok(spoolStatus([{ id: 'SP-99-01', kind: 'new' }], steps).get('SP-99-01').status === 'no step', 'a spool with no Gantt row says so');
const R = register(spools, steps);
const b4 = R.byLine.get('SL-04'), b5 = R.byLine.get('SL-05');
ok(b4.scope === 8 && b4.done === 6 && b4.remaining === 2 && b4.export.join('/') === '1/1' && b4.receiving.join('/') === '5/7' && b4.pct === 75 && b4.removals.join('/') === '1/2',
  'SL-04 8 / 6 / 2, export 1/1, receiving 5/7, 75 %, removals 1/2');
ok(b5.scope === 4 && b5.done === 2 && b5.receiving.join('/') === '1/3' && b5.pct === 50 && b5.removals.join('/') === '0/1', 'SL-05 4 / 2 / 2, receiving 1/3, 50 %, removals 0/1');
ok(R.byLine.get('SL-03').removals.join('/') === '0/0', 'SL-03 has no removals');
const T = R.total;
ok(T.scope === 30 && T.done === 26 && T.remaining === 4 && T.export.join('/') === '6/6' && T.receiving.join('/') === '20/24' && T.pct === 87 && T.removals.join('/') === '4/6',
  'total 30 / 26 / 4, export 6/6, receiving 20/24, 87 %, removals 4/6');
const row = (id) => R.rows.find((r) => r.id === id);
ok(row('R-04-1').style === 'removal' && row('SP-04-08').style === 'closing' && row('SP-04-04').style === 'gn' && row('SP-04-03').style === 'new', 'row styles: removal, closing, GN, new');

// ---- XLG-51 gasket rule and computed tie-in counts
ok(gasketOf('18" SW 900#') === 'R70' && gasketOf('18" WN 1500#') === 'R71', '900# gives R70, 1500# gives R71');
ok(gasketOf('16" WN 600#') === 'CHECK', 'any other flange class is CHECK');
ok([null, '', 'weld', 'mech. conn.', 'existing'].every((f) => gasketOf(f) === null), 'no flange: no gasket');
ok(row('SP-04-02').gskUp === 'R71' && row('SP-04-02').gskDown === 'R70', 'SP-04-02 up R71, down R70');
const tc = tieInCounts(spools);
ok(tc.R70 === 35 && tc.R71 === 9 && tc.CHECK === 0, 'gaskets 35 R70 + 9 R71, 0 CHECK');
ok(tc.total === 44 && tc.newFlanges === 37 && tc.existing === 7 && tc.risers === 5 && tc.plems === 9, 'tie-ins 44 / 37 new / 7 existing / 5 risers / 9 PLEMs');
ok(tieInCounts(spools, [['900#', 'R70']]).CHECK === 9, 'a rule set without 1500# turns those ends into CHECK');

// ---- XLG-52 removal spools and their events
const rl = removalLog(spools.find((s) => s.id === 'R-04-2'));
ok(rl.weightTbc && rl.events.length === 2 && rl.events[0].at === tmin('2026-01-05 10:00') && rl.events[1].at === tmin('2026-02-22 06:00'), 'R-04-2: wet stored 05-Jan, planned recovery 22-Feb, weight TBC');
ok(spools.filter((s) => s.kind === 'removal' && removalLog(s).weightTbc).length === 2, '2 of 6 removal weights TBC');

// ---- XLG-53 spool name-variant merge
const mv = mergeVariants(SPOOL_MENTIONS, spools);
const m42 = mv.bySpool.get('SP-04-02'), m22 = mv.bySpool.get('SP-02-02');
ok(m42 && m42.rows === 51 && m42.spellings.length === 6, '51 rows in 6 spellings merge to SP-04-02');
ok(m22 && m22.rows === 18 && m22.spellings.length === 1, 'the 18 SL-02 rows reading Spool#2 go to SP-02-02, the sealine decides');
ok(mv.unmatched.length === 0, 'every mention matched');
ok(mergeVariants([{ sealine: 'SL-04', text: 'riser clamp', rows: 2 }], spools).unmatched.length === 1, 'a text with no spool number stays unmatched');

// ---- XLG-54 chain per sealine and lift check
const ch = spoolChain(spools, 'SL-04');
ok(ch.length === 8 && ch[0].id === 'SP-04-01' && ch[0].from === 'PB-04' && ch[7].to === 'PLEM-B', 'SL-04 chain draws 8 spools from PB-04 to PLEM-B');
ok(throws(() => spoolChain([{ id: 'SP-09-01', sealine: 'SL-09', kind: 'new', from: '09-02', to: '09-02' }, { id: 'SP-09-02', sealine: 'SL-09', kind: 'new', from: '09-01', to: '09-01' }], 'SL-09'), /loops/), 'a loop in from / to is refused');
const lc = liftCheck(spools, { swl: 50 });
ok(lc.heaviest === 'SP-04-01' && lc.dry === 21.4 && lc.pct === 43, 'heaviest 21.4 t is 43 % of the 50 t crane');
ok(lc.tbc.length === 2, 'the 2 TBC weights are listed, not guessed');

// ---- XLG-55 Punch List and certificates
const ps = punchSummary(PUNCH, { dueBy: tmin('2026-02-22') });
ok(ps.open === 5 && ps.closed === 0 && ps.dueBy.join() === 'P-01,P-03', '5 open, P-01 and P-03 due by 22-Feb');
ok(PUNCH.find((p) => p.no === 'P-03').ganttRow === 171, 'P-03 opens Gantt row 171');
const p1 = PUNCH[0];
ok(throws(() => closePunch(p1, { evidence: '', by: 'R-1', at: tmin('2026-02-15') }), /evidence/), 'closing without evidence is refused');
ok(throws(() => closePunch(p1, { evidence: 'survey 15-02.pdf', by: ' ', at: tmin('2026-02-15') }), /name/), 'closing without a name is refused');
const c1 = closePunch(p1, { evidence: 'survey 15-02.pdf', by: 'R-1', at: tmin('2026-02-15') });
ok(c1.status === 'CLOSED' && c1.closedBy === 'R-1' && p1.status === 'OPEN', 'closing returns a new item, the original stays');
ok(punchSummary([c1, ...PUNCH.slice(1)], { dueBy: tmin('2026-02-22') }).open === 4, 'a closed item leaves the open count');
const ce = certificates(PUNCH, CERTIFICATES);
ok(ce.find((c) => c.sealine === 'SL-04').carries.join() === 'P-03' && ce.find((c) => c.sealine === 'SL-03').carries.join() === 'P-01', 'certificates carry their open items');

// ---- XLG-56 Mech. Connector fragnet
const fr = fragnet(FRAGNET, { predecessorFinish: FRAGNET.predecessorFinish });
ok(fr.steps.length === 14, '14 steps');
ok(fr.summary.start === tmin('2025-12-28 00:00') && fmtMin(fr.summary.finish) === fmtMin(tmin('2025-12-30 22:00')) && fr.summary.hours === 70, 'summary 70 h, 28-Dec 00:00 to 30-Dec 22:00 (FS +2 h)');
ok(fr.steps[8].start === fr.summary.start && fr.steps[8].finish - fr.steps[8].start === 43 * 60, 'step 9 (43 h) starts with the summary');
ok(fr.steps.slice(0, 8).reduce((a, s) => a + (s.finish - s.start), 0) === 38 * 60 && fr.steps[7].float === 5 * 60, 'steps 1-8 total 38 h with 5 h float');
ok(fr.steps[9].start === fr.steps[8].finish, 'step 10 waits for step 9');
const fr2 = fragnet(FRAGNET, { predecessorFinish: FRAGNET.predecessorFinish + 1440 });
ok(fr2.steps.every((s, i) => s.start === fr.steps[i].start + 1440), 'moving the predecessor 1 d moves all 14 steps');

// ---- XLG-57 leftover deliverables
const dl = deliverables(dsvDeliverables());
ok(dl.rows.length === 64 && dl.received === 1, '64 rows, 1 received');
const ar = archiveSheet('Final Deliverables');
ok(ar.length === 1 && ar[0].op === 'hide' && !ar.some((o) => /delete/.test(o.op)), 'archive hides the sheet, never deletes');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
