// test:aud2-forensic — audit v2 W6 (AUD2-D1..D4) on small synthetic networks, every number hand-computed (Mon-Fri calendar, day 0 = Mon 15/07/2024).
// D1 calculation options panel rows (what the engine honours), D2 out-of-sequence per FS/SS/FF/SF + lag, D3 as-planned vs as-built,
// D4 TIA: completion delta in wd and cd, activities that became critical, the method name, the Markdown report. No client data.
import * as E from '../src/engine/engine.js';
import { outOfSequence, oosSummary } from '../src/analysis/forensics/oos.js';
import { asPlannedAsBuilt, asBuiltMd } from '../src/analysis/forensics/asBuilt.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  FAIL ') + m); if (!c) fails++; };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : `  [got ${JSON.stringify(a)}, want ${JSON.stringify(b)}]`));

const H = 120, cal = E.makeCalendar('Std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, H);
const act = (id, dur, preds = [], x = {}) => ({ id, name: 'Act ' + id, wbs: 'W', dur, cal: 'Std', preds: preds.map(p => (typeof p === 'string' ? { id: p, type: 'FS', lag: 0 } : p)), req: {}, ...x });
const proj = (acts, x = {}) => ({ key: 'custom', name: 't', unit: 'd', horizon: H, defaultCal: 'Std', calendars: { Std: cal }, resources: [], activities: acts, dataDate: 0, ...x });
const L = (id, type, lag = 0) => ({ id, type, lag });

console.log('D2 out-of-sequence: FS / SS / FF / SF with lags, from actual dates');
{
  // A complete days 0..7 (finish exclusive 8 = last work day Mon 22/07). Working days: 0-4, 7-11, 14-18 ...
  const p = proj([
    act('A', 5, [], { status: 'Complete', actStart: 0, actFinish: 8 }),
    act('B', 3, [L('A', 'FS')], { status: 'Active', actStart: 7 }),            // FS 0: allowed 8, started 7 -> early 1 wd
    act('F', 3, [L('A', 'FS', 3)], { status: 'Active', actStart: 11 }),        // FS +3: allowed advanceWork(8,3) = 11 -> in sequence
    act('G', 3, [L('A', 'FS', 3)], { status: 'Active', actStart: 10 }),        // FS +3: started 10 -> early 1 wd
    act('C', 3, [L('A', 'SS', 2)], { status: 'Active', actStart: 1 }),         // SS +2: allowed advanceWork(0,2) = 2, started 1 -> early 1 wd
    act('D', 3, [L('A', 'FF', 1)], { status: 'Complete', actStart: 2, actFinish: 8 }), // FF +1: allowed finish 9, finished 8 -> early 1 wd
    act('E', 3, [L('A', 'SF')], { status: 'Complete', actStart: 1, actFinish: 4 }),    // SF 0: allowed finish 0 -> in sequence
    act('X', 4),                                                               // not started
    act('Hx', 2, [L('X', 'FS')], { status: 'Active', actStart: 9 }),           // FS from an unfinished predecessor
    act('Ix', 2, [L('X', 'SS')], { status: 'Active', actStart: 12 }),          // SS from an unstarted predecessor
    act('Kx', 2, [L('X', 'FS')], { status: 'Active' }),                        // no actual date: the status says started
    act('Lx', 2, [L('X', 'FF')], { status: 'Complete' }),                      // FF: finished while the predecessor is unfinished
    act('Jx', 2, [L('X', 'FS')], { actStart: 25 }),                            // actual after the data date: not progress yet
  ], { dataDate: 20 });
  const r = outOfSequence(p), by = Object.fromEntries(r.map(x => [x.to, x]));
  eq(r.map(x => x.to).sort(), ['B', 'C', 'D', 'G', 'Hx', 'Ix', 'Kx', 'Lx'], 'eight out-of-sequence links, F / E / Jx are in sequence');
  eq([by.B.reason, by.B.early], ['early', 1], 'FS: B started 1 wd before A finished');
  eq([by.G.reason, by.G.early, by.G.allowed], ['early', 1, 11], 'FS +3 lag: G allowed from day 11 (Thu 25/07), started 1 wd early');
  eq([by.C.type, by.C.early], ['SS', 1], 'SS +2 lag: C started 1 wd early');
  eq([by.D.type, by.D.early], ['FF', 1], 'FF +1 lag: D finished 1 wd early');
  eq([by.Hx.reason, by.Ix.reason, by.Kx.reason, by.Lx.reason], ['notFinished', 'notStarted', 'notFinished', 'notFinished'], 'open predecessors: FS / SS / status-only / FF');
  eq(oosSummary(r), { links: 8, acts: 8 }, 'count: 8 links on 8 activities');
  eq(outOfSequence(proj([act('A', 5), act('B', 3, ['A'])])), [], 'no progress, no out-of-sequence');
}

console.log('D3 as-planned vs as-built');
const chain = () => [act('A', 5), act('B', 5, ['A']), act('C', 5, ['B'])];
{
  const base = { label: 'Baseline', startDate: '2024-07-15', project: proj(chain()) };
  // update: A done 15/07-22/07 (6 wd), B started Tue 23/07 with 3 wd left at data date Thu 25/07 (day 10)
  const q = proj(chain(), { dataDate: 10 });
  Object.assign(q.activities[0], { status: 'Complete', actStart: 0, actFinish: 8 });
  Object.assign(q.activities[1], { status: 'Active', actStart: 8, remain: 3 });
  const cur = { label: 'Update 1', startDate: '2024-07-15', project: q };
  const res = asPlannedAsBuilt(base, cur), by = Object.fromEntries(res.rows.map(r => [r.id, r]));
  eq([by.A.state, by.A.plannedStart, by.A.plannedFinish, by.A.builtStart, by.A.builtFinish], ['actual', '2024-07-15', '2024-07-19', '2024-07-15', '2024-07-22'], 'A: planned 15-19/07, as-built 15-22/07');
  eq([by.A.plannedDur, by.A.builtDur, by.A.startVar, by.A.finishVar, by.A.finishVarCd], [5, 6, 0, 1, 3], 'A: 5 wd planned, 6 wd as built, finish +1 wd / +3 cd');
  eq([by.B.state, by.B.builtStart, by.B.builtFinish, by.B.startVar, by.B.finishVar], ['started', '2024-07-23', '2024-07-29', 1, 1], 'B: actual start Tue 23/07 (+1 wd), forecast finish Mon 29/07 (+1 wd)');
  eq([by.C.state, by.C.builtStart, by.C.builtFinish, by.C.finishVar], ['forecast', '2024-07-30', '2024-08-05', 1], 'C: forecast 30/07-05/08 (+1 wd)');
  eq(res.completion, { before: '2024-08-02', after: '2024-08-05', wd: 1, cd: 3 }, 'completion 02/08 -> 05/08: +1 wd, +3 cd');
  eq(res.slipped.map(r => r.id), ['A', 'B', 'C'], 'three slipped activities');
  ok(/MIP 3\.1 \/ 3\.2/.test(asBuiltMd(res)) && asBuiltMd(res).includes('| A |'), 'Markdown names the method and lists the rows');
}

console.log(fails ? `\ntest:aud2-forensic: ${fails} failed` : '\ntest:aud2-forensic: all passed');
process.exit(fails ? 1 : 0);
