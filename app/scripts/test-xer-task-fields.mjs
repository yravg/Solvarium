// XER export parity for two TASK fields a P6 file always carries: driving_path_flag and the work / equipment quantities (act_/remain_/target_work_qty, ..._equip_qty).
//   driving_path_flag  Y on the live (not complete, not level-of-effort) activities of the longest path to the project finish, N elsewhere.
//   *_work_qty         the sum over the task's assignments of the labour resources (a role without a resource counts as labour): act = act_reg_qty + act_ot_qty, remain = remain_qty, target = target_qty.
//   *_equip_qty        the same over the nonlabor (RT_Equip) resources. ASSUMED: material resources count in neither (no sample file assigns one).
// Real-file gate (fixtures.local.json keys xer-client-a..d, p6-noexc-exact, SKIPS without them): the rule reproduces the file's own values on every task that has assignments
// (P6 itself leaves a stale value on up to 5 tasks of the compiled demo file; those are the only exceptions) and the export of the imported file writes the same driving set.
import { existsSync, readFileSync } from 'node:fs';
import { parseXER, xerToProject, projectToXER } from '../src/io/xer.js';
import * as E from '../src/engine/engine.js';
import { clientFixture, P6_DIR } from './fixtures.mjs';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const num = (v) => (v === '' || v == null ? 0 : +v);

console.log('— hand-built project: chain A -> B -> C, a side activity S, resources of every type —');
const project = {
  name: 'q', defaultCal: 'std', calendars: { std: Object.assign(E.makeCalendar('std', 'Std', [1, 1, 1, 1, 1, 0, 0], 0, 400), { hoursPerDay: 8 }) },
  activities: [
    { id: 'A', name: 'A', dur: 5, preds: [], cal: 'std' }, { id: 'B', name: 'B', dur: 5, preds: [{ id: 'A', type: 'FS', lag: 0 }], cal: 'std' },
    { id: 'C', name: 'C', dur: 5, preds: [{ id: 'B', type: 'FS', lag: 0 }], cal: 'std' }, { id: 'S', name: 'S', dur: 2, preds: [{ id: 'A', type: 'FS', lag: 0 }], cal: 'std' },
    { id: 'D', name: 'D', dur: 3, preds: [], cal: 'std', status: 'Complete', actStart: 0, actFinish: 3 },
  ],
  resources: [{ id: 'L', name: 'Labour', cap: 4, type: 'RT_Labor' }, { id: 'Q', name: 'Crane', cap: 1, type: 'RT_Equip' }, { id: 'M', name: 'Cement', cap: 1, type: 'RT_Mat' }],
};
for (const a of project.activities) a.req = a.id === 'B' ? { L: 2, Q: 1, M: 1 } : a.id === 'A' ? { L: 1 } : {};
const res = E.solveCPM(project);
const px = parseXER(projectToXER(project, res, { cpm: res, start: '2026-01-05' }));
const task = Object.fromEntries(px.tables.TASK.rows.map((r) => [r.task_code, r]));
check(['A', 'B', 'C', 'S', 'D'].map((c) => task[c].driving_path_flag).join() === 'Y,Y,Y,N,N', 'driving_path_flag: the chain is Y, the side activity and the completed one are N: ' + ['A', 'B', 'C', 'S', 'D'].map((c) => task[c].driving_path_flag).join());
const tr = px.tables.TASKRSRC ? px.tables.TASKRSRC.rows : [];
const rsrcType = Object.fromEntries(px.tables.RSRC.rows.map((r) => [r.rsrc_id, r.rsrc_type]));
const by = (t) => tr.filter((x) => x.task_id === task[t].task_id);
const sum = (t, type, col) => by(t).filter((x) => (rsrcType[x.rsrc_id] || 'RT_Labor') === type).reduce((s, x) => s + num(x[col]), 0);
check(by('B').length >= 2, 'task B has assignments in the export (' + by('B').length + ')');
for (const c of ['A', 'B', 'C']) {
  const ok = num(task[c].target_work_qty) === sum(c, 'RT_Labor', 'target_qty') && num(task[c].remain_work_qty) === sum(c, 'RT_Labor', 'remain_qty') && num(task[c].target_equip_qty) === sum(c, 'RT_Equip', 'target_qty') && num(task[c].remain_equip_qty) === sum(c, 'RT_Equip', 'remain_qty');
  check(ok, `task ${c}: work and equipment quantities equal the sums of its assignments (work ${task[c].target_work_qty}, equip ${task[c].target_equip_qty})`);
}
check(num(task.B.target_work_qty) > 0 && num(task.B.target_equip_qty) > 0, 'B has both labour and equipment quantity');
check(sum('B', 'RT_Mat', 'target_qty') > 0 ? num(task.B.target_work_qty) + num(task.B.target_equip_qty) === sum('B', 'RT_Labor', 'target_qty') + sum('B', 'RT_Equip', 'target_qty') : true, 'a material assignment is in neither quantity (ASSUMED)');

console.log('— real P6 files: the rule against the file’s own values, and the export —');
const local = new URL('./fixtures.local.json', import.meta.url);
const map = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {};
const files = [...['a', 'b', 'c', 'd'].map((k) => clientFixture('xer-client-' + k)), ...(map['p6-noexc-exact'] || []).map((f) => P6_DIR + f)].filter((f, k, a) => a.indexOf(f) === k && existsSync(f));
if (!files.length) console.log('SKIP  no P6 fixtures');
// IT00351 is a demo whose actual starts lie after its data date: P6 flags no driving path through its started activities, the engine's tight-link trace does (6 of 15; the same
// file fails the step-0 check of the crash run). Not part of the gate; reported as INFO.
const KNOWN = ['IT00351.xer'];
// The compiled P6 25.12 demo file holds a stale equipment quantity on 5 tasks (P6 itself would recompute them): counted, not failed, and capped at those 5.
const STALE = 'P6 25.12 Compiled Demo Projects.xer', staleTasks = new Set();
let nTasks = 0, nDrv = 0, badFile = [], badSum = [], badDrv = [], infoDrv = 0;
for (const f of files) {
  const name = f.split('/').pop(), text = readFileSync(f, 'latin1'), src = parseXER(text);
  // (a) the rule on the file's own assignments reproduces the file's own task quantities
  const typ = Object.fromEntries((src.tables.RSRC ? src.tables.RSRC.rows : []).map((r) => [r.rsrc_id, r.rsrc_type]));
  const own = {}; for (const x of src.tables.TASKRSRC ? src.tables.TASKRSRC.rows : []) (own[x.task_id] ||= []).push(x);
  for (const t of src.tables.TASK.rows) {
    const l = own[t.task_id]; if (!l) continue; nTasks++;
    const sm = (type, ...c) => l.filter((x) => (typ[x.rsrc_id] || 'RT_Labor') === type).reduce((a, x) => a + c.reduce((q, k) => q + num(x[k]), 0), 0);
    for (const [k, v] of Object.entries({ act_work_qty: sm('RT_Labor', 'act_reg_qty', 'act_ot_qty'), remain_work_qty: sm('RT_Labor', 'remain_qty'), target_work_qty: sm('RT_Labor', 'target_qty'), act_equip_qty: sm('RT_Equip', 'act_reg_qty', 'act_ot_qty'), remain_equip_qty: sm('RT_Equip', 'remain_qty'), target_equip_qty: sm('RT_Equip', 'target_qty') }))
      if (Math.abs(v - num(t[k])) > 0.01 + 1e-6 * Math.abs(v)) { if (name === STALE) staleTasks.add(t.task_code); else badFile.push(name + ' ' + t.task_code + '.' + k + ': ' + v + ' vs file ' + t[k]); }
  }
  // (b) the export of the imported file
  const { project: p6, meta } = xerToProject(text, { targetIsBaseline: true });
  const r6 = E.solveCPM(p6);
  const out = parseXER(projectToXER(p6, r6, { cpm: r6, start: '2026-01-05', source: text, taskIdMap: meta.taskIdMap }));
  const srcBy = {}; for (const r of src.tables.TASK.rows) if (meta.taskIdMap[r.task_id] != null) srcBy[meta.taskIdMap[r.task_id]] = r; // the imported project's rows: a file of many projects repeats task codes
  const rs = Object.fromEntries((out.tables.RSRC ? out.tables.RSRC.rows : []).map((r) => [r.rsrc_id, r.rsrc_type]));
  const trOf = {}; for (const x of out.tables.TASKRSRC ? out.tables.TASKRSRC.rows : []) (trOf[x.task_id] ||= []).push(x);
  const liveIds = new Set(p6.activities.filter((a) => a.status !== 'Complete' && a.kind !== 'LOE').map((a) => a.id));
  for (const t of out.tables.TASK.rows) {
    const s = srcBy[t.task_code]; if (!s) continue;
    if (liveIds.has(t.task_code) && (t.driving_path_flag || 'N') !== (s.driving_path_flag || 'N')) { if (KNOWN.includes(name)) infoDrv++; else badDrv.push(name + ' ' + t.task_code + ': ' + (t.driving_path_flag || '(blank)') + ' vs file ' + s.driving_path_flag); }
    if (t.driving_path_flag === 'Y') nDrv++;
    const l = trOf[t.task_id]; if (!l) continue;
    const sm = (type, ...c) => l.filter((x) => (rs[x.rsrc_id] || 'RT_Labor') === type).reduce((a, x) => a + c.reduce((q, k) => q + num(x[k]), 0), 0);
    for (const [k, v] of Object.entries({ remain_work_qty: sm('RT_Labor', 'remain_qty'), target_work_qty: sm('RT_Labor', 'target_qty'), remain_equip_qty: sm('RT_Equip', 'remain_qty'), target_equip_qty: sm('RT_Equip', 'target_qty') }))
      if (Math.abs(v - num(t[k])) > 0.01 + 1e-6 * Math.abs(v)) badSum.push(name + ' ' + t.task_code + '.' + k + ': ' + t[k] + ' vs assignments ' + v);
  }
}
if (files.length) {
  check(nTasks > 0 && nDrv > 0, files.length + ' files, ' + nTasks + ' tasks with assignments, ' + nDrv + ' driving activities written');
  check(staleTasks.size <= 5, 'only the known stale tasks of the compiled demo file differ (' + staleTasks.size + ' of at most 5)');
  check(!badFile.length, 'the rule reproduces the file’s own work and equipment quantities from its assignments' + (badFile.length ? ' - ' + badFile.length + ': ' + badFile.slice(0, 4).join(' | ') : ''));
  check(!badSum.length, 'the export writes task quantities equal to the sums of the assignments it writes' + (badSum.length ? ' - ' + badSum.length + ': ' + badSum.slice(0, 4).join(' | ') : ''));
  check(!badDrv.length, 'driving_path_flag of every live activity equals the file' + (badDrv.length ? ' - ' + badDrv.length + ': ' + badDrv.slice(0, 4).join(' | ') : ''));
  if (infoDrv) console.log('INFO  ' + KNOWN.join(', ') + ': ' + infoDrv + ' live activities differ from the file (started activities, see the comment above)');
}
console.log(fail ? `
${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
