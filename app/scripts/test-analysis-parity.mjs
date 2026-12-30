// Parity area (F01, F02): minute-resolution analysis CPM and the P6 parity gate.
//   synthetic: calendar arithmetic, link semantics, options, loops, ALAP, preconditions, seconds
//   round trip: solve a hand-written XER, write the dates back as P6 values, parity must pass
//   fixtures:  every .xer under AIRL_P6_DIR is scored; keys listed under "parity-pass" in
//              scripts/fixtures.local.json (gitignored) must pass with 0 mismatches.
// Usage: npm run test:parity   (npm run test:xml: the XML import section only)
//         (prints file indexes only, never file names)
import { appSource } from './appSource.mjs';
import { existsSync, readdirSync, readFileSync } from 'fs';
import { WorkCalendar, solveTimeCpm, longestPath } from '../src/analysis/parity/timeCpm.ts';
import { networkFromXer, networkFromProject } from '../src/analysis/parity/network.ts';
import { runParity, optionInPlay, compareParity } from '../src/analysis/parity/parity.ts';
import { p6Certificates } from '../src/analysis/parity/certify.ts';
import { analysisDates, parityFor } from '../src/analysis/parity/api.ts';
import { fmtWork, fmtDate } from '../src/analysis/parity/units.ts';
import { decodeXERBytes, xerToProject, projectToXER, parseXER } from '../src/io/xer.js';
import { P6_DIR } from './fixtures.mjs';
import { writeXER } from '../src/io/xer.js';
import { p6xmlToProject, p6xmlToTables } from '../src/io/p6xml.ts';
import { writeP6XML } from '../src/io/p6xmlWrite.ts';
import { mspxmlToProject, isMSPXML, writeMSPXML } from '../src/io/mspxml.ts';
import { readSchedule } from '../src/io/readSchedule.js';
import { guardUpload } from '../src/io/uploadGuard.ts';
import { mkXer, DAY24 as WP2_DAY24, DAY5 as WP2_DAY5 } from './wp2-fixtures.mjs';
import { precheck, xmlProblem, noActivities } from '../src/io/importCheck.ts';
import * as E from '../src/engine/engine.js';
import { createStore } from '../src/projects/store.ts';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
const U = (y, mo, d, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s);
const pad = (n) => String(n).padStart(2, '0');
const p6 = (t) => { const d = new Date(t); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()) + ' ' + pad(d.getUTCHours()) + ':' + pad(d.getUTCMinutes()); };

// ---- P6 XML and MS Project XML import (F04). `npm run test:xml` runs only this section.
const wt = (s, f) => `<WorkTime><Start>${s}:00</Start><Finish>${f}:00</Finish></WorkTime>`;
const day5 = wt('08:00', '11:59') + wt('13:00', '16:59');
function p6xml() {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'].map((d, i) => `<StandardWorkHours><DayOfWeek>${d}</DayOfWeek>${i === 0 || i === 6 ? '' : day5}</StandardWorkHours>`).join('');
  const act = (id, code, h, type = 'Task Dependent', extra = '') => `<Activity><ObjectId>${id}</ObjectId><Id>${code}</Id><Name>Act &amp; ${code}</Name><Type>${type}</Type><Status>Not Started</Status><CalendarObjectId>7</CalendarObjectId><WBSObjectId>20</WBSObjectId><PlannedDuration>${h}</PlannedDuration><RemainingDuration>${h}</RemainingDuration>${extra}</Activity>`;
  const rel = (id, a, b, t, lag) => `<Relationship><ObjectId>${id}</ObjectId><PredecessorActivityObjectId>${a}</PredecessorActivityObjectId><SuccessorActivityObjectId>${b}</SuccessorActivityObjectId><Type>${t}</Type><Lag>${lag}</Lag></Relationship>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<APIBusinessObjects xmlns="http://xmlns.oracle.com/Primavera/P6/V19.12/API/BusinessObjects" version="19.12">
<Calendar><ObjectId>7</ObjectId><Name>Std 5d</Name><Type>Global</Type><IsDefault>1</IsDefault><HoursPerDay>8</HoursPerDay>
<StandardWorkWeek>${days}</StandardWorkWeek><HolidayExceptions><HolidayException><Date>2024-10-16T00:00:00</Date></HolidayException></HolidayExceptions></Calendar>
<Project><ObjectId>1</ObjectId><Id>XP</Id><Name>Xml project</Name><DataDate>2024-10-14T08:00:00</DataDate><PlannedStartDate>2024-10-14T08:00:00</PlannedStartDate><ActivityDefaultCalendarObjectId>7</ActivityDefaultCalendarObjectId>
<ScheduleOptions><RelationshipLagCalendar>Predecessor</RelationshipLagCalendar><ComputeTotalFloatType>Finish Float = Late Finish - Early Finish</ComputeTotalFloatType></ScheduleOptions>
<WBS><ObjectId>20</ObjectId><Code>W1</Code><Name>Works</Name></WBS>
${act(101, 'A10', 12)}${act(102, 'A20', 8)}${act(103, 'A30', 4, 'Task Dependent', '<PrimaryConstraintType>Start On or After</PrimaryConstraintType><PrimaryConstraintDate>2024-10-14T08:00:00</PrimaryConstraintDate>')}${act(104, 'M99', 0, 'Finish Milestone')}
${rel(1, 101, 102, 'Finish to Start', 4)}${rel(2, 101, 103, 'Start to Start', 0)}${rel(3, 102, 104, 'Finish to Start', 0)}${rel(4, 103, 104, 'Finish to Start', 0)}
<ActivityCode><ObjectId>9</ObjectId></ActivityCode><Risk><ObjectId>11</ObjectId></Risk>
</Project></APIBusinessObjects>`;
}
function mspxml() {
  const wd = (t, on) => `<WeekDay><DayType>${t}</DayType><DayWorking>${on ? 1 : 0}</DayWorking>${on ? '<WorkingTimes><WorkingTime><FromTime>08:00:00</FromTime><ToTime>12:00:00</ToTime></WorkingTime><WorkingTime><FromTime>13:00:00</FromTime><ToTime>17:00:00</ToTime></WorkingTime></WorkingTimes>' : ''}</WeekDay>`;
  const task = (uid, name, lvl, x) => `<Task><UID>${uid}</UID><ID>${uid}</ID><Name>${name}</Name><OutlineLevel>${lvl}</OutlineLevel>${x}</Task>`;
  const link = (p, type, lag = 0) => `<PredecessorLink><PredecessorUID>${p}</PredecessorUID><Type>${type}</Type><LinkLag>${lag}</LinkLag><LagFormat>5</LagFormat></PredecessorLink>`;
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project xmlns="http://schemas.microsoft.com/project"><SaveVersion>14</SaveVersion><Name>Msp demo</Name><StartDate>2024-10-14T08:00:00</StartDate><StatusDate>2024-10-14T08:00:00</StatusDate><MinutesPerDay>480</MinutesPerDay><CalendarUID>1</CalendarUID>
<Calendars><Calendar><UID>1</UID><Name>Standard</Name><IsBaseCalendar>1</IsBaseCalendar><WeekDays>${[1, 2, 3, 4, 5, 6, 7].map(d => wd(d, d > 1 && d < 7)).join('')}</WeekDays>
<Exceptions><Exception><Type>1</Type><TimePeriod><FromDate>2024-10-16T00:00:00</FromDate><ToDate>2024-10-16T23:59:00</ToDate></TimePeriod><DayWorking>0</DayWorking></Exception></Exceptions></Calendar></Calendars>
<Tasks>${task(0, 'Msp demo', 0, '<Summary>1</Summary>')}${task(1, 'Phase 1', 1, '<Summary>1</Summary><WBS>1</WBS>')}
${task(2, 'Dig', 2, '<WBS>1.1</WBS><Duration>PT12H0M0S</Duration><Baseline><Number>0</Number><Start>2024-10-14T08:00:00</Start><Finish>2024-10-15T12:00:00</Finish></Baseline>')}
${task(3, 'Pour', 2, '<WBS>1.2</WBS><Duration>PT8H0M0S</Duration><ConstraintType>4</ConstraintType><ConstraintDate>2024-10-14T08:00:00</ConstraintDate>' + link(2, 1, 2400))}
${task(4, 'Cure', 2, '<WBS>1.3</WBS><Duration>PT4H30M0S</Duration>' + link(2, 3))}
${task(5, 'Done', 1, '<WBS>2</WBS><Duration>PT0H0M0S</Duration><Milestone>1</Milestone>' + link(3, 1) + link(4, 1) + link(1, 1))}</Tasks>
</Project>`;
}
async function xmlSection() {
  console.log('XML import (P6 XML, MS Project XML)');
  const thu17 = U(2024, 10, 17, 17);
  for (const [label, fn, text, ids] of [['P6 XML', p6xmlToProject, p6xml(), ['A10', 'A20', 'A30', 'M99']], ['MSP XML', mspxmlToProject, mspxml(), ['1.1', '1.2', '1.3', '2']]]) {
    const { project, meta, px } = fn(text);
    const acts = project.activities, by = Object.fromEntries(acts.map(a => [a.id, a]));
    ok(acts.map(a => a.id).join() === ids.join(), label + ': activities read, summaries become WBS (' + acts.length + ')');
    ok(by[ids[0]].dur === 2 && by[ids[3]].dur === 0 && by[ids[1]].preds[0].type === 'FS' && by[ids[2]].preds[0].type === 'SS', label + ': durations and link types');
    ok(by[ids[1]].cstr || by[ids[2]].cstr, label + ': start-on-or-after constraint mapped');
    ok(meta.calendars.length === 1 && meta.calendars[0].exceptionsCount === 1 && meta.calendars[0].hoursPerDay === 8, label + ': calendar with its holiday');
    ok(meta.warnings.some(w => /^not mapped: /.test(w)) && meta.unmapped.length > 0, label + ': unmapped items listed (' + meta.unmapped.join('; ') + ')');
    const x = writeXER(px);
    const net = networkFromXer(x), res = solveTimeCpm(net);
    ok(res.finish === thu17, label + ': minute CPM over the converted file finishes Thu 17:00 (holiday Wed, 4 h lag) · ' + fmtDate(res.finish, 'h:mm'));
    ok(xerToProject(x).project.activities.length === acts.length, label + ': written XER re-imports');
  }
  const { project } = p6xmlToProject(p6xml());
  ok(project.activities[0].name === 'Act & A10', 'P6 XML: entities decoded in names');
  ok(isMSPXML(mspxml().slice(0, 400)) && !isMSPXML(p6xml().slice(0, 400)), 'format sniffing tells MSP XML from P6 XML');
  let threw = false; try { p6xmlToProject('<APIBusinessObjects></APIBusinessObjects>'); } catch { threw = true; }
  ok(threw, 'P6 XML without a project is refused');
  const enc = (t) => new TextEncoder().encode(t);
  ok(/empty/.test(precheck(new Uint8Array(0), 'a.xer') || '') && /empty/.test(precheck(enc('  \n'), 'a.xml') || ''), 'import check: an empty file says it is empty');
  ok(/cannot open \.pdf/.test(precheck(enc('%PDF-1.7'), 'plan.pdf') || '') && precheck(enc(p6xml()), 'plan.xml') === null, 'import check: an unsupported .pdf is named, a real XML passes');
  const cut = p6xml().slice(0, 900);
  ok(/malformed.*<APIBusinessObjects> element is never closed/.test(xmlProblem(cut) || '') && xmlProblem(p6xml()) === null && xmlProblem(mspxml()) === null, 'import check: a cut-off XML is called malformed, whole files pass');
  ok(/no root element/.test(xmlProblem('<?xml version="1.0"?>') || ''), 'import check: XML with no root element');
  ok(/no activities/.test(noActivities({ activities: [] }) || '') && noActivities(p6xmlToProject(p6xml()).project) === null, 'import check: a project with zero activities is refused');
  {
    // T-21-11: an imported XML schedule saves to the Projects store as a project or as the next version.
    const m = new Map(), api = createStore({ E, storage: { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) } });
    const xp = p6xmlToProject(p6xml()).project, mp = mspxmlToProject(mspxml()).project;
    const pr = await api.createProject({ project: xp, code: 'XP', name: 'Xml project', industry: 'P6XML import', startDate: '2024-10-14' });
    const v2 = await api.saveVersion(pr.cutoffs[0].id, { project: mp, startDate: '2024-10-21' });
    const back = await api.loadVersion(v2.id), first = await api.loadVersion(pr.cutoffs[0].id);
    ok(pr.cutoffs[0].activity_count === 4 && first.project.activities.map(a => a.id).join() === 'A10,A20,A30,M99', 'T-21-11: a P6 XML import saves as a new project');
    ok(v2.ver === 2 && v2.activity_count === 4 && back.project.activities.map(a => a.id).join() === '1.1,1.2,1.3,2' && E.solveCPM(back.project).makespan === E.solveCPM(mp).makespan, 'T-21-11: an MS Project XML import saves as the next version and solves the same');
    const tsrc = readFileSync(new URL('../src/projects/ProjectsTab.tsx', import.meta.url), 'utf8'), asrc = appSource();
    ok(/accept="[^"]*\.xml[^"]*" onChange=\{pv\.onProjFile\}/.test(tsrc) && tsrc.includes('pv.importVersionClick(sel.cutoff.id)') && asrc.includes('cid ? { toVersion: cid } : { toProject: true }') && asrc.includes('if (opts && opts.toVersion) this.projVersionFromImport(opts.toVersion, project, meta);'), 'T-21-11: the Projects Import picker takes .xml; Import as version routes the file to the selected project');
  }
{
    // T-21-09: the same schedule as P6 exports it to XER and to P6 XML imports to the same project.
    const T = '\t', cal = '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + '(0||7()())))(0||Exceptions()((0||0(d|45581)())))))';
    const F = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'cstr_type', 'cstr_date'];
    const task = (id, code, h, type = 'TT_Task', c = ['', '']) => '%R' + T + [id, 1, 20, 7, code, 'Act & ' + code, type, 'TK_NotStart', h, h, ...c].join(T);
    const x = ['ERMHDR' + T + '19.12' + T + '2024-10-14' + T + 'Project' + T + 'admin' + T + 'admin' + T + 'AIRL' + T + 'Project Management' + T + 'USD',
      '%T' + T + 'CALENDAR', '%F' + T + ['clndr_id', 'default_flag', 'clndr_name', 'clndr_type', 'day_hr_cnt', 'clndr_data'].join(T), '%R' + T + ['7', 'Y', 'Std 5d', 'CA_Base', '8', cal].join(T),
      '%T' + T + 'PROJECT', '%F' + T + ['proj_id', 'proj_short_name', 'clndr_id', 'plan_start_date', 'last_recalc_date', 'export_flag'].join(T), '%R' + T + ['1', 'XP', '7', '2024-10-14 08:00', '2024-10-14 08:00', 'Y'].join(T),
      '%T' + T + 'SCHEDOPTIONS', '%F' + T + ['proj_id', 'sched_calendar_on_relationship_lag', 'sched_float_type'].join(T), '%R' + T + ['1', 'rcal_Predecessor', 'FT_FF'].join(T),
      '%T' + T + 'PROJWBS', '%F' + T + ['wbs_id', 'proj_id', 'proj_node_flag', 'wbs_short_name', 'wbs_name', 'parent_wbs_id'].join(T), '%R' + T + ['20', '1', 'N', 'W1', 'Works', ''].join(T),
      '%T' + T + 'TASK', '%F' + T + F.join(T), task(101, 'A10', 12), task(102, 'A20', 8), task(103, 'A30', 4, 'TT_Task', ['CS_MSOA', '2024-10-14 08:00']), task(104, 'M99', 0, 'TT_FinMile'),
      '%T' + T + 'TASKPRED', '%F' + T + ['task_pred_id', 'task_id', 'pred_task_id', 'proj_id', 'pred_proj_id', 'pred_type', 'lag_hr_cnt'].join(T),
      ...[[1, 102, 101, 'PR_FS', 4], [2, 103, 101, 'PR_SS', 0], [3, 104, 102, 'PR_FS', 0], [4, 104, 103, 'PR_FS', 0]].map(r => '%R' + T + [r[0], r[1], r[2], 1, 1, r[3], r[4]].join(T)),
      '%E'].join('\r\n');
    const X = xerToProject(x), M = p6xmlToProject(p6xml());
    const { diffProjects } = await import('../src/io/xer.js');
    const d = diffProjects(X.project, M.project);
    ok(X.project.activities.length === M.project.activities.length && d.mismatches.activities === 0, 'XER vs XML: same activity count and IDs (' + X.project.activities.length + ')');
    ok(d.mismatches.links === 0 && d.mismatches.lags === 0, 'XER vs XML: same links, link types and lags');
    ok(d.mismatches.durations === 0, 'XER vs XML: same durations');
    const cx = E.solveCPM(X.project), cm = E.solveCPM(M.project);
    const crit = (p, c) => p.activities.filter(a => c.TF[a.id] === 0).map(a => a.id).join();
    ok(cx.ok && cm.ok && crit(X.project, cx) === crit(M.project, cm) && crit(X.project, cx).length > 0, 'XER vs XML: same critical path (' + crit(X.project, cx) + ')');
    const fx = solveTimeCpm(networkFromXer(x)).finish, fm = solveTimeCpm(networkFromXer(writeXER(M.px))).finish;
    ok(cx.makespan === cm.makespan && fx === fm && fx === thu17, 'XER vs XML: same project finish (' + fmtDate(fx, 'h:mm') + ', ' + cx.makespan + ' d)');
    ok(X.meta.calendars[0].exceptionsCount === M.meta.calendars[0].exceptionsCount && JSON.stringify(X.project.activities.map(a => a.cstr || null)) === JSON.stringify(M.project.activities.map(a => a.cstr || null)), 'XER vs XML: same holiday and constraints');
    // F03: a schedule written to P6 XML reads back the same: status, actuals, remaining dates, calendars, options
    const src = xer({ so: { sched_progress_override: 'Y', sched_calendar_on_relationship_lag: 'rcal_24hr', sched_float_type: 'FT_SF', sched_outer_depend_type: 'SD_Both', sched_use_expect_end_flag: 'Y', sched_open_critical_flag: 'Y' },
      tasks: [{ code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-10 08:00', remain_drtn_hr_cnt: '8', restart_date: '2024-10-14 08:00', reend_date: '2024-10-14 17:00' } },
        { code: 'B', h: 16, status: 'TK_Complete', p6: { act_start_date: '2024-10-08 08:00', act_end_date: '2024-10-09 17:00', remain_drtn_hr_cnt: '0' } },
        { code: 'C', h: 8, cal: 2, cstr: 'CS_MSOA', cstrDate: '2024-10-17 08:00' }, { code: 'D', h: 0, type: 'TT_FinMile' }],
      links: [['B', 'A', 'FS', 8], ['A', 'C', 'SS', 4], ['C', 'D']] }).replace('(0||Exceptions()())', '(0||Exceptions()((0||0(d|45581)())))');
    const px0 = parseXER(src), xml = writeP6XML(px0), back = p6xmlToTables(xml).px;
    const row = (px, c) => px.tables.TASK.rows.find(r => r.task_code === c);
    const same = (f) => ['A', 'B', 'C', 'D'].every(c => row(px0, c)[f] === row(back, c)[f]);
    ok(['status_code', 'task_type', 'act_start_date', 'act_end_date', 'remain_drtn_hr_cnt', 'target_drtn_hr_cnt', 'restart_date', 'reend_date', 'cstr_type', 'cstr_date', 'clndr_id'].every(same), 'P6 XML writer: status, actuals, remaining dates, constraints and calendars per activity survive');
    const linkKey = (px) => px.tables.TASKPRED.rows.map(r => [r.pred_task_id, r.task_id, r.pred_type, r.lag_hr_cnt].join()).join('|');
    ok(linkKey(back) === linkKey(px0), 'P6 XML writer: links, types and lags survive');
    const so0 = px0.tables.SCHEDOPTIONS.rows[0], so1 = back.tables.SCHEDOPTIONS.rows[0];
    ok(['sched_progress_override', 'sched_calendar_on_relationship_lag', 'sched_float_type', 'sched_outer_depend_type', 'sched_use_expect_end_flag', 'sched_open_critical_flag'].every(k => so0[k] === so1[k]) && so1.sched_retained_logic === 'N', 'P6 XML writer: scheduling options survive');
    const n0 = networkFromXer(src), n1 = networkFromXer(writeXER(back)), r0 = solveTimeCpm(n0), r1 = solveTimeCpm(n1);
    ok(r0.ok && r1.ok && ['ES', 'EF', 'LS', 'LF', 'TF'].every(f => r0[f].join() === r1[f].join()), 'P6 XML writer: the minute CPM gives the same dates and float on the read-back file');
    ok(n1.dataDate === n0.dataDate && [1, 2].every(k => n1.cals[k].idx(U(2024, 10, 16, 12)) === n0.cals[k].idx(U(2024, 10, 16, 12)) && n1.cals[k].idx(U(2024, 10, 20, 12)) === n0.cals[k].idx(U(2024, 10, 20, 12))), 'P6 XML writer: data date and calendar working time survive');
    ok(/^<\?xml/.test(xml) && !/<\/?undefined/.test(xml) && p6xmlToTables(writeP6XML(back)).px.tables.TASK.rows.length === 4, 'P6 XML writer: well-formed, and writing a read-back file again is stable');
  }

  // ---- WP2: .p6xml opens, and Microsoft Project XML can be written (inverse of mspxmlToTables)
  {
    const enc2 = (t) => new TextEncoder().encode(t);
    const buf = enc2(p6xml()).buffer;
    const rs = readSchedule(buf, 'plan.p6xml');
    ok(rs.kind === 'P6XML' && rs.project.activities.length === 4, 'WP2: a .p6xml file opens as P6 XML (' + rs.project.activities.length + ' activities)');
    ok(precheck(enc2(p6xml()), 'plan.p6xml') === null && guardUpload(enc2(p6xml()), 'plan.p6xml') === null, 'WP2: import check and upload guard accept .p6xml');
    ok(/cannot open \.p6xml/.test(guardUpload(enc2('ERMHDR\t19.12'), 'plan.p6xml') || '') === false && !!guardUpload(enc2('ERMHDR\t19.12'), 'plan.p6xml'), 'WP2: a .p6xml that is not XML is refused by signature');
    const hsrc = readFileSync(new URL('../src/views/Header.tsx', import.meta.url), 'utf8'), psrc = readFileSync(new URL('../src/projects/ProjectsTab.tsx', import.meta.url), 'utf8');
    ok(/accept="[^"]*\.p6xml[^"]*"[^>]*data-testid="import-input"/.test(hsrc) && /accept="[^"]*\.p6xml[^"]*" onChange=\{pv\.onProjFile\}/.test(psrc), 'WP2: both file pickers (Header, Projects) list .p6xml');

    const sameSchedule = (a, b, label) => {
      const A = Object.fromEntries(a.activities.map(x => [x.id, x])), B = Object.fromEntries(b.activities.map(x => [x.id, x]));
      const bad = [];
      if (Object.keys(A).join() !== Object.keys(B).join()) bad.push('ids');
      for (const id of Object.keys(A)) {
        const x = A[id], y = B[id]; if (!y) continue;
        const hrs = (p, act) => (p.calendars[act.cal] || p.calendars[p.defaultCal]).hoursPerDay;
        for (const k of ['dur', 'status', 'actStart', 'actFinish', 'remain', 'wbs']) if (String(x[k] ?? '') !== String(y[k] ?? '')) bad.push(id + '.' + k + ' ' + x[k] + '→' + y[k]);
        if (hrs(a, x) !== hrs(b, y)) bad.push(id + ' calendar hours');
        if (JSON.stringify((x.preds || []).map(p => [p.id, p.type, p.lag]).sort()) !== JSON.stringify((y.preds || []).map(p => [p.id, p.type, p.lag]).sort())) bad.push(id + '.preds');
        if (String(x.cstr && x.cstr.type + x.cstr.day) !== String(y.cstr && y.cstr.type + y.cstr.day)) bad.push(id + '.cstr');
      }
      ok(!bad.length, label + (bad.length ? ' · ' + bad.slice(0, 4).join('; ') : ''));
    };
    // a progressed project: complete, in progress, constraint, lag, a 24 h calendar, a holiday
    const holiday = WP2_DAY5.replace('(0||Exceptions()())', '(0||Exceptions()((0||0(d|45672)())))');
    const px = parseXER(mkXer({ calendars: [{ id: 1, name: 'Std', hpd: 8, data: holiday }, { id: 2, name: 'Round the clock', hpd: 24, data: WP2_DAY24 }], dd: undefined,
      projects: [{ id: 1, name: 'MSPRT', dd: '2025-01-13 08:00', tasks: [
        { id: 101, code: 'A', h: 24, rh: 0, status: 'TK_Complete', as: '2025-01-06 08:00', ae: '2025-01-08 16:00', tgtS: '2025-01-06 08:00', tgtE: '2025-01-08 16:00', es: '2025-01-06 08:00', ef: '2025-01-08 16:00' },
        { id: 102, code: 'B', h: 40, rh: 16, status: 'TK_Active', as: '2025-01-09 08:00', es: '2025-01-09 08:00', ef: '2025-01-14 16:00' },
        { id: 103, code: 'C', h: 16, cstr: 'CS_MSOA', cstrDate: '2025-01-20 08:00' }, { id: 104, code: 'N', h: 48, cal: 2 }, { id: 105, code: 'M', h: 0, type: 'TT_FinMile' }] }],
      links: [[102, 101], [103, 102, 'FS', 8], [104, 102, 'SS', 16], [105, 103], [105, 104]] }));
    const rep = {};
    const msp = writeMSPXML(px, { report: rep });
    ok(isMSPXML(msp.slice(0, 400)) && xmlProblem(msp) === null && msp.startsWith('<?xml'), 'WP2: writeMSPXML gives well-formed MS Project XML (SaveVersion 14)');
    const back = mspxmlToProject(msp), orig = xerToProject(px);
    sameSchedule(orig.project, back.project, 'WP2: MSP XML round trip keeps ids, durations (24 h calendar included), status, actuals, links, lags and constraints');
    const cw = (p, id) => { const c = p.calendars[p.activities.find(a => a.id === id).cal || p.defaultCal]; return [...c.isWork].slice(0, 60).join(''); };
    ok(cw(orig.project, 'A') === cw(back.project, 'A') && cw(orig.project, 'N') === cw(back.project, 'N') && orig.project.calendars[orig.project.defaultCal].exceptions.length === 1 && back.project.calendars[back.project.defaultCal].exceptions.length === 1, 'WP2: MSP XML round trip keeps each calendar\'s working days and the holiday');
    ok(E.solveCPM(orig.project).makespan === E.solveCPM(back.project).makespan, 'WP2: the MSP-written project solves to the same finish (' + E.solveCPM(back.project).makespan + ')');
    ok(back.project.dataDate === orig.project.dataDate && back.meta.day0 === orig.meta.day0, 'WP2: data date and day 0 carried (status date)');
    // MSP XML written from the built-in construction project, with WBS summaries
    const cons = E.buildConstruction(), ccpm = E.solveCPM(cons), cpx = parseXER(projectToXER(cons, ccpm, { cpm: ccpm, start: '2024-07-15' }));
    const cm = mspxmlToProject(writeMSPXML(cpx)), co = xerToProject(cpx);
    sameSchedule(co.project, cm.project, 'WP2: construction project (' + co.project.activities.length + ' activities, WBS tree, resources) round-trips through MSP XML');
    ok(co.project.resources.length === cm.project.resources.length && co.project.activities.every(a => JSON.stringify(a.req) === JSON.stringify(cm.project.activities.find(b => b.id === a.id).req)), 'WP2: resources and assignments carried through MSP XML');
    // what MSP cannot hold is named
    const lo = parseXER(mkXer({ projects: [{ id: 1, name: 'W', tasks: [{ id: 101, code: 'A', h: 8, cstr: 'CS_MSO', cstrDate: '2025-01-06 08:00' }, { id: 102, code: 'L', h: 8, type: 'TT_LOE' }, { id: 103, code: 'B', h: 8 }] }, { id: 2, name: 'EXT', flag: 'N', tasks: [{ id: 201, code: 'X', h: 8 }] }], links: [[103, 201, 'FS', 0, 1, 2]] }));
    const r2 = {}; writeMSPXML(lo, { report: r2 });
    ok(JSON.stringify(r2.warnings.map(w => [w.code, w.ids.join()]).sort()) === JSON.stringify([['msp-constraint', 'A'], ['msp-ext-links', 'B'], ['msp-loe', 'L']]), 'WP2: LOE, Start On and inter-project links are listed as warnings with their activity IDs');
    ok(!/<Task>(?:(?!<\/Task>).)*<UID>4001<\/UID>(?:(?!<\/Task>).)*<Summary>1/.test(msp) && (msp.match(/<Summary>1<\/Summary>/g) || []).length === 1, 'WP2: only the project summary task is a summary when the file has no WBS nodes below the project');
    // the same XML, read as the dialog does
    const { roundTripCheck } = await import('../src/io/xerExport.ts');
    ok(roundTripCheck(orig.project, msp).state !== 'unreadable', 'WP2: the export round-trip check can read MSP XML back');
    const dlg = readFileSync(new URL('../src/views/ExportP6Dialog.tsx', import.meta.url), 'utf8'), io = readFileSync(new URL('../src/state/io.js', import.meta.url), 'utf8');
    ok(/<option value="msp">\{tr\('export\.format_msp'\)\}<\/option>/.test(dlg) && /fmt === 'msp' \? exportVersionMSP/.test(io), 'WP2: Export to P6 dialog offers MS Project XML and the app routes it to exportVersionMSP');
  }
  const xmls = existsSync(P6_DIR) ? readdirSync(P6_DIR).filter(f => /\.xml$/i.test(f)).sort() : [];
  if (!xmls.length) console.log('  · no .xml under AIRL_P6_DIR, fixture scan skipped');
  xmls.forEach((f, idx) => {
    const text = readFileSync(P6_DIR + f, 'utf8').replace(/^\uFEFF/, '');
    let r; try { r = (isMSPXML(text.slice(0, 4096)) ? mspxmlToProject : p6xmlToProject)(text); } catch (e) { r = { err: e.message }; }
    ok(!r.err && r.project.activities.length > 0, 'xml fixture #' + idx + (r.err ? ' throws: ' + r.err : ' · ' + r.project.activities.length + ' activities · ' + r.meta.unmapped.length + ' unmapped'));
  });
}

// ---- a hand-written XER: 5d x 8h calendar (08-12, 13-17), data date Mon 14/10/2024 08:00
const DAY5 = '(0||CalendarData()((0||DaysOfWeek()((0||1()())' + [2, 3, 4, 5, 6].map(d => `(0||${d}()((0||0(s|08:00|f|12:00)())(0||1(s|13:00|f|17:00)())))`).join('') + '(0||7()())))(0||Exceptions()())))';
const DAY24 = '(0||CalendarData()((0||DaysOfWeek()(' + [1, 2, 3, 4, 5, 6, 7].map(d => `(0||${d}()((0||0(s|00:00|f|00:00)())))`).join('') + '))(0||Exceptions()())))';
const TASKF = ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'act_start_date', 'act_end_date', 'cstr_type', 'cstr_date', 'early_start_date', 'early_end_date', 'late_start_date', 'late_end_date', 'restart_date', 'reend_date', 'total_float_hr_cnt', 'expect_end_date', 'suspend_date', 'resume_date'];
function xer({ tasks, links, so = {}, dd = '2024-10-14 08:00', ps = '2024-10-14 08:00', cals = [], scd = '' }) {
  const sof = { sched_retained_logic: 'Y', sched_progress_override: 'N', sched_float_type: 'FT_FF', sched_calendar_on_relationship_lag: 'rcal_Predecessor', sched_open_critical_flag: 'N', sched_outer_depend_type: 'SD_None', ...so };
  return [
    'ERMHDR\t19.12\t2024-10-14\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data',
    '%R\t1\tY\tStandard\tCA_Base\t8\t' + DAY5, '%R\t2\tN\tRound the clock\tCA_Base\t24\t' + DAY24, ...cals.map(([id, data]) => `%R\t${id}\tN\tCal ${id}\tCA_Base\t8\t${data}`),
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag\tcritical_path_type\tcritical_drtn_hr_cnt\tscd_end_date', `%R\t1\tSYN\t1\t${ps}\t${dd}\tY\tCT_TotFloat\t0\t${scd}`,
    '%T\tSCHEDOPTIONS', '%F\tproj_id\t' + Object.keys(sof).join('\t'), '%R\t1\t' + Object.values(sof).join('\t'),
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\tSYN\tSyn\t',
    '%T\tTASK', '%F\t' + TASKF.join('\t'),
    ...tasks.map((t, k) => '%R\t' + TASKF.map(f => ({ task_id: 100 + k, proj_id: 1, wbs_id: 10, clndr_id: t.cal || 1, task_code: t.code, task_name: t.code, task_type: t.type || 'TT_Task', status_code: t.status || 'TK_NotStart', target_drtn_hr_cnt: t.h, remain_drtn_hr_cnt: t.h, cstr_type: t.cstr || '', cstr_date: t.cstrDate || '', expect_end_date: t.expEnd || '', ...(t.p6 || {}) })[f] ?? '').join('\t')),
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt\taref\tarls',
    ...links.map(([a, b, type = 'FS', lag = 0, aref = '', arls = ''], k) => `%R\t${k + 1}\t${100 + tasks.findIndex(t => t.code === b)}\t${100 + tasks.findIndex(t => t.code === a)}\t1\t1\tPR_${type}\t${lag}\t${aref}\t${arls}`),
    '%E'].join('\r\n');
}
const code = (net, c) => net.tasks.findIndex(t => t.code === c);
if (process.argv.includes('xml')) { await xmlSection(); console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ xml suite passed'); process.exit(fails ? 1 : 0); }

console.log('calendar arithmetic');
{
  const cal = new WorkCalendar((d) => { const w = new Date(d).getUTCDay(); return w >= 1 && w <= 5 ? [[480, 720], [780, 1020]] : []; }, U(2024, 10, 1), U(2024, 12, 31));
  ok(cal.unitsPerDay() === 480, '8 h day = 480 minutes');
  ok(cal.idx(U(2024, 10, 18, 17)) === cal.idx(U(2024, 10, 21, 8)), 'Fri 17:00 and Mon 08:00 are the same working moment');
  ok(cal.add(U(2024, 10, 18, 16), 120, false) === U(2024, 10, 21, 9), 'Fri 16:00 + 2 h finishes Mon 09:00');
  ok(cal.add(U(2024, 10, 18, 13), 240, false) === U(2024, 10, 18, 17), 'a finish stays at the shift end (Fri 17:00)');
  ok(cal.snapStart(U(2024, 10, 18, 17)) === U(2024, 10, 21, 8), 'a start snaps forward to the next shift (Mon 08:00)');
  ok(cal.idx(U(2024, 10, 14, 12, 30)) === cal.idx(U(2024, 10, 14, 13)), 'the lunch break is not working time');
  const sec = new WorkCalendar(() => [[0, 1440]], U(2024, 10, 1), U(2024, 10, 3), 1000);
  ok(sec.unitsPerDay() === 86400 && sec.add(U(2024, 10, 1), 45, false) === U(2024, 10, 1, 0, 0, 45), 'seconds unit: 45 s lands on :45');
}

console.log('forward and backward pass');
const base = {
  tasks: [{ code: 'A', h: 16 }, { code: 'B', h: 8 }, { code: 'C', h: 4 }, { code: 'D', h: 0, type: 'TT_FinMile' }, { code: 'S', h: 0, type: 'TT_Mile' }],
  links: [['S', 'A'], ['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D']],
};
const n0 = networkFromXer(xer(base));
const r0 = solveTimeCpm(n0);
{
  const [A, B, C, D, S] = ['A', 'B', 'C', 'D', 'S'].map(c => code(n0, c));
  ok(r0.ok && r0.ES[S] === U(2024, 10, 14, 8), 'start milestone at the data date');
  ok(r0.EF[A] === U(2024, 10, 15, 17), 'A 16 h: Mon 08:00 to Tue 17:00');
  ok(r0.ES[B] === U(2024, 10, 16, 8), 'zero-lag FS after a Tue 17:00 finish starts Wed 08:00');
  ok(r0.EF[D] === U(2024, 10, 16, 17) && r0.finish === U(2024, 10, 16, 17), 'project finish Wed 17:00');
  ok(r0.TF[C] === 240 && r0.TF[B] === 0, 'C has 4 h float, B is critical');
  ok(r0.critical[A] && r0.critical[B] && !r0.critical[C], 'critical = TF ≤ 0 h');
  ok(r0.LF[C] === U(2024, 10, 16, 17) && r0.LS[C] === U(2024, 10, 16, 13), 'C late dates Wed 13:00 to 17:00');
}
{
  const lag = networkFromXer(xer({ ...base, links: [...base.links.slice(0, 2), ['A', 'C', 'FS', 12], ...base.links.slice(3)] }));
  const r = solveTimeCpm(lag);
  ok(r.ES[code(lag, 'C')] === U(2024, 10, 17, 12, 0) || r.ES[code(lag, 'C')] === U(2024, 10, 17, 13), 'FS +12 h lag counted on the predecessor calendar (Thu after lunch)');
  const lag24 = networkFromXer(xer({ ...base, links: [...base.links.slice(0, 2), ['A', 'C', 'FS', 12], ...base.links.slice(3)], so: { sched_calendar_on_relationship_lag: 'rcal_24hr' } }));
  const r24 = solveTimeCpm(lag24);
  ok(r24.ES[code(lag24, 'C')] === U(2024, 10, 16, 8), 'same lag on the 24-hour calendar: Tue 17:00 + 12 h = Wed 05:00, snaps to Wed 08:00');
}
{
  const ss = { tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 24 }, { code: 'C', h: 8 }], links: [['A', 'B', 'SS'], ['B', 'C', 'FF']] };
  const sf = networkFromXer(xer({ ...ss, so: { sched_float_type: 'FT_SF', sched_calendar_on_relationship_lag: 'rcal_Successor' } }));
  ok(sf.options.floatType === 'FT_SF' && sf.options.lagCal === 'rcal_Successor', 'float type and lag calendar are read from the file');
  ok(sf.optionRows.find(r => r.key === 'float').field === 'FT_SF', 'the option table names the file field');
  const withOpen = networkFromXer(xer({ tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 40 }], links: [], so: { sched_open_critical_flag: 'Y' } }));
  const ro = solveTimeCpm(withOpen);
  ok(ro.critical[code(withOpen, 'A')], 'open ends critical: an activity without successors is critical');
  const noOpen = networkFromXer(xer({ tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 40 }], links: [] }));
  ok(solveTimeCpm(noOpen).TF[code(noOpen, 'A')] === 32 * 60, 'without it A floats to the project finish (32 h)');
}
{
  // float type: the same SS-driven network, total float read as finish float (LF - EF), start float (LS - ES) or the smaller of the two
  const spec = { tasks: [{ code: 'C', h: 8, cal: 2 }, { code: 'A', h: 16 }, { code: 'B', h: 8, cal: 2, cstr: 'CS_MSO', cstrDate: '2024-10-19 10:00' }, { code: 'Z', h: 240, cal: 2 }], links: [['C', 'A'], ['A', 'B', 'SS']] };
  const run = (ft) => { const n = networkFromXer(xer({ ...spec, so: { sched_float_type: ft } })), r = solveTimeCpm(n), i = code(n, 'A'), c = n.cals[n.tasks[i].cal]; return { r, i, ff: c.idx(r.LF[i]) - c.idx(r.EF[i]), sf: c.idx(r.LS[i]) - c.idx(r.ES[i]) }; };
  const fin = run('FT_FF'), sta = run('FT_SF'), sm = run('FT_Smallest');
  ok(fin.r.TF[fin.i] === fin.ff && sta.r.TF[sta.i] === sta.sf && sm.r.TF[sm.i] === Math.min(fin.ff, fin.sf), 'FT_FF reads LF - EF, FT_SF reads LS - ES, FT_Smallest the smaller');
  ok(fin.ff === fin.sf && fin.ff > 0, 'on not-started work the two floats agree (' + fin.ff + ' min), so the choice never moves a stored float');
  // lag calendar: a 12 h lag after a 24-hour predecessor counted on the predecessor calendar (Tue 04:00) or on the project calendar (Wed 11:00)
  const lg = (lc) => { const n = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, cal: 2 }, { code: 'B', h: 8 }], links: [['A', 'B', 'FS', 12]], so: { sched_calendar_on_relationship_lag: lc } })); return solveTimeCpm(n).ES[1]; };
  ok(lg('rcal_Predecessor') === U(2024, 10, 15, 8) && lg('rcal_Project') === U(2024, 10, 16, 11), 'lag calendar rcal_Project counts the lag in project working time (Mon 16:00 + 12 h = Wed 11:00)');
  // critical path definition: total float within 8 h, or the driving chain only
  const cp = (ct) => { const n = networkFromXer(xer(base).replace('\tCT_TotFloat\t0', '\t' + ct + '\t8')); return { n, r: solveTimeCpm(n) }; };
  const tot = cp('CT_TotFloat'), drv = cp('CT_DrivPath'), cr = (x, c) => !!x.r.critical[code(x.n, c)];
  ok(['A', 'B', 'C', 'D'].every(c => cr(tot, c)), 'CT_TotFloat with 8 h: C (4 h float) is critical too');
  // (D ties B on the project finish; which of the two ends the chain is untested: no reference file uses CT_DrivPath)
  ok(!cr(drv, 'C') && cr(drv, 'A') && cr(drv, 'B'), 'CT_DrivPath: the driving chain A, B is critical, C (4 h float) is not');
  // P6's longest path follows every relationship with no float left (driving_path_flag on the reference files):
  //   L (40 h, Mon 14/10 to Fri 18/10 17:00) -FS-> X (8 h, Mon 21/10). A (8 h, Mon 14/10 17:00) -FF 40 h-> X: Mon 17:00 + 40 h = Mon 21/10 17:00 = X's
  //   finish, so A drives X too although L set X's start. P (8 h) -FS-> M (level of effort) -FF-> X: M runs Tue 08:00 to X's finish, so the path runs
  //   X <- M <- P, and P (40 h of total float: the LOE never holds it back) is on it.
  const lp = networkFromXer(xer({ tasks: [{ code: 'L', h: 40 }, { code: 'X', h: 8 }, { code: 'A', h: 8 }, { code: 'P', h: 8 }, { code: 'M', h: 0, type: 'TT_LOE' }], links: [['L', 'X'], ['A', 'X', 'FF', 40], ['P', 'M'], ['M', 'X', 'FF']] }).replace('	CT_TotFloat	0', '	CT_DrivPath	0'));
  const lr = solveTimeCpm(lp), dv = (c) => lr.drv[code(lp, c)].map(p => lp.tasks[p].code).sort().join();
  ok(dv('X') === 'A,L,M', 'longest path: a finish-side link that meets the early finish drives too (X driven by A, L and the LOE M: ' + dv('X') + ')');
  ok(dv('M') === 'P' && lr.critical[code(lp, 'P')] === 1 && lr.TF[code(lp, 'P')] === 40 * 60, 'longest path runs through a level of effort: P (40 h float) drives M and is on the driving path');
}
{
  const alap = networkFromXer(xer({ tasks: [{ code: 'A', h: 16 }, { code: 'C', h: 4, cstr: 'CS_ALAP' }, { code: 'B', h: 8 }, { code: 'D', h: 0, type: 'TT_FinMile' }], links: [['A', 'B'], ['A', 'C'], ['B', 'D'], ['C', 'D']] }));
  const r = solveTimeCpm(alap);
  ok(r.ES[code(alap, 'C')] === U(2024, 10, 16, 13), 'as late as possible: C moves right into its free float (Wed 13:00)');
  // slid to meet D, C drives D (relationship float 0): P6 flags it on the longest path with A, B and D (real files: 100+ ALAP activities flagged)
  ok(r.drv[code(alap, 'D')].map(i => alap.tasks[i].code).sort().join() === 'B,C', 'as late as possible: the slid C is a driving predecessor of D, like B (' + r.drv[code(alap, 'D')].map(i => alap.tasks[i].code) + ')');
  // an open-ended ALAP activity slides to the project's early finish (Wed 17:00), even when a project
  // finish date of Tue 17:00 gives it negative float
  const open = networkFromXer(xer({ tasks: [{ code: 'A', h: 16 }, { code: 'B', h: 8 }, { code: 'C', h: 4, cstr: 'CS_ALAP' }], links: [['A', 'B']] }));
  Object.assign(open.options, { useProjectEnd: true, projectEnd: U(2024, 10, 15, 17) });
  const ro = solveTimeCpm(open);
  ok(ro.EF[code(open, 'C')] === U(2024, 10, 16, 17) && ro.TF[code(open, 'C')] < 0, 'as late as possible without successors: to the project early finish, past its late finish');
  const loop = networkFromXer(xer({ tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 8 }, { code: 'C', h: 8 }], links: [['A', 'B'], ['B', 'C'], ['C', 'A']] }));
  const rl = solveTimeCpm(loop);
  ok(!rl.ok && rl.loops.length === 3, 'a loop in logic is reported with its 3 members');
  ok(runParity(loop).state === 'loop', 'parity state for a loop is "loop"');
  ok(/A.*B.*C/.test(runParity(loop).reason || ''), 'the loop reason names the activities in it');
  const done = { status: 'TK_Complete', p6: { act_start_date: '2024-10-07 08:00', act_end_date: '2024-10-08 17:00', remain_drtn_hr_cnt: '0' } };
  const cl = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, ...done }, { code: 'B', h: 8, ...done }, { code: 'C', h: 8 }], links: [['A', 'B'], ['B', 'A'], ['B', 'C']] }));
  const rc = solveTimeCpm(cl);
  ok(rc.ok && rc.ES[code(cl, 'C')] === U(2024, 10, 14, 8), 'a loop made only of completed activities carries no logic: scheduled, C starts at the data date');
}

console.log('free float');
{
  // L (40 h, Mon 14/10 08:00 to Fri 18/10 17:00) feeds X, Y, Z, W, V on Mon 21/10 08:00 (V on the 24 h calendar, from Fri 17:00).
  // Each probe has one link into one of them, so its free float is the slack of that link on the probe's calendar, counted in hours:
  //   A -FS-> X : A ends Mon 17:00, X starts Mon 21/10 08:00 = Fri 17:00 on the calendar: Tue, Wed, Thu, Fri = 32 h
  //   B -SS 16 h-> Y : B starts Mon 08:00 + 16 h = Tue 17:00, Y starts Fri 17:00 = 24 h
  //   C -FF-> Z : C ends Mon 14/10 17:00, Z ends Mon 21/10 17:00 = 40 h
  //   D -SF-> W : D starts Mon 14/10 08:00, W ends Mon 21/10 17:00 = 48 h of slack; D's total float is only 40 h (late finish Mon 21/10 17:00)
  //               and P6 does not clamp free float to total float, so 48 h
  //   E -FS 24 h-> V : lag on E's 8 h calendar: Mon 17:00 + 24 h = Thu 17:00, V starts Fri 17:00 = 8 h; on the 24 h lag calendar
  //                    Mon 17:00 + 24 h = Tue 17:00 wall clock, so 24 h
  //   G, no successor: 40 h to the project finish (Mon 21/10 17:00)
  const tasks = [{ code: 'L', h: 40 }, ...['A', 'B', 'C', 'D', 'E', 'G'].map(c => ({ code: c, h: 8 })), { code: 'X', h: 8 }, { code: 'Y', h: 8 }, { code: 'Z', h: 8 }, { code: 'W', h: 8 }, { code: 'V', h: 72, cal: 2 }];
  const links = [['L', 'X'], ['L', 'Y'], ['L', 'Z'], ['L', 'W'], ['L', 'V'], ['A', 'X'], ['B', 'Y', 'SS', 16], ['C', 'Z', 'FF'], ['D', 'W', 'SF'], ['E', 'V', 'FS', 24]];
  const ffs = (so) => { const net = networkFromXer(xer({ tasks, links, so })); const r = solveTimeCpm(net); return { net, r, ff: (c) => r.FF[code(net, c)] / 60 }; };
  const p = ffs();
  ok(p.ff('A') === 32 && p.ff('B') === 24 && p.ff('C') === 40 && p.ff('D') === 48, 'free float of an FS, an SS + lag, an FF and an SF link: 32, 24, 40, 48 h');
  ok(p.ff('E') === 8, 'FS lag counted on the predecessor calendar: 8 h');
  ok(ffs({ sched_calendar_on_relationship_lag: 'rcal_24hr' }).ff('E') === 24, 'the same lag on the 24 h lag calendar: 24 h');
  ok(p.ff('G') === 40 && p.r.TF[code(p.net, 'G')] === 40 * 60, 'no successor: free float is the slack to the project finish (40 h)');
  ok(p.ff('L') === 0 && p.ff('X') === 0, 'a critical activity has no free float');
  ok(p.ff('D') > p.r.TF[code(p.net, 'D')] / 60, 'free float is not clamped to total float (D: 48 h free, 40 h total)');
  // an LOE successor never counts: LOE hangs from G with a link that would otherwise give it 0
  const loe = networkFromXer(xer({ tasks: [...tasks, { code: 'O', h: 0, type: 'TT_LOE' }], links: [...links, ['G', 'O', 'SS']] }));
  ok(solveTimeCpm(loe).FF[code(loe, 'G')] === 40 * 60, 'a level-of-effort successor does not limit free float');
  // a project finish date on Mon 14/10 17:00 gives A (32 h of slack to X) total float of -8 h; free float is the slack to X (32 h), not the total float
  const late = networkFromXer(xer({ tasks, links }));
  Object.assign(late.options, { useProjectEnd: true, projectEnd: U(2024, 10, 14, 17) });
  const rl = solveTimeCpm(late);
  ok(rl.TF[code(late, 'A')] === -8 * 60 && rl.FF[code(late, 'A')] === 32 * 60, 'negative total float does not change free float (32 h)');
  // no successor, total float 0 (finish-on-or-before at its own early finish), project finishes 40 h later: free float is the 40 h to the project finish
  const nf = networkFromXer(xer({ tasks: [{ code: 'G', h: 8, cstr: 'CS_MEOB', cstrDate: '2024-10-14 17:00' }, { code: 'L', h: 40 }], links: [] }));
  const rnf = solveTimeCpm(nf);
  ok(rnf.TF[code(nf, 'G')] === 0 && rnf.FF[code(nf, 'G')] === 32 * 60, 'no successor, total float 0: free float is the slack to the project finish, not clamped to 0');
  // mandatory start / finish and an expected finish (Use Expected Finish Dates): P6 stores free float 0 whatever the successor gap
  const gap = (a, so) => { const net = networkFromXer(xer({ tasks: [{ code: 'L', h: 40 }, a, { code: 'X', h: 8 }], links: [['L', 'X'], [a.code, 'X']], so })); return solveTimeCpm(net).FF[code(net, a.code)]; };
  ok(gap({ code: 'A', h: 8 }) === 32 * 60, 'plain activity: 32 h free float to X');
  ok(gap({ code: 'A', h: 8, cstr: 'CS_MANDSTART', cstrDate: '2024-10-14 08:00' }) === 0, 'mandatory start: free float 0');
  ok(gap({ code: 'A', h: 8, cstr: 'CS_MANDFIN', cstrDate: '2024-10-14 17:00' }) === 0, 'mandatory finish: free float 0');
  const exp = { code: 'A', h: 8, expEnd: '2024-10-14 17:00' };
  ok(gap(exp, { sched_use_expect_end_flag: 'Y' }) === 0, 'expected finish with Use Expected Finish Dates on: free float 0');
  ok(gap(exp, { sched_use_expect_end_flag: 'N' }) === 32 * 60, 'expected finish with the option off: ignored, 32 h');
  // successors that already started: P6 measures free float against its own early dates of them (A -FS-> X alone gives 32 h).
  //   Retained logic: a completed successor counts at the date its predecessors give it, never before the data date. C, completed,
  //   follows A and M (16 h, Mon 08:00 to Tue 17:00): its early start is Wed 08:00, so A (ends Mon 17:00) keeps Tue = 8 h. An in-progress
  //   successor counts at its remaining start: B behind A starts its remaining work Tue 08:00, so A's free float is 0 (FS: Mon 17:00 to Tue 08:00; SS: B's remaining start follows A's start, Mon 08:00).
  //   Progress override: P6 leaves completed successors and in-progress ones entered at their start out: A keeps its 32 h to X.
  const ovr = { sched_progress_override: 'Y', sched_retained_logic: 'N' };
  const done = { status: 'TK_Complete', p6: { act_start_date: '2024-10-07 08:00', act_end_date: '2024-10-07 17:00', remain_drtn_hr_cnt: '0' } };
  const runA = (extra, links2, so) => { const net = networkFromXer(xer({ tasks: [{ code: 'L', h: 40 }, { code: 'A', h: 8 }, { code: 'X', h: 8 }, { code: 'M', h: 16 }, extra], links: [['L', 'X'], ['A', 'X'], ...links2], so })); return solveTimeCpm(net).FF[code(net, 'A')]; };
  const doneC = { code: 'C', h: 8, ...done };
  ok(runA(doneC, [['A', 'C'], ['M', 'C']]) === 8 * 60, 'retained logic: a completed successor counts at the date its predecessors give it (8 h)');
  ok(runA(doneC, [['A', 'C']]) === 0, 'retained logic: a completed successor held only by A counts at the moment after A (0 h)');
  ok(runA(doneC, [['A', 'C'], ['M', 'C']], ovr) === 32 * 60, 'progress override: a completed successor does not limit free float');
  const act = { code: 'B', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '16' } };
  ok(runA(act, [['A', 'B']]) === 0 && runA(act, [['A', 'B', 'SS']]) === 0, 'retained logic: an in-progress successor counts at its remaining start (FS and SS: 0 h)');
  ok(runA(act, [['A', 'B']], ovr) === 32 * 60 && runA(act, [['A', 'B', 'SS']], ovr) === 32 * 60, 'progress override: an in-progress successor entered at its start (FS, SS) does not limit free float');
  // an in-progress activity's start-side link leaves from its remaining start (retained logic), and P6 leaves it out under progress override:
  //   P (started Mon 07/10, 8 h left from the data date Mon 14/10 08:00 to 17:00) -SS-> Q (8 h, nothing else): Q starts Mon 08:00, P's free float 0;
  //   override: no successor left, so the slack to the project finish (X ends Mon 21/10 17:00) = 40 h
  const runP = (so) => { const net = networkFromXer(xer({ tasks: [{ code: 'L', h: 40 }, { code: 'X', h: 8 }, { code: 'P', h: 16, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '8' } }, { code: 'Q', h: 8 }], links: [['L', 'X'], ['P', 'Q', 'SS']], so })); return solveTimeCpm(net).FF[code(net, 'P')]; };
  ok(runP() === 0 && runP(ovr) === 40 * 60, 'in-progress activity, SS link: from its remaining start under retained logic (0 h), left out under progress override (40 h)');
  // only started successors left: retained logic gives 0 (the activity is out of sequence), progress override the slack to the project finish
  const onlyStarted = (so) => { const net = networkFromXer(xer({ tasks: [{ code: 'L', h: 40 }, { code: 'A', h: 8 }, { ...act }], links: [['A', 'B']], so })); return solveTimeCpm(net).FF[code(net, 'A')]; };
  ok(onlyStarted({}) === 0 && onlyStarted(ovr) === 32 * 60, 'every successor started: free float 0 under retained logic, project-finish slack under progress override');
}

console.log('completed activities out of sequence');
{
  // M finished Mon 07/10 17:00 but its FF predecessor P still runs to Tue 15/10 17:00: P6 pushes M there.
  // Of the 48 h lag to B, 32 h elapsed before the data date (Mon 14/10 08:00); the last 16 h run from
  // Tue 17:00, so B starts Fri 08:00 (not Wed 08:00 from the actual date, not 6 days after Tue)
  const net = networkFromXer(xer({ tasks: [
    { code: 'P', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'M', h: 0, type: 'TT_FinMile', status: 'TK_Complete', p6: { act_start_date: '2024-10-07 17:00', act_end_date: '2024-10-07 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'B', h: 8 }], links: [['P', 'M', 'FF'], ['M', 'B', 'FS', 48]] }));
  const r = solveTimeCpm(net);
  ok(r.ok && r.ES[code(net, 'B')] === U(2024, 10, 18, 8), 'a pushed completed milestone passes on only the lag left after the data date');
  ok(r.LF[code(net, 'P')] === U(2024, 10, 15, 17) && r.TF[code(net, 'P')] === 0, 'backward: the 32 h of lag already elapsed are used up, so P has no float');
  ok(r.EF[code(net, 'M')] === U(2024, 10, 7, 17), 'the pushed milestone still reports its actual finish');
  // a finish milestone behind the pushed one, with lag still to run, is a finish moment: Thu 17/10 17:00, not Fri 08:00
  const fl = networkFromXer(xer({ tasks: [
    { code: 'P', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'M', h: 0, type: 'TT_FinMile', status: 'TK_Complete', p6: { act_start_date: '2024-10-07 17:00', act_end_date: '2024-10-07 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'F', h: 0, type: 'TT_FinMile' }], links: [['P', 'M', 'FF'], ['M', 'F', 'FS', 48]] }));
  ok(solveTimeCpm(fl).EF[code(fl, 'F')] === U(2024, 10, 17, 17), 'a finish milestone behind a pushed one keeps a finish moment while lag is left to run');
  // C finished after the data date (Mon 14/10 17:00): its 16 h FF lag runs from the data date, so D ends Tue 17:00
  const late = networkFromXer(xer({ tasks: [
    { code: 'C', h: 16, status: 'TK_Complete', p6: { act_start_date: '2024-10-10 08:00', act_end_date: '2024-10-14 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'D', h: 8 }], links: [['C', 'D', 'FF', 16]] }));
  ok(solveTimeCpm(late).EF[code(late, 'D')] === U(2024, 10, 15, 17), 'a completed predecessor\'s lag runs from the data date at the latest');
  const late0 = networkFromXer(xer({ tasks: [
    { code: 'C', h: 16, status: 'TK_Complete', p6: { act_start_date: '2024-10-10 08:00', act_end_date: '2024-10-14 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'D', h: 8 }], links: [['C', 'D']] }));
  ok(solveTimeCpm(late0).ES[code(late0, 'D')] === U(2024, 10, 14, 8), 'a completed predecessor that finished after the data date lets its successor start at the data date');
  // A started Tue 15/10, after the data date: its SS +8 h successor counts from the data date (Tue 08:00, not Wed)
  const lateStart = networkFromXer(xer({ tasks: [
    { code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-15 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'B', h: 8 }], links: [['A', 'B', 'SS', 8]] }));
  ok(solveTimeCpm(lateStart).ES[code(lateStart, 'B')] === U(2024, 10, 15, 8), 'an actual start after the data date counts as the data date for SS successors');
  // retained logic holds A's remaining work behind the unstarted R (to Wed 08:00): its SS successor waits too
  const held = networkFromXer(xer({ tasks: [
    { code: 'R', h: 16 }, { code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'B', h: 8 }], links: [['R', 'A'], ['A', 'B', 'SS']] }));
  ok(solveTimeCpm(held).ES[code(held, 'B')] === U(2024, 10, 16, 8), 'an SS successor of an in-progress activity waits for its remaining work to start');
  // the lag left of an SS link counts from the remaining start: A started Fri 11/10, 8 h elapsed to the data date, so the other 8 h of a 16 h lag run from Wed 16/10 08:00
  const rsLag = networkFromXer(xer({ tasks: [
    { code: 'R', h: 16 }, { code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-11 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'B', h: 8 }], links: [['R', 'A'], ['A', 'B', 'SS', 16]] }));
  ok(solveTimeCpm(rsLag).ES[code(rsLag, 'B')] === U(2024, 10, 17, 8), 'the SS lag left after the data date runs from the remaining start of an in-progress predecessor');
  // the push travels on through completed activities to the first open one
  const chain = networkFromXer(xer({ tasks: [
    { code: 'R', h: 16 }, { code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '16' } },
    { code: 'C1', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-01 08:00', act_end_date: '2024-10-01 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'C2', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-02 08:00', act_end_date: '2024-10-02 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'N', h: 8 }], links: [['R', 'A'], ['A', 'C1', 'SS'], ['C1', 'C2'], ['C2', 'N']] }));
  ok(solveTimeCpm(chain).ES[code(chain, 'N')] === U(2024, 10, 16, 8), 'completed activities pushed by a held in-progress one pass the push on to their open successor');
  // a predecessor in another project of the file bounds the start by the date P6 stores on the link (lag included)
  const own = xer({ tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 8 }], links: [['A', 'B']], so: { sched_outer_depend_type: 'SD_Both' } });
  const extTxt = (txt) => txt.replace('%E', '%R\t9\t100\t999\t1\t2\tPR_FS\t40\t2024-10-16 08:00\t\r\n%E');
  const extNet = networkFromXer(extTxt(own));
  ok(extNet.info.external === 1 && solveTimeCpm(extNet).ES[code(extNet, 'A')] === U(2024, 10, 16, 8), 'an external predecessor holds the start at the date stored on its link');
  // lag 0 and the other project loaded in the file: its live early finish wins over the date stored on the link (that one is from the last reschedule)
  const extRow = '%R\t' + TASKF.map(f => ({ task_id: 999, proj_id: 2, wbs_id: 10, task_code: 'X', task_type: 'TT_Task', status_code: 'TK_NotStart', early_end_date: '2024-10-15 09:00' })[f] ?? '').join('\t');
  const liveNet = extTxt(own).replace('\r\n%T\tTASKPRED', '\r\n' + extRow + '\r\n%T\tTASKPRED').replace('PR_FS\t40\t2024-10-16 08:00', 'PR_FS\t0\t2024-10-16 08:00');
  ok(solveTimeCpm(networkFromXer(liveNet)).ES[code(extNet, 'A')] === U(2024, 10, 15, 9), 'an external predecessor loaded in the file holds the start at its live early finish, not at the date stored on the link');
  // free float also counts a successor in another project of the file: A (Mon 8 h) meets an external successor starting Fri 08:00 -> 24 h, not the 32 h to the project finish
  const xsRow = '%R\t' + TASKF.map(f => ({ task_id: 999, proj_id: 2, wbs_id: 10, task_code: 'X', task_type: 'TT_Task', status_code: 'TK_NotStart', early_start_date: '2024-10-18 08:00', early_end_date: '2024-10-18 17:00' })[f] ?? '').join('\t');
  const xsTxt = xer({ tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 40 }], links: [] }).replace('\r\n%T\tTASKPRED', '\r\n' + xsRow + '\r\n%T\tTASKPRED').replace('\r\n%E', '\r\n%R\t9\t999\t100\t2\t1\tPR_FS\t0\r\n%E');
  const xsNet = networkFromXer(xsTxt);
  ok(xsNet.info.external === 1 && solveTimeCpm(xsNet).FF[code(xsNet, 'A')] === 24 * 60, 'free float of an activity with a successor in another project is the slack to that successor\'s early start');
  // the SS lag already ran from A's actual start: A's late remaining start is B's late start, not B's minus the lag
  const ssl = networkFromXer(xer({ tasks: [
    { code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: '8' } },
    { code: 'B', h: 40 }], links: [['A', 'B', 'SS', 8]] }));
  const rl = solveTimeCpm(ssl);
  ok(rl.LS[code(ssl, 'A')] === U(2024, 10, 14, 8) && rl.LF[code(ssl, 'A')] === U(2024, 10, 14, 17) && rl.TF[code(ssl, 'A')] === 0, 'an in-progress predecessor of an SS link has its late start at the late start of its successor (lag already elapsed)');
  // a finish milestone held only by the data date sits at Mon 08:00, not at the previous Fri 17:00
  const fm = networkFromXer(xer({ tasks: [
    { code: 'C', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-07 08:00', act_end_date: '2024-10-07 17:00', remain_drtn_hr_cnt: '0' } },
    { code: 'M', h: 0, type: 'TT_FinMile' }, { code: 'B', h: 8 }], links: [['C', 'M'], ['M', 'B']] }));
  ok(solveTimeCpm(fm).EF[code(fm, 'M')] === U(2024, 10, 14, 8), 'a finish milestone held by the data date stays on the data date');
}

console.log('progress override');
{
  // override: in-progress remaining work ignores FS/SS logic (Q2 after the unstarted R) but still
  // finishes no earlier than an FF predecessor (Q1 with P, which runs to Wed 17:00)
  const act = (h) => ({ status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: String(h) } });
  const net = networkFromXer(xer({ tasks: [
    { code: 'P', h: 40, ...act(24) }, { code: 'Q1', h: 16, ...act(8) }, { code: 'R', h: 16 }, { code: 'Q2', h: 16, ...act(8) }],
  links: [['P', 'Q1', 'FF'], ['R', 'Q2']], so: { sched_progress_override: 'Y' } }));
  const r = solveTimeCpm(net);
  ok(r.EF[code(net, 'Q1')] === U(2024, 10, 16, 17), 'progress override: an FF predecessor still holds the remaining finish');
  ok(r.EF[code(net, 'Q2')] === U(2024, 10, 14, 17), 'progress override: an unstarted FS predecessor is ignored');
  ok(r.LF[code(net, 'R')] === r.finish, 'progress override: the ignored link does not limit the predecessor\'s late dates');
}

console.log('P6 late-date moments');
{
  // start milestone with a start-on constraint on a Saturday: its late date moves back to Fri 17:00,
  // so a 24 h predecessor must finish by Fri 17:00, not Mon 08:00
  const ms = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, cal: 2 }, { code: 'M', h: 0, type: 'TT_Mile', cstr: 'CS_MSO', cstrDate: '2024-10-19 00:00' }, { code: 'B', h: 8 }], links: [['A', 'M'], ['M', 'B']] }));
  const r = solveTimeCpm(ms);
  ok(r.ES[code(ms, 'M')] === U(2024, 10, 21, 8) && r.LS[code(ms, 'M')] === U(2024, 10, 18, 17), 'start milestone on a Saturday start-on: early Mon 08:00, late Fri 17:00');
  ok(r.LF[code(ms, 'A')] === U(2024, 10, 18, 17), '24 h predecessor of that milestone finishes late by Fri 17:00');
  // an SS successor whose late start is Saturday on a 24 h calendar: the 5-day predecessor keeps a
  // late start of Fri 17:00 (not Mon 08:00), and its own FS predecessor on 24 h finishes by Fri 17:00
  const ss = networkFromXer(xer({ tasks: [{ code: 'C', h: 8, cal: 2 }, { code: 'A', h: 16 }, { code: 'B', h: 8, cal: 2, cstr: 'CS_MSO', cstrDate: '2024-10-19 10:00' }, { code: 'Z', h: 240, cal: 2 }], links: [['C', 'A'], ['A', 'B', 'SS']] }));
  const q = solveTimeCpm(ss);
  ok(q.LS[code(ss, 'A')] === U(2024, 10, 18, 17) && q.LF[code(ss, 'A')] === U(2024, 10, 22, 17), 'SS-driven late start stays at Fri 17:00; late finish Tue 17:00');
  ok(q.LF[code(ss, 'C')] === U(2024, 10, 18, 17), 'its 24 h FS predecessor finishes late by Fri 17:00');
}

console.log('P6 late dates on a calendar written with one-digit hours');
{
  // Mon-Fri 08-12 / 13-17 with whole-day holidays and a work exception on a 2001 Saturday whose hours are written '8:00' (old calendar data).
  // On such a calendar P6 measures the late side on the work week without exceptions: LS = LF - (the early dates' span on that week),
  // TF = LF - EF on that week (2 reference projects, 113 / 113 not-started activities). Written '08:00', the same calendar keeps the normal rule.
  // A (24 h) runs from the data date Mon 14/10 08:00; L (80 h, calendar 1) sets the project finish Fri 25/10 17:00; A has no successor.
  const ser = (y, m, d) => (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000;
  const calX = (hols, hh) => DAY5.replace('(0||Exceptions()()', '(0||Exceptions()(' + hols.map((d, k) => `(0||${k}(d|${d})())`).join('')
    + `(0||${hols.length}(d|${ser(2001, 1, 6)})((0||0(f|12:00|s|${hh})())))` + ')');
  const run = (hols, hh) => { const net = networkFromXer(xer({ cals: [[3, calX(hols, hh)]], tasks: [{ code: 'L', h: 80 }, { code: 'A', h: 24, cal: 3 }], links: [] })); const r = solveTimeCpm(net), a = code(net, 'A'); return { EF: r.EF[a], LS: r.LS[a], LF: r.LF[a], TF: r.TF[a] / 60, FF: r.FF[a] / 60 }; };
  // holiday Wed 16/10 inside the early dates (Mon, Tue, Thu: EF Thu 17/10 17:00, 32 h on the bare week): LS Tue 22/10, not Wed 23/10
  const a = run([ser(2024, 10, 16)], '8:00'), a0 = run([ser(2024, 10, 16)], '08:00');
  ok(a.EF === U(2024, 10, 17, 17) && a.LF === U(2024, 10, 25, 17) && a.LS === U(2024, 10, 22, 8) && a.TF === 48, 'holiday in the early window: LS = LF - 32 h on the bare week (Tue 22/10 08:00), TF 48 h');
  ok(a0.LS === U(2024, 10, 23, 8) && a0.TF === 48, 'same calendar written 08:00: LS = LF - 24 h working (Wed 23/10 08:00)');
  // holiday Wed 23/10 inside the late window only (EF Wed 16/10 17:00): P6 does not see it on the late side: LS Wed 23/10 08:00, TF 56 h
  const b = run([ser(2024, 10, 23)], '8:00'), b0 = run([ser(2024, 10, 23)], '08:00');
  ok(b.EF === U(2024, 10, 16, 17) && b.LS === U(2024, 10, 23, 8) && b.TF === 56, 'holiday in the late window: not seen on the late side (LS Wed 23/10 08:00, TF 56 h)');
  ok(b0.LS === U(2024, 10, 22, 8) && b0.TF === 48, 'written 08:00: LS Tue 22/10 08:00, TF 48 h');
  // A has no successor: its free float is the slack to the project finish, on the same week as its total float (P6 stores FF = TF = 56 h, not 48 h)
  ok(b.FF === 56 && b0.FF === 48, 'no successor: free float to the project finish on the late-side week (56 h; 48 h written 08:00, got ' + b.FF + ' / ' + b0.FF + ')');
}

console.log('P6 moments: started constraints, zero-duration slides, negative lags, finish milestones, started lags in free float');
{
  // an in-progress activity with no work left and a start-on constraint after the data date finishes at the data date: the actual start replaces the constraint
  const a0 = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, status: 'TK_Active', cstr: 'CS_MSO', cstrDate: '2024-10-16 08:00', p6: { act_start_date: '2024-10-10 08:00', remain_drtn_hr_cnt: 0 } }, { code: 'B', h: 8 }], links: [['A', 'B']] }));
  const r0 = solveTimeCpm(a0), c1 = a0.cals[1];
  ok(c1.idx(r0.EF[code(a0, 'A')]) === c1.idx(U(2024, 10, 14, 8)) && r0.ES[code(a0, 'B')] === U(2024, 10, 14, 8), 'started, 0 h left, MSO Wed 16/10: finishes at the data date Mon 08:00, B starts Mon 08:00 (not Wed)');
  // a zero-duration task (not a milestone) that slides ALAP to its successor's start keeps that start (Wed 08:00), not the previous shift end (Tue 17:00)
  const z = networkFromXer(xer({ tasks: [{ code: 'A', h: 8 }, { code: 'C', h: 0, cstr: 'CS_ALAP' }, { code: 'L', h: 16 }, { code: 'B', h: 8 }], links: [['A', 'C'], ['C', 'B'], ['L', 'B']] }));
  const rz = solveTimeCpm(z), iz = code(z, 'C');
  ok(rz.ES[iz] === U(2024, 10, 16, 8) && rz.EF[iz] === U(2024, 10, 16, 8), 'ALAP zero-duration task slid to B (Wed 08:00): ES = EF = Wed 08:00');
  // a negative lag lands on a start moment: L (16 h, Mon-Tue), P (8 h, Wed) -FF -8 h-> finish milestone M: M at Wed 08:00 (Tue 17:00 on finish semantics)
  const n = networkFromXer(xer({ tasks: [{ code: 'L', h: 16 }, { code: 'P', h: 8 }, { code: 'M', h: 0, type: 'TT_FinMile' }], links: [['L', 'P'], ['P', 'M', 'FF', -8]] }));
  const rn = solveTimeCpm(n);
  ok(rn.EF[code(n, 'M')] === U(2024, 10, 16, 8), 'FF -8 h from a Wed 17:00 finish: finish milestone at Wed 08:00');
  // a finish milestone held at a non-working moment of its calendar takes the next shift start: P (10 h on 24 h) ends Mon 18:00 -> M Tue 08:00, and
  // Q (24 h calendar, 6 h, FF 0 into M) measures its free float against that moment: Mon 14:00 to Tue 08:00 on the 24 h calendar = 18 h
  const f = networkFromXer(xer({ tasks: [{ code: 'P', h: 10, cal: 2 }, { code: 'Q', h: 6, cal: 2 }, { code: 'M', h: 0, type: 'TT_FinMile' }, { code: 'Z', h: 40 }], links: [['P', 'M'], ['Q', 'M', 'FF']] }));
  const rf = solveTimeCpm(f);
  ok(rf.EF[code(f, 'M')] === U(2024, 10, 15, 8) && rf.FF[code(f, 'Q')] === 18 * 60, 'finish milestone after a Mon 18:00 finish: Tue 08:00; 24 h FF predecessor free float 18 h');
  // free float of an in-progress activity counts only what is left of its start-side lag: P started Mon 07/10 (8 h left), SS 16 h -> Q, which L (16 h)
  // holds to Wed 08:00. The lag has run by the data date, so P's free float is Mon 08:00 to Wed 08:00 = 16 h (0 h with the whole lag counted again)
  const g = networkFromXer(xer({ tasks: [{ code: 'P', h: 40, status: 'TK_Active', p6: { act_start_date: '2024-10-07 08:00', remain_drtn_hr_cnt: 8 } }, { code: 'L', h: 16 }, { code: 'Q', h: 8 }, { code: 'Z', h: 40 }], links: [['P', 'Q', 'SS', 16], ['L', 'Q']] }));
  ok(solveTimeCpm(g).FF[code(g, 'P')] === 16 * 60, 'in-progress SS lag already run: free float 16 h to the successor held by L');
}

console.log('P6 retained logic: a completed activity finished at the data date is pushed by its unfinished predecessors');
{
  // P (in progress, 16 h left: Mon 08:00 to Tue 17:00) -SS-> C (completed, actual finish Mon 14/10 08:00 = the data date) -FS-> B (40 h, Mon to Fri);
  // P -FS-> Z (8 h); L (40 h) sets the project finish Fri 17:00. The date P gives C (Mon 08:00) is not before C's actual finish, so P6 pushes C: C sits at
  // the data date with no work left, its late start is B's (Mon 08:00), and P's remaining work must start by then: late finish Tue 17:00, total float 0
  // (Thu 17:00 from Z alone, 16 h of float, when C is left out)
  const n = networkFromXer(xer({ tasks: [{ code: 'P', h: 40, status: 'TK_Active', p6: { act_start_date: '2024-10-10 08:00', remain_drtn_hr_cnt: 16 } },
    { code: 'C', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-11 08:00', act_end_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 0 } }, { code: 'B', h: 40 }, { code: 'Z', h: 8 }, { code: 'L', h: 40 }],
    links: [['P', 'C', 'SS'], ['C', 'B'], ['P', 'Z']] }));
  const r = solveTimeCpm(n), iP = code(n, 'P');
  ok(r.LF[iP] === U(2024, 10, 15, 17) && r.TF[iP] === 0, 'completed at the data date and pushed: P late finish Tue 17:00, float 0 (' + new Date(r.LF[iP]).toISOString() + ', ' + r.TF[iP] / 60 + ' h)');
}

console.log('P6 free float: a finish-side link that asks for a finish in the successor\'s non-working time');
{
  // P (12 h, round the clock) finishes Mon 20:00 -FF-> S (8 h, Mon-Fri 08:00-17:00); L (40 h) sets the project finish. S cannot finish before Mon 20:00,
  // so P6 stores its finish at the next shift start, Tue 08:00, and P's free float runs to it on P's own calendar: 12 h (0 when S's finish is read as Mon 17:00)
  const n = networkFromXer(xer({ tasks: [{ code: 'P', h: 12, cal: 2 }, { code: 'S', h: 8 }, { code: 'L', h: 40 }], links: [['P', 'S', 'FF']] }));
  const r = solveTimeCpm(n), iP = code(n, 'P');
  ok(r.FF[iP] === 12 * 60, 'P free float to S\'s next shift start: 12 h (' + r.FF[iP] / 60 + ' h)');
}

console.log('P6 level of effort: dates from the start-side and finish-side links, lags included, and total float');
{
  // A (8 h) -SS 8 h-> M (LOE) and Y (16 h, Mon-Tue) -FF-> M; L (40 h) sets the project finish Fri 17:00. M starts at A's start plus the lag (Tue 08:00, not
  // Mon 08:00: Y's FF link bounds the finish, not the start) and finishes with Y (Tue 17:00). Late: Y's late finish Fri 17:00 bounds M's finish; A's late
  // start Fri 08:00 plus 8 h is Fri 17:00, never after the late finish. Total float = late finish less early finish: 3 days = 24 h
  const n = networkFromXer(xer({ tasks: [{ code: 'A', h: 8 }, { code: 'Y', h: 16 }, { code: 'L', h: 40 }, { code: 'M', h: 0, type: 'TT_LOE' }], links: [['A', 'M', 'SS', 8], ['Y', 'M', 'FF']] }));
  const r = solveTimeCpm(n), m = code(n, 'M');
  ok(r.ES[m] === U(2024, 10, 15, 8) && r.EF[m] === U(2024, 10, 15, 17), 'LOE early dates: Tue 08:00 to Tue 17:00 (' + new Date(r.ES[m]).toISOString() + ' to ' + new Date(r.EF[m]).toISOString() + ')');
  ok(r.LS[m] === U(2024, 10, 18, 17) && r.LF[m] === U(2024, 10, 18, 17) && r.TF[m] === 24 * 60, 'LOE late dates Fri 17:00 and total float 24 h (' + new Date(r.LS[m]).toISOString() + ', ' + new Date(r.LF[m]).toISOString() + ', ' + r.TF[m] / 60 + ' h)');
}

console.log('P6 certificates: stored values the file\'s own data contradicts');
{
  const d = (es, ef, ls, lf) => ({ early_start_date: es, early_end_date: ef, late_start_date: ls, late_end_date: lf });
  const certs = (spec) => { const n = networkFromXer(xer(spec)), { cert } = p6Certificates(n); return (c, f) => (cert.get(code(n, c)) || new Map()).get(f) || null; };
  // early: A has no predecessor and no constraint, yet P6 stored Wed 08:00 with the data date Mon 08:00; B's stored start is only the aref of A's link
  // (derived). C starts at the data date: no certificate
  const a = certs({ tasks: [{ code: 'A', h: 8, p6: d('2024-10-16 08:00', '2024-10-16 17:00', '2024-10-16 08:00', '2024-10-16 17:00') },
    { code: 'B', h: 8, p6: d('2024-10-17 08:00', '2024-10-17 17:00', '2024-10-17 08:00', '2024-10-17 17:00') },
    { code: 'C', h: 8, p6: d('2024-10-14 08:00', '2024-10-14 17:00', '2024-10-17 08:00', '2024-10-17 17:00') }], links: [['A', 'B', 'FS', 0, '2024-10-17 08:00']] });
  ok(a('A', 'ES') === 'early' && a('A', 'FF') === 'early' && a('A', 'LS') === null, 'early: a start later than the data date with nothing to push it (ES, EF, TF, FF only)');
  ok(a('B', 'ES') === 'derived' && a('C', 'ES') === null, 'derived: B\'s start is only the certified A\'s link date; C at the data date is not certified');
  // link: A's stored late finish Wed 17:00 is later than the Tue 17:00 its own link to B stored (arls). late: D has no link and no constraint, yet its
  // stored late finish Thu 17:00 is before the project's stored finish Fri 17:00. B ends at the project finish: no certificate
  const b = certs({ scd: '2024-10-18 17:00', tasks: [{ code: 'A', h: 8, p6: d('2024-10-14 08:00', '2024-10-14 17:00', '2024-10-16 08:00', '2024-10-16 17:00') },
    { code: 'B', h: 8, p6: d('2024-10-15 08:00', '2024-10-15 17:00', '2024-10-18 08:00', '2024-10-18 17:00') },
    { code: 'D', h: 8, p6: d('2024-10-14 08:00', '2024-10-14 17:00', '2024-10-17 08:00', '2024-10-17 17:00') }], links: [['A', 'B', 'FS', 0, '2024-10-15 08:00', '2024-10-15 17:00']] });
  ok(b('A', 'LF') === 'link' && b('A', 'ES') === null, 'link: a late finish later than its own link\'s arls (LS, LF, TF only)');
  ok(b('D', 'LF') === 'late' && b('B', 'LF') === null, 'late: a late finish before every limit P6 stored; the activity at the project finish is not certified');
  // chain: A -FS-> J -FS-> K. J's stored late finish Thu 17:00 is later than the Tue 17:00 its link to K stored (link). Inside that link J starts by Tue
  // 08:00, so A must finish by then and start by Mon 08:00: A's stored late start Wed 08:00 needs J's contradicted date
  const chainSpec = { tasks: [{ code: 'A', h: 8, p6: d('2024-10-14 08:00', '2024-10-14 17:00', '2024-10-16 08:00', '2024-10-16 17:00') },
    { code: 'J', h: 8, p6: d('2024-10-15 08:00', '2024-10-15 17:00', '2024-10-17 08:00', '2024-10-17 17:00') },
    { code: 'K', h: 8, p6: d('2024-10-16 08:00', '2024-10-16 17:00', '2024-10-18 08:00', '2024-10-18 17:00') }], links: [['A', 'J'], ['J', 'K', 'FS', 0, '2024-10-16 08:00', '2024-10-15 17:00']] };
  const ch = certs(chainSpec);
  ok(ch('J', 'LS') === 'link' && ch('A', 'LS') === 'chain' && ch('K', 'LS') === null, 'chain: a late start that needs a link-certified successor\'s contradicted date');
  const pr = runParity(xer(chainSpec));
  ok(pr.state === 'failed' && /link: a stored late date later than the date P6 stored/.test(pr.reason || '') && /chain: /.test(pr.reason || ''), 'parity reason counts the certified mismatches per class (' + pr.reason + ')');
  // calendar: A's stored start Sat 10:00 is inside the non-working time of its Mon-Fri calendar, so every live activity on that calendar is certified;
  // E on the round-the-clock calendar is not
  const c = certs({ tasks: [{ code: 'A', h: 8, p6: d('2024-10-19 10:00', '2024-10-21 17:00', '2024-10-19 10:00', '2024-10-21 17:00') },
    { code: 'B', h: 8, p6: d('2024-10-14 08:00', '2024-10-14 17:00', '2024-10-14 08:00', '2024-10-14 17:00') },
    { code: 'E', h: 8, cal: 2, p6: d('2024-10-14 08:00', '2024-10-14 16:00', '2024-10-14 08:00', '2024-10-14 16:00') }], links: [] });
  ok(c('A', 'ES') === 'calendar' && c('B', 'LF') === 'calendar' && c('E', 'ES') === null, 'calendar: a stored date in non-working time certifies that calendar\'s activities only');
}

console.log('P6 longest path: level of effort predecessors, completed links, ALAP slides on the successor calendar');
{
  const lp = (spec) => { const n = networkFromXer(xer(spec)), r = solveTimeCpm(n), on = longestPath(n, r); return (c) => on[code(n, c)]; };
  // a level of effort on the longest path puts every predecessor on it, not only the one that sets its start: P (8 h) and Q (16 h) -FS-> LOE M -FF-> X,
  // L (40 h) -> X ends last. M starts after P (Tue 08:00); Q finishes Tue 17:00 and is on the path too (P6: every live predecessor of a flagged LOE is flagged)
  const a = lp({ tasks: [{ code: 'L', h: 40 }, { code: 'X', h: 8 }, { code: 'P', h: 8 }, { code: 'Q', h: 16 }, { code: 'M', h: 0, type: 'TT_LOE' }], links: [['L', 'X'], ['P', 'M'], ['Q', 'M'], ['M', 'X', 'FF']] });
  ok(a('P') && a('Q'), 'longest path through a level of effort: both predecessors P and Q are on it');
  // the path runs on through a completed activity that drives: P (in progress since Thu 10/10, 40 h left) -SS-> C (completed Thu 10/10, held at the data date by
  // retained logic) -SS 8 h-> B, the last finish. B <- C <- P: P is on the path although the link into B leaves a completed activity
  const b = lp({ tasks: [{ code: 'P', h: 48, status: 'TK_Active', p6: { act_start_date: '2024-10-10 08:00', remain_drtn_hr_cnt: 40 } }, { code: 'C', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-10 08:00', act_end_date: '2024-10-10 17:00', remain_drtn_hr_cnt: 0 } }, { code: 'B', h: 80 }], links: [['P', 'C', 'SS'], ['C', 'B', 'SS', 8]] });
  ok(b('B') && b('P'), 'longest path through a completed activity: B <- C <- P puts the in-progress P on it');
  // an ALAP activity slid against a successor on another calendar drives it only when its link reaches the successor's start on the successor's calendar:
  // L (112 h, round the clock) -> S starts Sat 19/10 00:00; C (8 h, ALAP, Mon-Fri) -FS-> S slides to Fri 17:00, 7 working hours of S's calendar before
  // Sat 00:00, so C keeps relationship float and is not on the path (P6 stores N)
  const c = lp({ tasks: [{ code: 'L', h: 112, cal: 2 }, { code: 'S', h: 8, cal: 2 }, { code: 'A', h: 8 }, { code: 'C', h: 8, cstr: 'CS_ALAP' }], links: [['L', 'S'], ['A', 'C'], ['C', 'S']] });
  ok(c('L') && c('S') && !c('C'), 'ALAP slide to Fri 17:00 against a Sat 00:00 start on a 24 h calendar: C is not on the longest path');
}

console.log('parity round trip');
const withDates = (spec, net, res, tweak = {}) => ({
  ...spec,
  tasks: spec.tasks.map((t) => {
    const i = code(net, t.code);
    const d = { early_start_date: p6(res.ES[i]), early_end_date: p6(res.EF[i]), late_start_date: p6(res.LS[i]), late_end_date: p6(res.LF[i]), total_float_hr_cnt: String(res.TF[i] / 60) };
    return { ...t, p6: { ...d, ...(tweak[t.code] || {}) } };
  }),
});
{
  const good = xer(withDates(base, n0, r0));
  const p = runParity(good);
  ok(p.state === 'passed' && p.mismatches === 0, 'dates written back from the analysis CPM pass with 0 mismatches');
  ok(p.pre.items.length === 6 && p.pre.met === 6, '6 of 6 preconditions met');
  ok(p.cmp.activities === 5 && p.cmp.fields === 25, 'compared 5 not-started activities × 5 values');
  const off = runParity(xer(withDates(base, n0, r0, { C: { late_start_date: '2024-10-16 14:00' } })));
  ok(off.state === 'failed' && off.mismatches === 1 && off.cmp.mismatches[0].field === 'LS' && off.cmp.mismatches[0].deltaUnits === -60, 'one late start moved by 1 h: 1 mismatch, Δ −60 min');
  ok(typeof optionInPlay(off.net, off.cmp.mismatches[0]) === 'string', 'the mismatch names an option in play');
  const offX = xer(withDates(base, n0, r0, { C: { late_start_date: '2024-10-16 14:00' } }));
  const { parityWhy } = await import('../src/state/settings.ts');
  const why = parityWhy(runParity(offX), offX);
  ok(why.lines.join('|') === 'Late start differs from P6 by 1 h on 1 activities' && why.acts.map(a => a.code).join() === 'C', 'T-18-12: "Parity not passed" lists the reason per field and names the activities');
  ok(parityWhy({ state: 'rejected', reason: 'Exported without scheduling' }, null).lines[0] === 'Exported without scheduling', 'T-18-12: a rejected file gives its reason');
  const { parityMarkdown } = await import('../src/analysis/parity/parity.ts');
  const pmd = parityMarkdown({ state: off.state, mismatches: off.mismatches, dataDate: null, finish: null, rows: [{ id: 'C', name: 'C', cal: 'Std', es: 0, ef: 0, ls: 0, lf: 0, tfh: 1.5, tfwd: 0.2, p6: '4/5' }],
    mism: [{ id: 'C', name: 'C', field: 'LS', p6: 'a', ours: 'b', delta: '−1h', cal: 'Std', option: 'x' }] }, { name: 'P1', rev: 'rev 2' });
  ok(pmd.startsWith('# P6 parity report · P1') && pmd.includes('- Parity: failed · 1 mismatches') && pmd.includes('| C | C | LS | a | b | −1h | Std | x |') && pmd.includes('| 1.5 | 0.2 | 4/5 |'), 'Markdown parity report: header, mismatch and activity rows');
  const fri = runParity(xer(withDates(base, n0, r0, { B: { early_start_date: '2024-10-15 17:00' } })));
  ok(fri.state === 'passed', 'a stored Tue 17:00 equals our Wed 08:00 (same working moment)');
  const stale = runParity(xer(withDates(base, n0, r0, { C: { early_start_date: '2024-10-11 08:00' } })));
  ok(stale.state === 'rejected' && /reschedule/.test(stale.reason), 'stored start before the data date: rejected, not scored');
  const noLate = { late_start_date: '', late_end_date: '', total_float_hr_cnt: '' };
  const spider = runParity(xer(withDates(base, n0, r0, Object.fromEntries(base.tasks.map(t => [t.code, noLate])))));
  ok(spider.state === 'rejected' && /not scheduled by P6/.test(spider.reason), 'no late dates or float anywhere (Spider export): rejected, not scored');
  const edited = runParity(xer(withDates(base, n0, r0, { C: { early_start_date: '2024-10-16 08:00', restart_date: '2024-10-16 08:00', reend_date: '2024-10-16 16:00', remain_drtn_hr_cnt: '7' } })));
  ok(edited.state === 'rejected' && /edited after the last schedule/.test(edited.reason), 'early and remaining finish disagree (edited after scheduling): rejected, not scored');
  const noCal = runParity(xer(withDates({ ...base, tasks: base.tasks.map(t => (t.code === 'B' ? { ...t, cal: 9 } : t)) }, n0, r0)));
  ok(noCal.state === 'rejected' && noCal.pre.items[0].key === 'cal' && noCal.reason === 'Every activity calendar in the file: calendar 9 missing · used by 1 activity (B)', 'missing calendar: rejected, names the calendar and the activity');
  ok(!p.pre.items.some(i => i.key === 'cal'), 'no calendar precondition row when every calendar is present');
  // some compiled demo files keep the calendar row but blank its clndr_data: the working time is unknown, so no recalculation can reproduce the dates
  const bare = runParity(xer(withDates(base, n0, r0)).replace('\t' + DAY5, '\t(0||()())'));
  ok(bare.state === 'rejected' && bare.pre.items[0].key === 'cal' && /^Every activity calendar in the file: calendar 1 \(Standard\) has no work pattern \(clndr_data empty\) · used by 5 activities/.test(bare.reason), 'calendar row with empty clndr_data: rejected, says the work pattern is missing (' + bare.reason + ')');
  // a constraint removed after the last schedule leaves late dates the file's own logic cannot produce: C has no constraint, yet its stored
  // late finish (Tue 17:00) is a day before its only successor's late start (Wed 17:00)
  const lateStale = runParity(xer(withDates(base, n0, r0, { C: { late_end_date: '2024-10-15 17:00', late_start_date: '2024-10-15 13:00' } })));
  ok(lateStale.state === 'rejected' && lateStale.pre.items[0].key === 'resched' && /1 not-started activity without a constraint \(C\) has a stored late finish earlier than its successors allow/.test(lateStale.reason), 'late finish earlier than the successors allow, no constraint: rejected, names the cause (' + lateStale.reason + ')');
  ok(runParity(xer(withDates({ ...base, tasks: base.tasks.map(t => (t.code === 'C' ? { ...t, cstr: 'CS_FNLT', cstrDate: '2024-10-15 17:00' } : t)) }, n0, r0, { C: { late_end_date: '2024-10-15 17:00', late_start_date: '2024-10-15 13:00' } }))).pre.items[0].ok, 'the same late finish under a finish-no-later-than constraint is not flagged');
  // options the solver does not model are rejected, not scored: Actual dates (retained N, override N) with work in progress, and suspend / resume dates
  const actSpec = { ...base, tasks: base.tasks.map(t => (t.code === 'C' ? { ...t, status: 'TK_Active' } : t)) };
  const actDates = withDates(actSpec, n0, r0, { C: { act_start_date: '2024-10-14 08:00' } });
  const actual = runParity(xer({ ...actDates, so: { sched_retained_logic: 'N', sched_progress_override: 'N' } }));
  ok(actual.state === 'rejected' && actual.pre.items[0].key === 'opts' && /Actual dates.*1 in-progress activity \(C\)/.test(actual.reason), 'Actual dates with work in progress: rejected, names the option (' + actual.reason + ')');
  ok(!runParity(xer(actDates)).pre.items.some(i => i.key === 'opts'), 'the same file under retained logic has no option row');
  // an in-progress activity stored like a completed one (no float): it was complete at the last schedule and reopened after it (real P6 23.12
  // file: 47 such activities, early dates on the data date, remaining dates before it), so the dates of its successors cannot be reproduced
  const reopened = runParity(xer(withDates(actSpec, n0, r0, { C: { act_start_date: '2024-10-14 08:00', total_float_hr_cnt: '' } })));
  ok(reopened.state === 'rejected' && reopened.pre.items[0].key === 'resched' && /1 in-progress activity \(C\) has no stored float: it was complete at the last schedule/.test(reopened.reason), 'in-progress activity without stored float: rejected as reopened after the schedule (' + reopened.reason + ')');
  ok(!runParity(xer({ ...withDates(base, n0, r0), so: { sched_retained_logic: 'N' } })).pre.items.some(i => i.key === 'opts'), 'Actual dates with nothing in progress changes no date: not rejected');
  const susp = runParity(xer(withDates(actSpec, n0, r0, { C: { act_start_date: '2024-10-14 08:00', suspend_date: '2024-10-14 12:00', resume_date: '2024-10-16 08:00' } })));
  ok(susp.state === 'rejected' && susp.pre.items[0].key === 'opts' && /suspend or resume date \(C\)/.test(susp.reason), 'suspend / resume date on work in progress: rejected, names the activity (' + susp.reason + ')');
  ok(parityFor(good).state === 'passed' && parityFor(good) === parityFor(good), 'parityFor caches on the text');
  const ad = analysisDates({ source: { xer: good }, project: null });
  ok(ad.source === 'xer' && ad.rows.length === 5 && ad.byCode.get('B').TFh === 0 && ad.parity.state === 'passed', 'analysisDates on an XER source: rows, float in hours, parity');
  ok(analysisDates({ isDemo: true }).source === 'demo', 'analysisDates on the demo');
}

console.log('P6 planned start floor and stale-calendar files');
{
  // P6 starts unconstrained not-started work at the later of the data date and the project planned start (Mon 21 Oct, data date Mon 14 Oct)
  const spec = { tasks: [{ code: 'A', h: 8 }, { code: 'B', h: 16 }], links: [['A', 'B']] };
  const late = solveTimeCpm(networkFromXer(xer({ ...spec, ps: '2024-10-21 08:00' })));
  ok(late.ES[0] === U(2024, 10, 21, 8) && late.EF[0] === U(2024, 10, 21, 17) && late.EF[1] === U(2024, 10, 23, 17), 'planned start after the data date: A starts Mon 21 Oct 08:00, B finishes Wed 23 Oct 17:00');
  const early = solveTimeCpm(networkFromXer(xer({ ...spec, ps: '2024-10-07 08:00' })));
  ok(early.ES[0] === U(2024, 10, 14, 8), 'planned start before the data date: the data date wins');
  // Stored dates that ignore a calendar holiday: a Tue 15 Oct exception (Excel serial 45580) on the standard calendar.
  const holiday = (text) => text.replace('Exceptions()()', 'Exceptions()((0||0(d|' + Math.round((U(2024, 10, 15) - U(1899, 12, 30)) / 86400000) + ')()))');
  const cal = { tasks: [{ code: 'S', h: 0, type: 'TT_Mile' }, { code: 'A1', h: 16 }, { code: 'A2', h: 16 }, { code: 'B', h: 8 }, { code: 'D', h: 0, type: 'TT_FinMile' }],
    links: [['S', 'A1'], ['S', 'A2'], ['A1', 'B'], ['A2', 'B'], ['B', 'D']] };
  const plain = networkFromXer(xer(cal)), plainRes = solveTimeCpm(plain);
  const stale = runParity(holiday(xer(withDates(cal, plain, plainRes))));
  ok(stale.state === 'rejected' && /calendar/.test(stale.reason), 'stored dates computed without the calendar holiday: rejected, not scored');
  ok(/match P6 exactly when the calendar exceptions are ignored/.test(stale.reason) && /before the holidays were added/.test(stale.reason), 'the rejection says the stored dates ignore the holidays: ' + stale.reason);
  // an activity that looks edited or levelled (remaining dates differ from the early dates) but whose stored dates and floats the solver reproduces is not a reason to reject
  const it = (ov) => runParity(xer(withDates(base, n0, r0, { C: ov })));
  const cEF = r0.EF[code(n0, 'C')], cES = r0.ES[code(n0, 'C')];
  ok(it({ restart_date: p6(cES), reend_date: p6(cEF - 60 * 60000) }).state === 'passed', 'remaining finish differs from the early finish but every stored date agrees with the solver: passes');
  ok(it({ restart_date: p6(cES + 24 * 3600000), reend_date: p6(cEF + 24 * 3600000) }).state === 'passed', 'remaining start differs from the early start but every stored date and float agrees: passes');
  const withHol = networkFromXer(holiday(xer(cal)));
  const fresh = runParity(holiday(xer(withDates(cal, withHol, solveTimeCpm(withHol)))));
  ok(fresh.state === 'passed' && fresh.mismatches === 0, 'the same holiday honoured in the stored dates: passes with 0 mismatches');
}

console.log('P6 parity preconditions: levelling and in-progress activities (WP2)');
{
  // levelling: a not-started activity whose remaining early start differs from its early start was moved by resource levelling
  // (the stored late start follows the levelled dates, so it is not the unlevelled one the solver gives)
  const lev = runParity(xer(withDates(base, n0, r0, { C: { restart_date: '2024-10-17 08:00', reend_date: '2024-10-17 12:00', late_start_date: '2024-10-17 08:00' } })));
  const levItem = lev.pre.items.find(i => i.key === 'level');
  ok(lev.state === 'rejected' && !levItem.ok && /levelling applied to 1 not-started activity \(C\)/.test(levItem.note) && /^Unlevelled dates compared: levelling applied/.test(lev.reason), 'levelled in P6 (remaining early start differs from early start): rejected as levelled, not scored');
  ok(lev.pre.items.find(i => i.key === 'level').note !== 'no levelling in file' && lev.mismatches === null, 'a rejected levelled file reports no mismatch count');
  const unlev = runParity(xer(withDates(base, n0, r0)));
  ok(unlev.state === 'passed' && unlev.pre.items.find(i => i.key === 'level').ok && unlev.pre.items.find(i => i.key === 'level').note === 'no levelling in file', 'an unlevelled file keeps the "no levelling in file" note and passes');
  // in-progress activities: remaining early finish, late finish and float are compared (early start = actual start is an input)
  const act = { tasks: [{ code: 'S', h: 0, type: 'TT_Mile' }, { code: 'A', h: 24, status: 'TK_Active', rh: 12, p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 12 } }, { code: 'B', h: 16 }, { code: 'D', h: 0, type: 'TT_FinMile' }],
    links: [['S', 'A'], ['A', 'B'], ['B', 'D']] };
  const nA = networkFromXer(xer(act)), rA = solveTimeCpm(nA);
  const aTw = { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 12 }; // withDates replaces a task's p6 block: the actuals ride in the tweak
  const pA = runParity(xer(withDates(act, nA, rA, { A: aTw })));
  ok(pA.state === 'passed' && pA.cmp.activeActs === 1 && pA.cmp.activities === 4, 'in-progress activity scored: 1 active + 3 not started (incl. the start milestone) compared, 0 mismatches');
  const iA = code(nA, 'A');
  ok(pA.cmp.fields === 5 * 3 + 3, 'three not-started activities × 5 values + the active one × 3 (EF, LF, TF) = 18 fields compared');
  const bad = runParity(xer(withDates(act, nA, rA, { A: { ...aTw, early_end_date: p6(rA.EF[iA] - 60 * 60000) } })));
  ok(bad.state === 'failed' && bad.cmp.mismatches.some(m => m.code === 'A' && m.field === 'EF'), 'an in-progress finish that differs from P6 by 1 h is a mismatch on EF');
  const off = runParity(xer(withDates(act, nA, rA, { A: { ...aTw, early_end_date: p6(rA.EF[iA] - 60 * 60000) } })), { scoreActive: false });
  ok(off.state === 'passed' && off.cmp.activeActs === 0, 'scoreActive:false compares only the not-started activities (previous behaviour)');
  const eStart = runParity(xer(withDates(act, nA, rA, { A: { ...aTw, early_start_date: '2024-10-01 08:00', late_start_date: '2024-10-02 08:00' } })));
  ok(eStart.state === 'passed', 'an in-progress early / late start is not compared (the actual start is an input)');
  // a start constraint on a started activity is replaced by its actual start: MSO 10 Oct on A (actual start Mon 14 Oct) must not cap A's late finish
  const mso = networkFromXer(xer({ tasks: [{ code: 'S', h: 0, type: 'TT_Mile' }, { code: 'A', h: 24, status: 'TK_Active', cstr: 'CS_MSO', cstrDate: '2024-10-10 08:00', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 12 } }, { code: 'B', h: 16 }, { code: 'D', h: 0, type: 'TT_FinMile' }], links: [['S', 'A'], ['A', 'B'], ['B', 'D']] }));
  const rm = solveTimeCpm(mso), iM = code(mso, 'A');
  ok(rm.EF[iM] === U(2024, 10, 15, 12) && rm.LF[iM] === U(2024, 10, 15, 12) && rm.TF[iM] === 0, 'started activity with an MSO before its actual start: LF follows its successor (Tue 12:00), float 0');
  // MSO on a successor at midnight: its late start is the shift start the finish implies (Wed 08:00), so a 24 h predecessor finishes late at Wed 08:00 (not Tue 17:00)
  const mm = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, cal: 2 }, { code: 'B', h: 8, cstr: 'CS_MSO', cstrDate: '2024-10-16 00:00' }, { code: 'Z', h: 80 }], links: [['A', 'B']] }));
  const rmm = solveTimeCpm(mm);
  ok(rmm.LS[code(mm, 'B')] === U(2024, 10, 16, 8) && rmm.LF[code(mm, 'A')] === U(2024, 10, 16, 8), 'MSO at midnight on a successor: late start Wed 08:00, 24 h predecessor late finish Wed 08:00');
  // ALAP on a started activity: its remaining work slides to just before its successor (B waits for Z, 10 d), the actual start stays
  const al = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, status: 'TK_Active', cstr: 'CS_ALAP', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 8 } }, { code: 'Z', h: 80 }, { code: 'B', h: 8 }], links: [['A', 'B'], ['Z', 'B']] }));
  const ral = solveTimeCpm(al), iAl = code(al, 'A');
  ok(ral.ES[iAl] === U(2024, 10, 14, 8) && ral.EF[iAl] === U(2024, 10, 25, 17) && ral.TF[iAl] === 0, 'ALAP on a started activity: remaining finish slides to Fri 25 Oct 17:00, actual start kept, float 0');
  // ALAP on a started activity whose only successor is complete: nothing open is left to slide towards, the remaining work stays at the data date
  const al2 = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, status: 'TK_Active', cstr: 'CS_ALAP', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 8 } }, { code: 'Z', h: 80 }, { code: 'B', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-10 08:00', act_end_date: '2024-10-11 17:00', remain_drtn_hr_cnt: 0 } }], links: [['A', 'B']] }));
  const ral2 = solveTimeCpm(al2);
  ok(ral2.EF[code(al2, 'A')] === U(2024, 10, 14, 17), 'ALAP on a started activity with only completed successors: stays (finish Mon 14 Oct 17:00), no slide to the project finish');
  // ALAP on a started activity with an open successor (B waits for Z, 10 d) and a pushed completed successor (C, SS 0): C sits at the data date, so A cannot slide past it
  const al3 = networkFromXer(xer({ tasks: [{ code: 'A', h: 8, status: 'TK_Active', cstr: 'CS_ALAP', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 8 } }, { code: 'Z', h: 80 }, { code: 'B', h: 8 }, { code: 'C', h: 8, status: 'TK_Complete', p6: { act_start_date: '2024-10-10 08:00', act_end_date: '2024-10-11 17:00', remain_drtn_hr_cnt: 0 } }], links: [['A', 'B'], ['Z', 'B'], ['A', 'C', 'SS']] }));
  const ral3 = solveTimeCpm(al3);
  ok(ral3.EF[code(al3, 'A')] === U(2024, 10, 14, 17), 'ALAP on a started activity with a pushed completed SS successor: stays (finish Mon 14 Oct 17:00)');
  // ALAP on a started activity with an SS link to a started successor: B's remaining work waits for Z (3 d) until Mon 21 Oct 08:00, and the 2 d of SS lag
  // have run since A's actual start, so A's remaining 2 d slide to start with B's remaining work and finish Tue 22 Oct 17:00 (P6); the next ALAP up the chain follows
  const al4 = networkFromXer(xer({ dd: '2024-10-16 08:00', tasks: [{ code: 'Y', h: 24, status: 'TK_Active', cstr: 'CS_ALAP', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 8 } }, { code: 'A', h: 24, status: 'TK_Active', cstr: 'CS_ALAP', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 16 } }, { code: 'Z', h: 24 }, { code: 'B', h: 16, status: 'TK_Active', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 8 } }], links: [['Y', 'A', 'SS'], ['A', 'B', 'SS', 16], ['Z', 'B']] }));
  const ral4 = solveTimeCpm(al4);
  ok(ral4.EF[code(al4, 'B')] === U(2024, 10, 21, 17) && ral4.EF[code(al4, 'A')] === U(2024, 10, 22, 17) && ral4.ES[code(al4, 'A')] === U(2024, 10, 14, 8), 'ALAP on a started activity, SS to a started successor: slides to the successor\'s remaining start (finish Tue 22 Oct 17:00), actual start kept');
  ok(ral4.EF[code(al4, 'Y')] === U(2024, 10, 21, 17), 'ALAP chain of started activities: the one before follows the slid remaining start (finish Mon 21 Oct 17:00)');
  // SS lag out of a started activity: A started Mon 14 Oct 08:00, 2 of its 5 days of SS lag to B have run by the data date (Wed 16 Oct 08:00), 3 d are left.
  // Z (10 d) holds the project finish at Tue 29 Oct 17:00, so B starts late Tue 29 08:00 and A's late start is that minus 1 d: Mon 28 08:00 + 2 d remaining = Tue 29 17:00
  const ssn = networkFromXer(xer({ dd: '2024-10-16 08:00', tasks: [{ code: 'A', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-14 08:00', remain_drtn_hr_cnt: 16 } }, { code: 'B', h: 8 }, { code: 'Z', h: 80 }, { code: 'D', h: 0, type: 'TT_FinMile' }], links: [['A', 'B', 'SS', 40], ['B', 'D'], ['Z', 'D']] }));
  const rs = solveTimeCpm(ssn), iS = code(ssn, 'A');
  ok(rs.EF[iS] === U(2024, 10, 17, 17) && rs.LF[iS] === U(2024, 10, 25, 17) && rs.TF[iS] === 6 * 480, 'SS lag from a started activity: only the lag left (3 of 5 d) counts in the backward pass -> A late finish Fri 25 Oct 17:00, float 6 wd');
}

console.log('engine project source');
{
  const project = { name: 'p', horizon: 60, defaultCal: 'c5', calendars: { c5: { name: 'Std', hoursPerDay: 8, week: [0, 1, 1, 1, 1, 1, 0], day0: 1 } }, activities: [{ id: 'A', dur: 2, preds: [] }, { id: 'B', dur: 3, preds: [{ id: 'A', type: 'FS', lag: 0 }] }] };
  const net = networkFromProject(project, '2024-10-14');
  const r = solveTimeCpm(net);
  ok(r.ok && r.EF[1] === U(2024, 10, 18, 16), 'day-grid project: 2 d + 3 d from Mon 08:00 finishes Fri 16:00 (one 8 h shift a day)');
  ok(analysisDates({ project, startDate: '2024-10-14' }).source === 'project', 'analysisDates falls back to the engine project');
}

console.log('display units');
ok(fmtWork(1710, 60000, 480, 'h:mm') === '3d 04:30', '1710 min on an 8 h day = 3d 04:30');
ok(fmtWork(1710, 60000, 480, 'd') === '3.6' && fmtWork(1710, 60000, 480, 'h:mm:ss') === '3d 04:30:00', 'd and h:mm:ss switch display only');
ok(fmtDate(U(2024, 10, 15, 8), 'h:mm', { year4: true }) === '15/10/2024 08:00', 'dates as DD/MM/YYYY HH:MM');

console.log('XER write-back (F03)');
{
  const prog = xer({
    tasks: [
      { code: 'A', h: 16, status: 'TK_Complete', p6: { act_start_date: '2024-10-07 08:00', act_end_date: '2024-10-08 17:00', remain_drtn_hr_cnt: '0' } },
      { code: 'B', h: 24, status: 'TK_Active', p6: { act_start_date: '2024-10-09 08:00', remain_drtn_hr_cnt: '12.5' } },
      { code: 'C', h: 7.5 }, { code: 'D', h: 0, type: 'TT_FinMile' }, { code: 'N', h: 30, cal: 2 }],
    links: [['A', 'B'], ['B', 'C', 'FS', 2.5], ['C', 'D'], ['A', 'N', 'SS', 4]],
    so: { sched_retained_logic: 'N', sched_progress_override: 'Y', sched_float_type: 'FT_Smallest', sched_calendar_on_relationship_lag: 'rcal_Successor' },
  }).replace('(0||Exceptions()())', '(0||Exceptions()((0||0(d|45590)())))'); // Fri 25/10/2024 holiday on Standard (first calendar)
  const A = xerToProject(prog);
  const out = projectToXER(A.project, null, { start: A.meta.day0, source: prog, taskIdMap: A.meta.taskIdMap });
  const B = xerToProject(out);
  const pick = (p) => p.activities.map(a => [a.id, a.status || '', a.actStart ?? '', a.actFinish ?? '', a.remain ?? '', a.dur].join(','));
  ok(A.meta.actuals.B && pick(A.project).join('|') === pick(B.project).join('|'), 'status, actuals and remaining work survive export and re-import');
  ok(JSON.stringify(A.meta.calendars.map(c => [c.hoursPerDay, c.exceptionsCount])) === JSON.stringify(B.meta.calendars.map(c => [c.hoursPerDay, c.exceptionsCount])) && A.meta.calendars[0].exceptionsCount === 1, 'calendar hours per day and exceptions survive');
  ok(JSON.stringify(A.meta.schedOptions) === JSON.stringify(B.meta.schedOptions) && B.meta.lagCalendarRule === 'rcal_Successor', 'scheduling options carried into the export');
  const n1 = networkFromXer(prog), n2 = networkFromXer(out);
  ok(n2.tasks.find(t => t.code === 'C').dur === 450 && n2.tasks.find(t => t.code === 'B').dur === n1.tasks.find(t => t.code === 'B').dur && n2.links.find(l => l.lag === 150), 'minute-level durations and lags kept (7.5 h, 12.5 h remaining, 2.5 h lag)');
  ok(n2.options.floatType === 'FT_Smallest' && n2.options.override, 'analysis CPM reads the same options from the export');
  const bare = xerToProject(projectToXER(A.project, null, { start: A.meta.day0 }));
  ok(pick(bare.project).join('|') === pick(A.project).join('|') && bare.meta.calendars.find(c => c.name === 'Standard').exceptionsCount === 1, 'without the source file: status, actuals and holidays still written from the day grid');
}

console.log('screens');
{
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('fs');
  const { join, dirname } = await import('path');
  const { fileURLToPath, pathToFileURL } = await import('url');
  const { makeAnalysisContext } = await import('../src/analysis/context.ts');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.an-parity-'));
  const fwd = (f) => JSON.stringify(join(here, f).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Parity } from ${fwd('../src/views/analysis/parity/Parity.tsx')};
export { default as SetupUnits } from ${fwd('../src/views/analysis/parity/SetupUnits.tsx')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const ctxOf = (xerText, an = {}) => makeAnalysisContext({ tab: 'assurance', subState: {}, go: () => {}, v: {}, E: null, project: xerText ? { activities: [] } : null, datasetKey: xerText ? 'custom' : 'construction', realMeta: { name: 'syn', rev: 'rev 01', dataDate: '14/10/2024 08:00', source: 'XER' }, source: xerText ? { kind: 'XER', name: 'syn', xer: xerText } : null, an, setAn: () => {}, toast: () => {} });
  const html = (C, ctx) => { try { return M.renderToString(M.createElement(C, { ctx })).replace(/<!-- -->/g, ''); } catch (e) { return 'THROW ' + e.message; } };
  const dh = html(M.Parity, ctxOf(null));
  ok(/Scheduling options · from file/.test(dh) && /A1300/.test(dh) && /REV 03 · REJECTED, NOT SCORED/.test(dh) && /Mismatch table · rev 05/.test(dh), 'demo parity screen renders the artboard values');
  const good = xer(withDates(base, n0, r0));
  const gctx = ctxOf(good);
  ok(gctx.parity.state === 'passed', 'badge: an open XER that matches reads "passed"');
  const gh = html(M.Parity, gctx);
  ok(/Retained logic/.test(gh) && /6\/6 met/.test(gh) && /no mismatches/.test(gh) && !/REJECTED/.test(gh), 'real file: options, 6/6 preconditions, no mismatches');
  const bad = xer(withDates(base, n0, r0, { C: { late_start_date: '2024-10-16 14:00' } }));
  const bh = html(M.Parity, ctxOf(bad));
  ok(/Parity failed · 1 mismatches/.test(bh) && />LS</.test(bh) && /−1h/.test(bh), 'real file off by 1 h: mismatch row with field LS and Δ −1h');
  const two = xer(withDates(base, n0, r0, { C: { late_start_date: '2024-10-16 14:00' }, B: { early_start_date: '2024-10-16 09:00', early_end_date: '2024-10-17 09:00' } })); // an 8 h span on the calendar, so only the dates differ
  const th = html(M.Parity, ctxOf(two));
  const opts = [...th.matchAll(/<option value="([^"]*)"[^>]*>([^<]*)</g)].map(m => [m[1], m[2]]).filter(([v]) => v !== 'nl' && v !== 'en' && v !== 'id');
  const causeOpts = opts.filter(([v]) => v === 'all' || /·/.test(opts.find(o => o[0] === v)[1]));
  ok(th.includes('data-testid="parity-cause"') && causeOpts[0][1].startsWith('All causes · ') && causeOpts.length >= 3, 'mismatch table: group-by-cause filter lists each cause with its count (' + causeOpts.map(o => o[1]).join(' | ') + ')');
  const pick = causeOpts[1][0].replace(/&amp;/g, '&');
  const fh = html(M.Parity, ctxOf(two, { parity: { cause: pick } }));
  const rowsIn = h => (h.split('data-testid="parity-mismatches"')[1] || '').split('</div></div>')[0].match(/<b class="m">/g)?.length || 0;
  ok(rowsIn(fh) === +causeOpts[1][1].split(' · ').pop() && rowsIn(fh) < rowsIn(th), 'picking a cause shows only its mismatches (' + rowsIn(fh) + ' of ' + rowsIn(th) + ')');
  ok(!bh.includes('data-testid="parity-cause"'), 'a single cause needs no filter');
  const rh = html(M.Parity, ctxOf(xer(withDates(base, n0, r0, { C: { early_start_date: '2024-10-11 08:00' } }))));
  ok(/REJECTED, NOT SCORED/.test(rh) && /✗/.test(rh), 'rejected file: callout and a failed precondition');
  const su = html(M.SetupUnits, ctxOf(null));
  ok(/A · Time units/.test(su) && /Site 6d×10h/.test(su) && /3d 04:30/.test(su) && /demo value/.test(su), 'setup units: demo calendars and sample');
  const sr = html(M.SetupUnits, ctxOf(good, { parity: { units: { resolution: 'second', display: 'h:mm:ss' } } }));
  ok(/Standard 5d×8h/.test(sr) && /12:00–13:00/.test(sr) && /3d 04:30:00/.test(sr) && /to the second/.test(sr), 'setup units: file calendar with its break, seconds chosen');
}

await xmlSection();

console.log('parity stamp on exports (F01/F02)');
{
  const { setExportStamp, stampLine, stamped, parityWord } = await import('../src/analysis/parity/stamp.ts');
  const meta = { name: 'Demo', rev: 'Update 3', dataDate: '2024-10-14' };
  ok(['passed', 'failed', 'rejected', 'loop', 'unknown', undefined].map(x => parityWord(x && { state: x })).join() === 'passed,failed,not checked,not checked,not checked,not checked', 'parity word: passed, failed, or not checked');
  setExportStamp(meta, { state: 'passed', mismatches: 0 });
  ok(stampLine() === 'Demo · Update 3 · DD 2024-10-14 · parity passed · 0 mismatches', 'stamp line names revision, data date and parity');
  ok(stamped('a.csv', 'x,y').startsWith('# Demo · Update 3') && stamped('a.md', '# t').startsWith('> Demo · Update 3') && stamped('a.svg', '<svg/>') === '<svg/>', 'CSV and Markdown are stamped, other types are left alone');
  ok(stamped('a.csv', '# Demo · parity passed\nx') === '# Demo · parity passed\nx', 'a file that already names its parity status is not stamped twice');
  setExportStamp(meta, { state: 'rejected' });
  ok(/parity not checked$/.test(stampLine()), 'a rejected file reads as not checked');
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  ok(['../src/analysis/forensics/xlsx.ts', '../src/analysis/quality/xlsx.ts', '../src/views/analysis/risk/common.tsx'].every(f => /downloadFile\(name, \w+, \w+\)/.test(src(f))) && /stamp \? stamped\((?:name|fileName), data(?:\s+as\s+string)?\)/.test(src('../src/util/download.ts')), 'every analysis download helper stamps its text (through util/download.ts)');
  ok(/setExportStamp\(ctx\.meta, ctx\.parity\)/.test(src('../src/views/analysis/Shell.tsx')), 'the analysis shell publishes the open revision to the stamp');
}

console.log('P6 fixtures (' + (existsSync(P6_DIR) ? 'AIRL_P6_DIR' : 'AIRL_P6_DIR missing, skipped') + ')');
if (existsSync(P6_DIR)) {
  const local = new URL('./fixtures.local.json', import.meta.url);
  const must = new Set(existsSync(local) ? (JSON.parse(readFileSync(local, 'utf8'))['parity-pass'] || []) : []);
  const files = readdirSync(P6_DIR).filter(f => /\.xer$/i.test(f)).sort();
  let activeGap = 0; const tally = {}; const t0 = Date.now(); let slow = 0;
  files.forEach((f, idx) => {
    const s = Date.now();
    let st, text;
    try { text = decodeXERBytes(readFileSync(P6_DIR + f)); st = runParity(text, { scoreActive: false }); } catch (e) { st = { state: 'error', reason: e.message }; }
    slow = Math.max(slow, Date.now() - s);
    tally[st.state] = (tally[st.state] || 0) + 1;
    if (must.has(f)) ok(st.state === 'passed', 'fixture #' + idx + ' passes parity (' + st.state + (st.mismatches ? ' · ' + st.mismatches : '') + ')');
    // In-progress activities are scored too (commit 00530cf); the solver now reproduces P6 for most of them (HANDOFF 2026-10-04, `node scripts/autoresearch-parity.mjs`).
    // Still open: an SS link from a started activity to a started / pushed successor: reported, not gated.
    if (must.has(f) && text && st.state === 'passed') { const a = runParity(text); if (a.state === 'failed') { activeGap += a.mismatches; console.log('  · fixture #' + idx + ': ' + a.mismatches + ' mismatches on in-progress activities (known solver gap, not gated)'); } }
    if (must.has(f) && text) { let rt; try { rt = runParity(writeXER(p6xmlToTables(writeP6XML(parseXER(text))).px), { scoreActive: false }).state; } catch (e) { rt = e.message; } ok(rt === 'passed', 'fixture #' + idx + ' still passes parity after a P6 XML round trip (' + rt + ')'); }
  });
  // QA-12: the in-progress gap is gated as a ceiling that can only fall. Recorded 2026-10-05: 12 field mismatches on the clean fixtures (was 36
  // in STATE.md). fixtures.local.json "active-gap-max" overrides it for a machine with another fixture set; lower it when the solver improves.
  const gapMax = existsSync(local) ? (JSON.parse(readFileSync(local, 'utf8'))['active-gap-max'] ?? 12) : 12;
  if (must.size) ok(activeGap <= gapMax, 'in-progress parity gap on the clean fixtures does not grow: ' + activeGap + ' <= ' + gapMax + ' recorded mismatches');
  console.log('  · ' + files.length + ' files: ' + Object.entries(tally).map(([k, v]) => v + ' ' + k).join(' · ') + ' · slowest ' + slow + ' ms · total ' + (Date.now() - t0) + ' ms');
  ok(!tally.error, 'no file throws');
  // Version sub folders of P6 exports ("p6-version-dirs" in fixtures.local.json). Their stored early dates ignore the holidays of the
  // calendars exported with them, so parity must reject them, never report a mismatch; with the calendar exceptions stripped the files
  // under "p6-noexc-exact" ("<dir>/<file>") reproduce every not-started date and float of P6 exactly (planned-start floor included).
  const cfg = existsSync(local) ? JSON.parse(readFileSync(local, 'utf8')) : {};
  const subDirs = (cfg['p6-version-dirs'] || []).filter(d => existsSync(P6_DIR + d));
  let subFiles = 0, subFailed = 0;
  for (const d of subDirs) for (const f of readdirSync(P6_DIR + d).filter(x => /\.xer$/i.test(x))) { subFiles++; if (runParity(decodeXERBytes(readFileSync(P6_DIR + d + '/' + f)), { scoreActive: false }).state === 'failed') subFailed++; }
  if (subFiles) ok(subFailed === 0, 'version folders: ' + subFiles + ' files, none reported as a parity mismatch (' + subFailed + ' failed)');
  // "p6-asis-pass": version-folder files whose stored dates DO honour the holidays and match P6 as stored, although they carry edited / levelled looking remaining dates
  (cfg['p6-asis-pass'] || []).filter(rel => existsSync(P6_DIR + rel)).forEach(rel => { const r = runParity(decodeXERBytes(readFileSync(P6_DIR + rel)), { scoreActive: false }); ok(r.state === 'passed', rel + ' passes parity as stored (' + r.state + ')'); });
  // the other "p6-noexc-exact" files (not the compiled demo) are rejected naming the holiday cause, or pass
  (cfg['p6-noexc-exact'] || []).filter(rel => existsSync(P6_DIR + rel) && !/Compiled/.test(rel)).forEach(rel => { const r = runParity(decodeXERBytes(readFileSync(P6_DIR + rel)), { scoreActive: false }); ok(r.state === 'passed' || (r.state === 'rejected' && /calendar exceptions are ignored/.test(r.reason)), rel + ' as stored: passed or rejected with the holiday cause (' + r.state + ')'); });
  (cfg['p6-noexc-exact'] || []).filter(rel => existsSync(P6_DIR + rel)).forEach((rel, idx) => {
    const net = networkFromXer(decodeXERBytes(readFileSync(P6_DIR + rel)).replace(/\(d\|(\d+)\)/g, '(x|$1)'));
    // "p6-noexc-ff-open": files whose free float depends on dates stored in another, self-inconsistent project of the file (reported, not gated)
    const cmp = compareParity(net, solveTimeCpm(net), { active: false, ff: !(cfg['p6-noexc-ff-open'] || []).includes(rel) });
    ok(cmp.mismatches.length === 0, 'version-folder fixture #' + idx + ' reproduces P6 with the calendar exceptions ignored, free float included (' + cmp.activities + ' activities, ' + cmp.mismatches.length + ' mismatches)');
  });
  // A file of many PROJECT rows ("p6-compiled-exact": { "<dir>/<file>": { noexc: [project names], asis: [project names] } }) is scored one PROJECT at a time
  // (networkFromXer projId: that project's own SCHEDOPTIONS and data date), in-progress activities and free float included. "noexc" projects have
  // stored dates that ignore the calendar holidays (added after the schedule was calculated), so they are scored with the exceptions ignored;
  // "asis" projects reproduce P6 with every holiday honoured.
  Object.entries(cfg['p6-compiled-exact'] || {}).filter(([rel]) => existsSync(P6_DIR + rel)).forEach(([rel, lists]) => {
    const raw = decodeXERBytes(readFileSync(P6_DIR + rel));
    for (const [mode, names] of Object.entries(lists)) {
      const px = parseXER(mode === 'noexc' ? raw.replace(/\(d\|(\d+)\)/g, '(x|$1)') : raw);
      let acts = 0, bad = 0, missing = 0, unexplained = [];
      for (const name of names) {
        const p = px.tables.PROJECT.rows.find(r => r.proj_short_name === name);
        if (!p) { missing++; continue; }
        // as stored (holidays honoured) such a project passes, or is rejected with the holiday cause named; never a bare mismatch
        if (mode === 'noexc') { const asIs = runParity(raw, { projId: p.proj_id, scoreActive: false }); if (asIs.state !== 'passed' && !(asIs.state === 'rejected' && /calendar exceptions are ignored/.test(asIs.reason))) unexplained.push(name + ':' + asIs.state); }
        const net = networkFromXer(px, { projId: p.proj_id });
        const cmp = compareParity(net, solveTimeCpm(net), { active: true, ff: true });
        acts += cmp.activities; bad += cmp.mismatches.length;
      }
      if (mode === 'noexc') ok(!unexplained.length, 'compiled file, noexc projects: passed or rejected naming the holiday cause as stored (' + unexplained.slice(0, 4).join(' ') + ')');
      ok(!missing && bad === 0, 'compiled file, ' + names.length + ' projects (' + mode + '): ' + acts + ' activities reproduce P6 incl. free float (' + bad + ' mismatches' + (missing ? ', ' + missing + ' projects not found' : '') + ')');
    }
  });
}

// shortcut: reads the source, no browser; a scene in test-analysis-ui is the stronger check.
const paritySrc = readFileSync(new URL('../src/views/analysis/parity/Parity.tsx', import.meta.url), 'utf8');
ok(paritySrc.includes('const demo = ctx.isDemo;'), 'a stored project without a file is never treated as the demo');
ok(paritySrc.includes("if (!xer) return { state: 'none', reason: ctx.parity && ctx.parity.reason, empty: true }"), 'no file gives the not-checked screen, not an invented pass');
ok(/minmax\(130px, 1\.3fr\)/.test(paritySrc) && paritySrc.includes('tableMin'), 'A2: Activity keeps a real minimum and the table scrolls sideways instead of collapsing it');
ok(/DATE_W = \{ d: \d+, 'h:mm': 98, 'h:mm:ss': \d+ \}/.test(paritySrc) && paritySrc.includes('className="m dt"'), 'A2: date columns follow the display unit');
ok(!paritySrc.includes('anq-rail') && paritySrc.includes('pa2-two') && paritySrc.includes('cols={PCOLS}'), 'A2: one column, options and preconditions side by side, preconditions a table');
ok(!paritySrc.includes('title={x.option}'), 'A2: Option in play shows in full');
ok(existsSync(new URL('../src/views/analysis/parity/parity.css', import.meta.url)) && readFileSync(new URL('../src/views/analysis/parity/parity.css', import.meta.url), 'utf8').includes('.dt { overflow: visible; text-overflow: clip; font-family: var(--font-code)'), 'A2: date cells never ellipsize');

console.log(fails ? '\n✗ ' + fails + ' failed' : '\n✓ parity suite passed');
process.exit(fails ? 1 : 0);
