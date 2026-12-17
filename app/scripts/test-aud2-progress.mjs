// Audit v2, work package W2 (progress): the data date and progress of an imported schedule, on the built-in demo 1km road #5 (SP-ROAD-5)
// and on synthetic files. Pure logic, no DOM.
//   T-B1  data date = the file's status date (Spider CurTime, P6 last_recalc_date); missing or earlier than the latest actual -> a warning and
//         the latest actual on offer (setSpiderDataDate / setDataDateDay)
//   T-B3  completed activities keep their actual duration, carry no total / free float (blank, not 0) and are not milestones; in-progress
//         activities run their remaining duration from the data date
// Usage: node scripts/test-aud2-progress.mjs
import fs from 'fs';
import { spiderToProject, setSpiderDataDate } from '../src/io/spider.js';
import { xerToProject, xerWithDataDate } from '../src/io/xer.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { syncSpiderSource } from '../src/io/spiderEdit.js';
import { solveCPM, solveCPMFrom, datasets, makeOrder, airl, wdBetween, computeDragTable, createOptimizer } from '../src/engine/engine.js';
import { scheduleActions } from '../src/state/schedule.js';
import { dragLabActions } from '../src/state/dragLab.js';
import { scheduleOf, criticalPathTest } from '../src/analysis/quality/schedule.js';
import { runScheme, presetScheme } from '../src/analysis/quality/metrics.js';
import { levelWithOptions } from '../src/workspace/logic/engineOptions.js';
import { calcEngineOptions, setCalcEngineOptions, cpmWithCalc } from '../src/workspace/logic/calcEngine.js';
import { normalizeCalcOptions } from '../src/workspace/logic/calcOptions.js';
import { drivingSet } from '../src/analysis/timecost/crash.js';
import { solveFrom } from '../src/state/commit.js';
import { cpmBigAsync, serveBig } from '../src/workspace/logic/cpmBig.js';
import { runSpiderLevel, levelledForApp } from '../src/analysis/parity/spiderLevel.js';
import { checkDataDate, isComplete } from '../src/analysis/progress/dataDate.js';
import { indicatorTiles, earnedFraction } from '../src/workspace/logic/indicators.js';

let fails = 0, passes = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); c ? passes++ : fails++; };
const t = async (name, fn) => { console.log(name); try { await fn(); } catch (e) { ok(false, name + ' threw: ' + String((e && e.stack) || e).split('\n').slice(0, 3).join(' | ')); } };
const eq = (a, b, m) => ok(a === b, `${m}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const near = (a, b, m, tol = 0.01) => ok(a != null && Math.abs(a - b) <= tol, `${m}${a != null && Math.abs(a - b) <= tol ? '' : `  [got ${a}, want ${b}]`}`);

import { officialDemoFile } from './fixtures.mjs';
const ROAD_PATH = officialDemoFile('spider/1km_road_json/1km_road_5.json');
if (!ROAD_PATH) {
  console.log('SKIP test-aud2-progress official 1km_road_5 assertions (set SOLVARIUM_PROJECT_DIR to run)');
  process.exit(0);
}
const ROAD = fs.readFileSync(ROAD_PATH, 'utf8');
const DONE = ['drl', 'drc', 'pnd', 'str', 'snb', 'rlt']; // the six completed activities of the demo
const DUR_FACT = { drl: 56, drc: 133.75, pnd: 88, str: 144.25, snb: 32.79, rlt: 113.64 }; // their DurFact (actual hours) in the file
const dayOf = (iso, startDate) => Math.round((Date.parse(iso) - Date.parse(startDate + 'T00:00:00Z')) / 86400000);
const withProject = (patch) => { const j = JSON.parse(ROAD); j.project = { ...j.project, ...patch }; for (const k of Object.keys(patch)) if (patch[k] === undefined) delete j.project[k]; return JSON.stringify(j); };

t('checkDataDate: status date vs the latest actual', () => {
  const a = Date.UTC(2020, 0, 25, 18), s = Date.UTC(2020, 0, 26, 18);
  eq(checkDataDate(s, [a - 1e6, a]).issue, null, 'status date after the latest actual: no issue');
  eq(checkDataDate(null, [a]).issue, 'missing', 'no status date: missing');
  eq(checkDataDate(a - 1, [a]).issue, 'early', 'status date before the latest actual: early');
  eq(checkDataDate(a - 1, [a]).latestActual, a, 'the latest actual is offered');
  eq(checkDataDate(null, []).issue, null, 'no actuals: nothing to check');
  ok(isComplete({ status: 'Complete' }) && !isComplete({ status: 'Active' }) && !isComplete(null), 'isComplete reads the day-grid status');
});

t('T-B1 SP-ROAD-5: the data date is the file status date (CurTime 26-Jan-20 18:00)', () => {
  const { project, meta } = spiderToProject(ROAD);
  eq(meta.dataDate, '2020-01-26T18:00:00.000Z', 'meta.dataDate = CurTime');
  eq(meta.dataDateCheck.issue, null, 'status date after the latest actual: no warning');
  ok(project.dataDate >= dayOf('2020-01-25T00:00:00Z', project.startDate), `project.dataDate ${project.dataDate} on or after 25-Jan-20`);
  eq(project.dataDate, dayOf('2020-01-27T00:00:00Z', project.startDate), 'remaining work starts on 27-Jan-20 (the shift of 26-Jan ended at 18:00)');
  ok(!meta.warnings.some(w => /^data date/.test(w)), 'no data date warning');
});

t('T-B1 a Spider file without a status date: warning, the latest actual on offer', () => {
  const { project, meta } = spiderToProject(withProject({ CurTime: undefined }));
  eq(meta.dataDateCheck.issue, 'missing', 'issue missing');
  eq(meta.dataDateCheck.latestActual, Date.UTC(2020, 0, 25, 18), 'latest actual = 25-Jan-20 18:00 (the last FactFin)');
  ok(meta.warnings.some(w => /^data date: the file has no status date/.test(w)), 'warning shown');
  const p2 = setSpiderDataDate(project, meta.dataDateCheck.latestActual);
  eq(p2.spiderSource.project.CurTime, String(Date.UTC(2020, 0, 25, 18) / 1000), 'the offer writes CurTime into the Spider source');
  eq(p2.dataDate, dayOf('2020-01-26T00:00:00Z', project.startDate), 'and the day-grid data date (next day: 18:00 ends the shift)');
  eq(DONE.filter(c => p2.activities.find(a => a.id === c).status === 'Complete').length, 6, 'the six actuals are complete after the offer');
  const sa = spiderAnalysis(p2);
  ok(sa && sa.ok && !sa.stale, 'the Spider minute CPM reads the new data date and is not stale');
});

t('T-B1 a Spider status date earlier than the latest actual: warning', () => {
  const { meta } = spiderToProject(withProject({ CurTime: String(Date.UTC(2020, 0, 20) / 1000) }));
  eq(meta.dataDateCheck.issue, 'early', 'issue early');
  ok(meta.warnings.some(w => /^data date: the file's status date 2020-01-20 00:00 is earlier/.test(w)), 'warning names both dates');
});

const xer = (recalc, tasks) => [
  'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tdbx\tProject Management\tUSD',
  '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', `%R\t1\tSYN\t1\t2024-10-14 08:00\t${recalc}\tY`,
  '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tday_hr_cnt\tclndr_data', '%R\t1\tY\tStd\t8\t',
  '%T\tTASK', '%F\ttask_id\tproj_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tact_start_date\tact_end_date\tearly_start_date\tearly_end_date',
  ...tasks.map(r => '%R\t' + r.join('\t')), '%E',
].join('\r\n');
const XT = [['1', '1', '1', 'A', 'A', 'TT_Task', 'TK_Complete', '16', '0', '2024-10-14 08:00', '2024-10-15 17:00', '', ''],
  ['2', '1', '1', 'B', 'B', 'TT_Task', 'TK_Active', '24', '8', '2024-10-16 08:00', '', '', '']];
t('T-B1 XER: last_recalc_date checked against the latest actual (same rule)', () => {
  const good = xerToProject(xer('2024-10-18 08:00', XT));
  eq(good.meta.dataDateCheck.issue, null, 'data date after the actuals: no issue');
  eq(good.project.dataDate, 4, 'project.dataDate = index of last_recalc_date');
  const early = xerToProject(xer('2024-10-15 08:00', XT));
  eq(early.meta.dataDateCheck.issue, 'early', 'last_recalc_date before the last actual: early');
  ok(early.meta.warnings.some(w => /^data date: the file's status date 2024-10-15 08:00 is earlier than its latest actual 2024-10-16 08:00/.test(w)), 'warning names both dates');
  const moved = xerToProject(xerWithDataDate(xer('2024-10-15 08:00', XT), '1', early.meta.dataDateCheck.latestActual));
  ok(moved.meta.dataDateCheck.issue === null && moved.meta.dataDate === '2024-10-16T08:00' && moved.project.dataDate === 2, `the offer re-imports with last_recalc_date at the latest actual (${moved.meta.dataDate}, day ${moved.project.dataDate})`);
  const none = xerToProject(xerWithDataDate(xer('', XT).replace('\tlast_recalc_date', '').replace('2024-10-14 08:00\t\tY', '2024-10-14 08:00\tY'), '1', Date.UTC(2024, 9, 18, 8)));
  eq(none.meta.dataDate, '2024-10-18T08:00', 'a PROJECT table without the column gets it');
  eq(early.meta.dataDateCheck.latestDay, 2,'the offer on the day grid: the day of the latest actual (B started 16-Oct)');
});

t('T-B3 SP-ROAD-5: completed activities keep their actual duration, no float', () => {
  const { project } = spiderToProject(ROAD);
  const by = new Map(project.activities.map(a => [a.id, a]));
  for (const c of DONE) {
    const a = by.get(c);
    eq(a.status, 'Complete', `${c} complete on the day grid`);
    ok(a.dur > 0 && a.actStart != null && a.actFinish > a.actStart, `${c} actual duration kept on the day grid (dur ${a.dur}, ${a.actStart}..${a.actFinish})`);
  }
  const trn = by.get('trn');
  eq(trn.status, 'Active', 'trn in progress');
  ok(trn.remain > 0 && trn.actStart != null, `trn remaining ${trn.remain} d from the data date, started day ${trn.actStart}`);
  const r = solveCPM(project);
  ok(r.ok && r.S.trn >= project.dataDate - 30 && r.F.trn > project.dataDate, 'day grid: trn finishes after the data date');
  ok(r.makespan > project.dataDate, `day-grid finish (day ${r.makespan}) after the data date, not the planned 11-Jan-20`);
  const sa = spiderAnalysis(project);
  for (const c of DONE) {
    const row = sa.byCode.get(c);
    ok(row.tf == null && row.tfH == null && row.free == null && row.freeH == null && row.finFloatH == null, `${c} Spider row: TF / FF blank`);
    eq(row.milestone, false, `${c} not a milestone`);
    near(row.durH, DUR_FACT[c], `${c} duration = actual ${DUR_FACT[c]} h`);
    eq(row.critical, false, `${c} not critical`);
  }
  near(sa.byCode.get('trn').durH, 82.5, 'trn: the remaining 82.5 h');
});

t('T-B3 a day-grid edit carried into the Spider source leaves the completed activities alone', () => {
  const { project } = spiderToProject(ROAD);
  const notDone = project.activities.find(a => !a.status && a.dur > 0);
  const edited = { ...project, activities: project.activities.map(a => (a === notDone ? { ...a, dur: a.dur + 1 } : a)) };
  const r = syncSpiderSource(edited);
  eq(r.applied.filter(x => x.kind === 'duration').map(x => x.id).join(','), notDone.id, 'only the edited duration is written to the source');
  const rows = new Map(r.project.spiderSource.activities.map(x => [String(x.Code), x]));
  ok(DONE.every(c => !rows.get(c).DurPlan && +rows.get(c).DurFact > 0), 'completed rows keep a blank DurPlan and their DurFact');
  ok(!spiderAnalysis(r.project).stale, 'not stale after the sync');
  // a version saved before this import rule: completed activities on the day grid with duration 0 and no status
  const old = { ...edited, activities: edited.activities.map(a => (DONE.includes(a.id) ? { ...a, dur: 0, status: undefined } : a)) };
  eq(syncSpiderSource(old).applied.filter(x => x.kind === 'duration').map(x => x.id).join(','), notDone.id, 'an older version: its zero durations on completed rows are not written back');
});

t('T-B2 the Dashboard finish tile shows the finish the header shows', () => {
  const { project } = spiderToProject(ROAD), cpm = solveCPM(project);
  const tile = (o) => indicatorTiles({ project, cpm, fmtDate: (d) => 'day ' + d, ...o }).find(x => x.key === 'finish').value;
  eq(tile({ finishText: '08/02/20 11:32' }), '08/02/20 11:32', 'finishText wins over the day-grid CPM');
  ok(/^day \d+$/.test(tile({})), `without it: the day-grid CPM finish, as before (${tile({})})`);
});

t('T-B3 SP-ROAD-5 Spider RSC: an activity in progress starts at its actual start (Spider Start = FactStart), the remaining work from the resume point', () => {
  const { project } = spiderToProject(ROAD), run = runSpiderLevel(project, {}), r = run.rows.get('trn');
  eq(new Date(r.start).toISOString(), '2020-01-24T11:45:00.000Z', 'trn start = FactStart 24-Jan-20 11:45');
  eq(new Date(r.S).toISOString(), '2020-01-27T08:00:00.000Z', 'its levelled remaining work resumes 27-Jan-20 08:00 (books resources from there)');
  const lv = levelledForApp(project, run, { day0: Date.parse(project.startDate + 'T00:00:00Z') });
  eq(lv.S.trn, project.activities.find(a => a.id === 'trn').actStart, 'the day-grid bar starts on the actual start');
});

t('T-B3 SP-ROAD-5: an activity in progress earns its work done (EV), and a duration edit moves its remaining work', () => {
  const { project } = spiderToProject(ROAD), trn = project.activities.find(a => a.id === 'trn');
  eq(trn.dur, trn.remain + 2, 'trn duration = remaining 8 d + the 16.25 h done (DurFact, 2 d)');
  near(earnedFraction(trn), 0.2, 'trn earns 20 % (was 0)');
  const edited = { ...project, activities: project.activities.map(a => (a === trn ? { ...a, dur: a.dur + 1 } : a)) };
  const r = syncSpiderSource(edited), row = r.project.spiderSource.activities.find(x => String(x.Code) === 'trn');
  eq(row.DurPlanD, String(trn.remain + 1), 'the edit writes the remaining work + 1 d as DurPlan, not the whole duration');
});

await t('D1 calculation options on the day grid: progress logic and the critical rule (ext.F19.p6, else the file)', async () => {
  const plain = datasets.construction(), base = solveCPM(plain), b = cpmWithCalc(plain);
  ok(calcEngineOptions(plain).progress === 'Retained logic' && calcEngineOptions(plain).criticalType === 'CT_TotFloat' && calcEngineOptions(plain).source === 'default', 'defaults: retained logic, critical by total float');
  ok(b.makespan === base.makespan && [...b.critical].join() === [...base.critical].join() && JSON.stringify(b.EF) === JSON.stringify(base.EF), 'defaults keep the numbers of solveCPM');
  // A5 started on day 6 while its predecessor A3 is unfinished (out of sequence)
  const p = datasets.construction(), by = new Map(p.activities.map(a => [a.id, a]));
  p.dataDate = 10; Object.assign(by.get('A1'), { status: 'Complete', actStart: 0, actFinish: 0 }); Object.assign(by.get('A2'), { status: 'Complete', actStart: 0, actFinish: 5 });
  Object.assign(by.get('A5'), { status: 'Active', actStart: 6, remain: 3 });
  eq(cpmWithCalc(p).EF.A5, solveCPM(p).EF.A5, 'retained logic: the remaining work of A5 waits for A3');
  const po = setCalcEngineOptions(p, { progress: 'Progress override' });
  eq(po.ext.F19.p6.progress, 'Progress override', 'the setter writes ext.F19.p6.progress');
  eq(cpmWithCalc(po).EF.A5, solveCPM(p, { outOfSequence: 'progressOverride' }).EF.A5, 'progress override: A5 finishes from the data date');
  ok(cpmWithCalc(po).EF.A5 < cpmWithCalc(p).EF.A5, 'and earlier than with retained logic');
  eq(solveFrom({ solveCPM, solveCPMFrom }, solveCPM(p), po).EF.A5, cpmWithCalc(po).EF.A5, 'the edit path (commit.js solveFrom) honours the option');
  eq(calcEngineOptions(setCalcEngineOptions(p, { progress: 'Actual dates' })).progress, 'Actual dates', 'Actual dates is kept on the record');
  eq(cpmWithCalc(setCalcEngineOptions(p, { progress: 'Actual dates' })).EF.A5, solveCPM(p).EF.A5, 'Actual dates: not modelled on the day grid, solved as retained logic');
  { // the large-project path (state/workspace.js wsSolveBig -> cpmBigAsync): on the page and through the worker message handler
    const want = cpmWithCalc(po).EF.A5;
    eq((await cpmBigAsync(po, () => true, () => null)).cpm.EF.A5, want, 'cpmBigAsync on the page honours the option');
    const w = { postMessage: (m) => handle(m), terminate() {} }, handle = serveBig((d) => w.onmessage({ data: d }));
    eq((await cpmBigAsync(po, () => true, () => w)).cpm.EF.A5, want, 'cpmBigAsync through the worker honours the option');
  }
  { // side solves the user sees: the DCMA critical path test, the levelled plan, the drag lab, the agent's schedule API
    const q = datasets.construction(), qb = new Map(q.activities.map(a => [a.id, a])); // A4 (critical) started on day 6 while A3 is unfinished
    q.dataDate = 10; Object.assign(qb.get('A1'), { status: 'Complete', actStart: 0, actFinish: 0 }); Object.assign(qb.get('A2'), { status: 'Complete', actStart: 0, actFinish: 5 });
    Object.assign(qb.get('A4'), { status: 'Active', actStart: 6, remain: 8 });
    const qo = setCalcEngineOptions(q, { progress: 'Progress override' }), base = cpmWithCalc(qo);
    ok(base.makespan < cpmWithCalc(q).makespan, `the override moves this finish (${cpmWithCalc(q).makespan} -> ${base.makespan})`);
    const cpt = criticalPathTest(scheduleOf(qo, base)), re = cpmWithCalc(qo, solveCPM, { durOverride: { A3: qb.get('A3').dur + 10 } });
    eq(cpt.finishShift, wdBetween(qo.calendars[qo.defaultCal], base.makespan, re.makespan), 'DCMA critical path test re-solves with the option');
    const met = runScheme(presetScheme('VALIDATION'), scheduleOf(qo, base)).rows.find(r => r.def.special === 'cpt_days');
    eq(met.cpt.finishShift, cpt.finishShift, 'the Validation scheme critical path test (VT12) too, in wd (AUD2-C5)');
    const order = makeOrder(qo, 'LST');
    eq(levelWithOptions({ airl }, qo, order).makespan, airl(q, order, { outOfSequence: 'progressOverride' }).makespan, 'Level (levelWithOptions) honours the option');
    // drag (RS-DRAG / D1): every re-solve of the table carries the option; A3 drives A4 under retained logic, not under the override
    const po3 = (m) => solveCPM(q, { outOfSequence: 'progressOverride', durOverride: m }).makespan, want3 = po3({}) - po3({ A3: 0 });
    const dragOf = (t, id) => t.rows.find(r => r.id === id).drag, opt = calcEngineOptions(qo).opts;
    ok(dragOf(computeDragTable(q), 'A3') !== want3, `the option changes the A3 drag (retained ${dragOf(computeDragTable(q), 'A3')}, override ${want3})`);
    eq(dragOf(computeDragTable(qo, { mode: 'cpm', cpm: opt }), 'A3'), want3, 'computeDragTable forwards the CPM options to every re-solve');
    eq(dragOf(computeDragTable(qo, { mode: 'airl', order, cpm: opt }), 'A3'), airl(q, order, { outOfSequence: 'progressOverride' }).makespan - airl(q, order, { outOfSequence: 'progressOverride', durOverride: { A3: 0 } }).makespan, 'the AIRL drag too');
    const app = { state: { editRev: 0, dragLab: { sample: 'dataset', mode: 'cpm', results: {} } }, project: qo, order, _dragCache: {}, E: { computeDragTable, solveCPM, airl }, dlProject: () => qo, setState(s) { Object.assign(this.state, s); } };
    eq(dragOf(scheduleActions.dragTable.call(app, 'cpm'), 'A3'), want3, 'the Drag Lab table / agent drag facts (schedule.js dragTable) pass calcEngineOptions');
    dragLabActions.dlZero.call(app, 'A3');
    eq(app.state.dragLab.results.A3.drag, wdBetween(qo.calendars[qo.defaultCal], po3({ A3: 0 }), po3({})), 'Drag Lab single zero (dlZero) too');
    dragLabActions.dlRunAll.call(app);
    eq(app.state.dragLab.results.A3.drag, computeDragTable(qo, { mode: 'cpm', cpm: opt }).rows.find(r => r.id === 'A3').dragWd, 'and Run all (dlRunAll)');
    ok(JSON.stringify(computeDragTable(q)) === JSON.stringify(computeDragTable(q, { cpm: {} })), 'no options: the table is unchanged');
    { // the ordering search (createOptimizer; a progressed project takes the general path): its plans are airl with the option
      const o2 = createOptimizer(qo, { objective: 'time', seed: 7, iters: 60, cpm: opt });
      for (let k = 0; k < 60; k++) o2.step();
      eq(o2.best.res.makespan, airl(q, o2.best.order, { outOfSequence: 'progressOverride' }).makespan, 'createOptimizer: the best plan replays through airl with the option');
      ok(o2.seedEvals.every(s => s.res.makespan === airl(q, s.order, { outOfSequence: 'progressOverride' }).makespan), 'and so do its seed plans');
    }
  }
  const lp = setCalcEngineOptions(p, { criticalType: 'CT_DrivPath' }), lr = cpmWithCalc(lp);
  eq([...lr.critical].sort().join(), [...drivingSet(p, solveCPM(p))].sort().join(), 'critical by longest path = the driving path to the last finish');
  ok(lr.makespan === solveCPM(p).makespan, 'the critical rule moves no date');
  const file = { ...p, schedOptions: { progress: 'Progress override', criticalType: 'CT_DrivPath' } };
  ok(calcEngineOptions(file).source === 'file' && calcEngineOptions(file).progress === 'Progress override' && calcEngineOptions(file).criticalType === 'CT_DrivPath', 'an XER import: the file options (project.schedOptions) apply');
  eq(calcEngineOptions(setCalcEngineOptions(file, { progress: 'Retained logic' })).progress, 'Retained logic', 'the record wins over the file');
  eq(setCalcEngineOptions(p, { progress: 'bogus', criticalType: 'x' }).ext.F19.p6.progress, undefined, 'unknown values are dropped');
  const n = normalizeCalcOptions({ p6: { progress: 'Actual dates', criticalType: 'CT_DrivPath' } }).p6;
  ok(n.progress === 'Actual dates' && n.criticalType === 'CT_DrivPath', 'the F19 window keeps both values on Apply (normalizeCalcOptions)');
});

console.log(`\n${passes} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
