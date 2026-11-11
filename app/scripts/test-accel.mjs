// test:accel — acceleration candidate filter and write-back (F44 · US-CX01, PRD v1.3.3), on small hand-worked networks.
import { makeCalendar, solveCPM } from '../src/engine/engine.js';
import { crashModel, optionsFor } from '../src/analysis/timecost/crash.js';
import { priceProject, applyTemplate, emptyInputs } from '../src/analysis/timecost/costs.js';
import { DEMO, demoInputs } from '../src/analysis/timecost/demo.js';
import { parseXER, xerToProject, projectToXER, diffProjects } from '../src/io/xer.js';
import { accelCandidates, seedPicks, rulePicks, cutsAtStep, leastCostCuts, priceCuts, crashSideTable, patchXER, accXerName, accelPlan, planCuts, ACCEL_MEMO_TYPE, stepSizes, snapPicks, editorCuts, accelSequence, changeLog, withRowOptions, noteLine, targetedOptimize, goalRows, accelGroups } from '../src/analysis/timecost/accel.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const H = 200;
// acts: [id, dur, ['PRED' | 'PRED:TYPE:lag'], extra fields]
function mk(acts) {
  const cal = makeCalendar('D7', '7d', [1, 1, 1, 1, 1, 1, 1], 0, H);
  return { key: 't', name: 't', horizon: H, defaultCal: 'D7', calendars: { D7: cal }, dataDate: 0, resources: [{ id: 'R', cap: 99 }],
    activities: acts.map(([id, dur, preds, x]) => ({ id, name: id, dur, preds: preds.map(p => { const [i, t = 'FS', l = 0] = p.split(':'); return { id: i, type: t, lag: +l }; }), cal: 'D7', req: dur ? { R: 1 } : {}, ...(x || {}) })) };
}
const priced = (p, skip = []) => ({ per: Object.fromEntries(p.activities.filter(a => !skip.includes(a.id)).map(a => [a.id, { total: 100 }])) });
const cands = (p, o = {}) => accelCandidates(p, solveCPM(p), { endId: 'E', priced: priced(p), inputs: {}, ...o });
const ids = (r) => r.rows.map(x => x.id).join();

console.log('dur_on_path: only durations that drive the end milestone');
{
  // S → A(10) → B(6) → E is 16 d; C(3) is parallel with 13 d float; D(4) hangs off A and has 2 d float
  const p = mk([['S', 0, []], ['A', 10, ['S']], ['B', 6, ['A']], ['C', 3, ['S']], ['D', 4, ['A']], ['E', 0, ['B', 'C', 'D']]]);
  const r = cands(p);
  ok(ids(r) === 'A,B' && r.rows[0].rem === 10 && r.rows[0].cap === 2 && r.rows[1].cap === 1, 'FS chain A,B are candidates (20 % caps 2 and 1); floating C and D are not');
  ok(!r.excluded.length, 'a floating activity is not listed as excluded, it simply does not drive');
  // SS out: X(8) starts Y(10) at its own start; X finish is free, so X does not drive the end
  const p2 = mk([['S', 0, []], ['X', 8, ['S']], ['Y', 10, ['X:SS:0']], ['E', 0, ['Y']]]);
  ok(ids(cands(p2)) === 'Y', 'SS link out: the predecessor whose duration does not drive is not a candidate');
  // FF in: Z(4) finishes with P(10); Z finish is pushed by P, so Z duration does not drive
  const p3 = mk([['S', 0, []], ['P', 10, ['S']], ['Z', 4, ['P:FF:0']], ['E', 0, ['Z']]]);
  ok(ids(cands(p3)) === 'P', 'FF link in: the successor whose finish is pushed by the link is not a candidate');
  ok(ids(accelCandidates(mk([['S', 0, []], ['A', 10, ['S']], ['B', 6, ['A']], ['E', 0, ['B']]].map(a => a[0] === 'A' ? [...a.slice(0, 3), { status: 'Complete' }] : a)), solveCPM(p), { endId: 'E', priced: priced(p), inputs: {} })) === 'B', 'a completed activity is never a candidate');
}

console.log('ALAP, hard constraints and no cost');
{
  const base = [['S', 0, []], ['A', 10, ['S']], ['B', 6, ['A']], ['E', 0, ['B']]];
  const withA = (x) => mk(base.map(a => a[0] === 'A' ? [...a.slice(0, 3), x] : a));
  const first = (p) => { const r = cands(p); return { rows: ids(r), ex: r.excluded.map(e => e.id + ':' + e.why).join() }; };
  ok(first(withA({ cstr: { type: 'ALAP' } })).ex === 'A:constraint' && first(withA({ cstr: { type: 'ALAP' } })).rows === 'B', 'ALAP is excluded');
  // a fixed finish (FO, MFO) already takes the activity off the driving path, so it is left out either way
  for (const t of ['SO', 'FO', 'MSO', 'MFO', 'SNLT', 'FNLT']) ok(first(withA({ cstr2: { type: t, day: /^F|^MF/.test(t) ? 10 : 0 } })).rows === 'B', t + ' (second constraint slot) is not a candidate');
  for (const t of ['SO', 'MSO', 'SNLT', 'FNLT']) ok(first(withA({ cstr2: { type: t, day: 0 } })).ex === 'A:constraint', t + ' is listed as excluded (constraint)');
  ok(first(withA({ cstr: { type: 'SNET', day: 0 } })).rows === 'A,B', 'a soft constraint (SNET) stays a candidate');
  const p = mk(base);
  const nc = accelCandidates(p, solveCPM(p), { endId: 'E', priced: priced(p, ['B']), inputs: {} });
  ok(ids(nc) === 'A' && nc.excluded.length === 1 && nc.excluded[0].id === 'B' && nc.excluded[0].why === 'no_cost', 'no cost from any source: excluded as no_cost');
  const viaSlope = accelCandidates(p, solveCPM(p), { endId: 'E', priced: priced(p, ['B']), inputs: { activities: { B: { slope: 2 } } } });
  const viaOpt = accelCandidates(p, solveCPM(p), { endId: 'E', priced: priced(p, ['B']), inputs: { crashOptions: [{ optionId: 'o', act: 'B', mode: 'STEP', daysSaved: 1, totalCost: 50 }] } });
  ok(ids(viaSlope) === 'A,B' && ids(viaOpt) === 'A,B', 'a setup slope or a crash option counts as cost');
  const back = accelCandidates(p, solveCPM(p), { endId: 'E', priced: priced(p, ['B']), inputs: {}, include: ['B', 'S'] });
  const b = back.rows.find(x => x.id === 'B');
  ok(b && b.added && b.addedWhy === 'no_cost' && !back.excluded.length, 'add-back turns an excluded activity into a row, marked with why it was excluded');
  const pc = mk(base.concat([['C', 3, ['S']]]).map(a => a[0] === 'E' ? ['E', 0, ['B', 'C']] : a));
  const off = accelCandidates(pc, solveCPM(pc), { endId: 'E', priced: priced(pc), inputs: {}, include: ['C'] }).rows.find(x => x.id === 'C');
  ok(off && off.added && off.addedWhy === 'off_path', 'add-back also takes an activity that does not drive the end');
}

console.log('Crux-style: unresourced activity priced by spread stays a candidate');
{
  const p = mk([['S', 0, []], ['A', 10, ['S']], ['B', 6, ['A'], { req: {} }], ['E', 0, ['B']]]);
  const cpm = solveCPM(p);
  const lump = { lumpSums: [{ act: 'A', wbs: null, amount: 500 }] };
  const none = priceProject(p, cpm, lump, null);
  ok(none.per.B.total == null && accelCandidates(p, cpm, { endId: 'E', priced: none, inputs: lump }).excluded.some(e => e.id === 'B' && e.why === 'no_cost'), 'no resources, no spread: B has no cost and is excluded');
  const inp = { ...lump, spreads: [{ id: 'GEN', dayRate: 40 }], spreadTags: [{ spread: 'GEN', act: 'B', wbs: null }] };
  const pr = priceProject(p, cpm, inp, null), r = accelCandidates(p, cpm, { endId: 'E', priced: pr, inputs: inp });
  ok(pr.per.B.total === 240 && pr.per.B.sources.join() === 'spreads', 'B priced by the spread: 6 d x 40 = 240 (source spreads)');
  ok(ids(r) === 'A,B' && !r.excluded.length, 'B has no resources but a spread price, so it stays a candidate');
}

console.log('placeholder flag and start picks');
{
  const p = mk([['S', 0, []], ['A', 10, ['S']], ['B', 150, ['A']], ['E', 0, ['B']]]);
  const r = cands(p), B = r.rows.find(x => x.id === 'B'), A = r.rows.find(x => x.id === 'A');
  ok(B.flag === 'placeholder' && !A.flag && B.cap === 30, 'B (150 wd) is flagged above the default 100 wd; still a row, cap 30');
  ok(cands(p, { placeholderWd: 5 }).rows.every(x => x.flag === 'placeholder') && cands(p, { placeholderWd: 500 }).rows.every(x => !x.flag), 'the threshold is the user setting');
  const sp = seedPicks(r.rows, { A: 1, B: 9 }), rp = rulePicks(r.rows);
  ok(sp.A.on && sp.A.cut === '1' && !sp.B.on && sp.B.cut === '', 'seedPicks leaves a flagged row unticked even when the source plan cuts it');
  ok(rp.A.on && rp.A.cut === '2' && !rp.B.on, 'the 20 % rule ticks unflagged rows at the cap and never a flagged one');
}

console.log('least-cost start, step prices, side-table, names');
{
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['E', 0, ['C']]]);
  const opt = (act, daysSaved, perDay) => ({ optionId: act, act, mode: 'LINEAR', daysSaved, totalCost: daysSaved * perDay });
  const inp = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: {}, crashOptions: [opt('A', 2, 2), opt('C', 1, 0.5)] };
  const m = crashModel(p, inp, { normalDirect: 100, coverage: 'full' }), log = m.run(m.start()).log;
  ok(JSON.stringify(cutsAtStep(log, 1)) === '{"C":1}' && JSON.stringify(cutsAtStep(log, 3)) === '{"C":1,"A":2}' && JSON.stringify(cutsAtStep(log, 0)) === '{}', 'cutsAtStep adds the days of each step: C 1 d, then A 2 d');
  const lc = leastCostCuts(m);
  ok(lc && lc.step === 1 && JSON.stringify(lc.cuts) === '{"C":1}', 'the US-CC01 least-cost point (step 1, 108.5) gives the starting cuts {C:1}');
  const opts = optionsFor(p, inp);
  const pc = priceCuts(opts, { A: 2, C: 1 });
  ok(pc.total === 4.5 && pc.per.A.cost === 4 && pc.per.C.cost === 0.5 && !pc.per.A.discrete, 'per-day options: A 2 d x 2 + C 1 d x 0.5 = 4.5');
  ok(priceCuts(opts, { A: 3 }).total === null, 'more days than the options cover: price is null, not a guess');
  const step = { A: [{ cap: 3, slope: 40, mode: 'STEP', total: 120, measure: 'Night shift', label: 'N' }] };
  ok(priceCuts(step, { A: 1 }).total === 120 && priceCuts(step, { A: 3 }).total === 120 && priceCuts(step, { A: 3 }).per.A.discrete, 'a discrete step is charged once, whatever days are taken');
  const tbl = crashSideTable({ crashOptions: [{ optionId: 'o1', act: 'A1230', mode: 'STEP', daysSaved: 2, totalCost: 120, measure: 'Night shift', label: 'Night', risk: 'noise permit' }, { optionId: 'o2', act: 'A1230', mode: 'LINEAR', daysSaved: 3, totalCost: 90, label: 'Overtime' }] });
  ok(Object.keys(tbl).join() === 'A1230' && tbl.A1230.length === 2 && tbl.A1230[0].kind === 'discrete' && tbl.A1230[0].measure === 'Night shift' && tbl.A1230[0].daysSaved === 2 && tbl.A1230[0].cost === 120 && tbl.A1230[1].kind === 'per-day' && tbl.A1230[1].measure === 'Overtime', 'side-table by task code: days saved, cost, discrete or per-day, measure');
  const sheets = { Crash_Options: [{ option_id: 'O1', task_code: 'A1230', mode: 'STEP', days_saved: 1, total_cost: 10, measure_type: 'Night shift', risk_note: 'permit', _row: 2 }, { option_id: 'O2', task_code: 'A1220', mode: 'LINEAR', days_saved: 1, total_cost: 5, _row: 3 }] };
  const ap = applyTemplate(emptyInputs(), sheets, DEMO.project);
  ok(!ap.errors.length && ap.inputs.crashOptions[0].measure === 'Night shift' && ap.inputs.crashOptions[0].risk === 'permit' && !('measure' in ap.inputs.crashOptions[1]), 'template columns measure_type and risk_note reach the option; blank stays absent');
  ok(optionsFor(DEMO.project, ap.inputs).A1230[0].measure === 'Night shift', 'the measure survives optionsFor');
  const nm = accXerName('Site_Update3.xer'), n2 = accXerName('Site_Update3_ACC01.xer'), n3 = accXerName('x.XER', 3);
  ok(nm.name === 'Site_Update3_ACC01.xer' && nm.rev === 'ACC01' && n2.name === 'Site_Update3_ACC02.xer' && n3.name === 'x_ACC03.xer', 'exported name is <source>_ACC01.xer; a re-export counts up');
}

console.log('patchXER: shorter remaining duration + activity note, nothing else');
{
  const P = DEMO.project, cpm = solveCPM(P), m = crashModel(P, demoInputs(), { normalDirect: null, coverage: 'none' });
  const cuts = planCuts(accelPlan(P, m.step(m.step(m.start())).cuts)), n = Object.keys(cuts).length;
  const x = projectToXER(P, cpm, { start: DEMO.day0 });
  const notes = Object.fromEntries(Object.keys(cuts).map((id, i) => [id, { measure: i ? 'Overtime' : 'Night shift', cost: i ? null : 1234.5 }]));
  const out = patchXER(x, cuts, { rev: 'ACC01', notes }), before = parseXER(x).tables, after = parseXER(out.text).tables;
  const rows = (t, k) => ((t[k] && t[k].rows) || []).length;
  ok(n > 0 && out.patched === n && out.check.ok, `${n} tasks patched and the self-check passes`);
  ok(['TASK', 'RSRC', 'TASKRSRC', 'TASKPRED', 'PROJWBS', 'CALENDAR'].every(k => rows(before, k) === rows(after, k)), 'no activity, resource, assignment, relationship, WBS or calendar row is added or removed');
  const mt = after.MEMOTYPE.rows.filter(r => r.memo_type === ACCEL_MEMO_TYPE), tm = after.TASKMEMO.rows.filter(r => mt[0] && r.memo_type_id === mt[0].memo_type_id);
  ok(mt.length === 1 && mt[0].task_flag === 'Y' && rows(after, 'TASKMEMO') === rows(before, 'TASKMEMO') + n && tm.length === n, 'one notebook topic and one note per changed task');
  const first = Object.keys(cuts)[0], note = tm.find(r => /Night shift/.test(r.task_memo));
  ok(note && /ACC01/.test(note.task_memo) && /1234\.5/.test(note.task_memo) && /remaining duration \d+ wd to \d+ wd/.test(note.task_memo) && tm.some(r => /not priced/.test(r.task_memo)), 'note carries measure, cost (or not priced), revision and old to new remaining days');
  const g = out.log.find(r => r.id === first);
  ok(out.log.length === n && g.oldRem - g.newRem === cuts[first] && g.measure === 'Night shift' && g.cost === 1234.5, 'change log: id, old and new remaining, measure, cost');
  const A = xerToProject(x).project, B = xerToProject(out.text).project, d = diffProjects(A, B);
  ok(d.mismatches.links === 0 && d.mismatches.lags === 0 && d.mismatches.activities === 0 && d.mismatches.wbs === 0, 're-import parity: same relationships, lags, activities and WBS');
  const again = patchXER(out.text, { [first]: 1 }, { rev: 'ACC02', notes: {} }), a2 = parseXER(again.text).tables;
  ok(a2.MEMOTYPE.rows.filter(r => r.memo_type === ACCEL_MEMO_TYPE).length === 1 && rows(a2, 'TASKMEMO') === rows(after, 'TASKMEMO') + 1 && again.check.ok, 'a second pass reuses the notebook topic and adds one note');
  const pre = again.text.replace(/Solvarium acceleration/g, 'SchedMate acceleration'), a3 = patchXER(pre, { [first]: 1 }, { rev: 'ACC03', notes: {} }), t3 = parseXER(a3.text).tables;
  ok(t3.MEMOTYPE.rows.filter(r => / acceleration$/.test(r.memo_type)).length === 1 && rows(t3, 'TASKMEMO') === rows(a2, 'TASKMEMO') + 1 && a3.check.ok, 'a file exported before the rebrand (SchedMate acceleration) keeps its one notebook topic and gets one more note');
  const legacy = patchXER(x, cuts);
  ok(legacy.text.length < out.text.length && !/Solvarium acceleration/.test(legacy.text) && legacy.check.ok, 'without a revision no note is written (legacy call)');
  const crlf = patchXER(x.replace(/\n/g, '\r\n'), cuts, { rev: 'ACC01' });
  ok(crlf.check.ok && !/[^\r]\n/.test(crlf.text), 'CRLF files keep CRLF line endings after the notes are added');
}

console.log('US-CX01 write-back: the patched file re-imports with nothing changed but the cut durations');
{
  const P = DEMO.project, cpm = solveCPM(P), m = crashModel(P, demoInputs(), { normalDirect: null, coverage: 'none' });
  const cuts = planCuts(accelPlan(P, m.step(m.step(m.start())).cuts)), ids = Object.keys(cuts).sort();
  const x = projectToXER(P, cpm, { start: DEMO.day0 });
  // (a) re-import diff = 0: a patch with no cut changes nothing at all; the file comes back byte for byte
  const none = patchXER(x, {}, { rev: 'ACC01' });
  const d0 = diffProjects(xerToProject(x).project, xerToProject(none.text).project);
  ok(none.text === x && none.patched === 0 && none.check.ok && Object.values(d0.mismatches).every(n => n === 0), 'an empty patch returns the file unchanged and re-imports with 0 mismatches in every category');
  // (b) with cuts: logic, lags, WBS, activities, constraints, statuses, calendars unchanged; only the cut remaining durations differ
  const out = patchXER(x, cuts, { rev: 'ACC01', notes: {} }), A = xerToProject(x).project, B = xerToProject(out.text).project, d = diffProjects(A, B);
  ok(['links', 'lags', 'activities', 'wbs'].every(k => d.mismatches[k] === 0), 're-import diff: links, lags, activities and WBS = 0 on the patched file');
  const strip = (q) => JSON.stringify(q.activities.map(({ dur, remain, ...a }) => a)) + JSON.stringify(Object.keys(q.calendars)) + q.dataDate;
  ok(strip(A) === strip(B), 'logic unchanged: every activity field except duration / remaining (constraints, status, preds with type and lag, WBS, calendar, resources) and the calendar list are identical');
  const rem = (a) => (a.status === 'Active' ? a.remain : a.dur), byA = new Map(A.activities.map(a => [a.id, a]));
  const changed = B.activities.filter(b => rem(b) !== rem(byA.get(b.id))).map(b => b.id).sort();
  ok(changed.join() === ids.join() && B.activities.every(b => rem(byA.get(b.id)) - rem(b) === (cuts[b.id] || 0)), 'only the cut activities changed, each by exactly its cut (' + ids.length + ' of ' + A.activities.length + ')');
  const second = patchXER(out.text, {}, { rev: 'ACC02' });
  ok(second.text === out.text && parseXER(out.text).tables.TASKPRED.rows.length === parseXER(x).tables.TASKPRED.rows.length, 'the written file is a stable re-import: a further empty patch is a no-op and the relationship table is the same size');
  // source never modified
  const before = String(x); patchXER(x, cuts, { rev: 'ACC01' }); ok(x === before, 'the source text is never modified');
  // the side-table keys on task_code (activity id) and carries the option fields, never a file or project name
  const t = crashSideTable({ crashOptions: [{ optionId: 'O1', act: ids[0], label: 'Shift', mode: 'STEP', daysSaved: 2, totalCost: 9, measure: 'Night shift', risk: 'Noise' }] });
  ok(Object.keys(t).join() === ids[0] && t[ids[0]][0].kind === 'discrete' && t[ids[0]][0].daysSaved === 2 && t[ids[0]][0].cost === 9, 'crash side-table: keyed on the activity task_code, with measure, days saved, cost and discrete / per-day');
}

console.log('Candidates board: step sizes, sequence, change log, row edits');
{
  const p = mk([['S', 0, []], ['A', 4, ['S']], ['C', 5, ['A']], ['P', 12, ['S']], ['E', 0, ['C', 'P']]]);
  const opt = (act, daysSaved, perDay) => ({ optionId: act, act, mode: 'LINEAR', daysSaved, totalCost: daysSaved * perDay });
  const inp = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', crashLimitPct: 40, activities: {}, crashOptions: [opt('A', 2, 2), opt('C', 1, 0.5), { ...opt('P', 3, 9), measure: 'Night shift', label: 'Night shift' }] };
  const m = crashModel(p, inp, { normalDirect: 100, coverage: 'full' });
  ok(stepSizes(null, 5, '1').join() === '1,2,3,4,5' && stepSizes(null, 5, '2').join() === '2,4' && stepSizes(null, 3, 'discrete').join() === '3', 'step sizes: every day, every second day, a lone cap without options');
  ok(stepSizes([{ cap: 1 }, { cap: 2 }, { cap: 3 }], 4, 'discrete').join() === '1,3', 'discrete steps are the cumulative option caps within the row cap');
  const rows = [{ id: 'A', cap: 2, rem: 4 }, { id: 'C', cap: 2, rem: 5 }];
  const sn = snapPicks(rows, { A: { on: true, cut: '3' }, C: { on: true, cut: '1' } }, { step: '2' });
  ok(sn.A.on && sn.A.cut === '2' && !sn.C.on && sn.C.cut === '', 'snapping to a 2 wd step lowers 3 to 2 and unticks a 1 wd cut with no size left');
  ok(editorCuts(rows, { A: { on: true, cut: '1' } }, { step: '2' }).errors.A === 'step' && !editorCuts(rows, { A: { on: true, cut: '2' } }, { step: '2' }).errors.A, 'a cut off the step grid is refused (error step), one on it passes');
  const cal = p.calendars.D7, base = m.measure({}, false);
  const free = accelSequence(m, [{ id: 'A', cap: 2 }, { id: 'C', cap: 2 }], { step: '1' });
  ok(free.stop === 'lock' && free.steps.length === 0 && free.locked.length === 2, 'a parallel 12 d path holds the finish: cuts on A and C gain nothing, both are locked, no step is taken');
  const seq = accelSequence(m, [{ id: 'A', cap: 2 }, { id: 'C', cap: 2 }, { id: 'P', cap: 3 }], { step: '1' });
  ok(seq.steps.length > 0 && seq.steps[0].id === 'P' && seq.steps.every(x => x.gain > 0) && seq.to < seq.from, 'only the costed activity that gains time is used, in order of cost per day gained');
  const tgt = accelSequence(m, [{ id: 'P', cap: 3 }], { step: '1', target: base.end - 2, cal });
  ok(tgt.stop === 'target' && tgt.steps.length === 2, 'the sequence stops as soon as the target date is met (2 of 3 steps)');
  const noTgt = accelSequence(m, [{ id: 'P', cap: 3 }], { step: '1' });
  ok(noTgt.stop !== 'target' && noTgt.steps.length === 3, 'without a target it runs to the caps');
  const byId = new Map([['P', { id: 'P', measure: 'Night shift' }]]);
  const cl = changeLog([{ id: 'P', rem: 12, take: 2 }, { id: 'A', rem: 4, take: 0 }], m.options, byId);
  ok(cl.length === 1 && cl[0].oldRem === 12 && cl[0].newRem === 10 && cl[0].cost === 18 && cl[0].measure === 'Night shift', 'change log lists only cut rows: remaining before and after, price, measure');
  ok(noteLine('ACC01', { measure: 'Night shift', cost: 18, oldRem: 12, newRem: 10 }) === 'Solvarium ACC01 | measure: Night shift | cost: 18 | remaining duration 12 wd to 10 wd', 'the note preview has the exact note format');
  const P = DEMO.project, dm = crashModel(P, demoInputs(), { normalDirect: null, coverage: 'none' }), dc = planCuts(accelPlan(P, dm.step(dm.step(dm.start())).cuts));
  const one = Object.keys(dc)[0], o2 = patchXER(projectToXER(P, solveCPM(P), { start: DEMO.day0 }), dc, { rev: 'ACC01', notes: { [one]: { measure: 'Night shift', cost: 18 } } });
  ok(o2.log.length > 0 && parseXER(o2.text).tables.TASKMEMO.rows.some(r => r.task_memo.includes(noteLine('ACC01', o2.log.find(x => x.id === one)))), 'the preview note equals the note patchXER writes into the XER');
  const e0 = withRowOptions(inp, { A: { days: '1', cost: '3' } }), a0 = e0.crashOptions.find(o => o.act === 'A');
  ok(a0.daysSaved === 1 && a0.totalCost === 3 && e0.crashOptions.length === 3 && inp.crashOptions[0].daysSaved === 2, 'a row edit changes its own option and leaves the setup input untouched');
  const e1 = withRowOptions(inp, { Z: { measure: 'Overtime', days: '2', cost: '', mode: 'STEP', risk: 'permit' } }), z = e1.crashOptions.find(o => o.act === 'Z');
  ok(z && z.measure === 'Overtime' && z.daysSaved === 2 && z.totalCost == null && z.mode === 'STEP' && z.risk === 'permit', 'a row without an option starts one; a blank cost stays unpriced, not free');
}

console.log('G33 targeted optimization: milestone, group cap, unreachable, no cost');
{
  const opt = (act, daysSaved, perDay) => ({ optionId: act, act, mode: 'LINEAR', daysSaved, totalCost: daysSaved * perDay });
  const mileP = mk([
    ['S', 0, []],
    ['A', 10, ['S'], { name: 'Pour deck', wbs: 'Civil' }],
    ['M', 0, ['A'], { name: 'Deck done', wbs: 'Civil' }],
    ['B', 20, ['S'], { name: 'Steel', wbs: 'Mech' }],
    ['E', 0, ['M', 'B'], { name: 'Finish' }],
  ]);
  const mileIn = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', activities: {}, crashOptions: [opt('A', 6, 10), opt('B', 10, 1)] };
  const mileM = crashModel(mileP, mileIn, { normalDirect: 100, coverage: 'full' });
  const mileCal = mileP.calendars.D7, mileBase = mileM.measure({}, false);
  const mileRows = goalRows(mileP, solveCPM(mileP), 'M', mileIn);
  ok(mileRows.some(r => r.id === 'A' && r.name === 'Pour deck') && !mileRows.some(r => r.id === 'B'), 'goal rows are the activities that drive the milestone, not the project finish');
  ok(mileBase.res.EF.M === 10 && mileBase.end === 20, 'hand check: milestone M finishes on day 10, project finish on day 20');
  const mile = targetedOptimize(mileM, mileP, mileRows, { step: '1', cal: mileCal, goal: { kind: 'milestone', id: 'M', target: 7 } });
  const mileAfter = mileM.measure(mile.cuts, false);
  ok(mile.reached && mile.status === 'reached' && mile.daysGained === 3 && mile.activities.length === 1 && mile.activities[0].id === 'A' && mile.activities[0].name === 'Pour deck' && mile.activities[0].cut === 3 && mile.activities[0].cost === 30, 'milestone goal cuts only Pour deck, 3 days, cost 30');
  ok(mileAfter.res.EF.M === 7 && mileAfter.end === 20, 'the milestone is on its target while the project finish has not moved');

  const capP = mk([
    ['S', 0, []],
    ['A', 10, ['S'], { name: 'Civil work', wbs: 'Civil' }],
    ['B', 10, ['A'], { name: 'Mech work', wbs: 'Mech' }],
    ['E', 0, ['B'], { name: 'Finish' }],
  ]);
  const capIn = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', activities: {}, crashOptions: [opt('A', 8, 1), opt('B', 8, 5)] };
  const capM = crashModel(capP, capIn, { normalDirect: 100, coverage: 'full' });
  const capBase = capM.measure({}, false);
  const cap = targetedOptimize(capM, capP, [{ id: 'A', name: 'Civil work', rem: 10, cap: 8 }, { id: 'B', name: 'Mech work', rem: 10, cap: 8 }], { step: '1', cal: capP.calendars.D7, goal: { kind: 'finish', id: 'E', target: capBase.end - 10 }, caps: { Civil: 20 } });
  const cutOf = (id) => (cap.activities.find(a => a.id === id) || {}).cut || 0;
  ok(capBase.end === 20 && cutOf('A') === 2 && cutOf('A') <= Math.floor(10 * 20 / 100) && cutOf('B') === 8 && cap.addedCost === 42, 'a 20% Civil cap cuts A by 2 days, not by its 8-day row cap; Mech is uncapped');

  const missP = mk([['S', 0, []], ['A', 5, ['S'], { name: 'Only' }], ['E', 0, ['A']]]);
  const missIn = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', activities: {}, crashOptions: [opt('A', 1, 4)] };
  const missM = crashModel(missP, missIn, { normalDirect: 100, coverage: 'full' });
  const missBase = missM.measure({}, false);
  const miss = targetedOptimize(missM, missP, [{ id: 'A', name: 'Only', rem: 5, cap: 1 }], { step: '1', cal: missP.calendars.D7, goal: { kind: 'finish', id: 'E', target: missBase.end - 4 } });
  ok(!miss.reached && miss.status === 'not reached' && miss.daysGained === 1 && miss.activities[0].cut === 1 && miss.addedCost === 4, 'an unreachable target reports not reached and the best gain (1 day)');

  const dayP = mk([['S', 0, []], ['A', 4, ['S'], { name: 'Short' }], ['B', 8, ['A'], { name: 'Long' }], ['E', 0, ['B']]]);
  const dayIn = { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', activities: {}, crashOptions: [] };
  const dayM = crashModel(dayP, dayIn, { normalDirect: null, coverage: 'none' });
  const dayBase = dayM.measure({}, false);
  const days = targetedOptimize(dayM, dayP, [{ id: 'A', name: 'Short', rem: 4, cap: 3 }, { id: 'B', name: 'Long', rem: 8, cap: 3 }], { step: '1', cal: dayP.calendars.D7, goal: { kind: 'finish', id: 'E', target: dayBase.end - 2 } });
  ok(days.note === 'no cost data, ranked by days' && days.addedCost == null && days.reached && days.activities.length === 1 && days.activities[0].id === 'B' && days.activities[0].cut === 2 && days.activities[0].cost == null, 'with no crash cost the longer activity is cut first and the note says no cost data, ranked by days');

  const coded = mk([['S', 0, []], ['A', 10, ['S']], ['B', 10, ['A']], ['E', 0, ['B']]]);
  coded.ext = { F16: { codes: { A: { Zone: 'North' }, B: { Zone: 'South' } } } };
  const cg = accelGroups(coded);
  ok(cg.by === 'code' && cg.of.A === 'North' && cg.of.B === 'South', 'a schedule with no WBS groups by activity code value');
  const codeM = crashModel(coded, { money: { indirectRateWeek: 7 }, indirectEndMilestone: 'E', activities: {}, crashOptions: [opt('A', 8, 1), opt('B', 8, 5)] }, { normalDirect: 100, coverage: 'full' });
  const codeBase = codeM.measure({}, false);
  const codedRun = targetedOptimize(codeM, coded, [{ id: 'A', rem: 10, cap: 8 }, { id: 'B', rem: 10, cap: 8 }], { step: '1', cal: coded.calendars.D7, goal: { kind: 'finish', id: 'E', target: codeBase.end - 10 }, caps: { North: 20 } });
  ok((codedRun.cuts.A || 0) === 2 && (codedRun.cuts.B || 0) === 8, 'a 20% cap on the code value North limits A the same way a WBS cap does');
}

console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
