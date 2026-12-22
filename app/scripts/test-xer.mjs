// XER import / export / round-trip verification against real files.
// Fixtures are referenced by ABSOLUTE path and never copied into the repo;
// confidential client schedules print counts + first 3 ids only.
import { appSource } from './appSource.mjs';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { P6_DIR, clientFixture, SYNTHETIC } from './fixtures.mjs';
import { parseXER, writeXER, xerToProject, projectToXER, roundTrip, diffProjects, decodeXERBytes, parseCalendarData, writeBackXER } from '../src/io/xer.js';
import { mkXer, DAY5, DAY24 } from './wp2-fixtures.mjs';
import { scheduleOf, cpli } from '../src/analysis/quality/schedule.js';
import { optionsOf, progressMode } from '../src/analysis/forensics/rev.js';
import { xerVersionInfo } from '../src/io/schedOptions.js';
import { sortWbsPaths, wbsLabel } from '../src/analysis/gantt/filters.js';
import { buildTree } from '../src/workspace/logic/navTree.js';

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };
const info = (msg) => console.log('      ' + msg);
const ROOT = P6_DIR;
const FIX = {
  road: ROOT + 'SP Demo/1km_road_1.xer',
  planlab: ROOT + 'planlabai_dataset/sm_and_xer-20240717/',
  clientA: clientFixture('xer-client-a'),
  clientB: clientFixture('xer-client-b'),
  clientC: clientFixture('xer-client-c'),
};
const readXER = (p) => decodeXERBytes(readFileSync(p));
const measured = [];

// ---------------------------------------------------------------- synthetic
console.log('— synthetic: construction → XER → import —');
{
  const p = E.buildConstruction();
  const cpm = E.solveCPM(p);
  const xer = projectToXER(p, cpm, { cpm, start: '2024-07-15' });
  ok(xer.startsWith('ERMHDR'), 'toXER output begins with ERMHDR');
  const px = parseXER(xer);
  ok(px.tables.TASK.rows.length === p.activities.length, 'toXER TASK rows = activities (' + p.activities.length + ')');
  const { project: q, meta } = xerToProject(xer);
  const d = roundTrip(xer);
  ok(d.ok, 'construction round-trip 0 mismatches ' + JSON.stringify(d.mismatches));
  ok(meta.day0 === '2024-07-15', 'day0 read back = 2024-07-15 (got ' + meta.day0 + ')');
  ok(q.activities.every(a => a.wbs === (p.activities.find(b => b.id === a.id).wbs || '')), 'WBS paths survive export→import');
  const c2 = E.solveCPM(q);
  ok(c2.makespan === cpm.makespan, 'CPM makespan identical after round-trip (' + cpm.makespan + ')');
  ok(E.isPlainProject(q) && q.dataDate === 0, 'construction XER imports as a plain project (no constraints / status / exceptions; dataDate 0)');
  // hand-written XER: holiday, constraints, actuals, LOE map onto engine fields
  const mini = [
    'ERMHDR\t19.12\t2024-01-01\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data',
    '%R\t1\tY\tC24\tCA_Base\t24\t(0||CalendarData()((0||DaysOfWeek()((0||1()((0||0(s|00:00|f|00:00)())))(0||2()((0||0(s|00:00|f|00:00)())))(0||3()((0||0(s|00:00|f|00:00)())))(0||4()((0||0(s|00:00|f|00:00)())))(0||5()((0||0(s|00:00|f|00:00)())))(0||6()((0||0(s|00:00|f|00:00)())))(0||7()((0||0(s|00:00|f|00:00)())))))(0||Exceptions()((0||0(d|45297)())))))',
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tMINI\t1\t2024-01-01 00:00\t2024-01-05 00:00\tY',
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\tMINI\tMini\t',
    '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tact_start_date\tact_end_date\tcstr_type\tcstr_date\tcstr_type2\tcstr_date2\tearly_start_date\tearly_end_date',
    '%R\t100\t1\t10\t1\tA\tA\tTT_Task\tTK_Complete\t72\t0\t2024-01-01 00:00\t2024-01-03 23:59\t\t\t\t\t2024-01-01 00:00\t2024-01-03 23:59',
    '%R\t101\t1\t10\t1\tB\tB\tTT_Task\tTK_Active\t96\t48\t2024-01-03 00:00\t\t\t\t\t\t2024-01-03 00:00\t2024-01-06 23:59',
    '%R\t102\t1\t10\t1\tC\tC\tTT_Task\tTK_NotStart\t48\t48\t\t\tCS_MSOA\t2024-01-10 00:00\tCS_MEOB\t2024-01-20 00:00\t2024-01-10 00:00\t2024-01-11 23:59',
    '%R\t103\t1\t10\t1\tL\tL\tTT_LOE\tTK_NotStart\t24\t24\t\t\t\t\t\t\t2024-01-01 00:00\t2024-01-11 23:59',
    '%R\t104\t1\t10\t1\tM\tM\tTT_FinMile\tTK_NotStart\t0\t0\t\t\tCS_MANDFIN\t2024-01-15 00:00\t\t\t2024-01-15 00:00\t2024-01-15 00:00',
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
    '%R\t1\t101\t100\t1\t1\tPR_FS\t0', '%R\t2\t102\t101\t1\t1\tPR_FS\t0', '%R\t3\t103\t100\t1\t1\tPR_SS\t0', '%R\t4\t102\t103\t1\t1\tPR_FF\t0', '%R\t5\t104\t102\t1\t1\tPR_FS\t0',
    '%E'].join('\r\n');
  const { project: mp, meta: mm } = xerToProject(mini);
  const A = mp.activities.find(a => a.id === 'A'), B = mp.activities.find(a => a.id === 'B'), C = mp.activities.find(a => a.id === 'C'), L = mp.activities.find(a => a.id === 'L'), M = mp.activities.find(a => a.id === 'M');
  ok(mp.dataDate === 4 && mm.day0 === '2024-01-01', 'mini XER: day0 = plan start 2024-01-01, dataDate = day 4 (2024-01-05)');
  ok(A.status === 'Complete' && A.actStart === 0 && A.actFinish === 3, 'mini XER: completed task → status/actStart 0/actFinish 3 (exclusive)');
  ok(B.status === 'Active' && B.actStart === 2 && B.remain === 2 && B.dur === 4, 'mini XER: active task → actStart 2, remain 2 wd, dur 4');
  ok(C.cstr && C.cstr.type === 'SNET' && C.cstr.day === 9 && C.cstr2 && C.cstr2.type === 'FNLT' && C.cstr2.day === 19, 'mini XER: CS_MSOA → SNET day 9, secondary CS_MEOB → FNLT day 19');
  ok(L.kind === 'LOE' && M.cstr && M.cstr.type === 'MFO' && M.cstr.day === 14, 'mini XER: TT_LOE → kind LOE; CS_MANDFIN → MFO day 14');
  ok(mp.calendars[mp.defaultCal].exceptions && mp.calendars[mp.defaultCal].exceptions.join() === '5', 'mini XER: holiday 2024-01-06 (serial 45297) → non-working day 5 on the engine calendar');
  const mc = E.solveCPM(mp);
  ok(mc.S.A === 0 && mc.F.A === 3 && mc.S.B === 2 && mc.RS.B === 4 && mc.F.B === 7 && mc.ES.C === 9 && mc.F.C === 11 && mc.S.L === 0 && mc.F.L === 11 && mc.ES.M === 14 && mc.TF.C === 3, 'mini XER CPM: A frozen, B remaining 4→7 (holiday day 5 skipped), C at SNET 9→11, LOE spans 0→11, M at MFO 14, C float 3 (LF capped by MFO) (got A ' + mc.S.A + '-' + mc.F.A + ' B ' + mc.RS.B + '-' + mc.F.B + ' C ' + mc.ES.C + '-' + mc.F.C + ' L ' + mc.S.L + '-' + mc.F.L + ' M ' + mc.ES.M + ' TF.C ' + mc.TF.C + ')');
  // WBS tree order = P6 seq_num within each parent (what P6 and Spider show), not the TASK row order; groups are named, not short-coded
  {
    const wx = mini.replace('%F\twbs_id\tproj_id\tproj_node_flag\twbs_short_name\twbs_name\tparent_wbs_id\r\n%R\t10\t1\tY\tMINI\tMini\t',
      ['%F\twbs_id\tproj_id\tproj_node_flag\tseq_num\twbs_short_name\twbs_name\tparent_wbs_id', '%R\t10\t1\tY\t0\tMINI\tMini\t', '%R\t11\t1\tN\t2\t1\tSecond\t10', '%R\t12\t1\tN\t1\t2\tFirst\t10', '%R\t13\t1\tN\t1\t9\tFirst child\t12'].join('\r\n'))
      .replace('%R\t100\t1\t10\t', '%R\t100\t1\t11\t').replace('%R\t101\t1\t10\t', '%R\t101\t1\t13\t');
    const { project: wp } = xerToProject(wx);
    ok(JSON.stringify(wp.wbsOrder) === JSON.stringify(['2', '2 / 9', '1']), 'XER WBS order follows seq_num, not the task rows (got ' + JSON.stringify(wp.wbsOrder) + ')');
    ok(JSON.stringify(sortWbsPaths(wp, ['1', '2 / 9', '2'])) === JSON.stringify(['2', '2 / 9', '1']) && wbsLabel(wp, '2 / 9') === 'First child' && wbsLabel({}, '2 / 9') === '9', 'WBS groups sort by the tree order and show the WBS name');
    const nt = buildTree(wp, 'wbs');
    ok(nt.root.kids.map(g => g.label).join() === 'First,Second,Other' && nt.groups.get('2').kids[0].label === 'First child', 'navigator WBS tree in P6 order with names');
    const q = parseXER(writeXER(parseXER(wx.replace("	First child	", "	10\"\" Line	"))));
    ok(q.tables.PROJWBS.rows.find(w => w.wbs_id === "13").wbs_name === "10\" Line", "P6 doubled quotes read as one and survive a write");
  }
  {
    const back = xerToProject(projectToXER(mp, mc, { start: mm.day0 })).project;
    const cs = (p) => JSON.stringify(p.activities.map(a => [a.id, a.cstr ? [a.cstr.type, a.cstr.day] : null, a.cstr2 ? [a.cstr2.type, a.cstr2.day] : null]));
    ok(cs(back) === cs(mp) && back.activities.some(a => a.cstr2), 'T-07-03 export -> import keeps the constraints (SNET 9 + FNLT 19, MFO 14) ' + cs(back));
    const src = xerToProject(projectToXER(mp, mc, { start: mm.day0, source: mini, taskIdMap: mm.taskIdMap })).project;
    ok(cs(src) === cs(mp), 'T-07-03 write-back with the source file keeps the constraints');
    const bc = E.solveCPM(back);
    ok(bc.ES.C >= 9 && bc.ES.M === 14, 'T-07-03 re-imported constrained activities start no earlier than their constraint dates (C ' + bc.ES.C + ', M ' + bc.ES.M + ')');
  }
  const mrt = roundTrip(mini);
  ok(mrt.ok, 'mini XER round-trip 0 mismatches ' + JSON.stringify(mrt.mismatches));
  // legacy call (no new opts) still works
  ok(E.toXER(p, cpm).startsWith('ERMHDR'), 'legacy toXER(project,res) still works');
  // 24h calendar export
  const x24 = projectToXER(E.buildJ30(), E.solveCPM(E.buildJ30()), { start: '2024-01-01', hoursPerDay: 24 });
  const m24 = xerToProject(x24).meta;
  ok(m24.calendars.every(c => c.hoursPerDay === 24), 'hoursPerDay=24 export reads back as 24h calendars');
  const cd = parseCalendarData('(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|17:00)())))(0||3()((0||0(s|08:00|f|17:00)())))(0||4()((0||0(s|08:00|f|17:00)())))(0||5()((0||0(s|08:00|f|17:00)())))(0||6()((0||0(s|08:00|f|17:00)())))(0||7()())))(0||Exceptions()((0||0(d|45292)())(0||1(d|45300)((0||0(s|08:00|f|12:00)()))))))');
  ok(cd.week.join('') === '1111100' && cd.shiftHours === 9 && cd.exceptions.length === 2 && cd.exceptions[0].date === '2024-01-01' && !cd.exceptions[0].working && cd.exceptions[1].working, 'clndr_data parser: Mon-Fri 9h, 2 exceptions (holiday + working)');
}

// ---------------------------------------------------------------- fixture 1
console.log('\n— fixture 1: Spider-exported 1km_road_1.xer (ERMHDR 5.0.0, Cyrillic header) —');
if (!existsSync(FIX.road)) console.log('SKIP  missing ' + FIX.road);
else {
  const bytes = readFileSync(FIX.road);
  let utf8ok = true; try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch (_) { utf8ok = false; }
  const text = decodeXERBytes(bytes);
  ok(!utf8ok && !/\uFFFD/.test(text), 'non-UTF-8 bytes decoded via fallback without U+FFFD');
  const px = parseXER(text);
  info('ERMHDR ' + px.header.version + ' user=' + px.header.user + ' tables=' + Object.keys(px.tables).length);
  const { project, meta } = xerToProject(px);
  ok(project.activities.length === px.tables.TASK.rows.length, 'task count == TASK rows (' + project.activities.length + ')');
  const nl = project.activities.reduce((s, a) => s + a.preds.length, 0);
  ok(nl === px.tables.TASKPRED.rows.length && meta.tasks.unresolvedLinks === 0, 'all ' + px.tables.TASKPRED.rows.length + ' TASKPRED resolved');
  info('calendars: ' + meta.calendars.map(c => c.name + '=' + c.hoursPerDay + 'h ' + c.week.join('')).join(' | '));
  info('day0=' + meta.day0 + ' dataDate=' + meta.dataDate + ' resources=' + project.resources.length + ' wbs=' + meta.wbs.length);
  info('ids: ' + project.activities.slice(0, 5).map(a => a.id + '(' + a.dur + 'd,' + a.wbs + ')').join(', '));
  const cpm = E.solveCPM(project);
  ok(cpm.ok, 'solveCPM ok, makespan ' + cpm.makespan + ' d');
  const cmp = compareP6(project, meta, cpm);
  info(cmp.text);
  measured.push('1km_road_1: ' + cmp.short);
  ok(cmp.after.pct >= cmp.before.pct, '1km_road_1 (no constraints/progress): match not worse than before (' + cmp.before.pct + '% → ' + cmp.after.pct + '%)');
  const rt = roundTrip(text);
  ok(rt.ok, 'round-trip 0 mismatches ' + JSON.stringify(rt.mismatches) + (rt.ok ? '' : ' ' + JSON.stringify(rt.details).slice(0, 300)));
  ok(rt.xer.startsWith('ERMHDR') && parseXER(rt.xer).tables.TASK.rows.length === project.activities.length, 'exported XER re-parses with parseXER');
}

// ---------------------------------------------------------------- fixture 2
console.log('\n— fixture 2: PlanLab PSPLIB set (j30) — XER vs parseSM —');
if (!existsSync(FIX.planlab)) console.log('SKIP  missing ' + FIX.planlab);
else {
  const entries = readdirSync(FIX.planlab).filter(f => !f.startsWith('._'));
  info('listing: ' + entries.join(', '));
  const j30 = FIX.planlab + 'j30.tgz';
  let smPath = null, xerPath = null;
  const scan = (dir) => {
    if (!existsSync(dir)) return;
    const files = readdirSync(dir).filter(f => !f.startsWith('._'));
    const sms = files.filter(f => /\.sm$/i.test(f)).sort(), xers = files.filter(f => /\.xer$/i.test(f)).sort();
    info(dir.split('/').slice(-2).join('/') + ': ' + sms.length + ' .sm, ' + xers.length + ' .xer' + (readdirSync(dir).length > files.length ? ' (+' + (readdirSync(dir).length - files.length) + ' AppleDouble ._ stubs)' : ''));
    const pick = sms.find(f => /^j301_1\.sm$/i.test(f)) || sms[0];
    if (pick && !smPath) smPath = dir + '/' + pick;
    const px = pick && xers.find(f => f.toLowerCase() === pick.toLowerCase().replace(/\.sm$/, '.xer'));
    if (px && !xerPath) xerPath = dir + '/' + px;
  };
  scan(j30);                              // planlab set (on this machine: macOS ._ resource-fork stubs only)
  if (!smPath) scan(ROOT + 'psplib/j30.sm'); // fallback: plain PSPLIB copy of the same instances
  if (!smPath) console.log('SKIP  no .sm found under ' + j30);
  else {
    const smText = readFileSync(smPath, 'latin1');
    const sm = E.parseSM(smText);
    const pSM = E.buildFromSMText(smText, smPath.split('/').pop());
    let xerText;
    if (xerPath) { xerText = readXER(xerPath); info('using paired XER ' + xerPath.split('/').pop()); }
    else {
      // no .xer pair shipped in this set → the XER under test is our own export of the .sm (day 0 = 2024-01-01, 8h days)
      xerText = projectToXER(pSM, E.solveCPM(pSM), { start: '2024-01-01' });
      info('no .xer pair in the set → XER generated from ' + smPath.split('/').pop() + ' via projectToXER (task_code = "J<jobnr>")');
    }
    const { project: pX, meta } = xerToProject(xerText);
    // task_code → job number: 'J12' (our export) or trailing integer of the code
    const jobOf = (id) => { const m = String(id).match(/(\d+)\s*$/); return m ? parseInt(m[1], 10) : NaN; };
    const codes = pX.activities.map(a => a.id);
    info('task_code sample: ' + codes.slice(0, 4).join(', ') + ' … ' + codes.slice(-2).join(', ') + ' → job number = trailing integer');
    ok(pX.activities.length === sm.nJobs, 'job count ' + pX.activities.length + ' == parseSM ' + sm.nJobs);
    const dursX = Object.fromEntries(pX.activities.map(a => [jobOf(a.id), a.dur]));
    const durMis = Object.entries(sm.jobs).filter(([j, [d]]) => dursX[j] !== d).length;
    ok(durMis === 0, 'durations match parseSM (' + durMis + ' mismatches)');
    const predSM = new Set(); for (const [j, [, succs]] of Object.entries(sm.jobs)) for (const s of succs) predSM.add(j + '>' + s);
    const predX = new Set(); for (const a of pX.activities) for (const p of a.preds) predX.add(jobOf(p.id) + '>' + jobOf(a.id));
    const missing = [...predSM].filter(k => !predX.has(k)).length, extra = [...predX].filter(k => !predSM.has(k)).length;
    ok(missing === 0 && extra === 0, 'precedence set identical (' + predSM.size + ' arcs; missing ' + missing + ', extra ' + extra + ')');
    const cA = E.solveCPM(pSM), cB = E.solveCPM(pX);
    ok(cA.ok && cB.ok && cA.makespan === cB.makespan, 'solveCPM makespan .sm ' + cA.makespan + ' == .xer ' + cB.makespan);
    if (/j301_1\.sm$/i.test(smPath)) ok(cB.makespan === 38, 'j301_1 via XER: CPM 38 (engine invariant refCPM)');
    const rt = roundTrip(xerText);
    ok(rt.ok, 'round-trip 0 mismatches ' + JSON.stringify(rt.mismatches));
    measured.push('j30 ' + smPath.split('/').pop() + ': ' + sm.nJobs + ' jobs, ' + predSM.size + ' arcs, CPM ' + cA.makespan + ' == ' + cB.makespan + (xerPath ? ' (paired XER)' : ' (XER generated from .sm)'));
    info('calendars: ' + meta.calendars.map(c => c.name + '=' + c.hoursPerDay + 'h').join(' | '));
  }
}

// ---------------------------------------------------------------- fixture 3
console.log('\n— fixture 3: offshore client schedules (confidential — counts only) —');
for (const [key, path] of [['Client A', FIX.clientA], ['Client B', FIX.clientB], ['Client C', FIX.clientC]]) {
  console.log('  · ' + key);
  if (!existsSync(path)) { console.log('SKIP  missing ' + path); continue; }
  let text, px, project, meta;
  try { text = readXER(path); px = parseXER(text); ({ project, meta } = xerToProject(px)); }
  catch (e) { ok(false, key + ' import threw: ' + e.message); continue; }
  ok(true, key + ' parsed without throwing (ERMHDR ' + px.header.version + ', ' + Object.keys(px.tables).length + ' tables)');
  const nTask = px.tables.TASK.rows.filter(t => t.proj_id === meta.projId).length;
  ok(project.activities.length === nTask, key + ' task count == TASK rows (' + nTask + ')');
  const nPred = px.tables.TASKPRED.rows.filter(p => meta.taskIdMap[p.task_id]).length;
  const nl = project.activities.reduce((s, a) => s + a.preds.length, 0);
  ok(meta.tasks.unresolvedLinks === 0 && nl + meta.tasks.externalLinks + meta.tasks.duplicateLinks === nPred, key + ' every TASKPRED resolved (' + nPred + ' rows → ' + nl + ' links; unresolved ' + meta.tasks.unresolvedLinks + ', external ' + meta.tasks.externalLinks + ', duplicate ' + meta.tasks.duplicateLinks + ')');
  info('first ids: ' + project.activities.slice(0, 3).map(a => a.id).join(', '));
  info('calendars hoursPerDay: ' + meta.calendars.filter(c => c.used).map(c => c.p6Id + '=' + c.hoursPerDay + 'h(' + c.week.join('') + ',exc ' + c.exceptionsCount + ')').join(' '));
  info('status: ' + JSON.stringify(meta.tasks.byStatus) + ' types: ' + JSON.stringify(meta.tasks.byType) + ' constraints: ' + meta.constraints.length + ' wbs nodes: ' + meta.wbs.length);
  info('dataDate ' + meta.dataDate + ' planStart ' + meta.planStart + ' day0 ' + meta.day0 + ' lag calendar rule ' + meta.lagCalendarRule);
  const t0 = Date.now();
  const cpm = E.solveCPM(project);
  ok(cpm.ok, key + ' solveCPM ok in ' + (Date.now() - t0) + ' ms, makespan ' + cpm.makespan + ' d');
  if (cpm.ok) {
    const legacy = xerToProject(px, { day0From: 'dataDate' }); // pre-extension behaviour: day 0 = data date, logic-only CPM
    const cmp = compareP6(project, meta, cpm, legacy);
    info(cmp.text);
    for (const r of cmp.reasons) info('  reason: ' + r);
    if (cmp.top10.length) { info('  top residual root deviations (ids only):'); for (const r of cmp.top10) info('    ' + r); }
    measured.push(key + ': ' + cmp.short);
    if (SYNTHETIC) info('synthetic stand-in (no progress or constraints): the data-date gain checks run on the real client files');
    else {
      ok(cmp.after.pct > cmp.before.pct + 20, key + ' ES±1d match on not-started activities improves by >20 pts (' + cmp.before.pct + '% → ' + cmp.after.pct + '%)');
      ok(cmp.afterAll.pct > cmp.beforeAll.pct, key + ' overall ES±1d match improves (' + cmp.beforeAll.pct + '% → ' + cmp.afterAll.pct + '%)');
    }
    ok(Math.abs(cmp.oursFromDD - cmp.p6Makespan) <= 3, key + ' makespan from data date within 3 d of P6 (ours ' + cmp.oursFromDD + ' vs P6 ' + cmp.p6Makespan + ' cd)');
    const nStat = project.activities.filter(a => a.status).length, nCstr = project.activities.filter(a => a.cstr).length, nLoe = project.activities.filter(a => a.kind === 'LOE').length;
    const exc = Object.values(project.calendars).reduce((s, c) => s + ((c.exceptions || []).length + (c.workExceptions || []).length), 0);
    ok(nStat === (meta.tasks.byStatus.TK_Active || 0) + (meta.tasks.byStatus.TK_Complete || 0) && nCstr === meta.constraints.filter(c => !c.secondary).length && nLoe === (meta.tasks.byType.TT_LOE || 0), key + ' mapping counts: status ' + nStat + ', constraints ' + nCstr + ', LOE ' + nLoe + ', calendar exception days on grid ' + exc + ', violations ' + cmp.violations);
    ok(project.dataDate === meta.dataDateIdx && project.activities.every(a => a.status !== 'Complete' || (a.actFinish >= a.actStart)), key + ' project.dataDate = day ' + project.dataDate + ' (' + meta.dataDate + '), completed actuals ordered');
    const uncapped = { ...project, resources: project.resources.map(r => ({ ...r, cap: 9999 })) };
    const aud = E.auditSchedule(uncapped, E.airl(uncapped, E.makeOrder(uncapped, 'LST')));
    ok(aud.ok, key + ' AIRL (uncapped) placement passes audit (' + aud.checkedLinks + ' links' + (aud.ok ? '' : '; ' + aud.problems.slice(0, 2).join(' | ')) + ')');
  }
  if (key === 'Client A') {
    const rt = roundTrip(text);
    ok(rt.ok, key + ' round-trip 0 mismatches ' + JSON.stringify(rt.mismatches) + (rt.ok ? '' : ' ' + JSON.stringify(rt.details).slice(0, 400)));
  }
  info('warnings: ' + meta.warnings.slice(0, 6).join(' | '));
}

// ---------------------------------------------------------------- P6 vs ours
// "before" = the same project with every P6 extension stripped (plain weekly
// calendars, no constraints, no status/actuals, no LOE, day 0 forward pass) —
// what the engine did before calendar exceptions / constraints / progress landed.
function stripP6(project) {
  const calendars = {};
  for (const [k, c] of Object.entries(project.calendars)) calendars[k] = Object.assign(E.makeCalendar(c.id, c.name, c.week, c.day0, c.horizon), { hoursPerDay: c.hoursPerDay, p6Id: c.p6Id });
  const activities = project.activities.map(a => { const { status, actStart, actFinish, remain, cstr, cstr2, kind, ...rest } = a; return rest; });
  const { dataDate, ...rest } = project;
  return { ...rest, calendars, activities };
}
function matchStats(project, meta, cpm, filter) {
  const p6 = meta.p6Dates;
  let n = 0, hit = 0, hit3 = 0, sumAbs = 0;
  for (const a of project.activities) {
    const es = p6[a.id].ESd; if (es == null || !filter(a)) continue;
    n++;
    // P6 exports early_start_date of an in-progress activity as the REMAINING early start (≥ data date) → compare with our RS
    const ours = a.status === 'Active' && cpm.RS ? cpm.RS[a.id] : cpm.ES[a.id];
    const d = ours - es; sumAbs += Math.abs(d);
    if (Math.abs(d) <= 1) hit++; if (Math.abs(d) <= 3) hit3++;
  }
  return { n, hit, hit3, pct: n ? +(100 * hit / n).toFixed(1) : 0, pct3: n ? +(100 * hit3 / n).toFixed(1) : 0, mean: n ? +(sumAbs / n).toFixed(2) : 0 };
}
function compareP6(project, meta, cpm, legacy = null) {
  const p6 = meta.p6Dates;
  const DD = meta.dataDateIdx || 0;
  const pMax = Math.max(...project.activities.map(a => p6[a.id].EFd ?? -1));
  const p6Makespan = pMax - DD; // calendar days from the data date to max early_end
  const oursFromDD = cpm.makespan - DD;
  const notStarted = (a) => !a.status && a.kind !== 'LOE';
  const after = matchStats(project, meta, cpm, notStarted);
  // "all" = not-started + in-progress (remaining start). Completed activities are excluded: P6 stamps
  // their early_start_date with the data date, which is not a schedule result.
  const allButComplete = (a) => a.status !== 'Complete';
  const afterAll = matchStats(project, meta, cpm, allButComplete);
  const plain = stripP6(legacy ? legacy.project : project), metaB = legacy ? legacy.meta : meta;
  const cpm0 = E.solveCPM(plain);
  const before = matchStats(plain, metaB, cpm0, notStarted);
  const beforeAll = matchStats(plain, metaB, cpm0, allButComplete);
  // residual analysis: deviating not-started activities whose predecessors all match (root causes)
  const byId = Object.fromEntries(project.activities.map(a => [a.id, a]));
  const dev = (id) => (p6[id] && p6[id].ESd != null ? cpm.ES[id] - p6[id].ESd : 0);
  const residual = project.activities.filter(a => notStarted(a) && p6[a.id].ESd != null && Math.abs(dev(a.id)) > 1);
  const roots = residual.filter(a => a.preds.every(p => !byId[p.id] || Math.abs(dev(p.id)) <= 1));
  const cause = (a) => {
    const cal = project.calendars[a.cal || project.defaultCal];
    const bits = [];
    if (a.cstr) bits.push(a.cstr.p6 || a.cstr.type);
    bits.push(cal.hoursPerDay + 'h');
    if (!a.preds.length) bits.push('no preds');
    if (a.preds.some(p => p.lag)) bits.push('lag');
    if (a.preds.some(p => (p.type || 'FS') !== 'FS')) bits.push(a.preds.filter(p => p.type !== 'FS').map(p => p.type).join('/'));
    if (a.preds.some(p => byId[p.id] && byId[p.id].status)) bits.push('progressed pred');
    if (a.preds.some(p => byId[p.id] && byId[p.id].kind === 'LOE')) bits.push('LOE pred');
    if (a.preds.some(p => byId[p.id] && byId[p.id].cal !== a.cal)) bits.push('cross-cal');
    return bits.join(' ');
  };
  const causeCount = {};
  for (const a of roots) { const k = cause(a); causeCount[k] = (causeCount[k] || 0) + 1; }
  const topCauses = Object.entries(causeCount).sort((x, y) => y[1] - x[1]).slice(0, 8);
  const top10 = roots.slice().sort((x, y) => Math.abs(dev(y.id)) - Math.abs(dev(x.id))).slice(0, 10)
    .map(a => `${a.id}: Δ${dev(a.id) > 0 ? '+' : ''}${dev(a.id)} d (ours ${cpm.ES[a.id]}, P6 ${p6[a.id].ESd}) dur ${a.dur} ${cause(a)} P6 TF ${p6[a.id].TF_days}${p6[a.id].driving ? ' driving' : ''}`);
  const reasons = [];
  if (residual.length) reasons.push(`${residual.length} not-started activities still off by >1 d; ${roots.length} of them are root deviations (all predecessors match) — the rest inherit a root's offset (P6 schedules to the hour on 22/24 h calendars, so ±1 d rounding drift compounds along chains)`);
  for (const [k, v] of topCauses) reasons.push(`root cause ${v}×: ${k}`);
  const leads = project.activities.reduce((s, a) => s + a.preds.filter(p => p.lag < 0).length, 0);
  if (leads) reasons.push(leads + ' negative lags (leads) — advanceWork() with negative lag vs P6 lead handling');
  if (meta.tasks.externalLinks) reasons.push(meta.tasks.externalLinks + ' inter-project links dropped');
  const fmt = (s) => `${s.pct}% (${s.hit}/${s.n}), ±3 d ${s.pct3}%, mean |ΔES| ${s.mean} d`;
  const text = `P6 vs ours: P6 makespan (max early_end − data date) ${p6Makespan} cd; ours ${oursFromDD} d from the data date (${cpm.makespan} d from day 0, ${cpm.makespanWd} wd on default cal); ` +
    `ES within ±1 d — not-started: BEFORE ${fmt(before)} → AFTER ${fmt(after)}; not-started + in-progress (remaining start): BEFORE ${beforeAll.pct}% → AFTER ${afterAll.pct}% (${afterAll.hit}/${afterAll.n})`;
  return { text, reasons, top10, before, after, beforeAll, afterAll, p6Makespan, oursFromDD, violations: cpm.violations.length,
    short: `P6 ${p6Makespan} cd vs ours ${oursFromDD} d; ES±1d not-started ${before.pct}% → ${after.pct}% (n=${after.n}), all ${beforeAll.pct}% → ${afterAll.pct}%` };
}

// Accelerated write-back round trip (F44): a crash plan patched into an XER with a lag and a constraint re-imports
// with the same logic, lags, constraints and statuses, and only the planned activities shorter by the planned days.
{
  const { DEMO, demoInputs } = await import('../src/analysis/timecost/demo.js');
  const { crashModel } = await import('../src/analysis/timecost/crash.js');
  const { accelPlan, planCuts, patchXER } = await import('../src/analysis/timecost/accel.js');
  const { diffProjects } = await import('../src/io/xer.js');
  const P = DEMO.project, m = crashModel(P, demoInputs(), { normalDirect: null, coverage: 'none' });
  const st = m.step(m.step(m.start()));
  const cuts = planCuts(accelPlan(P, st.cuts));
  const NL = String.fromCharCode(10), TAB = String.fromCharCode(9);
  const ls = projectToXER(P, E.solveCPM(P), { start: DEMO.day0 }).split(NL); let inTask = false, first = true;
  for (let i = 0; i < ls.length; i++) {
    if (ls[i].startsWith('%T')) inTask = ls[i].slice(3).trim() === 'TASK';
    else if (inTask && ls[i].startsWith('%F')) ls[i] += TAB + 'cstr_type' + TAB + 'cstr_date';
    else if (inTask && ls[i].startsWith('%R')) { ls[i] += first ? TAB + 'CS_MSOA' + TAB + '2024-10-21 08:00' : TAB + TAB; first = false; }
  }
  const x = ls.join(NL), out = patchXER(x, cuts);
  const A = xerToProject(x).project, B = xerToProject(out.text).project, d = diffProjects(A, B);
  const rem = (p, id) => { const a = p.activities.find(z => z.id === id); return a.status === 'Active' ? a.remain : a.dur; };
  ok(d.mismatches.links === 0 && d.mismatches.lags === 0 && d.mismatches.activities === 0 && d.mismatches.wbs === 0, 'accelerated XER round trip: same relationships, lags, activities and WBS');
  ok(A.activities.some(a => a.cstr) && JSON.stringify(A.activities.map(a => [a.cstr || null, a.status || null])) === JSON.stringify(B.activities.map(a => [a.cstr || null, a.status || null])), 'accelerated XER round trip: constraints and statuses unchanged');
  ok(Object.keys(cuts).length > 0 && out.patched === Object.keys(cuts).length && A.activities.every(a => rem(B, a.id) === rem(A, a.id) - (cuts[a.id] || 0)), 'accelerated XER round trip: only planned activities shorter, by exactly the planned days (' + Object.keys(cuts).length + ')');
  ok(out.check.ok, 'accelerated XER round trip: self-check passes');
}

// ---------------------------------------------------------------- version round trips (F03 fidelity)
// Each kind of saved version is exported and re-imported; every activity must come back the same.
console.log('\n— version round trips: in progress, complete, hour durations, calendar exceptions, proposal-built —');
{
  const { proposeCleanse, applyProposals } = await import('../src/analysis/quality/cleanse.js');
  const base = E.buildConstruction();
  const clone = (p) => ({ ...p, calendars: { ...p.calendars }, activities: p.activities.map(a => ({ ...a, preds: (a.preds || []).map(x => ({ ...x })) })) });
  const pick = (p) => p.activities.map(a => [a.id, a.status || 'NotStart', a.actStart ?? '', a.actFinish ?? '', a.remain ?? '', a.dur].join(',')).join('|');
  const trip = (p, opts = {}) => { const x = projectToXER(p, E.solveCPM(p), { start: '2024-07-15', ...opts }); return { x, back: xerToProject(x) }; };
  const days = (p) => { const c = E.solveCPM(p); return c.makespan; };

  // in progress + complete: statuses, actual start and finish, remaining duration and data date
  const prog = clone(base); prog.dataDate = 12;
  const [a1, a2, a3] = prog.activities;
  Object.assign(a1, { status: 'Complete', actStart: 0, actFinish: 0 });
  Object.assign(a2, { status: 'Complete', actStart: 0, actFinish: 5 });
  Object.assign(a3, { status: 'Active', actStart: 5, remain: 2 });
  const P = trip(prog);
  ok(pick(P.back.project) === pick(prog), 'in-progress version: status, actuals and remaining duration identical after re-import');
  ok(P.back.project.activities.filter(a => a.status === 'Complete').map(a => a.id).join() === 'A1,A2' && P.back.project.activities.find(a => a.id === 'A3').status === 'Active', 'complete and in-progress activities keep their status');
  ok(P.back.project.dataDate === 12, 'data date identical after re-import (' + P.back.project.dataDate + ')');
  const done = clone(base); done.dataDate = days(base) + 1;
  const cd = E.solveCPM(base);
  for (const a of done.activities) Object.assign(a, { status: 'Complete', actStart: cd.S[a.id], actFinish: cd.F[a.id] });
  const D = trip(done);
  ok(pick(D.back.project) === pick(done) && D.back.project.activities.every(a => a.status === 'Complete'), 'complete version: every activity comes back Complete with its actual dates');

  // calendar exceptions: a weekday holiday and a worked Saturday survive on the calendar
  const exc = clone(base), w = exc.calendars.wd5;
  exc.calendars.wd5 = Object.assign(E.makeCalendarWithExceptions(w.id, w.name, w.week, w.day0, w.horizon, [9], [12]), { exceptions: [9], workExceptions: [12] });
  const X = trip(exc);
  const bc = X.back.project.calendars[X.back.project.activities.find(a => a.id === 'A2').cal];
  ok(bc.isWork[9] === 0 && bc.isWork[12] === 1 && bc.isWork[8] === 1 && bc.isWork[13] === 0, 'calendar exceptions identical after re-import (holiday day 9, worked day 12)');
  ok(days(X.back.project) === days(exc), 'calendar-exception version: same project finish (' + days(exc) + ' d)');

  // hour durations: a 7.5 h task edited in the XER survives a re-export against its source file
  const T = '\t', R = String.fromCharCode(13) + String.fromCharCode(10);
  const lines = trip(base).x.split(R); let fields = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('%T')) fields = lines[i].slice(3).trim() === 'TASK' ? [] : null;
    else if (fields && lines[i].startsWith('%F')) fields = lines[i].split(T).slice(1);
    else if (fields && fields.length && lines[i].startsWith('%R')) {
      const v = lines[i].split(T).slice(1);
      if (v[fields.indexOf('task_code')] === 'A2') { v[fields.indexOf('target_drtn_hr_cnt')] = '7.5'; v[fields.indexOf('remain_drtn_hr_cnt')] = '7.5'; lines[i] = '%R' + T + v.join(T); }
    }
  }
  const hx = lines.join(R), H = xerToProject(hx);
  const hout = parseXER(projectToXER(H.project, null, { start: H.meta.day0, source: hx, taskIdMap: H.meta.taskIdMap }));
  const hrow = hout.tables.TASK.rows.find(r => r.task_code === 'A2');
  ok(hrow && hrow.target_drtn_hr_cnt === '7.5' && hrow.remain_drtn_hr_cnt === '7.5', 'hour-duration version: 7.5 h duration written back exactly (' + (hrow && hrow.target_drtn_hr_cnt) + ' h)');

  // proposal-built: cleanse proposals applied, one inserted activity and a bridged link
  const r = proposeCleanse(base, E.solveCPM(base), { startDate: '2024-07-15' });
  const built = clone(applyProposals(base, r.props).project);
  const tail = built.activities[built.activities.length - 1], prev = built.activities[built.activities.length - 2];
  built.activities.splice(built.activities.length - 1, 0, { id: 'NEW1', name: 'Inserted by proposal', dur: 3, preds: [{ id: prev.id, type: 'FS', lag: 0 }], req: {}, cal: prev.cal, wbs: prev.wbs || '' });
  tail.preds = [...tail.preds.filter(x => x.id !== prev.id), { id: 'NEW1', type: 'FS', lag: 0 }];
  const B = trip(built), dB = diffProjects(built, B.back.project);
  ok(dB.ok, 'proposal-built version: activities, durations and links identical after re-import ' + JSON.stringify(dB.mismatches));
  ok(B.back.project.activities.some(a => a.id === 'NEW1') && B.back.project.activities.find(a => a.id === tail.id).preds.some(x => x.id === 'NEW1'), 'inserted activity and its bridged link are in the export');
  ok(days(B.back.project) === days(built), 'proposal-built version: exported finish equals the SchedMate finish (' + days(built) + ' d)');
  ok(pick(base) === pick(E.buildConstruction()), 'export leaves the source version unchanged');
}

// ---------------------------------------------------------------- pre-export validator (F03)
console.log('\n— pre-export validator: fidelity warnings and blocking errors —');
{
  const { checkExport } = await import('../src/io/xerCheck.js');
  const base = E.buildConstruction();
  const c0 = checkExport(base);
  ok(c0.ok && c0.warnings.length === 0 && c0.carries.activities === base.activities.length && c0.carries.calendars === Object.keys(base.calendars).length, 'construction: no warnings, report lists activities / calendars / resources / links ' + JSON.stringify(c0.carries));
  const w = { ...base, activities: base.activities.map(a => ({ ...a, preds: (a.preds || []).map(p => ({ ...p })) })) };
  w.activities[2].preds[0].type = 'XX';
  w.activities[3].dur = 1.01;
  w.activities[4].preds.push({ id: 'GONE', type: 'FS', lag: 0 });
  w.activities[5].cal = 'nocal';
  w.activities[6].req = { NOPE: 1 };
  const cw = checkExport(w), byCode = Object.fromEntries(cw.warnings.map(x => [x.code, x.ids.join()]));
  ok(cw.ok && byCode['link-type'] === 'A3' && byCode['sub-hour'] === 'A4' && byCode['dangling-link'] === 'A5' && byCode['missing-calendar'] === 'A6' && byCode['missing-resource'] === 'A7', 'each lossy value is a named warning with the affected activity IDs ' + JSON.stringify(byCode));
  ok(cw.warnings.every(x => x.text.includes(x.ids[0])), 'warning text names the activities');
  const loop = { ...w, activities: w.activities.map(a => a.id === 'A2' ? { ...a, preds: [...a.preds, { id: 'A3', type: 'FS', lag: 0 }] } : a) };
  const cl = checkExport(loop);
  ok(!cl.ok && cl.errors.some(e => e.code === 'loop' && e.ids.includes('A2')), 'a loop is a blocking error');
  const dup = { ...base, activities: [...base.activities, { ...base.activities[1] }] };
  ok(!checkExport(dup).ok && checkExport(dup).errors[0].code === 'duplicate-id' && checkExport(dup).errors[0].ids.join() === 'A2', 'duplicate activity IDs block the export');
  ok(checkExport({ activities: [], calendars: {} }).errors[0].code === 'no-activities', 'an empty version blocks the export');
  ok(JSON.stringify(E.buildConstruction().activities) === JSON.stringify(base.activities), 'the validator never changes the version');
}

// ---------------------------------------------------------------- export a stored version (F03)
console.log('\n— export from a stored project version —');
{
  const { exportVersionXER } = await import('../src/io/xerExport.js');
  const { createStore } = await import('../src/projects/store.js');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const base = E.buildConstruction();
  const pr = await store.createProject({ code: 'RVD', name: 'Riverside', project: base, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  const prog = { ...base, dataDate: 12, activities: base.activities.map(a => ({ ...a })) };
  Object.assign(prog.activities[0], { status: 'Complete', actStart: 0, actFinish: 0 });
  Object.assign(prog.activities[1], { status: 'Complete', actStart: 0, actFinish: 5 });
  Object.assign(prog.activities[2], { status: 'Active', actStart: 5, remain: 2 });
  const v7 = await store.saveVersion(pr.cutoffs[0].id, { project: prog, startDate: '2024-07-15', cutoff_date: '2024-07-27', label: 'Update 7' });
  const before = JSON.stringify((await store.loadVersion(v7.id)).project.activities);
  const out = await exportVersionXER(E, store, v7.id);
  ok(out.name === 'RVD_Update-7_2024-07-27.xer', 'file name carries project code, version label and data date (' + out.name + ')');
  const back = xerToProject(out.text).project, t = parseXER(out.text).tables.TASK.rows;
  const st = id => t.find(r => r.task_code === id);
  ok(st('A1').status_code === 'TK_Complete' && st('A2').status_code === 'TK_Complete' && st('A3').status_code === 'TK_Active' && st('A4').status_code === 'TK_NotStart', 'TASK status written from the stored version');
  ok(st('A3').act_start_date && !st('A3').act_end_date && +st('A3').remain_drtn_hr_cnt === 16 && st('A2').act_end_date, 'actual start / finish and remaining hours written');
  ok(back.dataDate === 12 && back.activities.slice(0, 3).map(a => [a.status, a.actStart, a.actFinish ?? '', a.remain ?? ''].join()).join('|') === 'Complete,0,0,|Complete,0,5,|Active,5,,2', 'stored version re-imports with the same progress and data date');
  ok(out.check.ok && out.check.carries.activities === base.activities.length, 'export carries the pre-export check');
  ok(JSON.stringify((await store.loadVersion(v7.id)).project.activities) === before, 'exporting never changes the stored version');
}

// ---------------------------------------------------------------- revision provenance (F03)
console.log('\n— revision provenance: stable IDs, bridged links, change note —');
{
  const { exportVersionXER } = await import('../src/io/xerExport.js');
  const { createStore } = await import('../src/projects/store.js');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const base = E.buildConstruction();
  const pr = await store.createProject({ code: 'RVD', name: 'Riverside', project: base, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  // remove an activity that has both predecessors and successors, bridge its links, insert one, shorten one
  const X = base.activities.find(a => a.preds.length && base.activities.some(s => s.preds.some(p => p.id === a.id)));
  const rev = { ...base, activities: base.activities.filter(a => a.id !== X.id).map(a => ({ ...a, preds: a.preds.some(p => p.id === X.id) ? [...a.preds.filter(p => p.id !== X.id), ...X.preds.map(p => ({ ...p }))] : a.preds.map(p => ({ ...p })) })) };
  const last = rev.activities[rev.activities.length - 1];
  rev.activities.splice(rev.activities.length - 1, 0, { id: 'NEW1', name: 'Inserted', dur: 2, preds: [{ id: rev.activities[rev.activities.length - 2].id, type: 'FS', lag: 0 }], req: {}, cal: 'wd5', wbs: '' });
  last.preds = [...last.preds, { id: 'NEW1', type: 'FS', lag: 0 }];
  rev.activities.find(a => a.id === 'A3').dur = 4;
  const v1 = await exportVersionXER(E, store, pr.cutoffs[0].id);
  const v2c = await store.saveVersion(pr.cutoffs[0].id, { project: rev, startDate: '2024-07-15', cutoff_date: '2024-07-22', label: 'Update 2' });
  const v2 = await exportVersionXER(E, store, v2c.id);
  const T1 = parseXER(v1.text).tables, T2 = parseXER(v2.text).tables;
  const tid = (T, code) => (T.TASK.rows.find(r => r.task_code === code) || {}).task_id;
  ok(rev.activities.filter(a => a.id !== 'NEW1').every(a => tid(T2, a.id) === tid(T1, a.id)), 'every surviving activity keeps its task_id from the previous version');
  ok(!T1.TASK.rows.some(r => r.task_id === tid(T2, 'NEW1')) && new Set(T2.TASK.rows.map(r => r.task_id)).size === T2.TASK.rows.length, 'the inserted activity gets a new, unique task_id');
  const P = v2.provenance;
  ok(P.inserted.join() === 'NEW1' && P.removed.join() === X.id && P.durations.some(d => d.id === 'A3' && d.after === 4), 'provenance lists inserted, removed and re-timed activities');
  ok(P.bridged.length > 0 && P.bridged.every(b => b.removed === X.id && T2.TASKPRED.rows.some(r => r.pred_task_id === tid(T2, b.from) && r.task_id === tid(T2, b.to))), 'bridged links across the removed activity are in TASKPRED (' + P.bridged.map(b => b.from + '→' + b.to).join(', ') + ')');
  const memo = (T2.WBSMEMO || { rows: [] }).rows[0];
  ok(memo && T2.MEMOTYPE.rows[0].memo_type === 'Revision note' && memo.wbs_id === T2.PROJWBS.rows.find(w => w.proj_node_flag === 'Y').wbs_id && memo.wbs_memo === v2.note, 'change note written as the project notebook "Revision note"');
  ok(/^Update 2 from Update 1\./.test(v2.note) && v2.note.includes('Inserted (1): NEW1') && v2.note.includes('across ' + X.id), 'change note names the source version, inserted activity and bridged links: ' + v2.note.slice(0, 90));
  const back = xerToProject(v2.text).project;
  ok(diffProjects(rev, back).ok && E.solveCPM(back).makespan === E.solveCPM(rev).makespan, 'renumbered export re-imports with the same activities, links and finish');
  ok(v1.provenance === null && !parseXER(v1.text).tables.WBSMEMO, 'the first version has no provenance note');
}

// ---------------------------------------------------------------- Export to P6 dialog (F03)
console.log('\n— Export to P6 dialog —');
{
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.xer-dlg-'));
  const fwd = (p) => JSON.stringify(join(here, p).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Dialog, MOCK_EXPORT } from ${fwd('../src/views/ExportP6Dialog.jsx')};
export { setLocale, loadTable } from ${fwd('../src/i18n/index.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const html = (props) => M.renderToString(M.createElement(M.Dialog, props)).replace(/<!-- -->/g, '');
  M.setLocale('en');
  const h = html(M.MOCK_EXPORT);
  ok(h.includes('Export to P6') && h.includes('xer-export-format') && h.includes('P6 XML (.xml)') && h.includes('Update 7 · 2024-10-14') && h.includes('RVD_Update-7_2024-10-14.xer'), 'mock dialog: version picker and file name with code, version label and data date');
  ok(h.includes('<option value="msp">MS Project XML (.xml)</option>'), 'WP2: the Export to P6 dialog offers MS Project XML as a third format');
  ok(h.includes('30 activities · 41 links · 2 calendars · 6 resources'), 'mock dialog: report lists what the file carries');
  ok(h.includes('data-testid="xer-warning-link-type"') && h.includes('data-testid="xer-warning-sub-hour"') && h.includes('A14, A17') && h.includes('Continue and download') && h.includes('Cancel'), 'mock dialog: named warnings with activity IDs, Cancel or Continue');
  const blocked = html({ ...M.MOCK_EXPORT, report: { ...M.MOCK_EXPORT.report, check: { ...M.MOCK_EXPORT.report.check, errors: [{ code: 'loop', ids: ['A12', 'A14', 'A17'], text: '' }] } } });
  ok(blocked.includes('xer-error-loop') && blocked.includes('Fix the errors first') && /data-testid="xer-export-go" disabled/.test(blocked), 'a blocking error disables the export');
  ok(html({ ...M.MOCK_EXPORT, report: null }).includes('xer-export-loading'), 'loading state while the version is checked');
  { // AUD2: pre-export strict DCMA 14 on the demo (no baseline): #11 / #13 / #14 listed N/A with the reason, never in the pass count
    const { preExportDcma } = await import('../src/analysis/quality/preExport.js');
    const demo = E.buildConstruction(), dc = preExportDcma(demo, E.solveCPM(demo)), graded = dc.scored.filter(r => r.status !== 'info');
    const hd = html({ ...M.MOCK_EXPORT, dcma: dc });
    ok(hd.includes('DCMA 14 BEFORE EXPORT · ' + graded.filter(r => r.status === 'pass').length + ' / ' + graded.length + ' SCORED CHECKS PASS') && /xer-export-dcma-na[^]*#11 [^]*no baseline/.test(hd) && hd.includes('#3 Lags'), 'export dialog: pre-export DCMA 14, fails named, N/A with the reason');
    ok(!html(M.MOCK_EXPORT).includes('xer-export-dcma'), 'no DCMA block before the check has run');
  }
  await M.loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
  M.setLocale('id');
  const hi = html(M.MOCK_EXPORT);
  ok(hi.includes('Ekspor ke P6') && hi.includes('Format') && hi.includes('Lanjutkan dan unduh') && hi.includes('30 aktivitas'), 'dialog renders in Indonesian');
  M.setLocale('en');
}

// ---------------------------------------------------------------- dialog wired to the real exporter (F03)
console.log('\n— Export dialog wired to the exporter and validator —');
{
  const { readFileSync: rf } = await import('node:fs');
  const app = appSource();
  ok(/exportVersionP6XML : fmt === 'msp' \? exportVersionMSP : exportVersionXER\)\(this\.E, this\.projApi, cid, \{ res \}\)/.test(app) && /<ExportP6Dialog \{\.\.\.this\.state\.xerDlg\} onSelect=\{this\.xerSelect\}/.test(app), 'App runs exportVersionXER for the version picked in the dialog');
  ok(/key: 'xer', label: 'Classic Layout \.xer', onClick: \(\) => this\.openXerDialog\(\)/.test(app) && /if \(!p \|\| !this\.projApi\) \{ this\.onExportXER\(format\); return; \}/.test(app), 'Gantt export menu opens the dialog; with no saved project it downloads the open schedule');
  ok(/this\.downloadText\(r\.name, r\.text, r\.name\.endsWith\('\.xml'\) \? 'application\/xml' : 'application\/octet-stream'\)/.test(app) && /if \(!r \|\| !r\.text\) return;/.test(app), 'Continue downloads the checked file; a blocked version has no file to download');
  // the dialog renders a real exportVersionXER report
  const { exportVersionXER } = await import('../src/io/xerExport.js');
  const { createStore } = await import('../src/projects/store.js');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const base = E.buildConstruction();
  const bad = { ...base, activities: base.activities.map((a, i) => (i === 3 ? { ...a, dur: 1.01 } : a)) };
  const pr = await store.createProject({ code: 'RVD', name: 'Riverside', project: bad, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  const rep = await exportVersionXER(E, store, pr.cutoffs[0].id);
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.xer-dlg-'));
  const fwd = (p) => JSON.stringify(join(here, p).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Dialog } from ${fwd('../src/views/ExportP6Dialog.jsx')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const h = M.renderToString(M.createElement(M.Dialog, { versions: [{ id: pr.cutoffs[0].id, label: 'Update 1', dataDate: '2024-07-15' }], selected: pr.cutoffs[0].id, report: rep })).replace(/<!-- -->/g, '');
  ok(h.includes(rep.name) && h.includes('xer-warning-sub-hour') && h.includes('A4') && h.includes('30 activities'), 'dialog shows the real report: file name, sub-hour warning on A4, carried counts');
}

// ---------------------------------------------------------------- export entry points (F03)
console.log('\n— Export to P6 entry points —');
{
  const { readFileSync: rf } = await import('node:fs');
  const app = appSource(), tabSrc = rf(new URL('../src/projects/ProjectsTab.jsx', import.meta.url), 'utf8');
  ok(/data-testid="version-export-xer"[^\n]*onClick=\{\(\) => pv\.exportXer\(sel\.cutoff\.id, sel\.project\.id\)\}/.test(tabSrc), 'Projects version row: Export to P6 opens the dialog on the selected version');
  ok(/data-testid="picker-export-xer"[\s\S]*?onClick=\{\(\) => pv\.exportXer\(c\.id, p\.id\)\}/.test(tabSrc), 'version picker: Export to P6 opens the dialog on the open version');
  ok(/exportXer: \(cid, projectId\) => this\.openXerDialog\(cid, projectId\)/.test(app) && /onClick: \(\) => this\.openXerDialog\(\)/.test(app), 'both entries and the Gantt export menu route to the same dialog');
}

// ---------------------------------------------------------------- round-trip check screen (F03)
console.log('\n— round-trip check screen —');
{
  const { build } = await import('esbuild');
  const { mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join, dirname } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const here = dirname(fileURLToPath(import.meta.url));
  const tmp = mkdtempSync(join(here, '../node_modules/.xer-rt-'));
  const fwd = (p) => JSON.stringify(join(here, p).split(String.fromCharCode(92)).join('/'));
  writeFileSync(join(tmp, 'entry.jsx'), `export { default as Check, MOCK_ROUNDTRIP } from ${fwd('../src/views/RoundTripCheck.jsx')};
export { setLocale, loadTable } from ${fwd('../src/i18n/index.js')};
export { renderToString } from 'react-dom/server';
export { createElement } from 'react';`);
  const out = join(tmp, 'bundle.mjs');
  await build({ entryPoints: [join(tmp, 'entry.jsx')], bundle: true, format: 'esm', platform: 'node', outfile: out, jsx: 'automatic', loader: { '.js': 'jsx' }, external: ['react', 'react/*', 'react-dom', 'react-dom/*'], logLevel: 'error' });
  const M = await import(pathToFileURL(out).href);
  rmSync(tmp, { recursive: true, force: true });
  const html = (result) => M.renderToString(M.createElement(M.Check, { result })).replace(/<!-- -->/g, '');
  M.setLocale('en');
  const ok0 = html(M.MOCK_ROUNDTRIP.ok), d = html(M.MOCK_ROUNDTRIP.diff), u = html(M.MOCK_ROUNDTRIP.unreadable);
  ok(ok0.includes('roundtrip-ok') && ok0.includes('zero differences') && !ok0.includes('roundtrip-row'), 'success state: zero differences, no rows');
  ok(d.includes('roundtrip-diff') && (d.match(/roundtrip-row/g) || []).length === 3 && d.includes('A17') && d.includes('EXPORTED FILE'), 'differences state: one row per difference, version vs exported file');
  ok(u.includes('roundtrip-unreadable') && u.includes('could not be read back') && u.includes('missing ERMHDR'), 'unreadable-file state names the reason');
  await M.loadTable('id'); // the Indonesian table loads on demand (bundle plan step 2)
  M.setLocale('id');
  ok(html(M.MOCK_ROUNDTRIP.diff).includes('BERKAS EKSPOR') && html(M.MOCK_ROUNDTRIP.ok).includes('tanpa perbedaan'), 'check screen renders in Indonesian');
  M.setLocale('en');
}

// ---------------------------------------------------------------- round-trip check wired (F03)
console.log('\n— round-trip check: re-import the exported file and diff it against the version —');
{
  const { exportVersionXER, roundTripCheck } = await import('../src/io/xerExport.js');
  const { createStore } = await import('../src/projects/store.js');
  const mem = () => { const m = new Map(); return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), key: i => [...m.keys()][i], get length() { return m.size; } }; };
  const store = createStore({ E, storage: mem(), fetchText: async () => '' });
  const base = E.buildConstruction(), w = base.calendars.wd5;
  const prog = { ...base, dataDate: 12, calendars: { ...base.calendars, wd5: Object.assign(E.makeCalendarWithExceptions(w.id, w.name, w.week, w.day0, w.horizon, [9], []), { exceptions: [9] }) }, activities: base.activities.map(a => ({ ...a })) };
  Object.assign(prog.activities[1], { status: 'Complete', actStart: 0, actFinish: 5 });
  Object.assign(prog.activities[2], { status: 'Active', actStart: 5, remain: 2 });
  const pr = await store.createProject({ code: 'RVD', name: 'Riverside', project: prog, startDate: '2024-07-15', cutoff_date: '2024-07-15' });
  const rep = await exportVersionXER(E, store, pr.cutoffs[0].id);
  const r0 = roundTripCheck(rep.project, rep.text);
  ok(r0.state === 'ok' && r0.rows.length === 0 && r0.checked === base.activities.length, 'exported version re-imports with zero differences (status, actuals, remaining, holiday, data date)');
  const tampered = rep.text.replace(/TK_Active/, 'TK_NotStart');
  const r1 = roundTripCheck(rep.project, tampered);
  ok(r1.state === 'diff' && r1.rows.some(r => r.id === 'A3' && r.field === 'status' && r.source === 'Active' && r.file === 'NotStart'), 'a changed file shows the difference row (A3 status Active → NotStart)');
  const r2 = roundTripCheck(rep.project, 'not a schedule');
  ok(r2.state === 'unreadable' && /ERMHDR/.test(r2.error), 'an unreadable file gives the unreadable state with the reason');
  const { exportVersionP6XML, xerToP6XML } = await import('../src/io/xerExport.js');
  const xrep = await exportVersionP6XML(E, store, pr.cutoffs[0].id);
  ok(xrep.name.endsWith('.xml') && /^<\?xml/.test(xrep.text) && xrep.check.warnings.every(w => w.code !== 'xml-cross-dates'), 'P6 XML export: .xml name, XML text, no cross-project warning without cross-project links');
  const rx = roundTripCheck(xrep.project, xrep.text);
  ok(rx.state === 'ok' && rx.rows.length === 0 && rx.checked === base.activities.length, 'P6 XML re-imports with zero differences (status, actuals, remaining, holiday, data date)');
  const { exportVersionMSP } = await import('../src/io/xerExport.js');
  const mrep = await exportVersionMSP(E, store, pr.cutoffs[0].id);
  ok(mrep.name.endsWith('-msp.xml') && /<Project xmlns="http:\/\/schemas.microsoft.com\/project"/.test(mrep.text) && mrep.check.errors.length === 0, 'MS Project XML export: -msp.xml name, MSPDI text, same blocking check as the .xer');
  const rm = roundTripCheck(mrep.project, mrep.text);
  ok(rm.state === 'ok' && rm.rows.length === 0 && rm.checked === base.activities.length, 'MS Project XML re-imports with zero differences (status, actuals, remaining, holiday, data date)' + (rm.rows.length ? ' · ' + JSON.stringify(rm.rows.slice(0, 3)) : ''));
  const px = parseXER(rep.text);
  px.tables.TASKPRED.fields.push('aref', 'arls'); px.tables.TASKPRED.rows[0].aref = '2024-08-01 08:00'; px.tables.TASKPRED.rows[1].arls = '2024-08-05 17:00';
  const { writeXER } = await import('../src/io/xer.js');
  const cross = xerToP6XML(writeXER(px)).crossDates;
  ok(cross.length === 2 && cross.every(c => /^A\d+$/.test(c)), 'cross-project link dates (aref / arls) are listed by activity ID for the export summary: ' + cross.join(', '));
  const { readFileSync: rf } = await import('node:fs');
  const app = appSource(), dlg = rf(new URL('../src/views/ExportP6Dialog.jsx', import.meta.url), 'utf8');
  ok(/check: roundTripCheck\(r\.project, r\.text, r\.plan\)/.test(app) && /onCheck=\{this\.xerRoundTrip\}/.test(app) && /<RoundTripCheck result=\{rt\} \/>/.test(dlg), 'dialog Check round trip runs roundTripCheck on the file it will download and shows the result');
}

// ---------------------------------------------------------------- WP2: import fidelity (synthetic files, no client data)
const T0 = (id, code, h, x = {}) => ({ id, code, h, ...x });
const MAINT = [T0(101, 'A', 16, { tgtS: '2025-01-06 08:00', tgtE: '2025-01-07 16:00' }), T0(102, 'B', 16, { tgtS: '2025-01-08 08:00', tgtE: '2025-01-09 16:00' })];
console.log('\n— WP2 1: contract finish for CPLI (PROJECT plan_end_date, else baseline / target finish) —');
{
  const dl = (x, o) => xerToProject(x, o);
  const a = dl(mkXer({ projects: [{ id: 1, name: 'P', planEnd: '2025-02-28 16:00', tasks: MAINT }], links: [[102, 101]] }));
  ok(a.project.deadlineWd === 40 && a.project.deadlineSource === 'plan_end' && a.meta.deadlineSource === 'plan_end' && a.meta.deadline.date === '2025-02-28' && a.meta.deadline.basis === 'plan_end_date', 'Must Finish By (plan_end_date) sets deadlineWd on the default calendar: 8 weeks = 40 wd, source plan_end');
  const cp = cpli(scheduleOf(a.project, E.solveCPM(a.project)));
  ok(cp && Number.isFinite(cp.value) && cp.value > 1, 'CPLI is computed against it (was n/c on every XER): ' + (cp && cp.value.toFixed(2)));
  const b = dl(mkXer({ projects: [{ id: 1, name: 'P', sumBase: 3, tasks: MAINT }, { id: 3, name: 'P-BL', flag: 'N', tasks: [T0(301, 'A', 16, { es: '2025-01-06 08:00', ef: '2025-01-07 16:00' }), T0(302, 'B', 16, { es: '2025-01-08 08:00', ef: '2025-02-14 16:00' })] }], links: [[102, 101]] }));
  ok(b.project.deadlineSource === 'baseline' && b.meta.deadline.basis === 'baseline project' && b.meta.deadline.date === '2025-02-14' && b.project.deadlineWd === 30 && b.meta.warnings.some(w => /CPLI is measured against the latest baseline project finish/.test(w)), 'no Must Finish By: the latest baseline-project finish is the contract finish (30 wd), and the import says so');
  const c = dl(mkXer({ projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]] }));
  ok(c.project.deadlineSource === 'baseline' && c.meta.deadline.basis === 'target (planned) dates' && c.meta.deadline.date === '2025-01-09' && c.project.deadlineWd === 4, 'no baseline project: the latest planned (target) finish is used');
  const d = dl(mkXer({ projects: [{ id: 1, name: 'P', tasks: [T0(101, 'A', 16), T0(102, 'B', 16)] }], links: [[102, 101]] }));
  ok(d.project.deadlineWd === null && d.project.deadlineSource === 'none' && d.meta.deadlineSource === 'none' && d.meta.deadline.wd === null, 'nothing to measure against: deadlineWd stays null, source none');
  ok(cpli(scheduleOf(d.project, E.solveCPM(d.project))) === null, 'CPLI stays n/c when the source is none');
  const e = dl(mkXer({ projects: [{ id: 1, name: 'P', planEnd: '2024-12-01 16:00', tasks: MAINT }], links: [[102, 101]] }));
  ok(e.project.deadlineSource === 'none' && e.meta.warnings.some(w => /before day 0/.test(w)), 'a Must Finish By before day 0 is ignored with a warning');
  // write-back: a must-finish date survives; the engine export no longer stamps the scheduled finish as a contract date
  const src = mkXer({ projects: [{ id: 1, name: 'P', planEnd: '2025-02-28 16:00', tasks: MAINT }], links: [[102, 101]] });
  const out = projectToXER(a.project, null, { start: a.meta.day0, source: src, taskIdMap: a.meta.taskIdMap }), back = xerToProject(out);
  ok(parseXER(out).tables.PROJECT.rows[0].plan_end_date === '2025-02-28 16:00' && back.project.deadlineWd === 40 && back.project.deadlineSource === 'plan_end', 'Must Finish By survives export and re-import (source stamp kept)');
  const out2 = projectToXER(a.project, null, { start: a.meta.day0 }), back2 = xerToProject(out2);
  ok(back2.project.deadlineWd === 40 && back2.meta.deadline.date === '2025-02-28', 'without the source file the date is rebuilt from deadlineWd (' + parseXER(out2).tables.PROJECT.rows[0].plan_end_date + ')');
  const cons = E.buildConstruction(), cc = E.solveCPM(cons), ce = xerToProject(projectToXER(cons, cc, { cpm: cc, start: '2024-07-15' }));
  ok(parseXER(projectToXER(cons, cc, { cpm: cc, start: '2024-07-15' })).tables.PROJECT.rows[0].plan_end_date === '' && ce.project.deadlineSource === 'none', 'an engine export leaves Must Finish By blank (the scheduled finish is not a contract date): CPLI is not faked to 1.00');
  ok(!/eot|register/i.test(JSON.stringify(a.meta.deadline)), 'the EoT register is never read here');
  // MS Project XML: FinishDate is the scheduled finish, not a must-finish
  const { mspxmlToProject } = await import('../src/io/mspxml.js');
  const m = mspxmlToProject('<?xml version="1.0"?><Project xmlns="http://schemas.microsoft.com/project"><Name>M</Name><StartDate>2025-01-06T08:00:00</StartDate><FinishDate>2025-02-28T17:00:00</FinishDate><MinutesPerDay>480</MinutesPerDay><CalendarUID>1</CalendarUID><Calendars><Calendar><UID>1</UID><Name>S</Name><IsBaseCalendar>1</IsBaseCalendar></Calendar></Calendars><Tasks><Task><UID>1</UID><ID>1</ID><Name>T</Name><OutlineLevel>1</OutlineLevel><WBS>1</WBS><Duration>PT16H0M0S</Duration></Task></Tasks></Project>');
  ok(m.project.deadlineSource === 'none' && m.project.deadlineWd === null, 'MSP XML FinishDate is not mistaken for a contract finish date');
}

console.log('\n— WP2 2: every SCHEDOPTIONS flag on project.schedOptions —');
{
  const so = { sched_retained_logic: 'N', sched_progress_override: 'Y', sched_float_type: 'FT_Smallest', sched_calendar_on_relationship_lag: 'rcal_24hr', sched_open_critical_flag: 'Y', sched_outer_depend_type: 'SD_Both', sched_use_project_end_date_for_float: 'Y', enable_multiple_longest_path_calc: 'Y', sched_lag_early_start_flag: 'Y', sched_use_expect_end_flag: 'Y' };
  const x = mkXer({ projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]], so });
  const r = xerToProject(x), o = r.project.schedOptions;
  ok(o.present && o.progressOverride === true && o.retainedLogic === false && o.progress === 'Progress override' && o.lagCalendar === 'rcal_24hr' && o.floatType === 'FT_Smallest' && o.openCritical === true && o.externalLinks === 'SD_Both' && o.useProjectEnd === true && o.multiPath === true && o.lagEarlyStart === true && o.useExpectEnd === true && o.criticalType === 'CT_TotFloat', 'all ten options read onto project.schedOptions: ' + JSON.stringify({ p: o.progress, l: o.lagCalendar, f: o.floatType, oc: o.openCritical, x: o.externalLinks, pe: o.useProjectEnd, mp: o.multiPath, le: o.lagEarlyStart, ee: o.useExpectEnd }));
  ok(r.meta.schedOptions.retainedLogic === false && r.meta.schedOptions.progressOverride === true && r.meta.schedOptions.lagEarlyStart === true && r.meta.schedOptions.useExpectEnd === true, 'meta.schedOptions keeps the fields forensics reads (now booleans)');
  const fo = optionsOf({ project: r.project });
  ok(fo && progressMode(fo) === 'Progress override', 'forensics reads project.schedOptions: ' + (fo && progressMode(fo)));
  const act = xerToProject(mkXer({ projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]], so: { sched_retained_logic: 'N' } })).project.schedOptions;
  ok(act.progress === 'Actual dates' && act.retainedLogic === false && act.progressOverride === false, 'retained logic off and no override reads as the Actual Dates mode');
  const none = xerToProject(mkXer({ projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]], so: null })), no = none.project.schedOptions;
  ok(no.present === false && no.retainedLogic === true && no.progressOverride === false && no.floatType === 'FT_FF' && no.lagCalendarApplied === 'rcal_Successor', 'a file without SCHEDOPTIONS: present false, P6 defaults, the importer\'s lag calendar named');
  // a saved version (no source file) writes the options back
  const out = projectToXER(r.project, null, { start: r.meta.day0 }), p2 = parseXER(out).tables.SCHEDOPTIONS.rows[0], r2 = xerToProject(out);
  ok(p2.sched_progress_override === 'Y' && p2.sched_float_type === 'FT_Smallest' && p2.sched_use_expect_end_flag === 'Y' && JSON.stringify(r2.project.schedOptions) === JSON.stringify(o), 'without the source file the options are written from project.schedOptions and read back identically');
  ok(!parseXER(projectToXER(none.project, null, { start: none.meta.day0 })).tables.SCHEDOPTIONS, 'a project that never had options gets no invented SCHEDOPTIONS table');
}

console.log('\n— WP2 3: P6 version from ERMHDR and the tolerance matrix —');
{
  const base = { projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]] };
  // each release writes a different subset: v7 has no SCHEDOPTIONS and no WBS table, v12 no SCHEDOPTIONS, v18 a partial one, v23 everything
  for (const [v, major, subset] of [['7.0', 7, { so: null, omit: ['PROJWBS'] }], ['12.1', 12, { so: null }], ['18.8', 18, { so: { sched_retained_logic: 'Y' } }], ['23.12', 23, { so: { sched_retained_logic: 'N', sched_progress_override: 'Y' } }]]) {
    const r = xerToProject(mkXer({ ...base, ...subset, header: { version: v, product: 'Project Management' } }));
    ok(r.meta.xerVersion === v && r.meta.xerHeader.major === major && r.meta.xerHeader.supported === true && r.meta.xerHeader.product === 'Project Management' && r.meta.xerHeader.date === '2025-01-15' && !r.meta.warnings.some(w => /outside the supported/.test(w)), 'v' + v + ': version, product and export date recorded, no version warning' + (subset.so === null ? ' (no SCHEDOPTIONS)' : '') + (subset.omit ? ' (no PROJWBS)' : ''));
  }
  for (const v of ['6.2', '24.1']) {
    const r = xerToProject(mkXer({ ...base, header: { version: v } }));
    ok(r.meta.xerHeader.supported === false && r.meta.warnings.some(w => w.includes('P6 v' + v) && /outside the supported v7–v23/.test(w)) && r.project.activities.length === 2, 'v' + v + ': warned as outside v7–v23, still imported');
  }
  ok(xerVersionInfo({ version: '5.0.0' }).supported === false && xerVersionInfo({ version: 'P6 XML 19.12' }).textual === true && xerVersionInfo({ version: 'P6 XML 19.12' }).supported === null && xerVersionInfo({ version: '' }).supported === null, 'version parsing: Spider 5.0.0 out of range, text versions (P6 XML / MSP XML) are not P6 database exports');
  // subsets: older files carry fewer tables and fields
  const tol = (label, spec, check) => { let r, err = null; try { r = xerToProject(mkXer({ ...base, ...spec })); } catch (e) { err = e; } ok(!err && r.project.activities.length === 2 && (!check || check(r)), 'tolerated: ' + label + (err ? ' · THREW ' + err.message : '')); };
  tol('no SCHEDOPTIONS (P6 before 19.12 keeps options elsewhere)', { so: null, header: { version: '8.4' } }, r => r.project.schedOptions.present === false);
  tol('no PROJWBS, no CALENDAR table', { omit: ['PROJWBS', 'CALENDAR'] }, r => r.meta.warnings.some(w => /referenced but not in CALENDAR/.test(w)) || r.project.calendars[r.project.defaultCal]);
  tol('no TASKPRED table', { omit: ['TASKPRED'] }, r => r.project.activities.every(a => !a.preds.length));
  tol('calendar data empty', { calData: '' }, r => r.meta.warnings.some(w => /no readable working-time data/.test(w)) && r.project.calendars[r.project.defaultCal].week.join() === '1,1,1,1,1,0,0');
  tol('calendar data in an unknown layout', { calData: 'WORKWEEK=MO,TU,WE;HOURS=8' }, r => r.meta.warnings.some(w => /no readable working-time data/.test(w)));
  tol('TASK without clndr_id / target_start / constraint columns', { taskFields: ['task_id', 'proj_id', 'wbs_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt'] }, r => r.project.activities.every(a => a.dur === 2 && !a.cstr && a.tgtStart == null));
  tol('TASK without WBS or type columns', { taskFields: ['task_id', 'proj_id', 'task_code', 'task_name', 'target_drtn_hr_cnt'] }, r => r.project.activities[0].wbs === '');
  const alt = xerToProject(mkXer({ ...base, taskFields: ['task_id', 'proj_id', 'wbs_id', 'clndr_id', 'task_code', 'task_name', 'task_type', 'status_code', 'target_drtn_hr_cnt', 'remain_drtn_hr_cnt', 'constraint_type', 'constraint_date'], projects: [{ id: 1, name: 'P', tasks: [T0(101, 'A', 16, { extra: { constraint_type: 'CS_MSOA', constraint_date: '2025-01-13 08:00' } }), T0(102, 'B', 16)] }] }));
  ok(alt.project.activities[0].cstr && alt.project.activities[0].cstr.type === 'SNET' && alt.project.activities[0].cstr.day === 7, 'tolerated: constraint columns named constraint_type / constraint_date read as the primary constraint');
  const bad = xerToProject(mkXer({ ...base, header: 'ERMHDR\t19.12' }));
  ok(bad.project.activities.length === 2 && bad.meta.xerHeader.version === '19.12', 'tolerated: an ERMHDR with only the version column');
  const sparse = ['ERMHDR\t19.12', '%T\tPROJECT', '%F\tproj_id\tproj_short_name', '%R\t1\tONLY', '%T\tTASK', '%F\ttask_id\tproj_id\ttask_code', '%R\t5\t1\tT1', '%R\t6\t1\tT2', '%E'].join('\r\n');
  let sp = null, spe = null; try { sp = xerToProject(sparse); } catch (e) { spe = e; }
  ok(!spe && sp.project.activities.length === 2 && sp.project.activities.every(a => a.dur === 0), 'tolerated: PROJECT with a name only and TASK with only ids and codes');
  let thrown = null; try { xerToProject('ERMHDR\t19.12\r\n%E'); } catch (e) { thrown = e; }
  ok(thrown && /no PROJECT row/.test(thrown.message), 'a file with no PROJECT row is still refused, with a plain message');
}

console.log('\n— WP2 4: multi-project XER (export_flag Y is the subject; stubs kept for external links) —');
{
  const stubSpec = { projects: [
    { id: 1, name: 'MAIN', flag: 'Y', tasks: MAINT },
    { id: 2, name: 'OTHER', flag: 'N', tasks: [T0(201, 'X1', 8, { name: 'Stub task' })] }],
  links: [[102, 101], [101, 201, 'FS', 8, 1, 2], [201, 102, 'FS', 0, 2, 1]] };
  const x = mkXer(stubSpec), r = xerToProject(x);
  ok(r.project.activities.length === 2 && r.project.activities.every(a => a.id !== 'X1') && r.meta.tasks.count === 2, 'only the export_flag Y project is the subject: the stub task is not counted');
  ok(r.project.extLinks.length === 2 && r.project.extLinks.some(l => l.dir === 'in' && l.act === 'A' && l.extCode === 'X1' && l.lagHr === 8) && r.project.extLinks.some(l => l.dir === 'out' && l.act === 'B' && l.extCode === 'X1'), 'both inter-project links are carried on project.extLinks (in: stub to A, out: B to stub)');
  ok(r.meta.tasks.externalLinks === 1 && r.meta.tasks.externalOut === 1 && r.meta.extLinks.in === 1 && r.meta.extLinks.out === 1 && r.meta.warnings.some(w => /2 inter-project relationships \(1 in, 1 out\)/.test(w)) && !r.meta.warnings.some(w => /dropped/.test(w)), 'the summary counts them as kept, not dropped');
  ok(r.meta.stubProjects.length === 1 && r.meta.stubProjects[0].shortName === 'OTHER' && r.meta.otherSubjects.length === 0, 'meta lists the stub project and no second subject');
  ok(E.solveCPM(r.project).ok && r.project.activities.find(a => a.id === 'A').preds.length === 0, 'the network and CPM ignore the stub links');
  const out = projectToXER(r.project, null, { start: r.meta.day0, source: x, taskIdMap: r.meta.taskIdMap }), px = parseXER(out);
  const pj = px.tables.PROJECT.rows, tk = px.tables.TASK.rows, pr = px.tables.TASKPRED.rows;
  ok(pj.length === 2 && pj.filter(p => p.export_flag === 'Y').length === 1 && pj.find(p => p.export_flag === 'N').proj_short_name === 'OTHER', 'write-back: the stub project is written back as export_flag N');
  const stubTask = tk.find(t => t.task_code === 'X1');
  ok(stubTask && stubTask.proj_id === pj.find(p => p.export_flag === 'N').proj_id && new Set(tk.map(t => t.task_id)).size === tk.length && new Set(pj.map(p => p.proj_id)).size === pj.length, 'write-back: the stub task keeps its code under the stub project, ids unique');
  const lk = pr.filter(l => l.proj_id !== l.pred_proj_id);
  ok(lk.length === 2 && lk.some(l => l.pred_task_id === stubTask.task_id && l.lag_hr_cnt === '8') && lk.some(l => l.task_id === stubTask.task_id), 'write-back: both inter-project TASKPRED rows are back, lag kept (8 h)');
  const back = xerToProject(out);
  ok(back.project.activities.length === 2 && back.project.extLinks.length === 2 && back.meta.stubProjects.length === 1 && roundTrip(x).ok, 'the written file re-imports with the same subject and the same 2 external links; the in-network round trip is clean');
  // a saved version has no source file: the stub rows travel on the project
  const out3 = projectToXER(JSON.parse(JSON.stringify(r.project)), null, { start: r.meta.day0 }), back3 = xerToProject(out3);
  ok(back3.project.extLinks.length === 2 && back3.project.extLinks.find(l => l.dir === 'in').extName === 'Stub task', 'a stored version (JSON copy, no source file) still writes them back');
  // renumbering in a version export never gives a stub task an activity id
  const trim = JSON.parse(JSON.stringify(r.project)); trim.activities = trim.activities.filter(a => a.id !== 'B'); trim.activities[0].preds = [];
  const out4 = parseXER(projectToXER(trim, null, { start: r.meta.day0 }));
  ok(out4.tables.TASKPRED.rows.filter(l => l.proj_id !== l.pred_proj_id).length === 1, 'an activity removed since the import drops its external link, the others stay');
  // two Y projects
  const two = mkXer({ projects: [{ id: 1, name: 'SMALL', flag: 'Y', tasks: MAINT }, { id: 2, name: 'LARGE', flag: 'Y', tasks: [T0(201, 'L1', 8), T0(202, 'L2', 8), T0(203, 'L3', 8)] }, { id: 3, name: 'STUB', flag: 'N', tasks: [T0(301, 'S1', 8)] }], links: [[202, 201]] });
  const t2 = xerToProject(two);
  ok(t2.meta.projShortName === 'LARGE' && t2.project.activities.length === 3 && t2.meta.otherSubjects.length === 1 && t2.meta.otherSubjects[0].shortName === 'SMALL' && t2.meta.warnings.some(w => /also flagged for export \(export_flag Y\)/.test(w) && w.includes('"SMALL" (2 tasks)')), 'two export_flag Y projects: the larger is imported, the other is listed in the import summary');
  const pick = xerToProject(two, { projId: 1 });
  ok(pick.meta.projShortName === 'SMALL' && pick.project.activities.length === 2 && !pick.meta.warnings.some(w => /also flagged/.test(w)), 'a project picked in the import preview overrides it');
  ok(!t2.meta.stubProjects.some(p => p.shortName === 'SMALL') && t2.meta.stubProjects.some(p => p.shortName === 'STUB'), 'a second subject is not a stub; the N project is');
}

console.log('\n— WP2 5: baseline (baseline project rows and target dates) —');
{
  const spec = { projects: [{ id: 1, name: 'P', sumBase: 3, dd: '2025-01-08 08:00', tasks: [
      T0(101, 'A', 16, { tgtS: '2025-01-06 08:00', tgtE: '2025-01-07 16:00', status: 'TK_Complete', as: '2025-01-06 08:00', ae: '2025-01-08 08:00', rh: 0 }), T0(102, 'B', 16, { tgtS: '2025-01-08 08:00', tgtE: '2025-01-09 16:00' }), T0(103, 'N', 8, { tgtS: '2025-01-10 08:00', tgtE: '2025-01-10 16:00' })] },
    { id: 3, name: 'P-BL1', flag: 'N', orig: 1, tasks: [T0(301, 'A', 16, { es: '2025-01-06 08:00', ef: '2025-01-07 16:00' }), T0(302, 'B', 16, { es: '2025-01-07 08:00', ef: '2025-01-08 16:00' })] }],
  links: [[102, 101]] };
  const r = xerToProject(mkXer(spec)), A = Object.fromEntries(r.project.activities.map(a => [a.id, a]));
  ok(r.meta.baseline.source === 'baseline' && r.meta.baseline.shortName === 'P-BL1' && r.meta.baseline.matched === 2 && r.meta.baseline.unmatched === 1 && r.project.baselineSource === 'baseline', 'the baseline project is found (sum_base_proj_id), 2 of 3 tasks matched by task_code');
  ok(A.A.blStart === 0 && A.A.blFinish === 2 && A.B.blStart === 1 && A.B.blFinish === 3 && A.N.blStart === undefined, 'baseline start / finish on the day grid, finish exclusive: A 0-2, B 1-3, the unmatched task has none');
  ok(A.A.tgtStart === 0 && A.A.tgtFinish === 2 && A.B.tgtStart === 2 && A.B.tgtFinish === 4 && A.N.tgtFinish === 5, 'planned (target) dates carried beside it: B 2-4 against its baseline 1-3');
  const wb = xerToProject(projectToXER(r.project, null, { start: r.meta.day0, source: mkXer(spec), taskIdMap: r.meta.taskIdMap })), WB = Object.fromEntries(wb.project.activities.map(x => [x.id, x]));
  ok(WB.B.tgtStart === 2 && WB.B.tgtFinish === 4 && WB.N.tgtFinish === 5 && wb.project.deadlineSource === 'baseline', 'planned (target) dates survive export and re-import; the engine no longer stamps the scheduled dates there');
  const cpm = E.solveCPM(r.project), s = scheduleOf(r.project, cpm);
  ok(s.hasBaseline === true && s.byId.get('B').blF === 3 && s.byId.get('B').ef > s.byId.get('B').blF, 'the quality layer sees the baseline: variance against the current finish is computable (B finishes ' + (s.byId.get('B').ef - s.byId.get('B').blF) + ' d after its baseline)');
  ok(E.solveCPM(r.project).makespan === E.solveCPM(xerToProject(mkXer({ ...spec, projects: spec.projects.slice(0, 1).map(p => ({ ...p, sumBase: '' })) })).project).makespan, 'carrying a baseline does not change the schedule or the day grid');
  const nb = xerToProject(mkXer({ ...spec, projects: [{ ...spec.projects[0], sumBase: '' }] }));
  ok(nb.meta.baseline.source === 'none' && nb.project.activities.every(a => a.blStart === undefined) && nb.project.baselineSource === undefined && nb.project.activities.find(a => a.id === 'B').tgtFinish === 4, 'no baseline project: no baseline invented, target dates still carried');
  const orig = xerToProject(mkXer({ ...spec, projects: [{ ...spec.projects[0], sumBase: '' }, spec.projects[1]] }));
  ok(orig.meta.baseline.source === 'baseline' && orig.meta.baseline.projId === '3', 'a copy whose orig_proj_id names the project is found when sum_base_proj_id is not set');
  const early = xerToProject(mkXer({ ...spec, projects: [spec.projects[0], { ...spec.projects[1], tasks: [T0(301, 'A', 16, { es: '2024-12-02 08:00', ef: '2024-12-03 16:00' })] }] }));
  ok(early.meta.baseline.clamped >= 1 && early.project.activities.find(a => a.id === 'A').blStart === 0, 'a baseline date before day 0 is clamped to day 0 and counted (the grid never goes negative)');
  const mspLike = xerToProject(mkXer({ projects: [{ id: 1, name: 'P', tasks: MAINT }], links: [[102, 101]] }), { targetIsBaseline: true });
  ok(mspLike.meta.baseline.source === 'target' && mspLike.project.activities.find(a => a.id === 'B').blFinish === 4, 'opts.targetIsBaseline (MS Project baseline 0) promotes the planned dates to the baseline');
}

console.log('\n— zero-duration task (TT_Task, not a milestone) keeps its finish dates through a round trip —');
{
  // The import reads a finish date stamped inside the day as the end of that day for any TT_Task (finishIndex), whatever its
  // duration; the writer must use the same rule, or each round trip moves the date one day later (seen on a 2,880-activity client XER).
  const x = mkXer({ projects: [{ id: 1, name: 'P', tasks: [
    { id: 101, code: 'A', h: 16 },
    { id: 102, code: 'Z', h: 0, cstr: 'CS_MEO', cstrDate: '2025-01-10 10:00', tgtS: '2025-01-10 10:00', tgtE: '2025-01-10 10:00' }] }], links: [[102, 101]] });
  const rt = roundTrip(x), z1 = rt.first.project.activities.find(a => a.id === 'Z'), z2 = rt.second.project.activities.find(a => a.id === 'Z');
  ok(z1.dur === 0 && z1.cstr && z2.cstr && z2.cstr.day === z1.cstr.day, 'finish constraint day unchanged (' + (z1.cstr && z1.cstr.day) + ' → ' + (z2.cstr && z2.cstr.day) + ')');
  ok(z2.tgtFinish === z1.tgtFinish, 'target finish day unchanged (' + z1.tgtFinish + ' → ' + z2.tgtFinish + ')');
  ok(E.solveCPM(rt.second.project).makespan === E.solveCPM(rt.first.project).makespan, 'project finish unchanged after the round trip');
  const twice = roundTrip(rt.xer).second.project.activities.find(a => a.id === 'Z');
  ok(twice.cstr.day === z1.cstr.day && twice.tgtFinish === z1.tgtFinish, 'a second round trip still holds the same days');
}

console.log('\n— WBS names and tree order survive an export and a round trip —');
{
  // The export wrote each WBS node's short code as its name, so "Work package 1" came back as "1" and the tree order followed the TASK rows.
  const p = xerToProject(mkXer({ projects: [{ id: 1, name: 'P', tasks: [{ id: 101, code: 'A', h: 16 }, { id: 102, code: 'B', h: 16 }, { id: 103, code: 'C', h: 8 }] }], links: [[102, 101]] })).project;
  p.activities.find(a => a.id === 'A').wbs = 'WP2 / S1'; p.activities.find(a => a.id === 'B').wbs = 'WP1'; p.activities.find(a => a.id === 'C').wbs = 'WP2';
  p.wbsNames = { WP1: 'Work package 1', WP2: 'Work package 2', 'WP2 / S1': 'Sub one' };
  p.wbsOrder = ['WP1', 'WP2', 'WP2 / S1'];
  const same = (a, b) => JSON.stringify(Object.entries(a || {}).sort()) === JSON.stringify(Object.entries(b || {}).sort());
  const x1 = projectToXER(p, null, { start: '2025-01-06' }), back = xerToProject(x1).project;
  ok(same(back.wbsNames, p.wbsNames), 'export without a source keeps the WBS names: ' + JSON.stringify(back.wbsNames));
  ok(JSON.stringify(back.wbsOrder) === JSON.stringify(p.wbsOrder), 'export without a source keeps the WBS order: ' + JSON.stringify(back.wbsOrder));
  const rt = roundTrip(x1);
  // A file with several flagged projects: the import takes the one with the most tasks; the export must copy that project's WBS, not the first one's.
  const two = mkXer({ projects: [{ id: 1, name: 'SMALL', tasks: [{ id: 11, code: 'S1', h: 8 }] }, { id: 2, name: 'BIG', tasks: [{ id: 21, code: 'A', h: 8 }, { id: 22, code: 'B', h: 8 }] }], links: [[22, 21, 'FS', 0, 2, 2]] })
    .replace('\r\n%T\tTASK', '\r\n%R\t15\t1\tN\tX1\tSMALL\t10\r\n%T\tTASK'); // a WBS node of the small project, with no activity
  const rt2 = roundTrip(two);
  ok(rt2.first.project.activities.length === 2 && JSON.stringify(rt2.second.project.wbsOrder || []) === JSON.stringify(rt2.first.project.wbsOrder || []) && !Object.values(rt2.second.project.wbsNames || {}).includes('SMALL'),
    'several projects in one file: the round trip keeps the imported project\'s WBS only (' + JSON.stringify(rt2.second.project.wbsOrder || []) + ')');
  ok(same(rt.second.project.wbsNames, p.wbsNames) && JSON.stringify(rt.second.project.wbsOrder) === JSON.stringify(p.wbsOrder), 'a round trip over that file keeps names and order');
}

console.log('\n- A4 pre-mortem: import, export, import of a 3-level WBS changes nothing -');
{
  const wb = [
    'ERMHDR\t19.12\t2024-01-01\tProject\tadmin\tadmin\tAIRL\tProject Management\tUSD',
    '%T\tCALENDAR', '%F\tclndr_id\tdefault_flag\tclndr_name\tclndr_type\tday_hr_cnt\tclndr_data',
    '%R\t1\tY\tStd\tCA_Base\t8\t(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|16:00)())))(0||3()((0||0(s|08:00|f|16:00)())))(0||4()((0||0(s|08:00|f|16:00)())))(0||5()((0||0(s|08:00|f|16:00)())))(0||6()((0||0(s|08:00|f|16:00)())))(0||7()())))(0||Exceptions()())))',
    '%T\tPROJECT', '%F\tproj_id\tproj_short_name\tclndr_id\tplan_start_date\tlast_recalc_date\texport_flag', '%R\t1\tWB\t1\t2024-01-01 00:00\t2024-01-01 00:00\tY',
    '%T\tPROJWBS', '%F\twbs_id\tproj_id\tproj_node_flag\tseq_num\twbs_short_name\twbs_name\tparent_wbs_id',
    '%R\t10\t1\tY\t0\tWB\tWB project\t', '%R\t11\t1\tN\t2\tENG\tEngineering design\t10', '%R\t12\t1\tN\t1\tCON\tConstruction works\t10',
    '%R\t13\t1\tN\t1\tCIV\tCivil and structural\t12', '%R\t14\t1\tN\t1\tFND\tFoundations\t13', '%R\t15\t1\tN\t2\tEMP\tEmpty branch\t12',
    '%T\tTASK', '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tearly_start_date\tearly_end_date',
    '%R\t100\t1\t11\t1\tA\tDesign\tTT_Task\tTK_NotStart\t40\t40\t2024-01-01 08:00\t2024-01-05 16:00',
    '%R\t101\t1\t14\t1\tB\tPour\tTT_Task\tTK_NotStart\t24\t24\t2024-01-08 08:00\t2024-01-10 16:00',
    '%R\t102\t1\t13\t1\tC\tCure\tTT_Task\tTK_NotStart\t16\t16\t2024-01-12 08:00\t2024-01-15 16:00',
    '%R\t103\t1\t12\t1\tM\tHandover\tTT_FinMile\tTK_NotStart\t0\t0\t2024-01-16 16:00\t2024-01-16 16:00',
    '%T\tTASKPRED', '%F\ttask_pred_id\ttask_id\tpred_task_id\tproj_id\tpred_proj_id\tpred_type\tlag_hr_cnt',
    '%R\t1\t101\t100\t1\t1\tPR_FS\t0', '%R\t2\t102\t101\t1\t1\tPR_SS\t8', '%R\t3\t103\t102\t1\t1\tPR_FF\t16', '%E'].join('\r\n');
  const rt = roundTrip(wb), out = parseXER(rt.xer).tables.PROJWBS.rows, src = parseXER(wb).tables.PROJWBS.rows;
  const parentCode = (rows, w) => (rows.find(p => p.wbs_id === w.parent_wbs_id) || {}).wbs_short_name || '';
  const kept = src.every(s => { const o = out.find(w => w.wbs_short_name === s.wbs_short_name); return o && o.wbs_name === s.wbs_name && parentCode(out, o) === parentCode(src, s) ; });
  const sibs = (rows, c) => rows.filter(w => parentCode(rows, w) === c).sort((a, b) => a.seq_num - b.seq_num).map(w => w.wbs_short_name).join();
  const kids = src.map(w => w.wbs_short_name);
  const sameOrder = kids.every(c => sibs(src, c) === sibs(out, c));
  ok(kept && sameOrder && out.length === src.length, 'export keeps every WBS node: short name, name, parent, sibling order (' + out.map(w => w.wbs_short_name + '=' + w.wbs_name).join(', ') + ')');
  ok(rt.ok && rt.mismatches.wbsTree === 0, 'round trip: zero diffs incl. the WBS tree (' + JSON.stringify(rt.mismatches) + ')');
  const bad = diffProjects(rt.first.project, { ...rt.second.project, wbsNames: { ...rt.second.project.wbsNames, CON: 'Renamed' } });
  ok(!bad.ok && bad.mismatches.wbsTree > 0, 'diffProjects flags a changed WBS name');
  const s1 = rt.first.project.activities, s2 = rt.second.project.activities;
  ok(s1.every((a, i) => a.dur === s2[i].dur && JSON.stringify(a.preds) === JSON.stringify(s2[i].preds)), 'durations, calendars, link types and lags identical (calendar ids are renumbered by the export; definitions are compared in diffProjects)');
}

console.log('\n— import speed: 8,000 activities and 8,000 links import in linear time —');
{
  // Each link and each task looked its TASK row up with myTasks.find, a scan of every task: links x tasks (a 12,000-activity client file took
  // tens of seconds). A map by task_id gives the same row. Bound: well over the linear time, far under the quadratic one (about 3 s here before).
  const N = 8000, tasks = Array.from({ length: N }, (_, i) => ({ id: 1000 + i, code: 'T' + i, h: 8 }));
  const links = Array.from({ length: N - 1 }, (_, i) => [1001 + i, 1000 + i]).concat([[1000 + N - 1, 1000, 'SS', 8]]);
  const big = mkXer({ projects: [{ id: 1, name: 'BIG', tasks }], links });
  const t0 = performance.now(), r = xerToProject(big), took = performance.now() - t0;
  measured.push('import of ' + N + ' activities / ' + links.length + ' links: ' + Math.round(took) + ' ms');
  ok(r.project.activities.length === N && r.project.activities.reduce((s, a) => s + a.preds.length, 0) === links.length, 'all ' + N + ' activities and ' + links.length + ' links imported');
  ok(took < 1500, 'import of ' + N + ' activities and links in ' + Math.round(took) + ' ms (bound 1,500 ms)');
}

console.log('\n— lossless XER: unknown tables (incl. fk_id) and extra columns survive writeBackXER —');
{
  const srcXer = [
    'ERMHDR\t20.12\t2026-12-16\tProject\tadmin\tadmin\tdbxDatabaseNoName\tProject Management\tUSD',
    '%T\tPROJECT',
    '%F\tproj_id\tproj_short_name\tplan_start_date\tlast_recalc_date\tclndr_id\texport_flag\tcustom_proj_tag',
    '%R\t1\tMRTI\t2026-01-05 08:00\t2026-01-05 08:00\t10\tY\tKEEP_PROJ',
    '%T\tCALENDAR',
    '%F\tclndr_id\tclndr_name\tclndr_type\tday_hr_cnt\tweek_hr_cnt\tclndr_data',
    '%R\t10\tStd\tCA_Base\t8\t40\t(0||CalendarData()((0||DaysOfWeek()((0||1()())(0||2()((0||0(s|08:00|f|16:00)())))(0||3()((0||0(s|08:00|f|16:00)())))(0||4()((0||0(s|08:00|f|16:00)())))(0||5()((0||0(s|08:00|f|16:00)())))(0||6()((0||0(s|08:00|f|16:00)())))(0||7()()))))(0||Exceptions()())))',
    '%T\tPROJWBS',
    '%F\twbs_id\tproj_id\tparent_wbs_id\tproj_node_flag\twbs_short_name\twbs_name',
    '%R\t20\t1\t\tY\tMRTI\tRoot',
    '%T\tTASK',
    '%F\ttask_id\tproj_id\twbs_id\tclndr_id\ttask_code\ttask_name\ttask_type\tstatus_code\ttarget_drtn_hr_cnt\tremain_drtn_hr_cnt\tcustom_task_col',
    '%R\t100\t1\t20\t10\tA1000\tMobilize\tTT_Task\tTK_NotStart\t8\t8\tTAG_A1',
    '%T\tCUSTOM_FK_TBL',
    '%F\tfk_id\tcustom_key\tcustom_val',
    '%R\t999\talpha\tpreserved_val',
    '%E',
  ].join('\r\n');
  const imp = xerToProject(srcXer);
  const cpm = E.solveCPM(imp.project);
  const out = projectToXER(imp.project, cpm, { source: srcXer, taskIdMap: imp.meta.taskIdMap, preserveUnknown: true });
  const parsed = parseXER(out);
  ok(parsed.tables.CUSTOM_FK_TBL && parsed.tables.CUSTOM_FK_TBL.rows.length === 1 && parsed.tables.CUSTOM_FK_TBL.rows[0].custom_val === 'preserved_val', 'unknown table with fk_id preserved verbatim when preserveUnknown is set');
  ok(parsed.tables.TASK.fields.includes('custom_task_col') && parsed.tables.TASK.rows[0].custom_task_col === 'TAG_A1', 'extra TASK column preserved in writeBackXER');
  ok(parsed.tables.PROJECT.fields.includes('custom_proj_tag') && parsed.tables.PROJECT.rows[0].custom_proj_tag === 'KEEP_PROJ', 'extra PROJECT column preserved in writeBackXER');
}

console.log('\n— measured —');
for (const m of measured) console.log('  ' + m);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
