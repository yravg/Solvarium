// XLG-80..99: the PLV book cores (analysis/xlg/plv*.js, fieldIssue.js) on the synthetic PLB Kestrel book (plvSample.js); every assertion is
// a card's "Done when" number of canvas row 9 (boards 41-45), hand-computed in the comments.
import { toMin, DAY, fmtDay, fmt } from '../src/analysis/xlg/fieldTime.js';
import { reissue } from '../src/analysis/xlg/fieldIssue.js';
import { plvBook, kpRows, setKp, layDays, rollingRate, scenarios, startGates, arTicks, kpStrip } from '../src/analysis/xlg/plvKp.js';
import { layLog, closeOut, repairList, dayRate, postShift, lineQty } from '../src/analysis/xlg/plvLayLog.js';
import { tallyRows, heatSearch, cargo, pipeOnBoard, mom } from '../src/analysis/xlg/plvTally.js';
import { crossingRegister, arLog, headBox, handover } from '../src/analysis/xlg/plvCross.js';
import { kmWeights, sCurve, progressAt, forecastHistory, vesselTimePlv, plvTiles, signOff } from '../src/analysis/xlg/plvDash.js';
import * as S from '../src/analysis/xlg/plvSample.js';

let pass = 0, fail = 0;
const ok = (c, msg) => { if (c) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const m = toMin, day = (s) => toMin(s) / DAY;
const sh = S.shifts(), L2 = S.LINES[1];
const lineJoints = S.LINES.reduce((a, L) => a + L.joints, 0);

// --- XLG-80 the 13 sheets, the file name of the cut-off, a reissue with no change refused
{
  const b = plvBook({ cutoff: S.CUTOFF });
  ok(b.name === 'P1-PLB_Kestrel_Pipelay_251127_R0.xlsx', 'XLG-80 file name P1-PLB_Kestrel_Pipelay_251127_R0.xlsx (27 Nov 24:00 names 27 Nov)');
  ok(b.sheets.length === 13 && b.sheets[1] === 'KES-Sch. 27-NOV' && b.sheets[0] === 'Settings' && b.sheets[12] === 'Change Log', 'XLG-80 13 sheets: Settings, KES-Sch. 27-NOV ... Change Log');
  const c = { acts: [{ id: 'L2-040', finish: 1 }] };
  ok(reissue({ prevName: b.name, prev: c, next: c, reason: 'x' }).refused, 'XLG-80 reissue with no change is refused');
  ok(reissue({ prevName: b.name, prev: c, next: { acts: [{ id: 'L2-040', finish: 2 }] }, reason: 'SH-04 ETA' }).name === 'P1-PLB_Kestrel_Pipelay_251127_R1.xlsx', 'XLG-80 a changed reissue becomes R1');
}

// --- XLG-81 rows with KP, km, joints and generated labels; editing KP to relabels
{
  const rows = kpRows(S.ROWS, S.LINES), get = (id) => rows.find(r => r.id === id);
  ok(get('L1-020').label === 'Lay KP 0.000 to 3.610' && get('L1-020').joints === 296 && get('L1-030').joints === 199, 'XLG-81 L1-020 "Lay KP 0.000 to 3.610" 296 jts (3,610 / 12.2), L1-030 199');
  ok(get('CX-03').label === 'Crossing CX-03 at KP 9.880' && get('L2-040').joints === 260 && get('L2-040').km === 3.174, 'XLG-81 CX-03 milestone label, L2-040 3.174 km 260 jts');
  const sums = ['L1', 'L2', 'L3', 'L4'].map(l => rows.filter(r => r.line === l && r.kind === 'lay').reduce((a, r) => a + r.joints, 0));
  ok(sums.join() === '495,1070,340,697' && rows.filter(r => r.kind === 'line').reduce((a, r) => a + r.km, 0).toFixed(3) === '31.744', 'XLG-81 sections add to 495 / 1,070 / 340 / 697 jts, 31.744 km');
  const ed = kpRows(setKp(S.ROWS, 'L1-020', { kpTo: 3.65 }), S.LINES).find(r => r.id === 'L1-020');
  ok(ed.label === 'Lay KP 0.000 to 3.650' && ed.joints === 299, 'XLG-81 editing KP to 3.650 relabels the bar, 299 jts');
}

// --- XLG-82 lay duration and the three scenarios
const roll = rollingRate(sh.filter(s => s.line === 'L2'), S.CUTOFF);
const cur = { cutoff: S.CUTOFF, remaining: lineJoints - 1347, onDeck: 74, lineLeft: 1070 - 852, nextArrival: m('2025-11-30 16:00'), fixedH: 168 };
const sc = scenarios({ plan: 60, target: 80, allowance: 0.18, rolling: roll.rate, ...cur });
{
  ok(layDays(3.174, 12.2, 49).toFixed(1) === '5.3', 'XLG-82 L2-040: 3.174 km / 12.2 m / 49 j/d = 5.3 d');
  ok(roll.joints === 344 && roll.rate.toFixed(1) === '49.1', 'XLG-82 rolling 7-day rate 344 / 7 = 49.1 j/d');
  ok(sc.map(s => fmtDay(s.end)).join() === '27 Dec,31 Dec,25 Dec', 'XLG-82 end of lay plan 27 Dec, rolling 31 Dec, target 80 less 18 % (65.6) 25 Dec');
  ok(Math.round(sc[1].hold / 6) / 10 === 27.9, 'XLG-82 rolling: no-pipe hold of 27.9 h splits the L2 bar until SH-04');
  ok(Math.floor(sc[1].end / DAY) - S.BASELINE_END === 28 && fmtDay(S.baseline().end) === '03 Dec', 'XLG-82 baseline end of lay 03 Dec, forecast +28 d');
  ok(throws(() => scenarios({ plan: 0, target: 80, allowance: 0, rolling: 1, ...cur }), /rate/), 'XLG-82 a 0 j/d rate is refused');
}

// --- XLG-83 gates before a start-up, A&R ticks on the lay row
{
  const g = startGates(S.gates(), 'L3');
  ok(!g.ready && g.open.map(x => x.kind).join() === 'CoA,RFI' && g.open[1].due === day('2025-12-04'), 'XLG-83 L3 start-up: open CoA (Surveyor D) and RFI due 04 Dec');
  ok(startGates(S.gates(), 'L2').ready, 'XLG-83 L2 gate closed, ready');
  const t = arTicks(S.arEvents(), S.ROWS, S.LINES);
  ok(t.find(x => x.id === 'AR-03').row === 'L2-040' && t.find(x => x.id === 'AR-03').kp === 11.297 && t.find(x => x.id === 'AR-01').row === 'L1-020', 'XLG-83 AR-03 tick on L2-040 at KP 11.297, AR-01 on L1-020');
}

// --- XLG-84 KP strip at the cut-off
{
  const k = kpStrip({ lines: S.LINES, shifts: sh, baseline: S.baseline().events, cutoff: S.CUTOFF }), l2 = k[1];
  ok(l2.kp === 10.394 && l2.kpTo === 13.054 && l2.baselineKp === 13.054, 'XLG-84 L2 reads 10.394 of 13.054, baseline mark at 13.054');
  ok(k[0].kp === 6.039 && k[2].kp === 0 && k[3].kp === 0, 'XLG-84 L1 6.039 / 6.039, L3 and L4 0.000');
}

// --- XLG-85 lay log, b/f derived
const log = layLog({ shifts: sh, line: 'L2', jointLen: 12.2, from: day('2025-11-22'), to: day('2025-11-27') });
{
  ok(log.bf.joints === 538 && log.bf.kp === 6.564, 'XLG-85 b/f 21 Nov 24:00: 538 jts, KP 6.564 (derived, not typed)');
  ok(log.toDate.joints === 852 && log.toDate.kp === 10.394, 'XLG-85 L2 reads 852 jts and KP 10.394 at 27 Nov 24:00');
  const last = log.rows[log.rows.length - 1];
  ok(last.kpFrom === 9.882 && last.metres === 512.4 && last.dayJoints === 78 && last.vsPlan === 130 && last.ndt === 43 && last.anchors === 4, 'XLG-85 27 Nov 12-24: KP 9.882 to 10.394, 42 x 12.2 = 512.4 m, day 78 = 130 %, NDT 43, 4 anchors');
  ok(log.rows[1].vsPlan === 87 && log.rows[5].laid === 0, 'XLG-85 22 Nov day 52 = 87 %, 24 Nov 12-24 0 joints');
}

// --- XLG-86 close-out, repairs, threshold
const close = closeOut({ lines: S.LINES, shifts: sh, layHours: { L1: 396, L2: 547.2, L3: 184.8, L4: 322 } });
{
  const [a, b, c, d] = close.rows, T = close.total;
  ok(T.repairs === 47 && T.joints === 2602 && T.repairRate === 1.8 && !T.red, 'XLG-86 total 47 / 2,602 = 1.8 %');
  ok(a.repairRate === 2.8 && a.red && !b.red && !c.red && !d.red, 'XLG-86 L1 at 2.8 % turns red (threshold 2.5 %), L2-L4 not');
  ok([a, b, c, d].map(r => r.perDay).join() === '30,47,44,52' && T.layDays === 60.4 && T.perDay === 43, 'XLG-86 j/d 30 / 47 / 44 / 52, total 60.4 lay days, 43 j/d');
  ok(T.ndt === 2649 && T.anchors === 417 && [a, b, c, d].map(r => r.peak).join() === '44,78,66,71' && T.metres === 31744, 'XLG-86 NDT 2,649, anchors 417, peaks 44 / 78 / 66 / 71, 31,744 m');
  ok(repairList(sh, 'L2', S.repairCause('L2')).slice(-1)[0].joint === 838 && repairList(sh, 'L2').length === 15, 'XLG-86 L2 repair list: 15, last joint 838');
}

// --- XLG-87 lay rate panel of 27 Nov
{
  const r = dayRate({ shifts: sh, line: 'L2', day: day('2025-11-27'), timeLog: S.timeLog(), cycles: S.jointCycles() });
  ok(r.joints === 78 && r.ofPlan === 130 && r.ofTarget === 98, 'XLG-87 27 Nov 78 j/d, 130 % of 60, 98 % of 80');
  ok(r.prodH === 22.4 && r.perHour === 3.48 && r.cycleMedian === 18 && r.cycleRows === 78, 'XLG-87 22.4 production hours, 3.48 j/h, joint cycle median 18 min of 78 rows');
}

// --- XLG-88 PLV logbook: standby code on a 0-joint shift, versioned quantity
{
  const zero = sh.find(s => s.line === 'L2' && s.day === day('2025-11-24') && s.shift === 1);
  ok(zero.joints === 0 && !postShift(zero).posted && postShift(zero).options.join() === 'W,CS,CTS,MDT', 'XLG-88 24 Nov 12-24, 0 joints: no post without a standby code');
  ok(postShift(zero, 'CTS').posted && postShift(zero, 'CTS').row.standby === 'CTS' && !postShift(zero, 'XX').posted, 'XLG-88 posts with CTS, refuses an unknown code');
  ok(lineQty(L2, day('2025-11-13')) === 1080 && lineQty(L2, day('2025-11-14')) === 1070, 'XLG-88 L2 quantity 1,080 to 1,070 on 14 Nov');
}

// --- XLG-89 pipe tally and heat search
const P = S.pipes(), rows = tallyRows(P.joints, 12.2);
{
  const j = rows.find(r => r.line === 'L2' && r.joint === 852);
  ok(j.pipe === 'SH03-0264' && j.heat === 'H-41826' && j.cum === 10.394 && j.kp === 10.394 && j.len === 12.206, 'XLG-89 joint 852: SH03-0264, H-41826, 12.206 m, cum tally 10.394, KP 10.394');
  const h = heatSearch({ rows, rejected: P.rejected, repairs: [{ line: 'L2', joint: 838 }] }, 'H-41825');
  ok(h.laid === 10 && h.rejected.length === 1 && h.rejected[0].pipe === 'SH03-R2' && h.from.joint === 838 && h.to.joint === 847 && h.from.kp === 10.224 && h.to.kp === 10.333 && h.repairs.length === 1, 'XLG-89 H-41825: 10 laid (838-847, KP 10.224 to 10.333) + 1 rejected, repair on 838');
}

// --- XLG-90 cargo and shipments
const cg = cargo({ shipments: S.shipments(), rows, lineJoints });
{
  const s1 = cg.rows[0];
  ok(s1.laid + s1.rejected + s1.returned === 520 && s1.balanced && s1.state === 'closed', 'XLG-90 SH-01 balances: 495 + 6 + 19 = 520, closed');
  ok(cg.toDate === 92.9 && cg.planned === 95.8 && cg.arrived === 1450 && cg.laid === 1347, 'XLG-90 utilisation 1,347 / 1,450 = 92.9 % to date, 2,602 / 2,715 = 95.8 % planned');
  ok(cg.rows[2].deck === 74 && cg.rows[2].state === 'in use' && cg.rows[3].state === 'late' && cg.unbalanced.length === 0, 'XLG-90 SH-03 74 on deck in use, SH-04 late (ETA 27 Nov to 30 Nov)');
  const bad = cargo({ shipments: [{ ...S.shipments()[0], shipped: 521 }], rows, lineJoints });
  ok(bad.unbalanced.join() === 'SH-01', 'XLG-90 a shipment that does not balance is flagged');
}

// --- XLG-91 pipe on board and MOM
{
  const w = pipeOnBoard({ cutoff: S.CUTOFF, onDeck: 74, rate: roll.rate, lastJoint: 852, jointLen: 12.2, next: { id: 'SH-04', eta: m('2025-11-30 16:00') }, owner: 'Operator B', code: 'S>CS' });
  ok(fmt(w.stockOut) === '29 Nov 12:00' && w.joint === 926 && w.kp === 11.297 && w.gapH === 28 && w.days === 1.5 && w.owner === 'Operator B', 'XLG-91 stock-out 29 Nov 12:00 at joint 926, KP 11.297, 28 h gap to SH-04, owner Operator B');
  ok(pipeOnBoard({ cutoff: S.CUTOFF, onDeck: 300, rate: 49, lastJoint: 852, jointLen: 12.2, next: { id: 'SH-04', eta: m('2025-11-30 16:00') } }) === null, 'XLG-91 no warning when the pipe on deck lasts');
  const toArrive = cg.rows.filter(s => s.arrived == null).reduce((a, s) => a + s.shipped, 0), mm = mom({ lineJoints, laid: cg.laid, onDeck: cg.deck, toArrive, rejected: cg.rejected, returned: cg.returned });
  ok(mm.welds === 1347 && mm.remaining === 1255 && mm.onBoard === 74 && mm.toArrive === 1265 && mm.rejected === 10 && mm.returned === 19, 'XLG-91 MOM 1,347 / 1,255, on board 74 / to arrive 1,265, rejected 10 / returned 19');
}

// --- XLG-92 crossings
{
  const c = crossingRegister({ crossings: S.crossings(), lines: S.LINES, nextNcr: S.NCR_NEXT }), x2 = c.rows[1];
  ok(x2.kpLaid === 6.417 && x2.status === 'NCR-07' && c.ncrs.length === 1 && c.punch[0].cls === 'A', 'XLG-92 CX-02 296 of 300 mm opens NCR-07 and an A punch item, KP 6.417 from Lay Log joint 526');
  ok(c.rows[2].kpLaid === 9.882 && c.rows.filter(r => r.status === 'closed').length === 5 && c.rows.every(r => r.sub), 'XLG-92 CX-03 KP 9.882 (joint 810), 5 closed, SubCode on every row');
}

// --- XLG-93 A&R log
{
  const a = arLog(S.arEvents()), a3 = a.rows[2];
  ok(a.events === 4 && a.hours === 81.6 && a.weather === 26.5 && a.client === 31.6 && a.own === 23.5, 'XLG-93 4 events 81.6 h: weather 26.5, client 31.6, own equipment 23.5');
  ok(a3.party === 'Operator B' && a3.agreed && a3.hours === 31.6 && !a3.critical, 'XLG-93 AR-03 books to Operator B, agreed, 31.6 h');
  ok(throws(() => arLog([{ ...S.arEvents()[0], code: 'ZZ' }]), /code/), 'XLG-93 an unknown standby code is refused');
}

// --- XLG-94 heads against the box
{
  const h = headBox(S.heads()), l3 = h.rows.find(r => r.line === 'L3' && r.end === 'end');
  ok(h.inBox === 7 && !l3.inBox && l3.outside === 2, 'XLG-94 7 of 8 heads in the box, L3 end +12 m reads out, 2 m outside');
  ok(h.proposals.length === 1 && h.proposals[0].text === 'S-03B metrology to DSV Petrel book' && h.proposals[0].edits.length === 0, 'XLG-94 sends S-03B metrology as a proposal, no edit');
}

// --- XLG-95 deliverables, punch, handover
{
  const h = handover({ deliverables: S.deliverables(), punch: S.punch(), effective: day('2026-01-06') });
  ok(h.issued === 6 && h.due === 3, 'XLG-95 deliverables 6 issued / 3 due');
  ok(h.certificate.effective === day('2026-01-06') && h.certificate.carries.join() === 'PL-10,PL-11,PL-12' && h.openA === 1 && h.openB === 2 && h.closed === 9, 'XLG-95 handover effective 06 Jan carries the 3 open items (A 1, B 2), closed 9 of 12');
}

// --- XLG-96 tiles; XLG-99 vessel time
const time = vesselTimePlv(S.timeLog());
{
  const t = plvTiles({ close: close.total, time, weatherH: time.causes.find(c => c.k === 'Weather').h, jointLen: 12.2 }), v = (id) => t.find(x => x.id === id).value;
  ok(v('laid') === '31.74 km' && v('perDay') === '43 j/d' && v('perHour') === '1.79 j/h' && v('kmDay') === '0.53 km/d' && v('repair') === '1.8 %', 'XLG-96 tiles 31.74 km, 43 j/d, 1.79 j/h, 0.53 km/d, 1.8 %');
  ok(v('downtime') === '18.2 %' && t.find(x => x.id === 'downtime').sub.endsWith('weather 1.6 %') && t.every(x => x.readOnly), 'XLG-96 downtime 18.2 % / weather 1.6 %, no tile typed');
  ok(time.total === 2424 && time.rows.map(r => r.h).join() === '1450,245,180,108,441', 'XLG-99 vessel time 2,424 h: lay 1,450, other 245, mob 180, demob 108, downtime 441');
  const pt = Object.fromEntries(time.parties.map(p => [p.k, p.h]));
  ok(pt['Contractor A'] === 193 && pt.subcontractors === 79 && pt['spread vessel'] === 98 && pt['Operator B'] === 32 && pt.weather === 39 && time.causes[0].k === 'AHT Tern anchors', 'XLG-99 downtime 441 h by party: Contractor A 193, subcontractors 79, spread vessel 98, Operator B 32, weather 39');
  const so = signOff(S.signatures());
  ok(so.signed === 3 && so.of === 3 && so.rows.every(r => r.method === 'PAdES'), 'XLG-99 DPR-101 shows 3 PAdES signatures');
  ok(signOff(S.signatures().slice(0, 2)).signed === 2, 'XLG-99 a missing CSR signature reads 2 of 3');
}

// --- XLG-97 S-curve
{
  const w = kmWeights(S.LINES);
  ok(w.rows.map(r => r.pct.toFixed(1)).join() === '19.0,41.1,13.1,26.8', 'XLG-97 line weights 19.0 / 41.1 / 13.1 / 26.8 %');
  const act = S.actual(), base = S.baseline().events;
  ok(progressAt({ lines: S.LINES, events: act }, S.CUTOFF) === 45.8 && progressAt({ lines: S.LINES, events: base }, S.CUTOFF) === 81.1, 'XLG-97 27 Nov: 45.8 % actual against 81.1 % planned');
  const c = sCurve({ lines: S.LINES, actual: act, baseline: base, points: [S.MOB, S.CUTOFF, S.CLOSE] }), end = c[c.length - 1];
  ok(end.actual === 100 && end.planned === 100 && c[0].actual === 0, 'XLG-97 actual and baseline both reach 100 %');
}

// --- XLG-98 forecast history
{
  const f = forecastHistory({ kept: S.FORECASTS, current: { at: S.CUTOFF / DAY - 1, rate: roll.rate, end: Math.floor(sc[1].end / DAY) }, baselineEnd: S.BASELINE_END, actualEnd: S.ACTUAL_END });
  ok(f.rows.length === 5 && f.rows[2].rate === 49.1 && fmtDay(f.rows[2].end * DAY) === '31 Dec' && f.rows[1].rate === 25.1 && fmtDay(f.rows[1].end * DAY) === '04 Feb', 'XLG-98 27 Nov reads 31 Dec at 49.1, kept 14 Nov 25.1 to 04 Feb');
  ok(fmtDay(f.baselineEnd * DAY) === '03 Dec' && fmtDay(f.actualEnd * DAY) === '06 Jan' && f.actualVs === 34 && f.rows[2].vsBaseline === 28, 'XLG-98 against baseline 03 Dec and actual 06 Jan (+34 d), 27 Nov +28 d');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
