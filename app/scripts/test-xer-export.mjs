// Audit v2 W5: the XER export of the 1km road #5 demo (SP-ROAD-5) writes the app's computed plan, and the round trip compares the file with that plan.
// T-E1 progress, T-E2 hours, T-E3 finish / milestones, T-E4 project ID, T-E5 mutation, T-E6 links, plus E4 levelled dates, E7 cost, E8 baseline, E10 calendar.
// Usage: node scripts/test-xer-export.mjs   (built-in demo only, no client data)
import { readFileSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.js';
import { exportVersionXER, roundTripCheck, xerToP6XML } from '../src/io/xerExport.js';
import { parseXER, writeXER, projectToXER } from '../src/io/xer.js';
import { parseCalendarData } from '../src/io/xer.js';
import { spiderAnalysis } from '../src/analysis/parity/api.js';
import { runSpiderLevel } from '../src/analysis/parity/spiderLevel.js';
import { saveSpiderCalc } from '../src/projects/spiderCalc.js';
import { shortName } from '../src/io/xerPlan.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };
import { officialDemoFile } from './fixtures.mjs';
const offRoad5 = officialDemoFile('spider/1km_road_json/1km_road_5.json');
{
  const fetchClean = async (p) => readFileSync(new URL('../public/uploads/' + p, import.meta.url), 'utf8');
  const stClean = createStore({ E, storage: mem(), fetchText: fetchClean });
  const prClean = await stClean.createProject({ from_template: 'demo-spider-5' });
  const repClean = await exportVersionXER(E, stClean, prClean.cutoffs[0].id);
  const pxClean = parseXER(repClean.text);
  ok(pxClean.tables.TASK.rows.length > 0 && pxClean.tables.PROJECT.rows[0].proj_short_name === 'SP-ROAD-5', 'clean-room demo-spider-5 exports valid XER');
  ok(roundTripCheck(repClean.project, repClean.text, repClean.plan).state === 'ok', 'clean-room demo-spider-5 XER round-trips against computed plan');
}
const ms = (s) => { const m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})/); return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) : null; };
const iso = (v) => new Date(v).toISOString().slice(0, 16).replace('T', ' ');
if (!offRoad5) {
  console.log('SKIP official 1km_road_5 XER vendor-field assertions (set SOLVARIUM_PROJECT_DIR to run)');
} else {
const fetchText = async () => readFileSync(offRoad5, 'utf8');
const store = createStore({ E, storage: mem(), fetchText });
const pr = await store.createProject({ from_template: 'demo-spider-5' });
const cid = pr.cutoffs[0].id;

const rep = await exportVersionXER(E, store, cid);
const px = parseXER(rep.text), T = px.tables, task = (c) => T.TASK.rows.find(r => r.task_code === c);
const { project } = await store.loadVersion(cid);
const a = spiderAnalysis(project);

console.log('T-E1 progress / E2 task type');
const DONE = ['drl', 'drc', 'pnd', 'str', 'snb', 'rlt'];
ok(DONE.every(c => task(c).status_code === 'TK_Complete' && task(c).act_start_date && task(c).act_end_date), 'the six completed activities are TK_Complete with actual dates');
ok(DONE.every(c => task(c).task_type === 'TT_Task'), 'none of them is a milestone (' + DONE.map(c => task(c).task_type).join(', ') + ')');
ok(DONE.every(c => +task(c).phys_complete_pct === 100 && +task(c).remain_drtn_hr_cnt === 0 && +task(c).target_drtn_hr_cnt > 0), 'completed: 100 %, remaining 0 h, original duration kept');
const net = a.net, at = (c) => net.tasks.find(t => t.code === c);
ok(DONE.every(c => ms(task(c).act_start_date) === Math.floor(at(c).actStart / 60000) * 60000 && ms(task(c).act_end_date) === Math.floor(at(c).actEnd / 60000) * 60000), 'actual dates are the Spider actuals (drl ' + task('drl').act_start_date + ' → ' + task('drl').act_end_date + ')');
ok(task('trn').status_code === 'TK_Active' && task('trn').act_start_date && !task('trn').act_end_date && Math.abs(+task('trn').remain_drtn_hr_cnt - 82.5) < 0.01, 'trn is TK_Active with its actual start and 82.5 h remaining');
const proj = T.PROJECT.rows[0];
ok(Math.abs(ms(proj.last_recalc_date) - net.dataDate) <= 60000, 'last_recalc_date = the data date the app computes (' + proj.last_recalc_date + ')');
ok(task('fin').task_type === 'TT_FinMile' && task('stb').task_type === 'TT_Task', 'fin stays a finish milestone, stb a task');

console.log('T-E2 sub-day durations');
ok(Math.abs(+task('stb').target_drtn_hr_cnt - 32.79) <= 0.01 && Math.abs(+task('blb').target_drtn_hr_cnt - 10.44) <= 0.01, 'stb 32.79 h and blb 10.44 h survive (' + task('stb').target_drtn_hr_cnt + ', ' + task('blb').target_drtn_hr_cnt + ')');

console.log('T-E3 finish and milestones');
const lastEF = Math.max(...T.TASK.rows.map(r => ms(r.early_end_date)));
ok(ms(proj.scd_end_date) === lastEF && Math.abs(lastEF - a.finish) <= 60000, 'scd_end_date = latest early finish = the app finish ' + iso(a.finish) + ' (' + proj.scd_end_date + ')');
const cal = T.CALENDAR.rows.find(c => c.clndr_id === task('fin').clndr_id), cd = parseCalendarData(cal.clndr_data);
ok(+cal.day_hr_cnt === 10 && /s\|08:00\|f\|18:00/.test(cal.clndr_data), 'E10: the Spider calendar is written with its own hours (10 h, 08:00-18:00), not 08-16');
const wd = new Date(ms(task('fin').early_start_date)).getUTCDay();
ok(cd && cd.week && cd.week[wd === 0 ? 6 : wd - 1], 'fin (' + task('fin').early_start_date + ') falls on a working day of its calendar');

console.log('T-E4 project ID');
ok(proj.proj_short_name === 'SP-ROAD-5', 'proj_short_name = the project code (' + proj.proj_short_name + ')');
const long = 'A'.repeat(39) + 'BC', other = 'A'.repeat(39) + 'BD';
ok(shortName(long).length === 40 && shortName(long) !== shortName(other) && shortName('X\tY') === 'X Y', 'P6 ID: at most 40 characters, two long codes never collide, no tab');

console.log('T-E5 round trip against the computed values (mutation)');
const r0 = roundTripCheck(rep.project, rep.text, rep.plan);
ok(r0.state === 'ok', 'the written file matches the app plan: ' + (r0.rows.slice(0, 4).map(r => r.id + ' ' + r.field + ' ' + r.source + ' / ' + r.file).join('; ') || 'no differences'));
const mut = (fn) => { const d = parseXER(rep.text); fn(d.tables); return roundTripCheck(rep.project, writeXER(d), rep.plan); };
const m1 = mut(t => { t.TASK.rows.find(r => r.task_code === 'stb').target_drtn_hr_cnt = 24; });
ok(m1.state === 'diff' && m1.rows.some(r => r.id === 'stb' && r.field === 'target_drtn_hr_cnt'), 'a rounded duration (stb 24 h) is reported');
const m2 = mut(t => { const r = t.TASK.rows.find(x => x.task_code === 'drl'); r.status_code = 'TK_NotStart'; r.act_end_date = ''; });
ok(m2.rows.some(r => r.id === 'drl' && r.field === 'status') && m2.rows.some(r => r.id === 'drl' && r.field === 'act_end_date'), 'a dropped status and actual finish (drl) are reported');
const m3 = mut(t => { t.PROJECT.rows[0].scd_end_date = '2020-01-11 16:00'; t.TASK.rows.find(r => r.task_code === 'brr').early_end_date = '2020-02-08 11:40'; });
ok(m3.rows.some(r => r.field === 'finish') && m3.rows.some(r => r.id === 'brr' && r.field === 'early_end_date'), 'a wrong project finish and an early finish 8 min off are reported');
const m4 = mut(t => { const r = t.TASK.rows.find(x => x.task_code === 'stb'); r.total_float_hr_cnt = +r.total_float_hr_cnt + 0.5; const tr = t.TASKRSRC.rows.find(x => x.task_id === r.task_id); tr.target_cost = +tr.target_cost + 1; });
ok(m4.rows.some(r => r.id === 'stb' && r.field === 'total_float_hr_cnt') && m4.rows.some(r => r.id === 'stb' && r.field === 'cost'), 'a float 0.5 h off and a cost 1.00 off are reported');
const m5 = mut(t => { t.TASKPRED.rows.splice(0, 1); });
ok(m5.rows.some(r => r.field === 'link'), 'a missing link is reported');

console.log('export dialog: no claim of an exact file, every rounded or dropped field named');
const en = (await import('../src/i18n/en.js')).default, idl = (await import('../src/i18n/id.js')).default;
ok(!/exactly|persis/.test(en['export.no_warnings'] + idl['export.no_warnings']), 'the clean text no longer says "written exactly"');
const codes = rep.check.warnings.map(w => w.code);
ok(codes.includes('volume-lag') && codes.includes('activity-costs') && rep.check.warnings.find(w => w.code === 'volume-lag').ids.includes('stb'), 'SP-ROAD-5 lists volume lags (stb ...) and activity-level costs as not written exactly: ' + codes.join(', '));
ok(codes.every(c => en['export.finding_' + c.replace(/-/g, '_')] && idl['export.finding_' + c.replace(/-/g, '_')]), 'every finding has its English and Indonesian name');
ok(en['export.rt_ok_plan'] && idl['export.rt_ok_plan'] && /AUD2-DCMA/.test(readFileSync(new URL('../src/views/ExportP6Dialog.jsx', import.meta.url), 'utf8')), 'round trip states what it compared; the dialog keeps the marked spot for the pre-export DCMA summary');

console.log('T-E6 links keep types and lags');
const tid = {}; for (const r of T.TASK.rows) tid[r.task_id] = r.task_code;
const links = T.TASKPRED.rows.map(l => tid[l.pred_task_id] + '>' + tid[l.task_id] + ' ' + l.pred_type + ' ' + l.lag_hr_cnt);
// the lag is the one the Spider network schedules with, in hours, ±0.01 h (approved: 8 h / 16 h was the day grid's rounding and made P6 finish 22 h early)
const sn = a.net, lagH = new Map(sn.links.map(l => [sn.tasks[l.from].code + '>' + sn.tasks[l.to].code + ' PR_' + l.type, l.lag * sn.unit / 3600000]));
const lagOk = links.length === 32 && lagH.size === 32 && links.every(s => { const [k, t, h] = s.split(' '); const w = lagH.get(k + ' ' + t); return w != null && Math.abs(+h - w) <= 0.01; });
ok(lagOk, '32 links keep FS / SS / FF and the exact Spider lag hours ±0.01 h (snb>stb FF ' + links.find(l => l.startsWith('snb>stb PR_FF')).split(' ').pop() + ' h)');
const m6 = mut(t => { const r = t.TASKPRED.rows.find(l => +l.lag_hr_cnt > 0); r.lag_hr_cnt = 8; });
ok(m6.rows.some(r => /^lag /.test(r.field)), 'a lag rounded to 8 h is reported');
{
  const { networkFromXer, solveTimeCpm } = await import('../src/analysis/parity/api.js');
  const n = networkFromXer(rep.text), s = solveTimeCpm(n), off = n.tasks.map((t, i) => (t.status === 'Complete' ? 0 : Math.abs(s.EF[i] - rep.plan.rows.get(t.code).EF))).reduce((m, x) => Math.max(m, x), 0);
  ok(s.ok && Math.abs(s.finish - a.finish) <= 60000 && off <= 2 * 60000, 'P6 semantics re-schedule the written file to the app finish ' + iso(s.finish) + ' (largest early-finish gap ' + Math.round(off / 1000) + ' s)');
}

console.log('E7 cost per assignment');
const trs = T.TASKRSRC.rows;
ok(trs.length && trs.every(r => r.target_cost != null && r.target_cost !== '' && r.remain_cost != null && r.remain_cost !== ''), 'every TASKRSRC row has target_cost and remain_cost');
const drlT = T.TASK.rows.find(r => r.task_code === 'drl').task_id, drlA = trs.filter(r => r.task_id === drlT);
ok(drlA.length > 0 && drlA.every(r => +r.remain_cost === 0 && +r.act_reg_cost === +r.target_cost), 'a completed activity keeps its assignments, cost all actual');

console.log('E4 levelled dates (Spider RSC on screen)');
saveSpiderCalc(store, cid, { profile: 'spider', level: { on: true } });
const lev = await exportVersionXER(E, store, cid), LT = parseXER(lev.text).tables, run = runSpiderLevel(project, {});
ok(Math.abs(ms(LT.PROJECT.rows[0].scd_end_date) - run.finish) <= 60000 && run.finish !== a.finish, 'levelled: scd_end_date = the RSC finish ' + iso(run.finish) + ' (CPM ' + iso(a.finish) + ')');
{ const lr = roundTripCheck(lev.project, lev.text, lev.plan); ok(lr.state === 'ok', 'the levelled file matches the levelled plan ' + lr.rows.slice(0, 4).map(r => r.id + ' ' + r.field + ' ' + r.source + ' / ' + r.file).join('; ')); }
saveSpiderCalc(store, cid, { profile: 'spider', level: { on: false } });

console.log('E8 baseline');
const v2 = await store.saveVersion(cid, { project: { ...project, ext: { ...(project.ext || {}), F23: { baseline: { code: 'SP-ROAD-5', version: String(pr.cutoffs[0].ver || 1), storage: '' } } } }, startDate: project.startDate, cutoff_date: '2020-02-01', label: 'Update 2' });
const b = await exportVersionXER(E, store, v2.id), BT = parseXER(b.text).tables;
const bstb = BT.TASK.rows.find(r => r.task_code === 'stb');
ok(bstb.target_start_date && Math.abs(ms(bstb.target_start_date) - a.byCode.get('stb').ES) <= 60000, 'target_start_date of stb = the baseline version\'s early start (' + bstb.target_start_date + ')');
}

console.log('day grid: milestones on working days, project ID (Riverside)');
{
  const st2 = createStore({ E, storage: mem(), fetchText: async () => '' });
  const base = E.buildConstruction();
  const p2 = await st2.createProject({ code: 'RVD', name: 'Riverside', project: base, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  const r = await exportVersionXER(E, st2, p2.cutoffs[0].id), X = parseXER(r.text).tables;
  ok(X.PROJECT.rows[0].proj_short_name === 'RVD', 'proj_short_name = RVD');
  const miles = X.TASK.rows.filter(t => /Mile/.test(t.task_type));
  ok(miles.every(t => { const d = new Date(ms(t.early_start_date)).getUTCDay(); return d !== 0 && d !== 6; }), 'no milestone on a weekend of the 5-day calendar (' + miles.map(t => t.task_code + ' ' + t.early_start_date).join(', ') + ')');
  ok(ms(X.PROJECT.rows[0].scd_end_date) === Math.max(...X.TASK.rows.map(t => ms(t.early_end_date))), 'scd_end_date = latest early finish');
  ok(roundTripCheck(r.project, r.text, r.plan).state === 'ok', 'day-grid round trip against the plan: no differences');
  ok(X.TASKRSRC.rows.every(t => t.target_cost != null && t.target_cost !== ''), 'E7: day-grid assignments carry target_cost');
}
console.log('G44 keep Solvarium dates (XER and P6 XML)');
{
  const wk5 = [1, 1, 1, 1, 1, 0, 0];
  const project = {
    key: 'LVL', name: 'Levelled hand', defaultCal: 'std',
    calendars: { std: E.makeCalendar('std', '5-day', wk5, 0, 80) },
    resources: [],
    activities: [
      { id: 'ON', name: 'On time', dur: 3, preds: [] },
      { id: 'LATE', name: 'Levelled later', dur: 4, preds: [] },
      { id: 'HELD', name: 'Has a constraint', dur: 2, preds: [], cstr: { type: 'SNLT', day: 1 } },
    ],
  };
  const cpm = E.solveCPM(project);
  const later = (id, n) => cpm.ES[id] + n;
  const res = {
    ok: true,
    S: { ON: cpm.ES.ON, LATE: later('LATE', 6), HELD: later('HELD', 9) },
    F: { ON: cpm.EF.ON, LATE: later('LATE', 10), HELD: later('HELD', 11) },
  };
  const baseOpts = { cpm, start: '2024-07-15' };
  const today = projectToXER(project, res, baseOpts);
  const off = projectToXER(project, res, { ...baseOpts, keepDates: false });
  ok(off === today, 'keep dates off: byte-identical to the export without the option');
  const onText = projectToXER(project, res, { ...baseOpts, keepDates: true });
  const row = (text, id) => parseXER(text).tables.TASK.rows.find(r => r.task_code === id);
  const late = row(onText, 'LATE'), on = row(onText, 'ON'), held = row(onText, 'HELD'), held0 = row(today, 'HELD');
  ok(cpm.ES.LATE != null && later('LATE', 6) > cpm.ES.LATE && late.cstr_type === 'CS_MSOA' && late.cstr_date === late.early_start_date, 'LATE gets CS_MSOA on its levelled start (' + (late && late.cstr_date) + ')');
  ok(!on.cstr_type && row(today, 'ON').early_start_date === on.early_start_date, 'ON is not delayed and gains no constraint');
  ok(held.cstr_type === 'CS_MSOB' && held.cstr_type === held0.cstr_type && held.cstr_date === held0.cstr_date && held.early_start_date === held0.early_start_date && held.cstr_type !== 'CS_MSOA', 'HELD keeps its own constraint and its dates');
  const xml = xerToP6XML(onText).text;
  const actXml = (id) => { const m = xml.match(new RegExp('<Activity>(?:(?!<\\/Activity>).)*<Id>' + id + '<\\/Id>(?:(?!<\\/Activity>).)*<\\/Activity>')); return m ? m[0] : ''; };
  const lateX = actXml('LATE'), heldX = actXml('HELD'), onX = actXml('ON');
  const tag = (block, name) => { const m = block.match(new RegExp('<' + name + '>([^<]*)</' + name + '>')); return m ? m[1] : ''; };
  ok(tag(lateX, 'PrimaryConstraintType') === 'Start On or After' && tag(lateX, 'PrimaryConstraintDate') === tag(lateX, 'EarlyStartDate'), 'P6 XML: LATE is Start On or After on the levelled early start');
  ok(!lateX.includes('Start On or Before') && !onX.includes('PrimaryConstraintType') && tag(heldX, 'PrimaryConstraintType') === 'Start On or Before' && !heldX.includes('Start On or After'), 'P6 XML: ON has no constraint and HELD keeps Start On or Before');
  const { exportReport, buildExport, conversionPreview } = await import('../src/workspace/logic/exportFormats.js');
  const ctx = { E, project, cpm, res, startISO: '2024-07-15', base: 'Levelled', stamp: 't', custom: null, hoursPerDay: 8, resourceLinks: [] };
  ok(buildExport(ctx, 'xer', {}).text === buildExport(ctx, 'xer', { keepDates: false }).text, 'dialog option off matches the dialog export without it');
  ok(buildExport(ctx, 'xer', { keepDates: true }).text === onText, 'dialog option on writes the same XER');
  ok(buildExport(ctx, 'p6xml', { keepDates: true }).text === xml, 'dialog option on writes the same P6 XML');
  const rep = exportReport(ctx, 'xer', { keepDates: true });
  ok(rep.notes.some(n => n === '1 Start On or After constraints added'), 'fidelity report counts the constraints added: ' + rep.notes.join(' | '));
  const w = rep.warnings.find(x => x.code === 'keep-dates-held');
  ok(w && w.ids.join() === 'HELD', 'HELD is warned and not given a second constraint');
  const prev = conversionPreview(ctx, 'p6xml', { keepDates: true });
  ok(prev.some(r => r.kind === 'keep-dates' && /1 Start On or After/.test(r.written)) && conversionPreview(ctx, 'xer', {}).length === 0, 'conversion preview lists the count only when the option is on');
  ok(!exportReport(ctx, 'msp', {}).notes.some(n => /Start On or After constraints added/.test(n)), 'other formats do not add the constraints');
}

console.log('I-13 legacy P6 ticks: off matches today');
{
  const { buildExport } = await import('../src/workspace/logic/exportFormats.js');
  const longId = '9'.repeat(48);
  const mini = {
    name: 'Tiny', key: 'TINY', currency: 'USD', defaultCal: 'std',
    calendars: { std: { name: 'Std', week: [1, 1, 1, 1, 1, 0, 0], hoursPerDay: 8 } },
    resources: [{ id: 'C', name: 'Crew', cap: 1, rate: 10 }],
    activities: [
      { id: 'A', name: 'Work', dur: 2, req: { C: 1 }, preds: [], cost: 25 },
      { id: 'M', name: 'Gate', dur: 0, req: { C: 1 }, preds: [{ id: 'A', type: 'FS', lag: 0 }] },
      { id: longId, name: 'Long', dur: 1, preds: [] },
    ],
  };
  const S = { A: 0, M: 2, [longId]: 0 }, F = { A: 2, M: 2, [longId]: 1 };
  const cpm = { ok: true, S, F, ES: S, EF: F, LS: S, LF: F, TF: { A: 0, M: 0, [longId]: 0 }, makespan: 2 };
  const ctx = { E, project: mini, cpm, res: cpm, startISO: '2024-07-15', base: 'tiny', stamp: '', custom: null, resourceLinks: [], hoursPerDay: 8 };
  const today = buildExport(ctx, 'xer', {}).text;
  const taskRow = (text, id) => parseXER(text).tables.TASK.rows.find(r => r.task_code === id);
  const asgFor = (text, id) => { const t = taskRow(text, id); const tr = parseXER(text).tables.TASKRSRC; return tr ? tr.rows.filter(r => r.task_id === t.task_id) : []; };
  ok(buildExport(ctx, 'xer', { assignments: false }).text === today, 'include assignments off: byte-identical to today');
  ok(buildExport(ctx, 'xer', { costs: false }).text === today, 'include costs off: byte-identical to today');
  ok(buildExport(ctx, 'xer', { milestones: false }).text === today, 'include milestones off: byte-identical to today');
  ok(taskRow(today, longId) && taskRow(today, longId).task_code === longId, 'a long numeric activity id is already written in full as task_code (no extra option)');
  ok(/TT_FinMile|TT_Mile/.test(taskRow(today, 'M').task_type), 'milestones are already in the file (' + taskRow(today, 'M').task_type + ')');
  ok(buildExport(ctx, 'xer', { milestones: true }).text === today, 'the milestones tick adds nothing: the writer already emits them');
  const costOn = buildExport(ctx, 'xer', { costs: true }).text;
  ok(costOn !== today && /Activity cost/.test(costOn) && /\t25\b/.test(costOn), 'include costs on: a PROJCOST row carries the activity cost');
  ok(asgFor(today, 'M').length === 0 && asgFor(buildExport(ctx, 'xer', { assignments: true }).text, 'M').length === 1, 'include assignments on: a milestone assignment is written; today it is not');
}
console.log(fails ? '\nFAILED ' + fails : '\nOK');
process.exit(fails ? 1 : 0);
