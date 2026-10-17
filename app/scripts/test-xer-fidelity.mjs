// T-01-06 import fidelity: fractional resource units (FEAT-05), notebooks and steps (FEAT-06), actual cost (FEAT-07),
// sub-day loss reported (FEAT-04 slice), soft-link marker on every XER export (FEAT-23).
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { parseXER, xerToProject, projectToXER, markSoftLinks, writeXER } from '../src/io/xer.js';
import { mkXer } from './wp2-fixtures.mjs';
import { networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { activityBac } from '../src/analysis/gantt/progress.js';
import { stepsPct } from '../src/workspace/logic/inspector.js';
import { evaCompute } from '../src/workspace/logic/eva.js';
import { scheduleOf } from '../src/analysis/quality/schedule.js';
import { evaluate, defOf } from '../src/analysis/quality/metrics.js';

let fail = 0;
const ok = (c, m) => { if (!c) fail++; console.log((c ? 'PASS  ' : 'FAIL  ') + m); };
const table = (name, fields, rows) => ['%T\t' + name, '%F\t' + fields.join('\t'), ...rows.map(r => '%R\t' + fields.map(f => r[f] ?? '').join('\t'))].join('\r\n');
const withTables = (xer, ...tables) => xer.replace(/\r\n%E$/, '\r\n' + tables.join('\r\n') + '\r\n%E');

const base = mkXer({
  projects: [{ id: 1, name: 'MAIN', flag: 'Y', dd: '2025-01-08 08:00', tasks: [
    { id: 101, code: 'A', h: 16, status: 'TK_Complete', as: '2025-01-06 08:00', ae: '2025-01-07 16:00', extra: { phys_complete_pct: 100 } },
    { id: 102, code: 'B', h: 40, rh: 20, status: 'TK_Active', as: '2025-01-07 08:00', extra: { phys_complete_pct: 50 } },
    { id: 103, code: 'C', h: 12 },
  ] }],
  links: [[102, 101, 'FS', 0], [103, 102, 'FS', 0]],
});
const rsrc = table('RSRC', ['rsrc_id', 'rsrc_short_name', 'rsrc_name', 'rsrc_type', 'clndr_id'], [
  { rsrc_id: 1, rsrc_short_name: 'VSL', rsrc_name: 'Vessel', rsrc_type: 'RT_Equip', clndr_id: 1 },
  { rsrc_id: 2, rsrc_short_name: 'SUP', rsrc_name: 'Supervisor', rsrc_type: 'RT_Labor', clndr_id: 1 },
]);
const rate = table('RSRCRATE', ['rsrc_rate_id', 'rsrc_id', 'max_qty_per_hr', 'cost_per_qty'], [
  { rsrc_rate_id: 1, rsrc_id: 1, max_qty_per_hr: 2, cost_per_qty: 100 },
  { rsrc_rate_id: 2, rsrc_id: 2, max_qty_per_hr: 1, cost_per_qty: 10 },
]);
const tr = table('TASKRSRC', ['taskrsrc_id', 'task_id', 'proj_id', 'rsrc_id', 'target_qty_per_hr', 'target_qty', 'act_reg_cost', 'act_ot_cost', 'act_reg_qty', 'act_ot_qty'], [
  { taskrsrc_id: 1, task_id: 101, proj_id: 1, rsrc_id: 1, target_qty_per_hr: 0.5, target_qty: 8, act_reg_cost: 800, act_ot_cost: 50, act_reg_qty: 8, act_ot_qty: 0.5 },
  { taskrsrc_id: 2, task_id: 102, proj_id: 1, rsrc_id: 1, target_qty_per_hr: 1.5, target_qty: 60, act_reg_cost: 2400, act_ot_cost: 0, act_reg_qty: 24 },
  { taskrsrc_id: 3, task_id: 102, proj_id: 1, rsrc_id: 2, target_qty_per_hr: 0.25, target_qty: 10, act_reg_cost: 40, act_ot_cost: '', act_reg_qty: 4 },
  { taskrsrc_id: 4, task_id: 103, proj_id: 1, rsrc_id: 2, target_qty_per_hr: 1, target_qty: 12 },
]);
const pc = table('PROJCOST', ['cost_item_id', 'task_id', 'proj_id', 'target_cost', 'act_cost', 'remain_cost'], [
  { cost_item_id: 1, task_id: 102, proj_id: 1, target_cost: 500, act_cost: 120, remain_cost: 380 },
]);
const memoType = table('MEMOTYPE', ['memo_type_id', 'seq_num', 'eps_flag', 'proj_flag', 'wbs_flag', 'task_flag', 'memo_type'], [
  { memo_type_id: 7, seq_num: 1, eps_flag: 'N', proj_flag: 'N', wbs_flag: 'N', task_flag: 'Y', memo_type: 'Constraint rationale' },
]);
const memo = table('TASKMEMO', ['memo_id', 'task_id', 'memo_type_id', 'proj_id', 'task_memo'], [
  { memo_id: 1, task_id: 102, memo_type_id: 7, proj_id: 1, task_memo: '<HTML><BODY><P>Weather window &amp; crane<BR>slot</P></BODY></HTML>' },
  { memo_id: 2, task_id: 999, memo_type_id: 7, proj_id: 2, task_memo: 'other project' },
]);
const proc = table('TASKPROC', ['proc_id', 'task_id', 'proj_id', 'seq_num', 'proc_name', 'complete_flag', 'proc_wt', 'complete_pct'], [
  { proc_id: 1, task_id: 102, proj_id: 1, seq_num: 2, proc_name: 'Lift', complete_flag: 'N', proc_wt: 3, complete_pct: 0 },
  { proc_id: 2, task_id: 102, proj_id: 1, seq_num: 1, proc_name: 'Rig', complete_flag: 'Y', proc_wt: 1, complete_pct: 100 },
  { proc_id: 3, task_id: 102, proj_id: 1, seq_num: 3, proc_name: 'Weld', complete_flag: 'N', proc_wt: 4, complete_pct: 50 },
]);
const text = withTables(base, rsrc, rate, tr, pc, memoType, memo, proc);
const { project, meta } = xerToProject(text);
const by = Object.fromEntries(project.activities.map(a => [a.id, a]));

console.log('— FEAT-05 fractional units —');
ok(by.A.req.VSL === 1 && by.B.req.VSL === 2 && by.B.req.SUP === 1, 'engine demand stays whole (AIRL levelling): A VSL 1, B VSL 2 / SUP 1');
ok(by.A.reqRaw && by.A.reqRaw.VSL === 0.5 && by.B.reqRaw.VSL === 1.5 && by.B.reqRaw.SUP === 0.25, 'raw P6 units kept next to it on a.reqRaw (0.5, 1.5, 0.25)');
ok(!by.C.reqRaw, 'whole units carry no reqRaw');
ok(meta.warnings.some(w => /3 resource assignment\(s\) with fractional units/.test(w)), 'import warns with the count of rounded assignments');
const rates = Object.fromEntries(project.resources.map(r => [r.id, r.rate]));
ok(Math.abs(activityBac(by.B, rates) - (1.5 * 800 + 0.25 * 80) * by.B.dur) < 1e-6, 'budget cost uses the raw units (1.5 x 800/d + 0.25 x 80/d)');
const edited = { ...by.B, req: { ...by.B.req, VSL: 3 } };
ok(Math.abs(activityBac(edited, rates) - (3 * 800 + 0.25 * 80) * by.B.dur) < 1e-6, 'a demand edited since the import wins over the stale raw value');
{
  const out = projectToXER(project, E.solveCPM(project), { start: meta.day0, source: text, taskIdMap: meta.taskIdMap });
  const back = xerToProject(out).project, bb = Object.fromEntries(back.activities.map(a => [a.id, a]));
  ok(bb.B.reqRaw && bb.B.reqRaw.VSL === 1.5 && bb.B.reqRaw.SUP === 0.25 && bb.A.reqRaw.VSL === 0.5, 'export writes the raw units: a round trip keeps 1.5 / 0.25 / 0.5');
}

console.log('— FEAT-06 notebooks and steps —');
const notes = project.ext && project.ext.U04 && project.ext.U04.notes;
ok(notes && notes.B && notes.B.length === 1 && Object.keys(notes).length === 1, 'TASKMEMO of this project lands in the activity notes (other projects skipped)');
ok(notes && notes.B[0].text === 'Constraint rationale\nWeather window & crane\nslot', 'topic as heading, HTML stripped to text, entities decoded (got ' + JSON.stringify(notes && notes.B[0].text) + ')');
ok(notes && notes.B[0].src === 'P6' && notes.B[0].by === 'P6', 'the note is marked as imported from P6');
ok(Array.isArray(by.B.steps) && by.B.steps.map(s => s.name).join() === 'Rig,Lift,Weld', 'TASKPROC read into a.steps in seq order');
ok(by.B.steps[0].weight === 1 && by.B.steps[0].pct === 100 && by.B.steps[2].pct === 50, 'step weight and % kept (complete_flag Y = 100 %)');
ok(stepsPct(by.B) === 38, 'physical % derived from weighted steps: (1x100 + 3x0 + 4x50) / 8 = 37.5 -> 38 (got ' + stepsPct(by.B) + ')');
ok(stepsPct(by.C) == null, 'no steps, no derived %');
ok(meta.warnings.some(w => /1 activity notebook/.test(w)) && meta.warnings.some(w => /3 activity step/.test(w)), 'import reports notebooks and steps');
{
  const out = projectToXER(project, E.solveCPM(project), { start: meta.day0, source: text, taskIdMap: meta.taskIdMap });
  const px = parseXER(out);
  ok(px.tables.TASKMEMO && px.tables.TASKMEMO.rows.length === 1 && px.tables.TASKPROC && px.tables.TASKPROC.rows.length === 3, 'notebooks and steps written back through writeBackXER');
}

console.log('— FEAT-07 actual cost —');
ok(by.A.actCost === 850, 'A: act_reg_cost + act_ot_cost = 850 (got ' + by.A.actCost + ')');
ok(by.B.actCost === 2400 + 40 + 120, 'B: TASKRSRC actuals + PROJCOST act_cost = 2560 (got ' + by.B.actCost + ')');
ok(by.C.actCost == null, 'C: no actuals, no field');
ok(meta.actualCost && meta.actualCost.source === 'import' && meta.actualCost.total === 3410 && meta.actualCost.activities === 2, 'meta.actualCost = { source: import, total, activities }');
{
  const r = evaCompute({ project, startDate: meta.day0 });
  ok(r.ok && Math.abs(r.project.acwp - 3410) < 1e-6, 'EVA ACWP is the imported actual cost (got ' + (r.project && r.project.acwp) + ')');
  ok(r.ok && r.project.cpi != null, 'CPI is computed, not n/c');
  ok(r.notes.some(n => n.code === 'importActual'), 'EVA notes say the actuals came from the import');
  const s = scheduleOf(project, E.solveCPM(project)), v = evaluate(defOf({ code: 'RC3' }), s);
  ok(v.result !== 'n/c' && v.value != null, 'RC3 cost variance scores from the imported actuals (got ' + v.result + ' ' + v.text + ' ' + (v.why || '') + ')');
}

console.log('— FEAT-04 slice: sub-day loss is reported —');
{
  const x24 = mkXer({ projects: [{ id: 1, name: 'OFF', flag: 'Y', tasks: [{ id: 1, code: 'P', h: 30 }, { id: 2, code: 'Q', h: 16 }, { id: 3, code: 'R', h: 12 }] }], links: [[2, 1, 'FS', 4], [3, 2, 'FS', 0]] });
  const r = xerToProject(x24);
  ok(r.meta.subDay && r.meta.subDay.durations === 2 && r.meta.subDay.lags === 1, 'meta.subDay counts durations (30 h, 12 h) and lags (4 h) that are not whole days');
  ok(r.meta.warnings.some(w => /not whole days/.test(w)), 'the import warns that those dates can differ from P6');
}

console.log('— FEAT-23 soft-link marker —');
{
  const p = E.buildConstruction();
  const tgt = p.activities.find(a => (a.preds || []).length);
  tgt.preds[0] = { ...tgt.preds[0], soft: true, run: 'R7' };
  const xer = markSoftLinks(E.toXER(p, E.solveCPM(p), { start: '2024-01-01' }), p);
  const tp = parseXER(xer).tables.TASKPRED;
  ok(tp.rows.filter(r => /^SOFT/.test(r.comments)).length === 1 && tp.rows.some(r => r.comments === 'SOFT R7'), 'markSoftLinks writes "SOFT <run>" on the soft relationship only');
  const plain = E.buildConstruction(), x0 = E.toXER(plain, E.solveCPM(plain), { start: '2024-01-01' });
  ok(markSoftLinks(x0, plain) === x0, 'no soft link: the file is unchanged');
  const io = readFileSync(new URL('../src/state/io.js', import.meta.url), 'utf8');
  ok(io.includes('markSoftLinks(writeBackXER('), 'the header Export XER passes through markSoftLinks');
  const opt = readFileSync(new URL('../src/workspace/logic/optRun.js', import.meta.url), 'utf8');
  ok(opt.includes("markSoftLinks as markSoftXer") || opt.includes('return markSoftLinks('), 'optRun.markSoftXer is the same function (one implementation)');
}

console.log('— FEAT-22 Projects tab accepts .csv —');
{
  const pt = readFileSync(new URL('../src/projects/ProjectsTab.jsx', import.meta.url), 'utf8');
  ok(/accept="[^"]*\.csv/.test(pt), 'the Projects tab Import picker lists .csv');
}

console.log('— ACC-P6 round trip: P6 activity settings the day grid does not hold are written back from the source —');
{
  // est_wt, lock_plan_flag, auto_compute_act_flag, rev_fdbk_flag, the expected finish (read by Use Expected Finish Dates) and the external dates
  // (scheduling inputs of an activity with links to another project) are P6 inputs the import does not model: the export keeps the source's own
  const set = { est_wt: '0.5', lock_plan_flag: 'Y', auto_compute_act_flag: 'Y', rev_fdbk_flag: 'Y', expect_end_date: '2025-01-15 17:00', external_early_start_date: '2025-01-09 08:00', external_late_end_date: '2025-02-28 17:00' };
  const px = parseXER(base);
  px.tables.TASK.fields.push(...Object.keys(set));
  for (const r of px.tables.TASK.rows) Object.assign(r, r.task_code === 'C' ? set : Object.fromEntries(Object.keys(set).map(k => [k, ''])));
  const text = writeXER(px), { project, meta } = xerToProject(text);
  const out = parseXER(projectToXER(project, E.solveCPM(project), { start: meta.day0, source: text, taskIdMap: meta.taskIdMap })).tables.TASK.rows;
  const c = out.find(r => r.task_code === 'C'), a = out.find(r => r.task_code === 'A');
  ok(Object.entries(set).every(([k, v]) => c[k] === v), 'every one is written back as the source had it (' + Object.keys(set).filter(k => c[k] !== set[k]).join(', ') + ')');
  ok(Object.keys(set).every(k => (a[k] ?? '') === ''), 'an activity without them stays blank');
}

console.log('— ACC-P6 round trip: the P6 profile writes the minute CPM dates and floats (P6 own numbers) —');
{
  // calendar Mon-Fri 08:00-16:00, data date Mon 2025-01-06 08:00. A 4 h -> B 4 h (FS); C 16 h alone drives the finish (Tue 16:00).
  // Hand: A 08:00-12:00 Mon, late Tue 08:00-12:00, TF 8 h, FF 0 h; B Mon 12:00-16:00, late Tue 12:00-16:00, TF 8 h, FF 8 h; C TF 0 h, the only driving activity.
  // The day grid holds whole days, so without the minute CPM B would start on Tuesday.
  const text = mkXer({ projects: [{ id: 1, name: 'MAIN', tasks: [{ id: 101, code: 'A', h: 4 }, { id: 102, code: 'B', h: 4 }, { id: 103, code: 'C', h: 16 }] }], links: [[102, 101]] });
  const { project, meta } = xerToProject(text), net = networkFromXer(parseXER(text)), res = solveTimeCpm(net);
  const rows = parseXER(projectToXER(project, E.solveCPM(project), { start: meta.day0, source: text, taskIdMap: meta.taskIdMap, minute: { net, res } })).tables.TASK.rows;
  const R = Object.fromEntries(rows.map(r => [r.task_code, r]));
  const got = (c) => [R[c].early_start_date, R[c].early_end_date, R[c].late_start_date, R[c].late_end_date, R[c].total_float_hr_cnt, R[c].free_float_hr_cnt, R[c].driving_path_flag].join(' ');
  ok(got('A') === '2025-01-06 08:00 2025-01-06 12:00 2025-01-07 08:00 2025-01-07 12:00 8 0 N', 'A: P6 dates and floats in hours (' + got('A') + ')');
  ok(got('B') === '2025-01-06 12:00 2025-01-06 16:00 2025-01-07 12:00 2025-01-07 16:00 8 8 N', 'B starts at noon, free float to the project finish (' + got('B') + ')');
  ok(got('C') === '2025-01-06 08:00 2025-01-07 16:00 2025-01-06 08:00 2025-01-07 16:00 0 0 Y', 'C is the longest path (' + got('C') + ')');
  ok(['A', 'B', 'C'].every(c => R[c].restart_date === R[c].early_start_date && R[c].reend_date === R[c].early_end_date && R[c].rem_late_start_date === R[c].late_start_date && R[c].rem_late_end_date === R[c].late_end_date), 'remaining dates equal the early / late dates, as P6 stores them');
}

console.log('— driving_path_flag written by toXER, read back by the import —');
{
  const p = E.buildConstruction(), cpm = E.solveCPM(p), x = E.toXER(p, cpm, { start: '2024-01-01', cpm });
  const rows = parseXER(x).tables.TASK.rows;
  const crit = p.activities.filter(a => cpm.TF[a.id] <= 0).map(a => a.id).sort().join(), flagged = rows.filter(r => r.driving_path_flag === 'Y').map(r => r.task_code).sort().join();
  ok(crit.length > 0 && flagged === crit && rows.every(r => r.driving_path_flag === 'Y' || r.driving_path_flag === 'N'), 'driving_path_flag is Y exactly on the activities with total float <= 0, N elsewhere');
  const back = Object.entries(xerToProject(x).meta.p6Dates).filter(([, d]) => d.driving).map(([id]) => id).sort().join();
  ok(back === crit, 'the import reads the same set back (the crash step-0 check can compare it)');
}

console.log(fail ? '\n' + fail + ' check(s) FAILED' : '\nAll checks passed');
process.exit(fail ? 1 : 0);
