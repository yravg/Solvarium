// XER import / export / round-trip verification against real files.
// Fixtures are referenced by ABSOLUTE path and never copied into the repo;
// confidential client schedules print counts + first 3 ids only.
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import * as E from '../src/engine/engine.js';
import { parseXER, xerToProject, projectToXER, roundTrip, decodeXERBytes, parseCalendarData } from '../src/io/xer.js';

let fail = 0, pass = 0;
const ok = (cond, msg) => { if (cond) pass++; else fail++; console.log((cond ? 'PASS  ' : 'FAIL  ') + msg); };
const info = (msg) => console.log('      ' + msg);
const ROOT = 'C:/Users/Enrico D. Marlon/OneDrive/(88) NexPlan Solutions/P6/(0) All P6/';
const FIX = {
  road: ROOT + 'SP Demo/1km_road_1.xer',
  planlab: ROOT + 'planlabai_dataset/sm_and_xer-20240717/',
  clienta: ROOT + 'ClientA-REV B2.xer',
  clientb: ROOT + 'ClientB Detail Work Time Schedule Rev. C1_FINAL_WHP.xer',
  lib: ROOT + 'ClientC DWTS Rev. C1_Draft_250526_0228_DD250509.xer',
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
for (const [key, path] of [['ClientA', FIX.clienta], ['ClientB', FIX.clientb], ['ClientC', FIX.lib]]) {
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
    const cmp = compareP6(project, meta, cpm);
    info(cmp.text);
    for (const r of cmp.reasons) info('  reason: ' + r);
    measured.push(key + ': ' + cmp.short);
  }
  if (key === 'ClientA') {
    const rt = roundTrip(text);
    ok(rt.ok, key + ' round-trip 0 mismatches ' + JSON.stringify(rt.mismatches) + (rt.ok ? '' : ' ' + JSON.stringify(rt.details).slice(0, 400)));
  }
  info('warnings: ' + meta.warnings.slice(0, 6).join(' | '));
}

// ---------------------------------------------------------------- P6 vs ours
function compareP6(project, meta, cpm) {
  const ids = project.activities.map(a => a.id);
  const p6 = meta.p6Dates;
  const pMax = Math.max(...ids.map(id => p6[id].EFd ?? -1));
  const p6Makespan = pMax; // calendar days from day 0 (data date) to max early_end
  let n = 0, hit = 0, hit3 = 0, sumAbs = 0, nProg = 0;
  for (const id of ids) {
    const es = p6[id].ESd; if (es == null) continue;
    const act = meta.actuals[id]; if (act && (act.actStart || act.actFinish)) { nProg++; continue; } // progressed: P6 pins ES to actuals
    n++;
    const d = cpm.ES[id] - es; sumAbs += Math.abs(d);
    if (Math.abs(d) <= 1) hit++; if (Math.abs(d) <= 3) hit3++;
  }
  const pct = n ? (100 * hit / n).toFixed(1) : 'n/a';
  const pct3 = n ? (100 * hit3 / n).toFixed(1) : 'n/a';
  const reasons = [];
  const cst = meta.constraints.reduce((m, c) => (m[c.type] = (m[c.type] || 0) + 1, m), {});
  if (meta.constraints.length) reasons.push(meta.constraints.length + ' date constraints ignored (' + Object.entries(cst).map(([k, v]) => k + '×' + v).join(', ') + ') — P6 holds SNET/FNLT/ALAP dates, we start ASAP from logic');
  if (nProg) reasons.push(nProg + ' progressed activities (excluded from the ES match) — their successors inherit P6 actual/remaining dates from data date ' + meta.dataDate + '; we replay original durations from day 0');
  const exc = meta.calendars.filter(c => c.used).reduce((s, c) => s + c.exceptionsCount, 0);
  if (exc) reasons.push(exc + ' calendar exception days (holidays/working exceptions) not modelled — weekly patterns only');
  const multiH = new Set(meta.calendars.filter(c => c.used).map(c => c.hoursPerDay));
  if (multiH.size > 1) reasons.push('mixed calendar hours/day ' + [...multiH].join('/') + ' — hour→day rounding of durations/lags and cross-calendar relationships (lag calendar rule: ' + meta.lagCalendarRule + ')');
  const leads = project.activities.reduce((s, a) => s + a.preds.filter(p => p.lag < 0).length, 0);
  if (leads) reasons.push(leads + ' negative lags (leads) — engine advanceWork() with negative lag differs from P6 lead handling on non-working days');
  if (meta.tasks.byType && meta.tasks.byType.TT_LOE) reasons.push(meta.tasks.byType.TT_LOE + ' level-of-effort activities — P6 stretches them to their preds/succs; we use their stored duration');
  if (meta.tasks.externalLinks) reasons.push(meta.tasks.externalLinks + ' inter-project links dropped');
  reasons.push('sub-day granularity: P6 schedules to the hour (shifts, 22h/24h calendars); we snap to whole days');
  const text = 'P6 vs ours: P6 makespan (max early_end − data date) ' + p6Makespan + ' cd; our CPM makespan ' + cpm.makespan + ' d (' + cpm.makespanWd + ' wd on default cal); ES within ±1 d: ' + pct + '% (' + hit + '/' + n + ' not-started), within ±3 d: ' + pct3 + '%, mean |ΔES| ' + (n ? (sumAbs / n).toFixed(1) : 'n/a') + ' d';
  return { text, reasons: reasons.slice(0, 5), short: 'P6 ' + p6Makespan + ' cd vs ours ' + cpm.makespan + ' d; ES±1d ' + pct + '% (n=' + n + '), ±3d ' + pct3 + '%', pct, p6Makespan, ours: cpm.makespan };
}

console.log('\n— measured —');
for (const m of measured) console.log('  ' + m);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
