// test:crash — the time-cost crash engine against hand-worked textbook examples,
// a parallel-path case, the open schedule left untouched, and src/engine/engine.js unchanged.
import { execFileSync } from 'child_process';
import fs from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { engineDiffOutsideFloatFix } from './engineGuard.mjs';
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { crashModel, drivingNet, p6DrivingCheck, cutsAtStep } from '../src/analysis/timecost/crash.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-6) => a != null && b != null && Math.abs(a - b) < e;
const H = 200;
const drivingNetActs = (p) => drivingNet(p, solveCPM(p), 'E').durOn.size;
function mk(acts) {
  const cal = makeCalendar('D7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return { key: 't', name: 't', horizon: H, defaultCal: 'D7', calendars: { D7: cal }, dataDate: 0, resources: [{ id: 'R', cap: 99 }],
    activities: acts.map(([id, dur, preds]) => ({ id, name: id, dur, preds: preds.map(p => ({ id: p, type: 'FS', lag: 0 })), cal: 'D7', req: dur ? { R: 1 } : {} })) };
}
const opt = (act, daysSaved, perDay) => ({ optionId: act, act, mode: 'LINEAR', daysSaved, totalCost: daysSaved * perDay });
// indirect 7 per week = 1 per calendar day, so total = direct + finish day
const inputs = (options) => ({ money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: {}, crashOptions: options });

console.log('textbook example 1 · one path, cheapest activity first');
{
  // S → A(4) → C(5) → E. Normal: 9 days, direct 100, total 109.
  // A: 2 days at 2/day. C: 1 day at 0.5/day.
  // Hand-worked: step 1 cuts C (0.5) → 8 d, 100.5 + 8 = 108.5;
  //              step 2 cuts A (2)   → 7 d, 102.5 + 7 = 109.5;
  //              step 3 cuts A (2)   → 6 d, 104.5 + 6 = 110.5; then fully crashed.
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  const m = crashModel(p, inputs([opt('A', 2, 2), opt('C', 1, 0.5)]), { normalDirect: 100, coverage: 'full' });
  const st = m.run(m.start()), L = st.log;
  ok(L[0].end === 9 && near(L[0].total, 109), 'normal point: 9 days, total 109');
  ok(L.length === 4, 'three crash steps, then stop (got ' + (L.length - 1) + ')');
  ok(L[1].acts.join() === 'C' && near(L[1].cost, 0.5) && L[1].end === 8 && near(L[1].total, 108.5), 'step 1 cuts C for 0.5 → 8 d, total 108.5');
  ok(L[2].acts.join() === 'A' && near(L[2].cost, 2) && L[2].end === 7 && near(L[2].total, 109.5), 'step 2 cuts A for 2 → 7 d, total 109.5');
  ok(L[3].acts.join() === 'A' && L[3].end === 6 && near(L[3].total, 110.5), 'step 3 cuts A again → 6 d, total 110.5');
  ok(/fully crashed/.test(st.stop), 'curve stops when nothing on the critical path can be shortened');
  const lc = m.leastCost(L);
  ok(lc && lc.end === 8 && near(lc.total, 108.5), 'least cost is step 1 (8 d, 108.5); least duration is the last row (6 d)');
}

console.log('textbook example 2 · two parallel paths, the pair is cut together');
{
  // Path 1: A(4) → C(5) = 9 d. Path 2: B(7) = 7 d. Normal total 100 + 9 = 109.
  // A: 2 days at 2/day. B: 3 days at 3/day. C: 2 days at 0.5/day.
  // Hand-worked: steps 1–2 cut C (0.5 each) → 7 d, totals 108.5, 108 (both paths now critical);
  //              step 3 cuts the pair A+B (5) → 6 d, total 112; step 4 A+B again → 5 d, total 116; A is spent, stop.
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['B', 7, ['S']], ['E', 0, ['C', 'B']]]);
  const before = JSON.stringify(p);
  const m = crashModel(p, inputs([opt('A', 2, 2), opt('B', 3, 3), opt('C', 2, 0.5)]), { normalDirect: 100, coverage: 'full' });
  const st = m.run(m.start()), L = st.log;
  ok(L.length === 5, 'four crash steps (got ' + (L.length - 1) + ')');
  ok(L[1].acts.join() === 'C' && L[2].acts.join() === 'C' && L[2].end === 7 && near(L[2].total, 108), 'steps 1–2 cut C → 7 d, total 108');
  ok(L[3].acts.slice().sort().join() === 'A,B' && near(L[3].cost, 5) && L[3].end === 6 && near(L[3].total, 112), 'step 3 cuts the pair A+B for 5 → 6 d, total 112');
  ok(L[4].acts.slice().sort().join() === 'A,B' && L[4].end === 5 && near(L[4].total, 116), 'step 4 cuts A+B again → 5 d, total 116');
  ok(L.slice(1).every((r, i) => r.end < L[i].end), 'the finish never gets later from one row to the next');
  const lc = m.leastCost(L);
  ok(lc && lc.end === 7 && near(lc.total, 108) && L.every(r => r.total >= lc.total - 1e-9), 'least cost is 7 d at 108, the lowest total of all rows');
  ok(JSON.stringify(p) === before, 'crashing leaves the open schedule unchanged');
}

console.log('resource-less activity with a cost stays crashable (PRD v1.3.3 decision 4)');
{
  // S → A(4, no resources) → C(5) → E. Normal 9 d. A: 2 d at 1.5/day (priced by a spread, so no crew); C unpriced.
  // Hand-worked: only A carries a cost, so steps 1–2 cut A (1.5 each) → 8 d, 7 d; then A is spent and C has no cost → stop.
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  p.activities.find(a => a.id === 'A').req = {};
  const st = (() => { const m = crashModel(p, inputs([opt('A', 2, 1.5)]), { normalDirect: 100, coverage: 'full' }); return m.run(m.start()); })(), L = st.log;
  ok(L.length === 3 && L[1].acts.join() === 'A' && near(L[1].cost, 1.5) && L[2].end === 7 && near(L[2].total, 100 + 3 + 7), 'unresourced A is cut twice at 1.5 → 7 d, total 110 (got ' + (L.length - 1) + ' steps)');
  const p2 = mk([['S', 0, []], ['A', 4, ['S']], ['E', 0, ['A']]]); p2.activities[1].req = {};
  const m2 = crashModel(p2, inputs([]), { normalDirect: null, coverage: 'none' });
  ok(m2.run(m2.start()).log.length === 1, 'an activity with no cost from any source (no crew, no slope, no option) is still left out');
}

console.log('Phillips-Dessouky cases of the Python reference (test_crash_curve.py)');
{
  // S → D(3) → A(5), B(5) → E. Indirect 500/day. A 100/day ×3, B 300/day ×3, D 350/day ×2 plus exclusive group {100, 25}/day ×2.
  const toy = (extra = [], links = []) => { const p = mk([['S', 0, []], ['D', 3, ['S']], ['A', 5, ['D']], ['B', 5, ['D']], ['E', 0, ['A', 'B']], ...extra]); links.forEach(([id, pr, type]) => { const a = p.activities.find(x => x.id === id); a.preds.push({ id: pr, type, lag: 0 }); }); return p; };
  const I = (options, rate = 3500) => ({ money: { indirectRateWeek: rate }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: {}, crashOptions: options });
  const o = (optionId, act, daysSaved, totalCost, group) => ({ optionId, act, mode: 'LINEAR', daysSaved, totalCost, ...(group ? { group } : {}) });
  const opts1 = [o('a', 'A', 3, 300), o('b', 'B', 3, 900), o('d', 'D', 2, 700), o('d2', 'D', 2, 200, 'x'), o('d3', 'D', 2, 50, 'x')];
  const p = toy(), m = crashModel(p, I(opts1), { normalDirect: 0, coverage: 'full' }), st = m.run(m.start()), L = st.log, costs = L.slice(1).map(r => r.cost);
  ok(drivingNetActs(p) === 3, 'step 0: 3 duration arcs on the path');
  ok(costs.join() === '25,25,400,400,400', 'cut costs [25, 25, 400, 400, 400] (got ' + costs + ')');
  ok(!costs.includes(100) && !costs.includes(125), 'exclusive group: the 100/day option is never stacked');
  const lc = m.leastCost(L);
  ok(lc && L[0].end - lc.end === 5, 'least cost = 5 days saved (every cut below the 500/day indirect)');
  ok(L[0].end - L[L.length - 1].end === 5 && /fully crashed/.test(st.stop), 'fully crashed after 5 days (D floor 1 d, A and B cap 3)');
  ok(near(lc.total - L[0].total, 25 + 25 + 1200 - 2500), 'total delta at 5 days = 25 + 25 + 1200 − 2500 = −1250');
  const o2 = [o('a', 'A', 3, 30), o('b', 'B', 1, 10), o('d', 'D', 2, 50)];
  const m2 = crashModel(toy(), I(o2, 7000), { normalDirect: 0, coverage: 'full' }), c2 = m2.run(m2.start()).log.slice(1).map(r => r.cost);
  ok(c2.join() === '20,25,25', 'parallel cut: A+B (20) first, then D (50 / 2 d = 25) twice, then stop (got ' + c2 + ')');
  const m3 = crashModel(toy(), I(opts1), { normalDirect: 0, coverage: 'partial' });
  ok(m3.label === 'partial' && m3.leastCost(m3.run(m3.start()).log) === null, 'partial coverage: labelled partial, no least-cost point');
  const p5 = toy([['Z', 5, ['A']]], [['E', 'Z', 'FF']]); p5.activities.find(a => a.id === 'Z').preds = [{ id: 'A', type: 'SS', lag: 0 }];
  const m5 = crashModel(p5, I(opts1), { normalDirect: 0, coverage: 'full' }), c5 = m5.run(m5.start()).log.slice(1).map(r => r.cost);
  ok(drivingNetActs(p5) === 4, 'Z (SS from A, FF to E) is a 4th parallel duration arc');
  ok(c5.join() === '25,25', 'Z has no crash option, so only D can be cut: [25, 25] (got ' + c5 + ')');
}

console.log('crash options editor (US-CC02): patching, checks, audit, template round trip');
{
  const C = await import('../src/analysis/timecost/costs.js');
  const { writeXlsx } = await import('../src/analysis/forensics/xlsx.js');
  const { crashSideTable } = await import('../src/analysis/timecost/accel.js');
  const p = mk([['A', 5, []], ['B', 4, ['A']], ['E', 0, ['B']]]);
  let o = C.newCrashOption({ crashOptions: [] }, 'B');
  ok(o.optionId === 'O1' && o.act === 'B' && o.mode === 'LINEAR' && o.daysSaved === 1 && o.totalCost == null && o.minRem === 1, 'a new option is LINEAR, 1 wd, no cost yet, floor 1 wd, id O1');
  ok(C.newCrashOption({ crashOptions: [o] }, 'A').optionId === 'O2', 'the next option id is unused');
  ok(C.crashOptionIssues({ crashOptions: [o] }, p)[0].cost && !C.crashOptionIssues({ crashOptions: [o] }, p)[0].days, 'an option without a cost is flagged on cost');
  o = C.patchCrashOption(o, { slope: 1.5 }); o = C.patchCrashOption(o, { daysSaved: 2 });
  ok(o.daysSaved === 2 && o.totalCost === 3 && C.optionSlope(o) === 1.5, 'LINEAR: per-day slope 1.5, then 2 wd = total 3');
  o = C.patchCrashOption(o, { daysSaved: 3 });
  ok(o.totalCost === 4.5 && C.optionSlope(o) === 1.5, 'LINEAR keeps the per-day slope when the days change');
  o = C.patchCrashOption(o, { mode: 'STEP' }); o = C.patchCrashOption(o, { daysSaved: 2, totalCost: 9 });
  ok(o.mode === 'STEP' && o.totalCost === 9 && o.daysSaved === 2, 'STEP: days saved and total price stand alone');
  ok(C.crashOptionIssues({ crashOptions: [o] }, p)[0] === undefined, 'a complete option has no issue');
  const over = C.crashOptionIssues({ crashOptions: [{ ...o, daysSaved: 4 }, { ...o, optionId: 'O1', act: 'Z' }, { ...o, optionId: 'O1', minRem: 0 }] }, p);
  ok(over[0].over && over[1].act && over[1].dup && over[2].dup && over[2].floor, 'over remaining less the floor, unknown activity, duplicate id and floor below 1 are flagged per row');
  const cur = { ...C.emptyInputs(), indirectEndMilestone: 'E', crashOptions: [{ ...o, group: 'G1', measure: 'Night shift', risk: 'Noise permit', label: 'O1' }, C.patchCrashOption(C.patchCrashOption(C.newCrashOption({ crashOptions: [o] }, 'A'), { totalCost: 1 }), { slope: 0.5 })] };
  const back = C.applyTemplate(C.emptyInputs(), C.readTemplate(writeXlsx(C.templateSheets(cur, p))), p);
  ok(back.errors.length === 0 && JSON.stringify(back.inputs.crashOptions) === JSON.stringify(cur.crashOptions.map(x => ({ ...x, minRem: x.minRem ?? 1 }))), 'editor options survive the Excel template round trip');
  const t = crashSideTable(cur);
  ok(t.B[0].kind === 'discrete' && t.B[0].measure === 'Night shift' && t.B[0].risk === 'Noise permit' && t.A[0].kind === 'per-day', 'the crash side-table keys the options on task_code');
  const rows = C.diffAudit(C.emptyInputs(), cur, 'Planner', 'T');
  ok(rows.some(r => r.field === 'Crash option O1' && /B · STEP · 2 wd · 9/.test(r.new)) && C.diffAudit(cur, cur, 'Planner', 'T').length === 0, 'adding options writes one audit row each; no change writes none');
  const gone = C.diffAudit(cur, { ...cur, crashOptions: [] }, 'Planner', 'T');
  ok(gone.length === 2 && gone.every(r => r.new === null), 'removing options writes an audit row each');
  const m = crashModel(p, { ...inputs([]), crashOptions: [{ optionId: 'X', act: 'A', mode: 'LINEAR', daysSaved: 2, totalCost: null }] }, { normalDirect: 1, coverage: 'full' });
  ok(!m.options.A, 'an option with no cost is never priced as free');
}

console.log('no cost data');
{
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['E', 0, ['A']]]);
  const m = crashModel(p, inputs([]), { normalDirect: null, coverage: 'none' });
  const st = m.run(m.start());
  ok(st.log.length === 1 && !!st.stop, 'nothing can be shortened → no steps, and a stop reason (' + st.stop + ')');
}

console.log('step-0 check against the P6 driving_path_flag set (US-CC01, XER only)');
{
  // longest path S → A(4) → C(5) → E = 9 d; B(3) is parallel with 6 d float
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['B', 3, ['S']], ['E', 0, ['C', 'B']]]);
  const run = (flags) => crashModel(p, inputs([opt('A', 2, 2), opt('C', 1, 0.5)]), { normalDirect: 100, coverage: 'full', p6Driving: flags });
  const same = run(['S', 'A', 'C', 'E']), st = same.start();
  ok(!st.stop && st.p6 && st.p6.ok && st.p6.sm === 4 && same.step(st).log.length === 2, 'recomputed path equals the P6 flags: the run starts');
  const extra = run(['S', 'A', 'C', 'E', 'B']), se = extra.start();
  ok(/driving path differs from P6 driving_path_flag/.test(se.stop) && /only P6: B/.test(se.stop) && !/only SchedMate/.test(se.stop) && se.block.kind === 'p6' && se.p6.onlyP6.join() === 'B', 'P6 flags an activity SchedMate does not: the run stops and lists B as only-in-P6');
  ok(extra.run(se).log.length === 1 && extra.manual(se, 'A', 1).error === se.stop, 'a stopped run takes no automatic step and no manual cut');
  const miss = run(['S', 'A', 'E']), sm = miss.start();
  ok(sm.block && sm.block.kind === 'p6' && /only SchedMate: C/.test(sm.stop) && sm.p6.onlySm.join() === 'C', 'SchedMate traces an activity P6 does not flag: listed as only-in-SchedMate');
  ok(!run(null).start().stop && run(null).start().p6 === null && !run([]).start().stop, 'not an XER (null) or no driving flag in the file (empty): no check');
  const done = mk([['S', 0, []], ['A', 4, ['S']], ['E', 0, ['A']]]); done.activities.push({ id: 'Z', name: 'Z', dur: 3, status: 'Complete', preds: [], cal: 'D7', req: {} });
  ok(p6DrivingCheck(done, solveCPM(done), ['S', 'A', 'E', 'Z']).ok, 'a completed activity flagged only by P6 is not on any live path and is ignored');
  // a mid-project end milestone does not raise a false alarm: the check traces to the project finish, the set P6 flags
  const mid = mk([['S', 0, []], ['A', 4, ['S']], ['M', 0, ['A']], ['B', 6, ['M']], ['E', 0, ['B']]]);
  const mm = crashModel(mid, { ...inputs([opt('A', 2, 1)]), indirectEndMilestone: 'M' }, { normalDirect: 0, coverage: 'full', p6Driving: ['S', 'A', 'M', 'B', 'E'] }).start();
  ok(!mm.stop && mm.p6.ok, 'end milestone M before the project finish: compared on the path to the project finish, the same set P6 flags');
  ok(crashModel(p, inputs([opt('A', 2, 2)]), { normalDirect: 100, coverage: 'full', p6Driving: ['S', 'A', 'E'] }).start().stop.startsWith('driving path differs') && crashModel(p, { ...inputs([]), indirectEndMilestone: null }, { normalDirect: 0, coverage: 'full', p6Driving: ['S', 'A', 'E'] }).start().block.kind === 'setup', 'the setup refusal outranks the P6 stop (nothing else to fix until setup is entered)');
}

console.log('deadline-met point (US-CC01): FNLT on the end milestone, else the contract date');
{
  const base = () => mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  const withFnlt = (day) => { const p = base(); p.activities.find(a => a.id === 'E').cstr = { type: 'FNLT', day }; return p; };
  const I = inputs([opt('A', 2, 2), opt('C', 1, 0.5)]);
  // finishes: 9 (normal), 8, 7, 6
  const m = crashModel(withFnlt(7), I, { normalDirect: 100, coverage: 'full', deadlineEnd: 8 }), s0 = m.start();
  ok(!s0.stop, 'a finish-no-later-than on the end milestone is the deadline, not a hard stop on the driving path');
  const st = m.run(s0), L = st.log;
  ok(m.deadline.source === 'FNLT' && m.deadline.end === 7 && m.deadlineStep(L) === 2 && L.map(r => !!r.deadlineMet).join() === 'false,false,true,false', 'deadlineStep = first step finishing by the FNLT day (step 2, 7 d); only that row is tagged, FNLT wins over the contract date');
  const lc = m.leastCost(L);
  ok(lc && lc.step === 1 && lc.step !== m.deadlineStep(L), 'the deadline point is separate from the least-cost point (step 1)');
  const c = crashModel(base(), I, { normalDirect: 100, coverage: 'full', deadlineEnd: 8 }), cl = c.run(c.start()).log;
  ok(c.deadline.source === 'contract' && c.deadlineStep(cl) === 1 && cl[1].deadlineMet && !cl[2].deadlineMet, 'no FNLT: the contract date (exclusive day 8) is the deadline, met at step 1');
  const none = crashModel(base(), I, { normalDirect: 100, coverage: 'full' });
  ok(none.deadline === null && none.deadlineStep(none.run(none.start()).log) === null, 'no FNLT and no contract date: no deadline, no marker');
  const late = crashModel(withFnlt(2), I, { normalDirect: 100, coverage: 'full' });
  ok(late.deadlineStep(late.run(late.start()).log) === null, 'a deadline the full crash cannot reach is never marked');
  const early = crashModel(withFnlt(20), I, { normalDirect: 100, coverage: 'full' });
  ok(early.deadlineStep(early.run(early.start()).log) === 0 && early.start().log[0].deadlineMet, 'already met at normal duration: step 0 carries the tag');
}

console.log('explicit include beats ALAP / mandatory exclusion; candidate grid columns');
{
  const mkp = (x) => { const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]); Object.assign(p.activities.find(a => a.id === 'A'), x); return p; };
  const I = inputs([opt('A', 2, 2), opt('C', 1, 0.5)]);
  const alap = crashModel(mkp({ cstr: { type: 'ALAP' } }), I, { normalDirect: 100, coverage: 'full' });
  ok(alap.candidates(alap.start()).find(c => c.id === 'A').eligible === false && alap.manual(alap.start(), 'A', 1).error, 'ALAP: left out, a manual cut is refused');
  const back = crashModel(mkp({ cstr: { type: 'ALAP' } }), { ...I, include: ['A'] }, { normalDirect: 100, coverage: 'full' });
  ok(back.candidates(back.start()).find(c => c.id === 'A').eligible && back.candidates(back.start()).find(c => c.id === 'A').added && !back.manual(back.start(), 'A', 1).error, 'ALAP added back: eligible, crashable (include is checked before the pinned rule)');
  const mso = crashModel(mkp({ cstr: { type: 'MSO', day: 0 } }), I, { normalDirect: 100, coverage: 'full' });
  ok(/hard constraint/.test(mso.start().stop), 'an MSO on the driving path stops the curve');
  const msoBack = crashModel(mkp({ cstr: { type: 'MSO', day: 0 } }), { ...I, include: ['A'] }, { normalDirect: 100, coverage: 'full' });
  ok(!msoBack.start().stop && msoBack.step(msoBack.start()).log.length === 2, 'the same MSO added back by the user: no stop, the curve runs');
  const ex = crashModel(mkp({}), { ...I, exclude: ['A'], include: ['A'] }, { normalDirect: 100, coverage: 'full' });
  ok(ex.candidates(ex.start()).find(c => c.id === 'A').eligible, 'include wins over exclude as well');
  const priced = crashModel(mkp({}), I, { normalDirect: 100, coverage: 'full', per: { A: { total: 20 }, C: { total: null } } });
  const ca = priced.candidates(priced.start()).find(c => c.id === 'A'), cc = priced.candidates(priced.start()).find(c => c.id === 'C');
  ok(ca.crashDur === 2 && near(ca.normalCost, 20) && near(ca.crashCost, 24) && cc.normalCost === null && cc.crashCost === null && cc.crashDur === 4, 'candidate row: crash duration, normal direct cost, crash direct cost (normal + days × slope); unpriced stays null, never 0');
}

console.log('step log columns and output contract');
{
  const p = mk([['S', 0, []], ['B', 5, ['S']], ['C', 3, ['S']], ['E', 0, ['B', 'C']]]);
  const M = await import('../src/analysis/timecost/model.js');
  const m = crashModel(p, inputs([opt('B', 2, 1), opt('C', 1, 1)]), { normalDirect: 50, coverage: 'full' });
  const s1 = m.manual(m.start(), 'B', 1), s2 = m.manual(s1, 'C', 1);
  ok(s1.log[1].gained === 1 && s1.log[1].direct === 51 && near(s1.log[1].indirect, 4) && s1.log[1].wd === 4, 'a driving cut: gained 1 wd, direct 51, indirect 4 (1 per calendar day)');
  ok(s2.log[2].gained === 0 && s2.log[2].noTime && /^0 days bought/.test(s2.log[2].why), 'a cut on a floating activity: gained 0, flagged "0 days bought"');
  const rows = M.logRows(s2.log, 3, r => 'd' + r.wd, ['#']);
  ok(rows[1].length === 14 && rows[1][10] === 1 && rows[1][11] === 51 && rows[1][12] === 4 && rows[2][10] === 0, 'CSV rows carry gained, direct and indirect after the original columns');
  const K = M.crashContract(s2);
  ok(K.length === 3 && Object.keys(K[1]).join() === 'step,wd,end,calDays,direct,indirect,total,acts,lengthen', 'output contract rows: step, wd, end, calDays, direct, indirect, total, acts, lengthen');
  ok(K[0].step === 0 && K[0].acts.length === 0 && K[1].acts.join() === 'B' && K[1].direct === 51 && K[1].indirect === 4 && K[1].total === 55 && K[1].calDays === 4 && K[1].wd === 4, 'contract values: Normal is step 0; step 1 crashed B, 51 + 4 = 55 over 4 calendar days');
  const un = M.crashContract(crashModel(p, inputs([opt('B', 2, 1)]), { normalDirect: null, coverage: 'none' }).start());
  ok(un[0].direct === null && un[0].total === null && un[0].indirect != null, 'unpriced: direct and total are null, never 0');
  K[1].acts.push('X'); ok(!s2.log[1].acts.includes('X'), 'the contract is a copy, the state is untouched');
}

console.log('scenario comparison columns (US-CC03)');
{
  const M = await import('../src/analysis/timecost/model.js');
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  const m = crashModel(p, inputs([opt('A', 2, 2), opt('C', 1, 0.5)]), { normalDirect: 100, coverage: 'full' });
  const full = m.run(m.start()), lc = m.leastCost(full.log), saved = m.step(m.start());
  const cols = M.scenarioColumns({ log: full.log, lc, saved: [{ id: 's1', name: 'Night shift', state: saved }], money: { ldRate: 10, ldCap: null }, ldWd: 7 });
  ok(cols.map(c => c.key).join() === 'normal,least,full,sc:s1', 'Normal, Least-cost, Fully crashed, then each saved scenario');
  ok(cols[0].wd === 9 && cols[0].nCut === 0 && near(cols[0].total, 109) && cols[0].ld === 20, 'Normal: 9 wd, total 109, LD 2 d past a day-7 LD date at 10/day = 20, nothing cut');
  ok(cols[1].step === 1 && cols[1].nCut === 1 && cols[1].wd === 8 && cols[1].ld === 10, 'Least cost: step 1, 1 activity cut, 8 wd, LD 10');
  ok(cols[2].wd === 6 && cols[2].nCut === 2 && cols[2].ld === 0 && cols[2].direct === 104.5 && cols[2].indirect === 6, 'Fully crashed: 6 wd, 2 activities cut (A, C), no LD, direct 104.5 + indirect 6');
  ok(cols[3].saved && cols[3].label === 'Night shift' && cols[3].nCut === 1 && cols[3].wd === 8, 'a saved scenario column: its own name, wd and number of activities cut');
  ok(M.scenarioColumns({ log: full.log, lc: null, money: {}, ldWd: null }).every(c => c.ld === null) && M.scenarioColumns({ log: full.log, lc: null, money: {} }).length === 2, 'no LD rate or date: LD blank (null, not 0); no least-cost point: two columns');
  ok(JSON.stringify(cutsAtStep(full.log, 1)) === '{"C":1}' && JSON.stringify(cutsAtStep(full.log)) === '{"C":1,"A":2}', 'cutsAtStep (shared with the acceleration start) gives the cuts after n steps');
}

console.log('AIRL engine untouched');
{
  // git diff HEAD on engine.js, apart from the sanctioned float-in-working-days lines (scripts/engineGuard.mjs)
  const diff = engineDiffOutsideFloatFix();
  ok(diff === '', 'git diff on src/engine/engine.js is empty' + (diff ? ': ' + diff.slice(0, 200) : ''));
}

console.log('T-42-04 / T-42-07 acceleration records and accept');
{
  const E = await import('../src/engine/engine.js');
  const AC = await import('../src/analysis/timecost/accel.js');
  const { createStore, serializeProject } = await import('../src/projects/store.js');
  const { createLessons } = await import('../src/agent/brain.js');
  const m = new Map(), storage = { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
  const S = createStore({ E, storage, fetchText: async () => '' });
  const cal = E.makeCalendar('C', 'C', [1, 1, 1, 1, 1, 0, 0], 0, 200);
  const proj = { key: 'a', name: 'a', unit: 'd', horizon: 200, defaultCal: 'C', calendars: { C: cal }, dataDate: 3, resources: [],
    activities: [{ id: 'A', name: 'A', dur: 5, cal: 'C', status: 'Complete', actStart: 0, actFinish: 5, preds: [], req: {} },
      { id: 'B', name: 'B', dur: 10, remain: 8, cal: 'C', status: 'Active', actStart: 1, preds: [{ id: 'A', type: 'SS', lag: 1 }], req: {} },
      { id: 'C', name: 'C', dur: 15, cal: 'C', preds: [{ id: 'B', type: 'FS', lag: 2 }], cstr: { type: 'SNET', day: 20 }, req: {} },
      { id: 'D', name: 'D', dur: 0, cal: 'C', preds: [{ id: 'C', type: 'FS', lag: 0 }], req: {} }] };
  const p = await S.createProject({ code: 'ACC', name: 'Accel', project: proj, cutoff_date: '2024-07-15', startDate: '2024-07-15' }), v1 = p.cutoffs[0].id;
  const rows = AC.accelPlan(proj, { A: 2, B: 1, C: 5 });
  const summary = { saved: 4, variance: 6, net: -2, state: 'amber', price: 12000, ldAvoided: 20000 };
  const rec = AC.accelPlanRecord({ name: 'Recover roof', rows, summary, placeholder: true, at: '2026-09-29T12:00:00Z' });
  ok(rec.cuts.B === 1 && rec.cuts.C === 3 && !('A' in rec.cuts) && rec.placeholder.price && rec.placeholder.ld && rec.price === 12000, 'plan record: capped cuts, no complete work, money figures flagged placeholder');
  ok(AC.accelPlanRecord({ name: 'x', rows, summary, placeholder: false }).placeholder.price === false, 'saved setup rates clear the placeholder flags');
  let err = ''; try { AC.accelPlanRecord({ name: ' ', rows, summary }); } catch (e) { err = e.message; } ok(err === 'Plan name is required', 'a plan needs a name');
  const saved = AC.saveAccelPlan(S, v1, rec);
  ok(AC.loadAccelPlans(S, v1).length === 1 && AC.loadAccelPlans(S, v1)[0].id === saved.id && JSON.stringify(AC.loadAccelPlans(S, v1)[0].cuts) === JSON.stringify(rec.cuts), 'plan saved and read back on its version');
  const before = serializeProject((await S.loadVersion(v1)).project), feed = [], lessons = createLessons(storage);
  const c = await AC.acceptAccelPlan(S, v1, saved, { feed: (...a) => feed.push(a), lessons, projectCode: 'ACC', at: 'T' });
  const next = (await S.loadVersion(c.id)).project, old = (await S.loadVersion(v1)).project;
  ok(c.label === 'Recover roof' && (await S.projects()).find(x => x.id === p.id).cutoffs.length === 2, 'accept creates a new version named after the plan');
  ok(serializeProject(old) === before, 'the source version is unchanged');
  const B = next.activities.find(a => a.id === 'B'), C = next.activities.find(a => a.id === 'C');
  ok(B.remain === 7 && B.dur === 10 && C.dur === 12 && next.activities.find(a => a.id === 'A').dur === 5, 'in-progress B loses remaining only (8 → 7), not-started C 15 → 12, complete A untouched');
  const strip = (q) => JSON.stringify(q.activities.map(({ dur, remain, ...a }) => a)) + JSON.stringify(Object.keys(q.calendars)) + q.dataDate;
  ok(strip(next) === strip(old) && AC.checkPatched(old, next, saved.cuts).ok, 'only durations changed: logic, lags, constraints, statuses and calendars identical');
  const acc = AC.acceptedOf(S, c.id);
  ok(acc && acc.planId === saved.id && acc.fromCid === v1 && acc.changed.join() === 'B,C' && !AC.acceptedOf(S, v1) && !AC.loadAccelPlans(S, c.id).length, 'accepted record on the new version only; plans stay on their version');
  ok(feed.length === 1 && feed[0][0] === 'accepted' && feed[0][1] === 'Acceleration · Recover roof' && /2 durations cut · saves 4 wd · Recover roof/.test(feed[0][2]), 'one Updates feed entry: ' + (feed[0] || []).join(' | '));
  const L = lessons.list();
  ok(L.length === 1 && L[0].project === 'ACC' && L[0].impact === '−4 wd' && L[0].nodes.join() === 'a:ACC/B,a:ACC/C', 'one agent lesson on the cut activities');
  err = ''; try { await AC.acceptAccelPlan(S, v1, { name: 'empty', cuts: {} }); } catch (e) { err = e.message; } ok(err === 'The plan cuts no activity', 'an empty plan is refused');
}

console.log('crash data template download (T-37-08)');
{
  const C = await import('../src/analysis/timecost/costs.js');
  const { writeXlsx } = await import('../src/analysis/forensics/xlsx.js');
  const p = mk([['A', 5, []], ['B', 4, ['A']], ['E', 0, ['B']]]);
  p.activities[0].status = 'Complete';
  const blank = C.readTemplate(writeXlsx(C.templateSheets(C.emptyInputs(), p)));
  ok(C.TEMPLATE_SHEETS.every(s => Array.isArray(blank[s])) && blank.Crash_Options.length === 0, 'blank template has every sheet the importer reads, with no data rows');
  ok(blank.Activities.map(r => r.task_code).join() === 'B,E' && blank.Activities[0].remaining_days === 4, 'Activities reference sheet lists the remaining work with its days');
  const cur = { ...C.emptyInputs(), money: { ...C.emptyInputs().money, indirectRateWeek: 7 }, indirectEndMilestone: 'E', rates: [{ rsrc: 'R', rate: 2, exclude: false }],
    crashOptions: [{ optionId: 'O1', act: 'B', label: 'Night shift', mode: 'LINEAR', daysSaved: 2, totalCost: 9, group: 'G1', minRem: 1 }] };
  const back = C.applyTemplate(C.emptyInputs(), C.readTemplate(writeXlsx(C.templateSheets(cur, p))), p);
  ok(back.errors.length === 0 && JSON.stringify(back.inputs.crashOptions) === JSON.stringify(cur.crashOptions) && back.inputs.money.indirectRateWeek === 7 && back.inputs.rates[0].rate === 2,
    'downloaded template imports back to the same crash options, rates and indirect rate');
  const bad = C.templateSheets(cur, p); bad[6].rows.push(['O2', 'B', '', 'LINEAR', 9, 1, '', 1], ['O1', 'B', '', 'STEP', 1, 1, '', 1]);
  const r = C.applyTemplate(C.emptyInputs(), C.readTemplate(writeXlsx(bad)), p);
  ok(r.errors.some(e => /Crash_Options row 3: days_saved 9/.test(e)) && r.errors.some(e => /Crash_Options row 4: option_id missing or duplicate/.test(e)), 'bad rows in a filled template are refused with their row numbers');
}

{ // T-40-10: Send to review turns the step's cuts into agent duration edits
  const { crashEdits } = await import('../src/analysis/timecost/model.js');
  const p = { activities: [{ id: 'A', name: 'Dig', dur: 10 }, { id: 'B', name: 'Pour', dur: 4 }] };
  const e = crashEdits(p, { A: 3, B: 0, X: 2 });
  ok(e.length === 1 && e[0].activityId === 'A' && e[0].field === 'duration' && e[0].before === 10 && e[0].after === 7 && p.activities[0].dur === 10, 'cuts become duration edits (uncut and unknown ids skipped), project untouched');
  const src = fs.readFileSync(new URL('../src/views/analysis/timecost/Crash.jsx', import.meta.url), 'utf8');
  ok(/ctx\.proposeEdits\(\{ summary, edits, kind: 'set_duration'/.test(src) && /ctx\.pushUpdate\('proposal'/.test(src) && /data-testid="tc-send-review"/.test(src), 'Crash screen sends the step to the agent as a pending proposal and logs it in the Updates feed');
}
{ // T-40-02: Data tab crash cells, inline messages
  const { dataCrashError: ce } = await import('../src/crash/validate.js');
  ok(ce({ crashCut: '', crashCost: '' }, 5) === '' && ce({ crashCut: '2', crashCost: '1500' }, 5) === '', 'empty or valid crash cells pass');
  ok(/both/.test(ce({ crashCut: '2', crashCost: '' }, 5)) && /numbers/.test(ce({ crashCut: 'x', crashCost: '10' }, 5)) && /numbers/.test(ce({ crashCut: '1', crashCost: '-3' }, 5)), 'half-filled, non-numeric and negative crash cells get a message');
  ok(/more than the duration \(5\)/.test(ce({ crashCut: '6', crashCost: '10' }, 5)), 'a max cut over the duration names the duration');
}

console.log(fails ? '\n' + fails + ' failed' : '\nall passed');
process.exit(fails ? 1 : 0);
