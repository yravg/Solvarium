// Keeping the Spider source live when the open project is edited (Data tab Apply, an agent proposal, AI logic, a restored scenario).
//
//   syncSpiderSource(project)    -> { project, applied, unsupported, changed }
//   spiderResourceFingerprint(project)
//   EDIT_KINDS                   the edit kinds that are carried over, and the ones that are not (for the screens and the docs)
//
// The day-grid project is the part of the app every editor works on; project.spiderSource (io/spider.js) is the Spider file the minute engine
// reads (analysis/parity). After an edit the two no longer describe the same schedule. This module reads the day-grid state the source
// DESCRIBES (spiderToProject(source), exactly what the import produced), diffs it with the edited project and writes every difference it
// can represent into a copy of the source, so the Spider dates, floats, drag and levelling recompute from the edited logic:
//
//   covered   duration (days -> DurPlan hours of the activity's calendar; 0 <-> milestone), link lag (days -> hours of the link calendar),
//             link added / removed / type changed, activity added (with its links and resource demand), activity removed (with every link, assignment
//             and WBS object that names it), resource capacity (Number), resource demand of an activity (assigns), activity calendar (a calendar of
//             the Spider file, or the day grid's built-in 5-day week / 24/7, which are added to the file as 8 h x Mon-Fri and 24 h x 7 calendars),
//             activity name, the two date constraints Spider has (SNET -> StartDir, FNLT -> FinDir)
//   NOT       any other constraint type (SNLT, FNET, MSO, MFO, ALAP ...), a calendar that is neither in the file nor built in, a demand edit on
//   covered   an activity that works with a crew or a skill pool (the levelling reads the crew rows, not the assignment)
//
// What is not covered stays in `unsupported` and the project keeps its old fingerprint, so spiderAnalysis(project).stale is true and the screens
// say so (never silently wrong numbers). Everything else updates the fingerprints. Pure, deterministic, never mutates its input.
import { spiderToProject, spiderFingerprint, spiderResourceFingerprint, formatSpiderDate } from './spider.js';
export { spiderResourceFingerprint };

export interface SpiderEditEntry {
  kind: string;
  id: string;
  detail?: unknown;
  to?: unknown;
}

export interface SyncSpiderResult<T = Record<string, any>> {
  project: T;
  applied: SpiderEditEntry[];
  unsupported: SpiderEditEntry[];
  changed: boolean;
}

const TYPE_TO_SPIDER: Record<string, string> = { FS: 'Finish-Start', SS: 'Start-Start', FF: 'Finish-Finish', SF: 'Start-Finish' };
const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));
const nz = (v: unknown): number => (Number.isFinite(+(v as any)) ? +(v as any) : 0);

export const EDIT_KINDS = {
  covered: ['duration', 'lag', 'link-add', 'link-remove', 'activity-add', 'activity-remove', 'capacity', 'demand', 'calendar', 'name', 'constraint'],
  uncovered: ['constraint-other', 'calendar-unknown', 'demand-crew'],
} as const;
const DAY = 86400000;
// the day grid's built-in calendars as Spider calendar rows (hours per working day, working weekdays Mon-first)
const BUILTIN: Record<string, { name: string; hours: number; days: number[] }> = { wd5: { name: '5-day week', hours: 8, days: [1, 1, 1, 1, 1, 0, 0] }, all7: { name: '24/7', hours: 24, days: [1, 1, 1, 1, 1, 1, 1] } };
const DAY_KEYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const keyOf = (p: Record<string, any>): string => p.id + '|' + (p.type || 'FS');
// the constraints a day-grid activity carries, split into the two Spider can hold (SNET day, FNLT day) and the rest
const cstrOf = (a: Record<string, any>): { snet: number | null; fnlt: number | null; other: string[] } => {
  const list = [a.cstr, a.cstr2].filter(c => c && c.type), o: { snet: number | null; fnlt: number | null; other: string[] } = { snet: null, fnlt: null, other: [] };
  for (const c of list) { if (c.type === 'SNET') o.snet = c.day; else if (c.type === 'FNLT') o.fnlt = c.day; else o.other.push(c.type + ':' + c.day); }
  o.other.sort();
  return o;
};

export function syncSpiderSource<T extends Record<string, any>>(project: T): SyncSpiderResult<T> {
  const none: SyncSpiderResult<T> = { project, applied: [], unsupported: [], changed: false };
  const src = project && project.spiderSource;
  if (!src) return none;
  const fp = spiderFingerprint(project), fpR = spiderResourceFingerprint(project);
  if (project.spiderFp === fp && project.spiderFpR === fpR) return none;

  const base: Record<string, any> = spiderToProject(src).project; // the day grid the source describes
  const baseAct = new Map<string, Record<string, any>>(base.activities.map((a: Record<string, any>) => [a.id, a]));
  const curAct = new Map<string, Record<string, any>>(project.activities.map((a: Record<string, any>) => [a.id, a]));
  const out: Record<string, any> = JSON.parse(JSON.stringify(src));
  const applied: SpiderEditEntry[] = [], unsupported: SpiderEditEntry[] = [];
  const note = (kind: string, id: string, detail?: unknown, to?: unknown) => applied.push({ kind, id, ...(detail !== undefined ? { detail } : {}), ...(to !== undefined ? { to } : {}) });
  const bad = (kind: string, id: string, detail?: unknown) => unsupported.push({ kind, id, ...(detail !== undefined ? { detail } : {}) });

  const calRows = new Map<string, Record<string, any>>((out.calendars || []).map((c: Record<string, any>) => [str(c.Code), c]));
  // MeanWorkDay of every calendar as the import read it (readCalendars): the day grid itself keeps only the weekdays
  const hpdByCal = new Map<string, number>();
  {
    const wk = new Map<string, Record<string, any>>((out.weeks || []).map((w: Record<string, any>) => [str(w.Code), w]));
    for (const c of out.calendars || []) {
      const w = wk.get(str(c.WeekCode)) || {};
      let h = nz(c.MeanWorkDay) || nz(w.MeanWorkDay);
      if (!h) { const wh = nz(c.WorkHours) || nz(w.WorkHours), wd = nz(c.WorkDays) || nz(w.WorkDays); h = wd ? wh / wd : 0; }
      if (h) hpdByCal.set(str(c.Code), h);
    }
  }
  const hpdForActivity = (a: Record<string, any>): number => hpdByCal.get(str(a.cal)) || hpdByCal.get(str(base.defaultCal)) || 8;
  const actRow = new Map<string, Record<string, any>>((out.activities || []).map((r: Record<string, any>) => [str(r.Code), r]));
  const mainCal: string | undefined = (out.obsCont && out.obsCont[0] && str(out.obsCont[0].Calen)) || (out.calendars || []).find((c: Record<string, any>) => str(c.Main) === 'Main')?.Code || (out.calendars || [])[0]?.Code;

  // a calendar of the file, or a built-in one of the day grid (added to the file the first time an activity uses it)
  const ensureCal = (id: unknown): boolean => {
    const key = str(id);
    if (calRows.has(key)) return true;
    const b = BUILTIN[key]; if (!b) return false;
    const h = String(b.hours), wd = b.days.filter(Boolean).length;
    const week: Record<string, any> = { Code: key, Name: b.name, MeanWorkDay: h, WorkDays: String(wd), WorkHours: String(wd * b.hours) };
    const cal: Record<string, any> = { Code: key, Name: b.name, MeanWorkDay: h, WorkDays: String(wd), WorkHours: String(wd * b.hours), Main: 'No', WeekCode: key };
    DAY_KEYS.forEach((k, i) => { if (b.days[i]) { week[k] = h; cal[k] = h; } });
    (out.weeks = out.weeks || []).push(week); (out.calendars = out.calendars || []).push(cal);
    for (let i = 0; i < 7; i++) if (b.days[i]) (out.days = out.days || []).push({ WeekCode: key, DayNumber: String(i === 6 ? 1 : i + 2), Start: b.hours >= 24 ? '0:00' : '8:00', Fin: b.hours >= 24 ? '24:00' : (8 + b.hours) + ':00' });
    calRows.set(key, cal); hpdByCal.set(key, b.hours);
    return true;
  };
  // SNET -> StartDir, FNLT -> FinDir (what the import reads back as the same two constraints); the other types cannot be written
  const day0 = Date.parse((project.startDate || base.startDate || '') + 'T00:00:00Z');
  const dirDate = (day: number): string | null => (Number.isFinite(day0) ? formatSpiderDate(new Date(day0 + day * DAY)) : null);
  const syncConstraints = (a: Record<string, any>, b: Record<string, any>, row: Record<string, any>) => {
    const ca = cstrOf(a), cb = cstrOf(b);
    if (ca.other.join() !== cb.other.join()) bad('constraint-other', a.id, ca.other.join(' '));
    for (const [k, col, kind] of [['snet', 'StartDir', 'SNET'], ['fnlt', 'FinDir', 'FNLT']] as const) {
      if (ca[k] === cb[k]) continue;
      const v = ca[k] != null && ca[k]! > 0 ? dirDate(ca[k]!) : null;
      if (ca[k] != null && ca[k]! > 0 && v == null) { bad('constraint-other', a.id, kind); continue; }
      if (v) row[col] = v; else delete row[col];
      note('constraint', a.id, kind + (ca[k] != null ? ' ' + ca[k] : ' off'));
    }
  };
  const crewActs = new Set<string>([...(out.assignsResourcesMults || []).map((r: Record<string, any>) => str(r.OperCode))]);
  const setDur = (row: Record<string, any>, a: Record<string, any>) => {
    const hpd = hpdForActivity(a), hours = String(+(a.dur * hpd).toFixed(6));
    const ham = row.DPH === 'Hammock' || a.kind === 'LOE'; // a hammock (day-grid LOE) stays one: its span comes from its links
    if (a.dur > 0) { row.DPH = ham ? 'Hammock' : 'Duration'; row.DurPlan = hours; row.DurPlanD = String(a.dur); if (!nz(row.VolPlan)) row.VolPlan = hours; }
    else { row.DPH = ham ? 'Hammock' : 'Milestone'; delete row.DurPlan; delete row.DurPlanD; if (!nz(row.VolPlan)) row.VolPlan = '100'; }
  };
  const linkRows = (): Record<string, any>[] => out.links || (out.links = []);
  const activeLink = (l: Record<string, any>, pc: string, sc: string, type: string) => str(l.PredCode) === pc && str(l.SuccCode) === sc && str(l.f_UseInSched || 'Yes') !== 'No' && (TYPE_TO_SPIDER[type] === str(l.TypeSF) || (!l.TypeSF && type === 'FS'));
  const addLink = (pc: string, sc: string, p: Record<string, any>, succAct: Record<string, any>) => {
    const predAct = curAct.get(pc);
    const lagCal = str(predAct ? predAct.cal : succAct.cal) || mainCal;
    const hpd = (lagCal && hpdByCal.get(lagCal)) || hpdForActivity(succAct);
    const row: Record<string, any> = { PredCode: pc, SuccCode: sc, TypeSF: TYPE_TO_SPIDER[p.type || 'FS'], LagType: 'Time', LagUnit: 'Hour', Calen: lagCal, Main: 'Yes', f_UseInSched: 'Yes' };
    if (p.lag) row.Lag = String(+(p.lag * hpd).toFixed(6));
    linkRows().push(row);
  };

  // ---- removed activities (and everything that names them)
  for (const [id, a] of baseAct) {
    if (curAct.has(id)) continue;
    out.activities = (out.activities || []).filter((r: Record<string, any>) => str(r.Code) !== id);
    out.links = linkRows().filter(l => str(l.PredCode) !== id && str(l.SuccCode) !== id);
    out.assigns = (out.assigns || []).filter((r: Record<string, any>) => str(r.OperCode) !== id);
    out.assignsResourcesMults = (out.assignsResourcesMults || []).filter((r: Record<string, any>) => str(r.OperCode) !== id);
    out.wbsObjects = (out.wbsObjects || []).filter((r: Record<string, any>) => str(r.ObjCode) !== id);
    note('activity-remove', id, a.name);
  }
  // ---- activity changes
  for (const a of project.activities) {
    const b = baseAct.get(a.id);
    if (!b) continue;
    const row = actRow.get(a.id);
    if (!row) continue;
    if (str(a.name) !== str(b.name)) { row.Name = str(a.name); note('name', a.id, a.name); }
    let calChanged = false;
    if (a.cal !== b.cal) {
      if (ensureCal(a.cal)) { row.Calen = str(a.cal); calChanged = true; note('calendar', a.id, a.cal); }
      else bad('calendar-unknown', a.id, str(a.cal));
    }
    // a completed activity's duration is its actual work (FactStart / FactFin / DurFact in the source, audit v2 B3), never a DurPlan to write back
    // in progress: DurPlan is the remaining work, so the edit moves it by the change of the duration (the work done stays in DurFact)
    if (b.status !== 'Complete' && (a.dur !== b.dur || (calChanged && a.dur > 0))) { setDur(row, { ...a, cal: calChanged ? a.cal : b.cal, ...(b.status === 'Active' && b.remain != null ? { dur: Math.max(0, a.dur - (b.dur - b.remain)) } : {}) }); if (a.dur !== b.dur) note('duration', a.id, `${b.dur} -> ${a.dur}`, a.dur); }
    syncConstraints(a, b, row);
    // links into this activity
    const bp = new Map<string, Record<string, any>>((b.preds || []).map((p: Record<string, any>) => [keyOf(p), p])), cp = new Map<string, Record<string, any>>((a.preds || []).map((p: Record<string, any>) => [keyOf(p), p]));
    for (const [k, p] of bp) {
      if (cp.has(k)) continue;
      const before = linkRows().length;
      out.links = linkRows().filter(l => !activeLink(l, p.id, a.id, p.type || 'FS'));
      if (out.links.length !== before) note('link-remove', a.id, p.id + '>' + a.id + ' ' + (p.type || 'FS'));
    }
    for (const [k, p] of cp) {
      const old = bp.get(k);
      if (!old) { addLink(p.id, a.id, p, a); note('link-add', a.id, p.id + '>' + a.id + ' ' + (p.type || 'FS') + ((p.lag || 0) ? ' ' + (p.lag > 0 ? '+' : '') + p.lag : '')); continue; }
      if ((old.lag || 0) !== (p.lag || 0)) {
        const l = linkRows().find(x => activeLink(x, p.id, a.id, p.type || 'FS'));
        // a volume lag the day grid still carries as one (the same pred object) is a volume on the link, re-converted from the reference
        // activity by the minute CPM: a different day count is rounding drift, not an edit (a Data-tab lag edit makes a new pred object)
        if (l && str(l.LagType) === 'Volume' && ((p.spider && p.spider.lagType === 'Volume') || p.lagType === 'Volume')) continue;
        if (l) {
          const lagCal = str(l.Calen) || str((curAct.get(p.id) || a).cal) || mainCal;
          const hpd = (lagCal && hpdByCal.get(lagCal)) || hpdForActivity(a);
          l.LagType = 'Time'; l.LagUnit = 'Hour';
          if (p.lag) l.Lag = String(+(p.lag * hpd).toFixed(6)); else delete l.Lag;
          note('lag', a.id, `${p.id}>${a.id} ${old.lag || 0} -> ${p.lag || 0}`, p.lag || 0);
        }
      }
    }
    // resource demand
    const rb: Record<string, number> = Object.fromEntries(Object.entries(b.req || {}).filter(([, n]) => (n as number) > 0)) as Record<string, number>;
    const rc: Record<string, number> = Object.fromEntries(Object.entries(a.req || {}).filter(([, n]) => (n as number) > 0)) as Record<string, number>;
    for (const rid of new Set([...Object.keys(rb), ...Object.keys(rc)])) {
      if ((rb[rid] || 0) === (rc[rid] || 0)) continue;
      if (crewActs.has(a.id)) { bad('demand-crew', a.id, rid); continue; }
      const rows: Record<string, any>[] = (out.assigns = out.assigns || []).filter((r: Record<string, any>) => str(r.OperCode) === a.id && str(r.ResCode) === rid);
      if (!rc[rid]) out.assigns = out.assigns.filter((r: Record<string, any>) => !(str(r.OperCode) === a.id && str(r.ResCode) === rid));
      else if (rows.length) { rows.forEach((r, i) => { if (i === 0) { r.Number = String(rc[rid]); r.NumPlan = String(rc[rid]); } }); out.assigns = out.assigns.filter((r: Record<string, any>) => !(str(r.OperCode) === a.id && str(r.ResCode) === rid) || r === rows[0]); }
      else out.assigns.push({ OperCode: a.id, ResCode: rid, Number: String(rc[rid]), NumPlan: String(rc[rid]), Load: '100' });
      note('demand', a.id, `${rid} ${rb[rid] || 0} -> ${rc[rid] || 0}`, rc[rid] || 0);
    }
  }
  // ---- added activities
  for (const a of project.activities) {
    if (baseAct.has(a.id)) continue;
    const cal = ensureCal(a.cal) ? str(a.cal) : mainCal;
    if (!calRows.has(str(a.cal))) bad('calendar-unknown', a.id, str(a.cal));
    const row: Record<string, any> = { Code: a.id, Name: str(a.name || a.id), Calen: cal, DPH: 'Duration', Alap: 'ASAP', Split: 'No' };
    out.activities = out.activities || [];
    out.activities.push(row);
    setDur(row, { ...a, cal });
    syncConstraints(a, { cstr: null, cstr2: null }, row);
    for (const p of a.preds || []) addLink(p.id, a.id, p, { ...a, cal });
    for (const [rid, n] of Object.entries(a.req || {})) if ((n as number) > 0) (out.assigns = out.assigns || []).push({ OperCode: a.id, ResCode: rid, Number: String(n), NumPlan: String(n), Load: '100' });
    note('activity-add', a.id, a.name);
  }
  // ---- resources
  const resRows = new Map<string, Record<string, any>>((out.resources || []).map((r: Record<string, any>) => [str(r.Code), r]));
  const baseRes = new Map<string, Record<string, any>>(base.resources.map((r: Record<string, any>) => [r.id, r]));
  for (const r of project.resources || []) {
    const b = baseRes.get(r.id), row = resRows.get(r.id);
    if (b && row && b.cap !== r.cap) { row.Number = String(r.cap); row.NumPlan = String(r.cap); note('capacity', r.id, `${b.cap} -> ${r.cap}`, r.cap); }
  }
  // what the file's own exported dates and floats (Start, Fin, Reserv, f_DRAGH ...) describe is the schedule BEFORE these edits: the parity card says so
  if (applied.length) out.editLog = [...(src.editLog || []), ...applied.map(({ kind, id }) => ({ kind, id }))].slice(-200);
  const synced: T = {
    ...project, spiderSource: out,
    // a fingerprint is only renewed when every difference was carried over: an unsupported edit keeps the project stale, on purpose
    spiderFp: unsupported.length ? project.spiderFp : fp,
    spiderFpR: unsupported.some(u => u.kind === 'demand-crew') ? project.spiderFpR : fpR,
  };
  return { project: synced, applied, unsupported, changed: applied.length > 0 || unsupported.length > 0 };
}
