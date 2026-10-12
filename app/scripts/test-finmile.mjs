// P2 FinMile: a finish milestone is dated by its finish, a start milestone by its start (P6 TT_FinMile / TT_Mile).
// Spider has ONE Milestone type (DPH = Milestone, PRD 6 / 7: "Start/finish milestone"); its early date after an FS finish stays at that
// finish (probe CPM45: Fri 17:00, not Mon 08:00) and its late date is the successor's late start. The Spider source path already
// does that (test:spider-minute-cpm part 8); this suite pins it and covers the day-grid side:
//   * milestoneKind(a): a.msKind (kept by the XER importer from TT_Mile start / TT_FinMile finish) else predecessors decide (ASSUMED, the XER and MSP import rule);
//   * networkFromProject types a zero-duration activity by that kind (it used to call every one a finish milestone);
//   * toXER writes the kind, so an imported milestone keeps its type when exported without the source file.
// Hand cases: 2024-10-14 is a Monday, calendar Mon-Fri 08:00-16:00 (8 h shift).
// Optional gate: the owner's Spider probe pack (AIRL_SPIDER_PROBES, default below); SKIPs without it.
import { existsSync, readFileSync } from 'node:fs';
import { networkFromProject, networkFromSpider, networkFromXer } from '../src/analysis/parity/network.js';
import { solveTimeCpm } from '../src/analysis/parity/timeCpm.js';
import { milestoneKind, toXER, makeCalendar } from '../src/engine/engine.js';
import { parseXER, xerToProject } from '../src/io/xer.js';
import { parseSpiderDate } from '../src/io/spider.js';

let fail = 0;
const check = (ok, msg) => { if (!ok) fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); };
const eq = (a, b, msg) => check(a === b, `${msg}${a === b ? '' : `  [got ${a}, want ${b}]`}`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');

const cals = { c5: { name: 'Std', hoursPerDay: 8, week: [0, 1, 1, 1, 1, 1, 0], day0: 1 } };
const mk = (acts) => ({ name: 'p', horizon: 60, defaultCal: 'c5', calendars: cals, activities: acts });
function run(acts) {
  const net = networkFromProject(mk(acts), '2024-10-14');
  const r = solveTimeCpm(net);
  const ix = Object.fromEntries(net.tasks.map((t, i) => [t.code, i]));
  return { net, get: (c) => ({ type: net.tasks[ix[c]].type, ES: iso(r.ES[ix[c]]), EF: iso(r.EF[ix[c]]), LS: iso(r.LS[ix[c]]) }) };
}
const A = { id: 'A', dur: 5, preds: [] };
const after = (m, pred = { id: 'A', type: 'FS' }) => [A, { id: 'M', dur: 0, preds: [pred], ...m }, { id: 'B', dur: 1, preds: [{ id: 'M', type: 'FS' }] }];

console.log('milestoneKind');
eq(milestoneKind({ dur: 5, preds: [] }), null, 'a task is no milestone');
eq(milestoneKind({ dur: 0, preds: [] }), 'start', 'no predecessor: start milestone (ASSUMED, as the XER / MSP importers)');
eq(milestoneKind({ dur: 0, preds: [{ id: 'A' }] }), 'finish', 'with a predecessor: finish milestone');
eq(milestoneKind({ dur: 0, preds: [{ id: 'A' }], msKind: 'start' }), 'start', 'imported TT_Mile with a predecessor stays a start milestone');
eq(milestoneKind({ dur: 0, preds: [], msKind: 'finish' }), 'finish', 'imported TT_FinMile without a predecessor stays a finish milestone');

console.log('minute CPM on the day grid: start vs finish milestone');
{
  // FS after A (Mon-Fri 8 h, ends Fri 18 Oct 16:00): a finish milestone stays at the finish, a start milestone rolls to Mon 21 Oct 08:00
  const fin = run(after({ msKind: 'finish' })).get('M'), sta = run(after({ msKind: 'start' })).get('M');
  eq(fin.type, 'finish', 'TT_FinMile -> finish task type'); eq(fin.ES, '2024-10-18 16:00', 'FinMile after FS: Fri 18 Oct 16:00 (A finish)'); eq(fin.EF, fin.ES, 'FinMile ES = EF');
  eq(sta.type, 'start', 'TT_Mile -> start task type'); eq(sta.ES, '2024-10-21 08:00', 'start milestone after FS: Mon 21 Oct 08:00'); eq(sta.EF, sta.ES, 'start milestone ES = EF');
  // SS 2 d from A (Mon 08:00 + 16 h): start milestone Wed 16 Oct 08:00; finish milestone is dated by its finish, Tue 15 Oct 16:00
  const ss = { id: 'A', type: 'SS', lag: 2 };
  eq(run(after({ msKind: 'start' }, ss)).get('M').ES, '2024-10-16 08:00', 'start milestone SS +2 d: Wed 16 Oct 08:00');
  eq(run(after({ msKind: 'finish' }, ss)).get('M').ES, '2024-10-15 16:00', 'finish milestone SS +2 d: Tue 15 Oct 16:00 (same working moment, dated by finish)');
  // no p6 type: the predecessor rule
  eq(run(after({})).get('M').type, 'finish', 'plain zero-duration activity with a predecessor: finish milestone (as before)');
  eq(run([{ id: 'S', dur: 0, preds: [] }, { id: 'A', dur: 5, preds: [{ id: 'S', type: 'FS' }] }]).get('S').type, 'start', 'plain zero-duration activity without predecessor: start milestone');
}

console.log('XER export keeps the kind');
{
  const wk5 = [0, 1, 1, 1, 1, 1, 0];
  const proj = { name: 'p', horizon: 60, defaultCal: 'wd5', calendars: { wd5: makeCalendar('wd5', '5d', wk5, 1, 60) }, resources: [], activities: [
    { id: 'A', dur: 5, preds: [] },
    { id: 'S1', dur: 0, preds: [] }, { id: 'S2', dur: 0, preds: [], msKind: 'finish' },
    { id: 'F1', dur: 0, preds: [{ id: 'A', type: 'FS' }] }, { id: 'F2', dur: 0, preds: [{ id: 'A', type: 'FS' }], msKind: 'start' }] };
  const px = parseXER(toXER(proj, { S: {}, F: {} }, { start: '2024-10-14' }));
  const type = Object.fromEntries(px.tables.TASK.rows.map((r) => [r.task_code, r.task_type]));
  eq(type.A, 'TT_Task', 'a task stays TT_Task');
  eq(type.S1, 'TT_Mile', 'no predecessor: TT_Mile'); eq(type.S2, 'TT_FinMile', 'imported TT_FinMile without predecessor: TT_FinMile (was TT_Mile)');
  eq(type.F1, 'TT_FinMile', 'with a predecessor: TT_FinMile'); eq(type.F2, 'TT_Mile', 'imported TT_Mile with a predecessor: TT_Mile (was TT_FinMile)');
}

console.log('XER import keeps the kind (xerToProject -> networkFromProject -> toXER, same types as networkFromXer)');
{
  const wk5 = [0, 1, 1, 1, 1, 1, 0];
  const src = { name: 'p', horizon: 60, defaultCal: 'wd5', calendars: { wd5: makeCalendar('wd5', '5d', wk5, 1, 60) }, resources: [], activities: [
    { id: 'A', dur: 5, preds: [] },
    { id: 'S1', dur: 0, preds: [], msKind: 'start' }, { id: 'S2', dur: 0, preds: [], msKind: 'finish' },
    { id: 'F1', dur: 0, preds: [{ id: 'A', type: 'FS' }], msKind: 'finish' }, { id: 'F2', dur: 0, preds: [{ id: 'A', type: 'FS' }], msKind: 'start' }] };
  const xer = toXER(src, { S: {}, F: {} }, { start: '2024-10-14' });
  const imp = xerToProject(xer);
  const kind = Object.fromEntries(imp.project.activities.map((a) => [a.id, milestoneKind(a)]));
  const viaXer = Object.fromEntries(networkFromXer(xer).tasks.map((t) => [t.code, t.type]));
  const viaProj = Object.fromEntries(networkFromProject(imp.project, '2024-10-14').tasks.map((t) => [t.code, t.type]));
  const back = Object.fromEntries(parseXER(toXER(imp.project, { S: {}, F: {} }, { start: '2024-10-14' })).tables.TASK.rows.map((r) => [r.task_code, r.task_type]));
  eq(kind.S2, 'finish', 'imported TT_FinMile without predecessor: finish'); eq(kind.F2, 'start', 'imported TT_Mile with predecessor: start');
  for (const c of ['S1', 'S2', 'F1', 'F2']) eq(viaProj[c], viaXer[c], `${c}: networkFromProject type equals networkFromXer type (${viaXer[c]})`);
  eq(back.S2, 'TT_FinMile', 'export after import keeps TT_FinMile'); eq(back.F2, 'TT_Mile', 'export after import keeps TT_Mile');
}

// ---- Spider source: one Milestone type, early date at the constraining instant, late date the successor's late start
console.log('Spider source (hand case from the PRD / probe CPM45)');
{
  const base = { weeks: [{ Code: 'W5', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40' }], days: [2, 3, 4, 5, 6].flatMap((n) => [['8:00', '12:00'], ['13:00', '17:00']].map(([s, f]) => ({ WeekCode: 'W5', DayNumber: String(n), Start: s, Fin: f }))),
    calendars: [{ Code: 'CAL', Name: 'Mon-Fri', MeanWorkDay: '8', WorkDays: '5', WorkHours: '40', Main: 'Main', WeekCode: 'W5' }], excepts: [], calendarsExcepts: [], resources: [], assigns: [],
    project: { Code: 'SYN', Name: 'Synthetic', CurTime: '1704096000' }, obsCont: [{ Calen: 'CAL', AsapStart: '01/01/24  08:00:00' }] };
  const act = (code, h) => ({ Code: code, Name: code, Calen: 'CAL', DPH: h ? 'Duration' : 'Milestone', ...(h ? { DurPlan: String(h) } : {}) });
  const lk = (p, s) => ({ PredCode: p, SuccCode: s, TypeSF: 'Finish-Start', LagType: 'Time' });
  const net = networkFromSpider({ ...base, activities: [act('A', 40), act('M', 0), act('B', 8)], links: [lk('A', 'M'), lk('M', 'B')] });
  const r = solveTimeCpm(net), i = net.tasks.findIndex((t) => t.code === 'M');
  eq(iso(r.ES[i]), '2024-01-05 17:00', 'Milestone after an FS finish: early date Fri 17:00, not Mon 08:00 (CPM45 statement)');
  eq(iso(r.LS[i]), '2024-01-08 08:00', 'its late date is the successor late start, Mon 08:00 (CPM45 export)');
}

// ---- optional gate: Spider's own exports of the CPM probes with a milestone
const PROBES = (process.env.AIRL_SPIDER_PROBES || 'E:/devReference/Spider Import/Grok files/Spider-Probes-Pack/Spider-Probes-Pack/exports').replace(/\\/g, '/');
console.log('real Spider exports (probe pack)');
{
  const names = ['CPM45_ms_after_finish', 'CPM23_milestone'];
  const files = names.map((n) => `${PROBES}/${n}/cpm/spider_json/${n}__cpm.json`);
  if (!files.every(existsSync)) console.log(`SKIP  no probe pack at ${PROBES}`);
  else for (const [n, f] of names.map((n, k) => [n, files[k]])) {
    const raw = JSON.parse(readFileSync(f, 'utf8')); // the converted export names the calendar tables calendarWeeks / calendarPeriods
    const sp = raw.weeks ? raw : { ...raw, weeks: raw.calendarWeeks, days: raw.calendarPeriods }, net = networkFromSpider(sp), r = solveTimeCpm(net);
    const bad = [];
    for (const a of sp.activities) {
      const i = net.tasks.findIndex((t) => t.code === a.Code);
      const want = [parseSpiderDate(a.AsapStart), parseSpiderDate(a.AsapFin), parseSpiderDate(a.AlapStart), parseSpiderDate(a.AlapFin)].map((d) => (d ? d.getTime() : null));
      const got = [r.ES[i], r.EF[i], r.LS[i], r.LF[i]];
      if (want.some((w, k) => w != null && w !== got[k])) bad.push(`${a.Code} want ${want.map((w) => w && iso(w))} got ${got.map(iso)}`);
    }
    check(!bad.length, `${n}: early and late dates of every activity (milestones included) equal the Spider export${bad.length ? '  ' + bad.join('; ') : ''}`);
  }
}

console.log(fail ? `\n${fail} FAILED` : '\nall passed');
process.exit(fail ? 1 : 0);
