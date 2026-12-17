// P6BP-020..040, 140, 143: General and Status edits, and the TASK fields the import keeps on the activity.
import fs from 'node:fs';
import { CSTR_ENGINE, parseP6Date, parseXER, xerToProject, writeBackXER } from '../src/io/xer.js';
import { fieldsFromRow, taskPatch, ACTIVITY_TYPES, DUR_TYPES, PCT_TYPES } from '../src/io/p6TaskFields.js';
import { p6xmlToTables } from '../src/io/p6xml.js';
import { writeP6XML } from '../src/io/p6xmlWrite.js';
import { progressPct } from '../src/analysis/gantt/progress.js';
import { activityState } from '../src/workspace/logic/activityProps.js';
import * as G from '../src/workspace/p6bp/generalStatus.js';
import strings from '../src/i18n/ws/p6bp2.json' with { type: 'json' };

let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('FAIL  ' + m); } else console.log('PASS  ' + m); };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), m + (JSON.stringify(a) === JSON.stringify(b) ? '' : '  got ' + JSON.stringify(a)));

const day0 = Date.UTC(2024, 9, 14);
const cal = { id: 'c5', name: 'Five day' };
const proj = (acts, extra = {}) => ({ name: 'P', horizon: 80, defaultCal: 'c5', calendars: { c5: cal, c7: { id: 'c7', name: 'Seven day' } }, resources: [], activities: acts, dataDate: 0, ...extra });
const A = { id: 'A', name: 'Dig', dur: 10, preds: [], req: { L1: 2, E1: 1 }, cal: 'c5' };
const res = [{ id: 'L1', name: 'Crew', type: 'RT_Labor', rate: 10 }, { id: 'E1', name: 'Crane', type: 'RT_Equip', rate: 20 }, { id: 'M1', name: 'Concrete', type: 'RT_Mat', rate: 4 }];

ok(JSON.stringify(G.CSTR_P6) === JSON.stringify(CSTR_ENGINE), 'primary constraint codes are the importer map');
ok(G.CSTR_CHOICES.filter(Boolean).every((c) => G.CSTR_P6[c]) && G.CSTR_CHOICES.length === 10, 'ten constraint choices, None first');
ok(G.dateGrey('') && G.dateGrey('CS_ALAP') && !G.dateGrey('CS_MSO'), 'constraint date grey for None and ALAP');
ok(ACTIVITY_TYPES.length === 6 && DUR_TYPES.length === 4 && PCT_TYPES.length === 4, 'six activity types, four duration types, four percent types');

{
  const p = proj([{ ...A }]);
  const fin = G.setActivityType(p, 'A', 'TT_FinMile');
  const a = fin.project.activities[0];
  eq([a.dur, a.msKind, a.p6Type, a.kind, a.primary], [0, 'finish', 'TT_FinMile', undefined, undefined], 'Finish Milestone sets duration 0 and the finish kind');
  ok(!G.setDurType(fin.project, 'A', 'DT_FixedQty').ok && G.resourceChoices(fin.project, a).length === 0, 'duration type refused and primary list empty on a milestone');
  const loe = G.setActivityType(p, 'A', 'TT_LOE').project.activities[0];
  eq([loe.kind, loe.p6Type], ['LOE', 'TT_LOE'], 'Level of Effort sets kind LOE');
  const wbs = G.setActivityType(p, 'A', 'TT_WBS').project.activities[0];
  eq(wbs.kind, 'LOE', 'WBS Summary is the LOE kind, with its own type');
  const back = G.setActivityType(fin.project, 'A', 'TT_Task').project.activities[0];
  eq([back.p6Type, back.dur, back.msKind], ['TT_Task', 1, undefined], 'leaving a milestone restores a one-day task');
}

{
  const p = proj([{ ...A, wbs: 'Civil' }], { resources: res, wbsNames: { Civil: 'Civil works', 'Civil / Pipe': 'Pipe' } });
  const moved = G.setWbs(p, 'A', 'Civil / Pipe');
  eq(moved.project.activities[0].wbs, 'Civil / Pipe', 'WBS picker moves the activity under the node');
  ok(G.wbsChoices(p).some((w) => w.path === 'Civil / Pipe' && w.name === 'Pipe'), 'WBS picker lists the tree');
  const cal = G.setCalendar(p, 'A', 'c7');
  eq(cal.project.activities[0].cal, 'c7', 'calendar picker commits the inspector calendar id');
  ok(G.calendarChoices(p).map((c) => c.id).join() === 'c5,c7', 'calendar list is the project calendars');
  const pri = G.setPrimary({ ...p, activities: [{ ...A, assignments: [{ resource: 'L1', primary: false }, { resource: 'E1', primary: false }] }] }, 'A', 'L1');
  const pa = pri.project.activities[0];
  eq([pa.primary, pa.assignments.map((r) => r.primary)], ['L1', [true, false]], 'primary flag lands on that assignment');
  ok(!G.setPrimary(G.setActivityType(p, 'A', 'TT_Mile').project, 'A', 'L1').ok, 'a milestone has no primary resource');
  const obs = proj([{ ...A, wbs: 'Civil', obsName: 'Site lead' }]);
  eq(G.responsibleManager(obs, obs.activities[0]), 'Site lead', 'OBS name of the WBS node wins');
  const mgr = proj([{ ...A, wbs: 'Civil' }], { ext: { F21: { attrs: { struct_main: { 1: { manager: 'Ada' } } } } } });
  eq(G.responsibleManager(mgr, mgr.activities[0]), 'Ada', 'otherwise the phase manager');
  const ro = fs.readFileSync(new URL('../src/workspace/p6bp/General.jsx', import.meta.url), 'utf8');
  ok(/data-testid="p6bp-mgr"[\s\S]*readOnly/.test(ro) && /api\.commit\(/.test(ro), 'manager is read-only and other edits commit once');
}

{
  const p = proj([{ ...A, status: 'Active', actStart: 6, remain: 4 }], { dataDate: 10, resources: res });
  let b = G.durationBox(p.activities[0], 10);
  eq([b.actual, b.remaining, b.atComplete], [4, 4, 8], 'at complete is actual plus remaining');
  const rem = G.setRemaining(p, 'A', '6');
  eq(rem.project.activities[0].remain, 6, 'remaining on a started activity edits remain');
  b = G.durationBox(rem.project.activities[0], 10);
  eq([b.actual, b.remaining, b.atComplete], [4, 6, 10], 'editing remaining leaves actual and moves at complete');
  const orig = G.setOriginal(p, 'A', '12');
  eq(orig.project.activities[0].dur, 12, 'original edits dur');
  ok(!G.setRemaining(proj([A]), 'A', '3').ok, 'remaining is refused before the activity starts');
  const mile = G.setActivityType(p, 'A', 'TT_Mile').project.activities[0];
  eq(G.durationBox(mile, 10), { original: 0, actual: 0, remaining: 0, atComplete: 0 }, 'a milestone duration box is 0');
  eq(G.floatCells(true, '3d', '1d'), { tf: '', ff: '' }, 'float is blank on a milestone');
  eq(G.floatCells(false, '3d', '1'), { tf: '3d', ff: '1' }, 'otherwise float is the table TF and the inspector free float');
  eq(G.unitsBox(p, mile, 'laborUnits'), { budget: 0, actual: 0, remain: 0, atComplete: 0 }, 'a milestone units box is 0');
}

{
  const p = proj([{ ...A }], { dataDate: 4 });
  const st = G.setStarted(p, 'A', true, 4);
  eq([st.project.activities[0].actStart, st.project.activities[0].status], [4, 'Active'], 'Started sets the actual start and In Progress');
  const bad = G.setFinished(st.project, 'A', true, 3);
  eq(bad.error, 'ws.p6bp2.finish_before_start', 'finish before start is refused');
  const done = G.setFinished(st.project, 'A', true, 9);
  eq([done.project.activities[0].status, done.project.activities[0].actFinish], ['Complete', 9], 'Finished sets the actual finish');
  const off = G.setStarted(done.project, 'A', false, 0);
  ok(off.project.activities[0].actStart == null && off.project.activities[0].status == null, 'untick Started clears the actuals');
}

{
  const p = proj([{ ...A }]);
  const exp = G.setStoredDay(p, 'A', 'expFinish', 20);
  eq(exp.project.activities[0].expFinish, 20, 'expected finish is stored on the activity');
  ok(!G.setStoredDay(p, 'A', 'suspendDay', 3).ok, 'suspend is refused before start');
  const live = proj([{ ...A, status: 'Active', actStart: 2 }], { dataDate: 10 });
  const sus = G.setStoredDay(live, 'A', 'suspendDay', 8).project;
  const withSus = G.setStoredDay(sus, 'A', 'resumeDay', 12).project;
  eq(activityState(withSus.activities[0], withSus).key, 'interrupted', 'suspend before the data date and a later resume reads interrupted');
  const resumed = G.setStoredDay(withSus, 'A', 'resumeDay', 9).project;
  eq(activityState(resumed.activities[0], resumed).key, 'inProgress', 'a resume on or before the data date is in progress again');
  const phys = G.setPhys(p, 'A', '40');
  eq(phys.project.activities[0].phys, 40, 'typing 40 stores 40 on the activity');
  eq(progressPct({ ...phys.project.activities[0], dur: 10 }, 'phys'), 40, 'the Gantt bar with field phys shows 40');
  const typed = G.setPctType(phys.project, 'A', 'CP_Drtn').project;
  eq(G.shownPct(typed, typed.activities[0]).key, 'pct_dur', 'Status names Duration % when that type is selected');
}

{
  const p = proj([{ ...A }]);
  const c = G.setConstraint(p, 'A', 1, 'CS_MSOA', 5);
  eq(c.project.activities[0].cstr, { type: 'SNET', day: 5, p6: 'CS_MSOA' }, 'Start On or After maps like the importer');
  const alap = G.setConstraint(p, 'A', 1, 'CS_ALAP', null);
  eq(alap.project.activities[0].cstr.type, 'ALAP', 'As Late As Possible needs no date');
  ok(!G.setConstraint(p, 'A', 2, 'CS_MEO', 8).ok, 'secondary is refused while primary is None');
  const both = G.setConstraint(c.project, 'A', 2, 'CS_MEOB', 12);
  eq(both.project.activities[0].cstr2.type, 'FNLT', 'secondary edits cstr2');
}

{
  const p = proj([{ ...A, actQty: { L1: 4 } }], { resources: res });
  eq(G.unitsBox(p, p.activities[0], 'laborUnits'), { budget: 20, actual: 4, remain: 16, atComplete: 20 }, 'labor units sum the labor assignments');
  eq(G.unitsBox(p, p.activities[0], 'laborCost').budget, 200, 'labor cost uses the rate');
  eq(G.unitsBox(p, p.activities[0], 'nonlaborUnits').budget, 10, 'switching the header switches the bucket');
  eq(G.unitCostKind('nope'), 'laborUnits', 'the remembered choice falls back to labor units');
  eq(G.unitCostKind('materialCost'), 'materialCost', 'a known choice is kept');
  const src = fs.readFileSync(new URL('../src/workspace/p6bp/Status.jsx', import.meta.url), 'utf8');
  ok(src.includes('freeFloatOf') && src.includes('activityFacts') && src.includes("prefs('p6bp')") && src.includes('api.commit'), 'Status reads the table float and remembers the units menu per user');
}

{
  const ke = Object.keys(strings.en).sort().join('|');
  ok(ke === Object.keys(strings.id).sort().join('|') && ke.includes('ws.p6bp2.stored') && ke.includes('ws.p6bp2.finish_before_start'), 'English and Indonesian carry the same General and Status keys');
  ok(G.panelLocked(proj([A]), ['A'], 'viewer') && G.panelLocked(proj([A]), [], 'planner') && G.panelLocked(proj([A]), ['WBS'], 'planner'), 'viewer, no selection and a WBS band lock every control');
  ok(!G.panelLocked(proj([A]), ['A'], 'planner'), 'one activity stays editable');
}

const xer = [
  'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tdb\tProject Management\tUSD',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tSYN\t1\t2024-10-14 08:00\t2024-10-14 08:00\tY',
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt', '%R\t1\tY\tStd\t8',
  '%T\tTASK', '%F\ttask_id\tproj_id\tclndr_id\ttask_code\ttask_name\ttask_type\tduration_type\tcomplete_pct_type\tphys_complete_pct\tstatus_code\ttarget_drtn_hr_cnt\texpect_end_date\tsuspend_date\tresume_date',
  '%R\t10\t1\t1\tA\tDig\tTT_Rsrc\tDT_FixedQty\tCP_Phys\t40\tTK_Active\t80\t2024-10-28 16:00\t2024-10-18 08:00\t2024-10-21 08:00',
  '%E',
].join('\r\n');

{
  const row = parseXER(xer).tables.TASK.rows[0];
  const { meta } = xerToProject(xer);
  const base = Date.parse(meta.day0 + 'T00:00:00Z');
  const dayOf = (raw) => { const d = parseP6Date(raw); return d ? Math.round((Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - base) / 86400000) : null; };
  const fields = fieldsFromRow(row, dayOf);
  eq([fields.p6Type, fields.durType, fields.pctType, fields.phys], ['TT_Rsrc', 'DT_FixedQty', 'CP_Phys', 40], 'import keeps type, duration type, percent type and physical percent');
  ok(fields.expFinish === dayOf(row.expect_end_date) && fields.suspendDay === dayOf(row.suspend_date) && fields.resumeDay === dayOf(row.resume_date), 'expected finish, suspend and resume become day indexes');
  const patched = taskPatch({ id: 'A', ...fields, phys: 55, expFinish: fields.expFinish + 1 }, row);
  eq(patched.phys_complete_pct, '55', 'a changed physical percent exports the new value');
  eq(patched.duration_type, 'DT_FixedQty', 'an unchanged duration type keeps the source code');
  eq(patched.expect_end_date.day, fields.expFinish + 1, 'a changed expected finish exports its day');
  const same = taskPatch({ id: 'A', ...fields }, row);
  eq(same.phys_complete_pct, '40', 'an unchanged physical percent keeps the source text');
  const { project } = xerToProject(xer);
  const got = project.activities[0];
  ok(got.p6 == null, 'the p6 bag is still stripped');
  eq([got.p6Type, got.durType, got.pctType, got.phys, got.expFinish, got.suspendDay, got.resumeDay], [fields.p6Type, fields.durType, fields.pctType, fields.phys, fields.expFinish, fields.suspendDay, fields.resumeDay], 'XER import keeps the seven TASK fields on the activity');
  const again = xerToProject(writeBackXER(xer, project, { source: xer })).project.activities[0];
  eq([again.p6Type, again.durType, again.pctType, again.phys, again.expFinish, again.suspendDay, again.resumeDay], [got.p6Type, got.durType, got.pctType, got.phys, got.expFinish, got.suspendDay, got.resumeDay], 'XER export then import keeps the seven TASK fields');
  const edited = { ...project, activities: project.activities.map((x) => ({ ...x, phys: 55, expFinish: x.expFinish + 1 })) };
  const changed = xerToProject(writeBackXER(xer, edited, { source: xer })).project.activities[0];
  eq([changed.phys, changed.expFinish], [55, got.expFinish + 1], 'an edited physical percent and expected finish export and come back');
}

{
  const xml = `<?xml version="1.0" encoding="UTF-8"?><APIBusinessObjects version="19.12"><Calendar><ObjectId>7</ObjectId><Name>Std</Name><Type>Global</Type><IsDefault>1</IsDefault><HoursPerDay>8</HoursPerDay><StandardWorkWeek></StandardWorkWeek></Calendar><Project><ObjectId>1</ObjectId><Id>XP</Id><Name>X</Name><DataDate>2024-10-14T08:00:00</DataDate><PlannedStartDate>2024-10-14T08:00:00</PlannedStartDate><ActivityDefaultCalendarObjectId>7</ActivityDefaultCalendarObjectId><Activity><ObjectId>10</ObjectId><Id>A</Id><Name>Dig</Name><Type>Resource Dependent</Type><Status>In Progress</Status><CalendarObjectId>7</CalendarObjectId><PlannedDuration>80</PlannedDuration><RemainingDuration>40</RemainingDuration><DurationType>Fixed Units</DurationType><PercentCompleteType>Physical</PercentCompleteType><PhysicalPercentComplete>40</PhysicalPercentComplete><ExpectedFinishDate>2024-10-28T16:00:00</ExpectedFinishDate><SuspendDate>2024-10-18T08:00:00</SuspendDate><ResumeDate>2024-10-21T08:00:00</ResumeDate></Activity></Project></APIBusinessObjects>`;
  const row = p6xmlToTables(xml).px.tables.TASK.rows[0];
  eq([row.task_type, row.duration_type, row.complete_pct_type, row.phys_complete_pct, row.suspend_date.slice(0, 10), row.resume_date.slice(0, 10)], ['TT_Rsrc', 'DT_FixedQty', 'CP_Phys', '40', '2024-10-18', '2024-10-21'], 'P6 XML maps the same TASK fields');
  const out = writeP6XML(p6xmlToTables(xml).px);
  ok(out.includes('>Fixed Units</DurationType>') && out.includes('>Physical</PercentCompleteType>') && out.includes('<SuspendDate>2024-10-18T08:00:00</SuspendDate>'), 'P6 XML export writes duration type, percent type and suspend');
}

{
  // writeBackXER without opts.taskIdMap matches source TASK rows by task_code (the else used to bind to the inner if)
  const src = ['ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tdbx\tProject Management\tUSD',
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date\tclndr_id', '%R\t1\tXP\t2024-10-14 08:00\t2024-10-14 08:00\t7',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt\tclndr_data', '%R\t7\tY\tStd\t8\t',
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tparent_wbs_id\twbs_short_name\twbs_name\tproj_node_flag', '%R\t20\t1\t\tXP\tXP\tY',
    '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\ttarget_start_date\ttarget_end_date',
    '%R\t101\t1\t20\t7\tA10\tDig\tTT_Task\tTK_NotStart\t12\t12\t2024-10-14 08:00\t2024-10-15 12:00', '%E', ''].join('\n');
  const { project: p0 } = xerToProject(src);
  const back = parseXER(writeBackXER(src, p0, { source: src })).tables.TASK.rows[0];
  eq(back.target_drtn_hr_cnt, '12', 'write-back without a task id map keeps the source duration hours');
}

console.log(fail ? fail + ' failed' : 'all passed');
process.exit(fail ? 1 : 0);
