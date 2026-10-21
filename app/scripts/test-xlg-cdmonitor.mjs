// XLG-175..178 time to CD per schedule (src/analysis/xlg/cdMonitor.js) on the synthetic PFCC contract: days left, time used against progress,
// countdown bands, forecast and float per source with the driver, the driving path with drag, the interfaces. Hand-computed from board 63.
import { PFCC } from '../src/analysis/xlg/contractDemo.js';
import { defaultDriver } from '../src/analysis/xlg/cdRegister.js';
import * as E from '../src/engine/engine.js';
import { withOpenSchedule, liveTarget, livePath, driverOf } from '../src/workspace/logic/xlgContract.js';
import { monitorRows, sourceSpread, drivingPath, interfaces } from '../src/analysis/xlg/cdMonitor.js';

let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) { pass++; console.log('PASS  ' + msg); } else { fail++; console.log('FAIL  ' + msg); } };
const throws = (fn, re) => { try { fn(); return false; } catch (e) { return re.test(e.message); } };
const eq = (a, b, msg) => ok(JSON.stringify(a) === JSON.stringify(b), `${msg}: ${JSON.stringify(a)}${JSON.stringify(a) === JSON.stringify(b) ? '' : ' (want ' + JSON.stringify(b) + ')'}`);
const pct = (x) => Math.round(x * 100);

// --- XLG-175
const m = monitorRows(PFCC), r = (k, mm = m) => mm.rows.find((x) => x.key === k);
eq([m.driver, m.dataDate, m.rows.length], ['p6', '2026-09-14', 8], '8 open CDs, driver P6 R14, data date 14 Sep 2026');
eq([r('F#2/CD2').left, pct(r('F#2/CD2').used), pct(r('F#2/CD2').progress), r('F#2/CD2').band, r('F#2/CD2').start], [189, 68, 44, '>90', '2025-08-12'], 'F#2 CD2 189 d left, 68 % used against 44 % progress');
eq([r('E#5/CD2').left, r('E#5/CD2').band, pct(r('E#5/CD2').used)], [-45, 'overdue', 109], 'E#5 CD2 -45 overdue, 109 % used');
eq(m.rows.map((x) => x.left), [-45, -13, 157, 175, 179, 189, 216, 248], 'days left per open CD');
eq(m.rows.map((x) => pct(x.used)), [109, 103, 73, 71, 69, 68, 63, 60], 'time used per open CD');
eq(m.rows.map((x) => x.band), ['overdue', 'overdue', '>90', '>90', '>90', '>90', '>90', '>90'], 'bands');

// --- XLG-176
eq(r('F#2/CD2').forecasts.map((f) => [f.label, f.finish, f.float]), [['P6 R14', '2027-03-26', -4], ['Spider', '2027-03-28', -6], ['Excel', '2027-03-24', -2], ['AIRL', '2027-04-01', -10]], 'F#2 CD2 per source 26 / 28 / 24 Mar / 01 Apr 2027, float -4 / -6 / -2 / -10');
eq(m.rows.map((x) => x.float), [-53, -18, 6, 3, 2, -4, 3, 6], 'float column under the P6 driver');
const ma = monitorRows(PFCC, { driver: 'airl' });
eq(ma.rows.map((x) => x.float), [-58, -22, -3, -4, -4, -10, -4, -1], 'changing the driver to AIRL rewrites the Float column');
const late = { ...PFCC, sources: PFCC.sources.map((s) => (s.id === 'spider' ? { ...s, dataDate: '2026-09-21' } : s)) };
eq([monitorRows(late, { driver: 'spider' }).rows.find((x) => x.key === 'F#2/CD2').left, monitorRows(late).rows.find((x) => x.key === 'F#2/CD2').left], [182, 189], 'a driver with another data date rewrites the Left column');
eq(monitorRows(PFCC, { forecasts: { 'F#2/CD2': '2027-03-19' } }).rows.find((x) => x.key === 'F#2/CD2').float, 3, 'the open schedule forecast fills the driver column');
eq(sourceSpread(m.rows).slice(0, 3), [{ key: 'E#5/CD2', earliest: '2026-09-20', latest: '2026-09-27', spread: 7 }, { key: 'E#6/CD2', earliest: '2026-09-18', latest: '2026-09-23', spread: 5 }, { key: 'F#1/CD1', earliest: '2027-02-10', latest: '2027-02-21', spread: 11 }], 'spread between sources');
ok(throws(() => monitorRows(PFCC, { driver: 'msp' }), /unknown source/), 'unknown driver refused');

// --- XLG-177
const path = drivingPath(PFCC.paths['F#2/CD2'], 'A3360');
eq(path.map((a) => a.id), ['A3360', 'A3340', 'A3320', 'V-C17', 'A3240', 'A3220', 'A3200'], 'HUC PC-33 back to PC-32 fabrication (piping PC-33 is not driving)');
eq([path.every((a) => a.tf === -4), path.map((a) => a.drag)], [true, [4, 3, 2, 1, 2, 1, 3]], 'TF -4 on each, drag 4 3 2 1 2 1 3');
ok(throws(() => drivingPath([{ id: 'A', finish: '2027-01-01', preds: ['B'] }, { id: 'B', finish: '2026-12-01', preds: ['A'] }], 'A'), /logic loop/), 'a logic loop is refused');
ok(throws(() => drivingPath([], 'X'), /unknown activity/), 'unknown target refused');

// --- XLG-178
const I = interfaces(PFCC);
eq([I.interchange.cd, I.interchange.rftDue, I.interchange.forecast, I.interchange.margin], ['2027-04-24', '2027-05-12', '2027-05-06', 6], 'interchange CD 24 Apr 2027, RFT 12 May 2027 vs 06 May: 6 d margin');
eq([I.storage.freeEnd, I.storage.loadOut, I.storage.paid], ['2026-11-27', '2027-02-05', 70], 'PC-34 storage: free to 27 Nov 2026, load-out 05 Feb 2027, 70 d paid');
eq([I.seasonal.cds.filter((c) => c.inside).map((c) => c.key), I.seasonal.status, I.seasonal.clause], [['F#1/CD1'], 'draft', 'ExC4-20'], 'F#1 CD1 18 Feb 2027 inside 01 Nov-28 Feb, draft, ExC4-20');
eq(interfaces(PFCC, { driver: 'airl' }).interchange.margin, 1, 'the margin follows the driver');

// the open schedule as one more source and the live path into a mapped milestone (workspace/logic/xlgContract.js) on the engine's drag fig1
const fig1 = E.buildDragFig1(), cpm1 = E.solveCPM(fig1), mapped = { ...PFCC, cds: { ...PFCC.cds, 'F#2/CD2': { ...PFCC.cds['F#2/CD2'], maps: { p6: 'C', spider: 'x' } } } };
const live = withOpenSchedule(mapped, fig1, cpm1, '2027-03-01', { label: 'Open schedule', stamp: 'day grid' });
eq([live.sources.length, live.sources[4].id, live.forecasts['F#2/CD2'].open, liveTarget(live, fig1, 'F#2/CD2')], [5, 'open', '2027-03-10', 'C'], 'a CD milestone mapped to activity C takes its finish (day 10) as source open');
eq(withOpenSchedule(PFCC, fig1, cpm1, '2027-03-01', {}), PFCC, 'no mapped milestone: the contract as it was');
eq(monitorRows(live, { driver: 'open' }).rows.find((x) => x.key === 'F#2/CD2').float, 12, 'driver open: F#2 CD2 float 22 Mar - 10 Mar = 12');
eq(livePath(E, fig1, cpm1, '2027-03-01', 'C').map((a) => [a.id, a.drag]), [['C', 2], ['B', 5], ['A', 3]], 'live path C <- B <- A with drag to C (B 5, not the project drag 3)');
eq([driverOf(live, { driver: 'open' }), driverOf(PFCC, { driver: 'open' }), driverOf(PFCC, {})], ['open', defaultDriver(PFCC), defaultDriver(PFCC)], 'saved driver kept only while the contract has that source, else the default (F130 / F131 / F132 agree)');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
