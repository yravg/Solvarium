// XLG-40..49 the DSV Dashboard and S-curve (src/analysis/xlg/dsvDash.js, boards 31 / 32) on the synthetic book of scripts/xlg-dsv-synth.mjs:
// the weighted step table, snapshots and DPR No., KPI cards and spool counts, the stale-value check and its write plan, the DPR block, the
// planned / actual / forecast curves, the spool count curve, the live log charts and the S-Curve sheet write.
import { weighted, stepTable, dprNo, dashKpis, dprBlock, dprText, dashboardCells, staleCheck, writePlan, periodEnds, plannedCurve, actualCurve,
  forecastCurve, spoolCurve, logCharts, scurveSheet, scurveWrite } from '../src/analysis/xlg/dsvDash.js';
import { register } from '../src/analysis/xlg/dsvRegisters.js';
import { deriveLog } from '../src/analysis/xlg/dsvLog.js';
import { tmin, fmtMin } from '../src/analysis/xlg/dsvTime.js';
import { dsvSteps, dsvSpools, dsvLog, SEALINES, CUTOFFS, PUNCH, DATA_DATE, PREV_DATE, SNAPSHOT_PCT, dsvDashSheet } from './xlg-dsv-synth.mjs';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const r1 = (x) => Math.round(x * 10) / 10;

const steps = dsvSteps(), spools = dsvSpools(steps), reg = register(spools, steps);
const L = dsvLog(), D = deriveLog(L.rows, { end: L.end }), cat = new Map(L.lookup.map((t) => [t.type, t.category])), catOf = (t) => cat.get(t);

// ---- XLG-40 computed step table, weighted block and overall %
const T = stepTable(steps, SEALINES);
ok(steps.length === 58 && T.total.weight === 92.5, '58 spool steps, 92.5 planned work days');
const blk = (id) => T.blocks.find((b) => b.sealine === id);
ok([['SL-01', 18.5, 100], ['SL-02', 21, 100], ['SL-03', 17.5, 96], ['SL-04', 22, 84.1], ['SL-05', 13.5, 71]].every(([id, w, p]) => blk(id).weight === w && r1(blk(id).pct) === p),
  'blocks 18.5 / 21 / 17.5 / 22 / 13.5 d at 100 / 100 / 96 / 84.1 / 71 %');
ok(r1(T.total.pct) === 91.2 && T.blocks.reduce((a, b) => a + Math.round(b.overall * 100), 0) / 100 === 91.22, 'T20 = 91.2 %, the block overall column adds to 91.22');
ok(weighted([{ weight: 1, p: 100 }, { weight: 3, p: 0 }], (s) => s.p) === 25 && weighted([], (s) => s.p) === 0, 'one weighting function, empty = 0');
const s8 = blk('SL-04').steps.find((s) => s.code === 'Step-8'), rm1 = blk('SL-04').steps[0], fin = blk('SL-04').steps.at(-1);
ok(Math.round(rm1.days * 100) / 100 === 0.83 && Math.round(rm1.overall * 100) / 100 === 1.08, 'Remove-1 0.83 d, overall 1.08');
ok(s8.completeFc && !s8.startFc && fin.startFc && fin.shutdown === 'PLEM-B SD', 'forecast dates marked fc, shutdown tag kept');

// ---- XLG-41 snapshots and DPR No.
ok(s8.prev === 50 && s8.today === 30 && s8.cum === 80, 'Step-8 shows 50 + 30 = 80 %');
ok(dprNo(DATA_DATE, D[0].start) === 113, 'DPR 113 from the data date');
ok(dprNo(tmin('2025-10-25 18:00'), D[0].start) === 1, 'the first log day is DPR 1');

// ---- XLG-42 KPI cards and spool counts
const cur = CUTOFFS.at(-1), prev = CUTOFFS.at(-2);
const K = dashKpis({ table: T, cutoff: cur, prevCutoff: prev, derived: D, catOf, logEnd: L.end });
ok(r1(K.complete) === 91.2 && K.rows.join('/') === '188/205' && r1(K.deltaPts) === 4.6, '91.2 %, 188 / 205 rows, +4.6 pts vs 10-Feb');
ok(fmtMin(K.finish) === '28-Feb 10:00' && K.finishDeltaD === 1, 'finish 28-Feb 10:00, +1 d');
ok(K.campaignDays === 127 && K.loggedDays === 114, 'campaign 127 d, 114 logged');
ok(K.totalMin === 2736 * 60 && K.operational.min === 1890 * 60 && r1(K.operational.pct) === 69.1, 'Operational 69.1 % (1,890 of 2,736 h)');
ok(K.weather.min === 312 * 60 && r1(K.weather.pct) === 11.4 && r1(K.weather.days) === 13, 'Weather 312 h, 11.4 %, 13.0 d');
ok(K.standby[0] === 236 * 60 && K.standby[1] === 98 * 60, 'Standby 236 + 98 h');
ok(reg.total.scope === 30 && reg.total.done === 26, 'spool counts come from the register (30 / 26)');

// ---- XLG-44 (first half) DPR block from the book
const P = dprBlock({ derived: D, catOf, table: T, punch: PUNCH, dataDate: DATA_DATE, dueBy: tmin('2026-02-22') });
ok(P.past.byCat.get('Operational') === 19.5 * 60 && P.past.byCat.get('Weather') === 4.5 * 60, 'past 24 h: Operational 19.5 h, Weather 4.5 h');
ok(P.past.mover.code === 'Step-8' && P.past.mover.sealine === 'SL-04', 'the largest move is Step-8');
ok(P.next.some((s) => s.code === 'Step-8' && s.sealine === 'SL-04') && P.lookahead.some((s) => s.sealine === 'SL-05' && s.code === 'Step-9'), 'next 24 h and lookahead read the Gantt');
ok(P.concerns.open === 5 && P.concerns.dueBy.join() === 'P-01,P-03', 'concerns: 5 open punch items, 2 due by 22-Feb');
const txt = dprText(P);
ok(txt[0] === 'Logbook: Operational 19.5 h, Weather 4.5 h; Step-8 50 to 80%' && /5 open, 2 due/.test(txt[3]), 'DPR texts');

// ---- XLG-43 stale-value check
const cells = dashboardCells({ table: T, register: reg, kpis: K, dpr: P, dataDate: DATA_DATE });
const sheet = dsvDashSheet(steps);
const S = staleCheck(sheet, cells);
const topics = Object.fromEntries(S.findings.map((f) => [f.topic, f.cells.map((c) => c.ref)]));
ok(S.findings.length === 5 && S.findings.reduce((a, f) => a + f.cells.length, 0) === 14, '5 findings over 14 cells');
ok(topics.today.join() === 'M2,AB2' && topics.span.join() === 'AB4' && topics.average.join() === 'R21' && topics.counts.join() === 'AF8', 'TODAY()-1 + DPR 114, span text, nested AVERAGE, Receiving 5 / 6');
ok(topics.dates.length === 9 && topics.dates.includes('M12') && topics.dates.includes('N15') && !topics.dates.includes('N8') && !topics.dates.includes('M13'), '9 dates over 1 h (M12, N15); 30 and 60 min are not flagged');
const m12 = S.findings.find((f) => f.topic === 'dates').cells.find((c) => c.ref === 'M12');
ok(m12.computed - m12.typed === 600, 'M12 typed 10 h early');
const avg = S.findings.find((f) => f.topic === 'average').cells[0];
ok(avg.typed.startsWith('=AVERAGE(AVERAGE') && r1(avg.computed) === 84.1, 'R21 sheet 86.0 vs 84.1 weighted');
ok(cells.find((c) => c.ref === 'AB4').v === '25-Oct-2025 to 28-Feb-2026 (127 Days)', 'span text from the first log day to the forecast finish');

// ---- XLG-44 write-back
const ops = writePlan(sheet, cells);
ok(ops.length === 64, 'Write changes 64 cells');
ok(ops.every((o) => o.op === 'set' || o.op === 'note'), 'values and notes only: no row, CF, column or chart op');
const staleRefs = new Set(S.findings.flatMap((f) => f.cells.map((c) => c.ref)));
ok(ops.filter((o) => o.note).length === 14 && ops.filter((o) => o.note).every((o) => staleRefs.has(o.ref) && /typed/.test(o.note)), 'Use computed rewrites only the 14 stale cells, each keeps its typed value as a note');
ok(S.fills.length === 50 && ops.filter((o) => o.ref === 'R17' || o.ref === 'S17').map((o) => o.v).join() === '50,30', 'fills: 22 Prev / Today, 24 spool counts, 4 DPR cells');
const keep = writePlan(sheet, cells, { decisions: { dates: 'keep' } });
ok(keep.filter((o) => o.op === 'note').length === 9 && keep.find((o) => o.ref === 'M12').op === 'note', 'Keep typed adds a note and leaves the value');
ok(writePlan(new Map([...sheet, ...ops.filter((o) => o.op === 'set').map((o) => [o.ref, { v: o.v }])]), cells).length === 0, 'after the write nothing is stale or empty');

// ---- XLG-45 planned curve from the baseline cut-off
const E = periodEnds({ firstDay: D[0].start, dataDate: DATA_DATE, finish: cur.finish });
ok(E.map((e) => e.label).join() === '30-Nov,31-Dec,31-Jan,14-Feb,28-Feb' && E[3].kind === 'data' && E[4].kind === 'forecast', 'period ends follow the data date: 30-Nov .. 14-Feb, 28-Feb forecast');
const PL = plannedCurve(steps, E);
ok(PL.map(r1).join() === '18,58.5,92,97.1,100', 'planned 18.0 / 58.5 / 92.0 / 97.1 / 100');
ok(fmtMin(Math.max(...steps.map((s) => s.pFinish))) === '22-Feb 19:00', 'baseline finish 22-Feb 19:00');
ok(plannedCurve(steps.map(({ pStart, pFinish, ...s }) => s), E) === null && plannedCurve([], E) === null, 'no baseline: no planned curve');

// ---- XLG-46 actual and forecast
const pts = [{ at: D[0].start, pct: 0 }, ...CUTOFFS.slice(0, 10).map((c, k) => ({ at: c.dataDate, pct: SNAPSHOT_PCT[k] })),
  { at: PREV_DATE, pct: T.total.prevPct }, { at: DATA_DATE, pct: T.total.pct }];
const AC = actualCurve(pts, E, DATA_DATE);
ok(AC.slice(0, 4).map(r1).join() === '14.1,60,86.4,91.2' && AC[4] === null, 'actual 14.1 / 60.0 / 86.4 / 91.2, none after the data date');
const FC = forecastCurve(steps, E, DATA_DATE);
ok(FC[0] === null && r1(FC[3]) === 91.2 && FC[4] === 100, 'forecast 91.2 at the data date, 100 at the end');
ok(forecastCurve(steps, [{ at: cur.finish }], DATA_DATE)[0] === 100 && forecastCurve(steps, [{ at: cur.finish - 60 }], DATA_DATE)[0] < 100, 'the forecast reaches 100 % on 28-Feb 10:00, not before');
ok(r1(r1(AC[3]) - r1(PL[3])) === -5.9 && Math.round((cur.finish - Math.max(...steps.map((s) => s.pFinish))) / 1440) === 6, 'variance -5.9 pts, finish +6 d vs baseline');

// ---- XLG-47 spools completed
const SC = spoolCurve(reg.rows, E, DATA_DATE);
ok(SC.done.slice(0, 4).join() === '4,12,11,3' && SC.forecast === 6 && SC.cum.join() === '4,16,27,30,36', 'spools 4 / 12 / 11 / 3 + 6 forecast, cumulative 4 / 16 / 27 / 30 / 36');
ok(SC.cum[3] === reg.rows.filter((r) => r.status === 'installed' || r.status === 'recovered').length, 'equals installed + recovered in the register');

// ---- XLG-48 log charts, live
const LC = logCharts(D, catOf);
ok(LC.opDays.map(([k, d]) => k + ' ' + d).join() === 'PB-01 11.5,PB-02 14,PB-03 9.5,PB-04 18,PB-05 15.5,PB-06 7,Transit 3.25', 'operational days per platform, transit last');
ok(LC.opDays.reduce((a, [, d]) => a + d, 0) === 78.75 && LC.byCategory.reduce((a, [, m]) => a + m, 0) === 2736 * 60, 'bars add to 78.75 d, the split to 2,736 h');

// ---- XLG-49 the S-Curve sheet
const V = scurveSheet({ ends: E, planned: PL, actual: AC, forecast: FC, spools: SC, baseLabel: '05 Dec', dataLabel: '14 Feb' });
ok(V.length === 10 && V.every((r) => r.length === 6), 'A1:F10');
ok(V[2].slice(1).join() === '18,40.5,33.5,5.1,2.9' && V[4].slice(1, 5).join() === '14.1,45.9,26.4,4.8', 'period % rows');
ok(V[7].slice(1, 5).join() === '-3.9,1.5,-5.6,-5.9' && V[8].slice(1).join() === '4,12,11,3,6' && V[9].slice(1).join() === '4,16,27,30,36', 'variance and spool rows');
const noBase = scurveSheet({ ends: E, planned: null, actual: AC, forecast: FC, spools: SC, baseLabel: '-', dataLabel: '14 Feb' });
ok(noBase[3].slice(1).every((v) => v == null) && noBase[7].slice(1).every((v) => v == null), 'no baseline: planned and variance rows stay empty');
const W = scurveWrite(['DSV-Sch. 14-FEB', 'Dashboard', 'S-Curve'], V);
ok(W[0].op === 'rename' && W[0].to === 'S-Curve (typed)' && W[1].op === 'hide' && W.find((o) => o.op === 'chart').range === 'A2:F10', 'old sheet kept hidden as S-Curve (typed); native chart over A2:F10');
ok(!W.some((o) => /delete/.test(o.op)) && scurveWrite(['Dashboard'], V).length === 2, 'never deletes; a book without the old sheet just gets the new one');
ok(throws(() => scurveWrite(['S-Curve', 'S-Curve (typed)'], V), /already holds/), 'an existing S-Curve (typed) is not overwritten');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
